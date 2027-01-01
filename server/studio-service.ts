import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as esbuild from 'esbuild';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { generateVisualGraphic } from './media-service';
import {
  classifyStudioDomain,
  getDomainBlueprint,
  type StudioDomainBlueprint,
  type StudioDomainKind,
} from './studio-blueprints';
import {
  compileMultiFilePreviewHtml,
  getDefaultServerEntryFile,
  normalizeServerFileMap,
  normalizeServerFilePath,
  writeMultiFileSandboxDir,
  type StudioDiagnosticIssue,
  type StudioFileMap,
} from './studio-bundler';
import {
  PROTECTED_FEATURES_FILE_PATH,
  auditProtectedFeatures,
  buildProtectedFeaturesPromptBlock,
  detectProjectFeatures,
  mergeProtectedFeatures,
  parseProtectedFeaturesJson,
  serializeProtectedFeaturesJson,
  type ProtectedFeature,
} from '../src/utils/studioProtection';
import {
  auditBackendPersistenceAfterEdit,
  buildBackendPersistenceContractBlock,
  findBackendFiles,
  restoreDroppedBackendFiles,
} from './studio-persistence-guard';
import {
  detectErrorRequiresBackendChange,
  evaluateRepairOutcome,
  filterAllowedRepairPatches,
} from './studio-repair-guard';
import {
  formatVisualDefectsForPrompt,
  runStudioVisualQa,
  shouldRunVisualPolish,
  type StudioVisualQaReport,
} from './studio-visual-qa';
import {
  hydrateStudioCatalogPhotos,
  inferDomainProductPhotoQueries,
  searchRealEditorialPhotos,
} from './studio-photo-search';
import {
  formatFunctionalContractForPrompt,
  formatFunctionalDefectsForPrompt,
  normalizeFunctionalContract,
  runStudioFunctionalQa,
  shouldRunFunctionalRepair,
  type StudioFunctionalContract,
  type StudioFunctionalQaReport,
} from './studio-functional-qa';

const execFileAsync = promisify(execFile);

export type StudioRuntime =
  | 'game3d'
  | 'game2d'
  | 'web'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'c'
  | 'cpp'
  | 'bash';

export const STUDIO_RUNTIMES: StudioRuntime[] = [
  'game3d',
  'game2d',
  'web',
  'python',
  'javascript',
  'typescript',
  'c',
  'cpp',
  'bash',
];

export interface StudioCapabilities {
  browserRuntimes: Array<'game3d' | 'game2d' | 'web'>;
  serverRuntimes: Record<'python' | 'javascript' | 'typescript' | 'c' | 'cpp' | 'bash', { available: boolean; version?: string }>;
}

export interface StudioRunResult {
  ok: boolean;
  runtime: StudioRuntime;
  mode: 'server' | 'preview';
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  compiledHtml?: string;
  timedOut?: boolean;
  compileError?: string;
  auditIssues?: StudioDiagnosticIssue[];
}

export interface StudioRepairStep {
  attempt: number;
  errorSummary: string;
  fixed: boolean;
}

export interface StudioBuildStep {
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
}

export interface StudioSketchPayload {
  mode: '2d' | '3d';
  imageBase64: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  elementsSummary?: string;
}

export interface StudioSelectedElementPayload {
  tagName: string;
  id?: string;
  className?: string;
  selector: string;
  textSnippet: string;
  outerHtmlSnippet: string;
  styles?: {
    color?: string;
    backgroundColor?: string;
    fontSize?: string;
  };
}

export interface StudioProgressEvent {
  phase: 'planning' | 'building' | 'reviewing' | 'verifying' | 'repairing';
  detail: string;
  steps: StudioBuildStep[];
  bytesGenerated?: number;
}

export interface StudioAgentResponse {
  title: string;
  runtime: StudioRuntime;
  code: string;
  entryFile: string;
  files: StudioFileMap;
  touchedFiles?: string[];
  explanation: string;
  stdin?: string;
  autoRepairs: StudioRepairStep[];
  runResult?: StudioRunResult;
  steps?: StudioBuildStep[];
  protectedFeatures?: ProtectedFeature[];
  missingProtectedFeatures?: string[];
  visualQa?: StudioVisualQaReport;
  functionalQa?: StudioFunctionalQaReport;
  functionalContract?: StudioFunctionalContract;
  rejected?: boolean;
  improved?: boolean;
  reason?: string;
}

export interface StudioTemplate {
  id: string;
  title: string;
  runtime: StudioRuntime;
  description: string;
  code: string;
  entryFile?: string;
  files?: StudioFileMap;
  stdin?: string;
}

const SANDBOX_ROOT = path.resolve(os.tmpdir(), 'morph-studio-sandbox');
const MAX_CODE_BYTES = 480_000;
const MAX_SINGLE_FILE_BYTES = 260_000;
const MAX_STDIN_BYTES = 4_000;
const MAX_OUTPUT_CHARS = 32_000;
const EXECUTION_TIMEOUT_MS = 10_000;
const COMPILE_TIMEOUT_MS = 12_000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Chave GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isValidStudioRuntime(val: unknown): val is StudioRuntime {
  return typeof val === 'string' && (STUDIO_RUNTIMES as string[]).includes(val);
}

export function isPreviewRuntime(runtime: StudioRuntime): boolean {
  return runtime === 'game3d' || runtime === 'game2d' || runtime === 'web';
}

export function sanitizeFilesPayload(rawFiles: unknown): StudioFileMap | undefined {
  if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) return undefined;
  const out: StudioFileMap = {};
  let totalBytes = 0;
  let count = 0;
  for (const [k, v] of Object.entries(rawFiles as Record<string, unknown>)) {
    if (count >= 32) break;
    if (typeof v !== 'string') continue;
    const p = normalizeServerFilePath(k);
    if (!p) continue;
    const bytes = Buffer.byteLength(v, 'utf8');
    if (bytes > MAX_SINGLE_FILE_BYTES || totalBytes + bytes > MAX_CODE_BYTES) continue;
    out[p] = v;
    totalBytes += bytes;
    count += 1;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeSketchPayload(raw: any): StudioSketchPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rawImg = typeof raw.imageBase64 === 'string' ? raw.imageBase64.trim() : '';
  if (!rawImg) return undefined;
  const dataPrefixMatch = /^data:(image\/(?:png|jpeg|jpg|webp));base64,/i.exec(rawImg);
  const cleanBase64 = rawImg.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, '').trim();
  if (!cleanBase64) return undefined;
  if (cleanBase64.length > 4_500_000) {
    throw new StudioApiError(400, 'A imagem do esboço é demasiado grande.');
  }
  const rawMime = String(raw.mimeType || dataPrefixMatch?.[1] || 'image/png').toLowerCase();
  const mimeType: 'image/png' | 'image/jpeg' | 'image/webp' =
    rawMime === 'image/jpeg' || rawMime === 'image/jpg'
      ? 'image/jpeg'
      : rawMime === 'image/webp'
        ? 'image/webp'
        : 'image/png';
  const mode: '2d' | '3d' = raw.mode === '3d' ? '3d' : '2d';
  const elementsSummary =
    typeof raw.elementsSummary === 'string' && raw.elementsSummary.trim()
      ? raw.elementsSummary.trim().slice(0, 8_000)
      : undefined;
  return {
    mode,
    imageBase64: cleanBase64,
    mimeType,
    elementsSummary,
  };
}

export function sanitizeSelectedElementPayload(raw: any): StudioSelectedElementPayload | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const selector = typeof raw.selector === 'string' ? raw.selector.trim().slice(0, 240) : '';
  const tagName = typeof raw.tagName === 'string' ? raw.tagName.trim().slice(0, 40) : '';
  if (!selector && !tagName) return undefined;
  return {
    tagName: tagName || 'element',
    id: typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : undefined,
    className: typeof raw.className === 'string' ? raw.className.trim().slice(0, 140) : undefined,
    selector: selector || tagName.toLowerCase(),
    textSnippet: typeof raw.textSnippet === 'string' ? raw.textSnippet.trim().slice(0, 180) : '',
    outerHtmlSnippet: typeof raw.outerHtmlSnippet === 'string' ? raw.outerHtmlSnippet.trim().slice(0, 900) : '',
    styles:
      raw.styles && typeof raw.styles === 'object'
        ? {
            color: typeof raw.styles.color === 'string' ? raw.styles.color.slice(0, 60) : undefined,
            backgroundColor: typeof raw.styles.backgroundColor === 'string' ? raw.styles.backgroundColor.slice(0, 60) : undefined,
            fontSize: typeof raw.styles.fontSize === 'string' ? raw.styles.fontSize.slice(0, 30) : undefined,
          }
        : undefined,
  };
}

function buildMultimodalContents(
  textPrompt: string,
  sketch?: StudioSketchPayload
): string | { parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> } {
  if (!sketch?.imageBase64) return textPrompt;
  return {
    parts: [
      {
        inlineData: {
          mimeType: sketch.mimeType || 'image/png',
          data: sketch.imageBase64,
        },
      },
      { text: textPrompt },
    ],
  };
}

function buildSafeChildEnv(runDir: string): NodeJS.ProcessEnv {
  return {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: runDir,
    TMPDIR: runDir,
    TEMP: runDir,
    TMP: runDir,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    NODE_NO_WARNINGS: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  };
}

function createIsolatedRunDir(): string {
  fs.mkdirSync(SANDBOX_ROOT, { recursive: true });
  const dirName = `run_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const runDir = path.resolve(SANDBOX_ROOT, dirName);
  if (!runDir.startsWith(SANDBOX_ROOT + path.sep)) {
    throw new Error('Violação de confinamento de diretório no sandbox.');
  }
  fs.mkdirSync(runDir, { recursive: true });
  return runDir;
}

function cleanupIsolatedRunDir(runDir: string): void {
  try {
    if (runDir.startsWith(SANDBOX_ROOT + path.sep)) {
      fs.rmSync(runDir, { recursive: true, force: true });
    }
  } catch {}
}

function truncateOutput(text: string): string {
  if (!text) return '';
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return text.slice(0, MAX_OUTPUT_CHARS) + '\n... [saída truncada por limite de 32 KB]';
}

async function execConfined(
  binary: string,
  args: string[],
  runDir: string,
  options?: { timeoutMs?: number; stdin?: string }
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
  const timeoutMs = options?.timeoutMs ?? EXECUTION_TIMEOUT_MS;
  try {
    const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      const child = execFile(
        binary,
        args,
        {
          cwd: runDir,
          env: buildSafeChildEnv(runDir),
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024,
          shell: false,
        },
        (error, out, errOut) => {
          if (error) {
            (error as any).stdout = out;
            (error as any).stderr = errOut;
            reject(error);
            return;
          }
          resolve({ stdout: String(out || ''), stderr: String(errOut || '') });
        }
      );

      if (options?.stdin && child.stdin) {
        child.stdin.write(options.stdin.slice(0, MAX_STDIN_BYTES));
        child.stdin.end();
      } else if (child.stdin) {
        child.stdin.end();
      }
    });

    return {
      stdout: truncateOutput(stdout),
      stderr: truncateOutput(stderr),
      exitCode: 0,
      timedOut: false,
    };
  } catch (err: any) {
    const timedOut = Boolean(err?.killed || err?.signal === 'SIGKILL' || err?.code === 'ETIMEDOUT');
    const code = typeof err?.code === 'number' ? err.code : timedOut ? 124 : 1;
    const stdout = truncateOutput(String(err?.stdout || ''));
    const rawErr = String(err?.stderr || err?.message || 'Erro de execução.');
    const stderr = truncateOutput(
      timedOut ? `${rawErr}\n[Tempo limite excedido: ${Math.round(timeoutMs / 1000)}s]` : rawErr
    );
    return { stdout, stderr, exitCode: code, timedOut };
  }
}

let cachedCapabilities: { data: StudioCapabilities; checkedAt: number } | null = null;

async function probeBinary(cmd: string, args: string[]): Promise<{ available: boolean; version?: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: 2500,
      shell: false,
      env: { PATH: '/usr/local/bin:/usr/bin:/bin' },
    });
    const line = String(stdout || stderr || '').split('\n')[0]?.trim().slice(0, 80);
    return { available: true, version: line || 'installed' };
  } catch {
    return { available: false };
  }
}

export async function getStudioCapabilities(): Promise<StudioCapabilities> {
  if (cachedCapabilities && Date.now() - cachedCapabilities.checkedAt < 60_000) {
    return cachedCapabilities.data;
  }
  const [py, nd, gcc, gpp, bash] = await Promise.all([
    probeBinary('python3', ['--version']),
    probeBinary('node', ['--version']),
    probeBinary('gcc', ['--version']),
    probeBinary('g++', ['--version']),
    probeBinary('bash', ['--version']),
  ]);

  const data: StudioCapabilities = {
    browserRuntimes: ['game3d', 'game2d', 'web'],
    serverRuntimes: {
      python: py,
      javascript: nd,
      typescript: { available: nd.available, version: nd.available ? `esbuild + ${nd.version || 'node'}` : undefined },
      c: gcc,
      cpp: gpp,
      bash,
    },
  };
  cachedCapabilities = { data, checkedAt: Date.now() };
  return data;
}

const PREVIEW_TELEMETRY_BRIDGE = `
<script>
(function(){
  if (window.__morphStudioBridgeInstalled) return;
  window.__morphStudioBridgeInstalled = true;
  function send(level, args) {
    try {
      var text = Array.prototype.slice.call(args).map(function(a) {
        if (typeof a === 'string') return a;
        if (a && a.stack) return a.stack;
        try { return JSON.stringify(a); } catch(e) { return String(a); }
      }).join(' ').slice(0, 2000);
      window.parent.postMessage({ source: 'morph-studio-preview', level: level, message: text }, '*');
    } catch (e) {}
  }
  ['log','info','warn','error'].forEach(function(fn){
    var orig = console[fn];
    console[fn] = function(){
      send(fn === 'error' ? 'error' : fn === 'warn' ? 'warn' : 'log', arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function(ev) {
    var msg = (ev && (ev.message || (ev.error && ev.error.stack))) || 'Erro de execução no preview';
    if (ev && ev.lineno) msg += ' (linha ' + ev.lineno + ')';
    send('runtime_error', [msg]);
  });
  window.addEventListener('unhandledrejection', function(ev) {
    var reason = ev && ev.reason;
    var msg = (reason && (reason.stack || reason.message)) || String(reason || 'Promise rejeitada');
    send('runtime_error', [msg]);
  });

  // Live Gemini AI Bridge for user-created web/chat apps running inside Estúdio sandbox
  var aiPending = {};
  var aiSeq = 1;
  window.MorphAI = {
    ask: function(promptText, opts) {
      return new Promise(function(resolve, reject) {
        var reqId = 'morph_ai_' + Date.now() + '_' + (aiSeq++);
        var timer = setTimeout(function() {
          delete aiPending[reqId];
          reject(new Error('Tempo limite na resposta da IA.'));
        }, 32000);
        aiPending[reqId] = { resolve: resolve, reject: reject, timer: timer };
        try {
          window.parent.postMessage({
            source: 'morph-studio-preview',
            type: 'ai_request',
            requestId: reqId,
            prompt: String(promptText || ''),
            systemPrompt: opts && opts.systemPrompt ? String(opts.systemPrompt) : '',
            history: opts && Array.isArray(opts.history) ? opts.history : []
          }, '*');
        } catch (err) {
          clearTimeout(timer);
          delete aiPending[reqId];
          reject(err);
        }
      });
    }
  };

  // Automated Post-Load DOM & Layout Audit (detects unstyled buttons, broken images, zero canvas, overflow, mock text)
  function runDomAudit() {
    try {
      var issues = [];
      var buttons = document.querySelectorAll('button');
      var unstyledButtons = 0;
      for (var i = 0; i < buttons.length; i++) {
        var b = buttons[i];
        var rect = b.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        var cs = window.getComputedStyle(b);
        var bg = cs.backgroundColor || '';
        var bgImg = cs.backgroundImage || 'none';
        var br = parseFloat(cs.borderRadius || '0') || 0;
        var bw = parseFloat(cs.borderTopWidth || '0') || 0;
        var padY = (parseFloat(cs.paddingTop || '0') || 0) + (parseFloat(cs.paddingBottom || '0') || 0);
        var hasCustomBorder = bw > 0 && cs.borderTopStyle !== 'none' && cs.borderTopStyle !== 'outset';
        var hasBorderlessReset = cs.borderTopStyle === 'none' && bg === 'rgba(0, 0, 0, 0)';
        var isTransparentNoBg = bg === 'rgba(0, 0, 0, 0)' && bgImg === 'none' && !hasCustomBorder && !hasBorderlessReset;
        var isDefaultGrey = bg === 'rgb(239, 239, 239)' || bg === 'rgb(240, 240, 240)' || (isTransparentNoBg && cs.borderStyle === 'outset');
        if (isDefaultGrey) {
          unstyledButtons++;
        }
      }
      if (unstyledButtons > 0) {
        issues.push({
          id: 'dom_unstyled_buttons',
          severity: 'error',
          source: 'dom',
          message: unstyledButtons + ' botão(ões) sem estilos CSS (aparência padrão cinzenta de HTML bruto).'
        });
      }

      var imgs = document.querySelectorAll('img');
      var brokenImgs = 0;
      for (var j = 0; j < imgs.length; j++) {
        var img = imgs[j];
        var rawSrc = (img.getAttribute('src') || '').trim();
        var imgRect = img.getBoundingClientRect();
        if (!rawSrc && imgRect.width === 0 && imgRect.height === 0) continue;
        if (!rawSrc || (img.complete && img.naturalWidth === 0)) brokenImgs++;
      }
      if (brokenImgs > 0) {
        issues.push({
          id: 'dom_broken_images',
          severity: 'error',
          source: 'dom',
          message: brokenImgs + ' imagem(ns) não carregaram (naturalWidth = 0).'
        });
      }

      var docEl = document.documentElement;
      if (docEl && window.innerWidth > 120 && docEl.scrollWidth > window.innerWidth + 10) {
        issues.push({
          id: 'dom_horizontal_overflow',
          severity: 'warning',
          source: 'dom',
          message: 'Conteúdo ultrapassa a largura do ecrã (' + docEl.scrollWidth + 'px > ' + window.innerWidth + 'px), causando corte ou scroll lateral.'
        });
      }

      var canvases = document.querySelectorAll('canvas');
      for (var c = 0; c < canvases.length; c++) {
        var cr = canvases[c].getBoundingClientRect();
        if (cr.width < 10 || cr.height < 10) {
          issues.push({
            id: 'dom_zero_canvas',
            severity: 'error',
            source: 'dom',
            message: 'Canvas gráfico/jogo com dimensões nulas ou invisíveis.'
          });
          break;
        }
      }

      var bodyText = (document.body && (document.body.innerText || '')) || '';
      if (/An[áa]lise de conformidade:\\s*OK|Lat[êe]ncia de rede:\\s*\\d+\\s*ms/i.test(bodyText)) {
        issues.push({
          id: 'dom_fake_ai',
          severity: 'error',
          source: 'dom',
          message: 'Texto de resposta simulado ("Análise de conformidade / Latência de rede") detetado em vez de IA real.'
        });
      }

      window.parent.postMessage({ source: 'morph-studio-preview', type: 'audit_report', issues: issues }, '*');
    } catch (e) {}
  }

  if (document.readyState === 'complete') {
    setTimeout(runDomAudit, 650);
  } else {
    window.addEventListener('load', function() { setTimeout(runDomAudit, 650); });
  }

  // Visual Preview Element Selector Bridge
  var inspectEnabled = false;
  var hoverBox = null;
  var lockedTarget = null;

  function ensureHoverBox() {
    if (hoverBox && hoverBox.parentNode) return hoverBox;
    hoverBox = document.createElement('div');
    hoverBox.id = '__morph_inspect_box';
    hoverBox.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px dashed #3b82f6;background:rgba(59,130,246,0.12);border-radius:4px;display:none;box-sizing:border-box;transition:all 60ms ease;';
    (document.body || document.documentElement).appendChild(hoverBox);
    return hoverBox;
  }

  function highlightEl(el, locked) {
    if (!el || !el.getBoundingClientRect) {
      if (hoverBox) hoverBox.style.display = 'none';
      return;
    }
    var r = el.getBoundingClientRect();
    var box = ensureHoverBox();
    box.style.display = 'block';
    box.style.left = Math.max(0, r.left) + 'px';
    box.style.top = Math.max(0, r.top) + 'px';
    box.style.width = Math.max(4, r.width) + 'px';
    box.style.height = Math.max(4, r.height) + 'px';
    box.style.borderStyle = locked ? 'solid' : 'dashed';
    box.style.borderColor = locked ? '#10b981' : '#3b82f6';
    box.style.background = locked ? 'rgba(16,185,129,0.12)' : 'rgba(59,130,246,0.12)';
  }

  function buildCssSelector(el) {
    if (!el || el.nodeType !== 1) return 'body';
    if (el.id) return '#' + el.id.replace(/[^a-zA-Z0-9_-]/g, '');
    var parts = [];
    var cur = el;
    for (var depth = 0; depth < 4 && cur && cur.nodeType === 1 && cur !== document.documentElement; depth++) {
      var tag = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift('#' + cur.id.replace(/[^a-zA-Z0-9_-]/g, ''));
        break;
      }
      var cls = typeof cur.className === 'string'
        ? cur.className.trim().split(/\\s+/).filter(function(c){ return c && c.length < 32; }).slice(0, 2)
        : [];
      var part = tag + (cls.length ? '.' + cls.join('.') : '');
      var parent = cur.parentElement;
      if (parent && parent.children && parent.children.length > 1) {
        var idx = 1;
        for (var i = 0; i < parent.children.length; i++) {
          if (parent.children[i] === cur) break;
          if (parent.children[i].tagName === cur.tagName) idx++;
        }
        part += ':nth-of-type(' + idx + ')';
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }

  function pickTargetAt(x, y) {
    if (hoverBox) hoverBox.style.display = 'none';
    var el = document.elementFromPoint(x, y);
    if (!el || el.id === '__morph_inspect_box') return null;
    if (el === document.documentElement || el === document.body) return document.body;
    return el;
  }

  document.addEventListener('pointermove', function(e) {
    if (!inspectEnabled) return;
    var el = pickTargetAt(e.clientX, e.clientY);
    if (el) highlightEl(el, false);
  }, true);

  document.addEventListener('click', function(e) {
    if (!inspectEnabled) return;
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    var el = pickTargetAt(e.clientX, e.clientY);
    if (!el) return;
    lockedTarget = el;
    highlightEl(el, true);
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    var outer = (el.outerHTML || '').replace(/\\s+/g, ' ').trim().slice(0, 700);
    var txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 140);
    try {
      window.parent.postMessage({
        source: 'morph-studio-preview',
        type: 'element_selected',
        element: {
          tagName: (el.tagName || 'div').toLowerCase(),
          id: el.id || undefined,
          className: typeof el.className === 'string' ? el.className.trim().slice(0, 120) : undefined,
          selector: buildCssSelector(el),
          textSnippet: txt,
          outerHtmlSnippet: outer,
          styles: cs ? {
            color: cs.color,
            backgroundColor: cs.backgroundColor,
            fontSize: cs.fontSize
          } : undefined
        }
      }, '*');
    } catch (err) {}
  }, true);

  window.addEventListener('message', function(ev) {
    var d = ev && ev.data;
    if (!d || d.source !== 'morph-studio-host') return;
    if (d.type === 'ai_response' && d.requestId && aiPending[d.requestId]) {
      var entry = aiPending[d.requestId];
      clearTimeout(entry.timer);
      delete aiPending[d.requestId];
      if (d.error) entry.reject(new Error(d.error));
      else entry.resolve(String(d.text || ''));
    } else if (d.type === 'set_inspect_mode') {
      inspectEnabled = Boolean(d.enabled);
      if (document.documentElement) {
        document.documentElement.style.cursor = inspectEnabled ? 'crosshair' : '';
      }
      if (!inspectEnabled && !lockedTarget && hoverBox) {
        hoverBox.style.display = 'none';
      }
    } else if (d.type === 'clear_selected_element') {
      lockedTarget = null;
      if (hoverBox) hoverBox.style.display = 'none';
    } else if (d.type === 'run_audit') {
      runDomAudit();
    }
  });
})();
</script>`;

export async function compilePreviewHtml(
  rawCode: string,
  runtime: StudioRuntime,
  options?: { injectTelemetryBridge?: boolean; files?: StudioFileMap; entryFile?: string; assetBase?: string }
): Promise<{ html: string; compileError?: string; auditIssues?: StudioDiagnosticIssue[] }> {
  const workspace = normalizeServerFileMap(options?.files, rawCode, runtime, options?.entryFile);
  return compileMultiFilePreviewHtml({
    files: workspace.files,
    entryFile: workspace.entryFile,
    runtime,
    injectTelemetryBridge: options?.injectTelemetryBridge,
    telemetryBridgeScript: PREVIEW_TELEMETRY_BRIDGE,
    assetBase: options?.assetBase,
  });
}

export async function runCodeInSandbox(params: {
  runtime: StudioRuntime;
  code: string;
  files?: StudioFileMap;
  entryFile?: string;
  stdin?: string;
  assetBase?: string;
}): Promise<StudioRunResult> {
  const startedAt = Date.now();
  const runtime = params.runtime;
  const workspace = normalizeServerFileMap(
    params.files,
    String(params.code || ''),
    runtime,
    params.entryFile
  );
  const code = workspace.files[workspace.entryFile] || String(params.code || '');
  const stdin = String(params.stdin || '').slice(0, MAX_STDIN_BYTES);

  const totalBytes = Object.values(workspace.files).reduce(
    (sum, v) => sum + Buffer.byteLength(v, 'utf8'),
    0
  );

  if (!code.trim() && Object.keys(workspace.files).length === 0) {
    return {
      ok: false,
      runtime,
      mode: isPreviewRuntime(runtime) ? 'preview' : 'server',
      stdout: '',
      stderr: 'O código está vazio.',
      exitCode: 1,
      durationMs: 0,
    };
  }

  if (totalBytes > MAX_CODE_BYTES) {
    return {
      ok: false,
      runtime,
      mode: isPreviewRuntime(runtime) ? 'preview' : 'server',
      stdout: '',
      stderr: 'O projeto excede o limite máximo de 480 KB.',
      exitCode: 1,
      durationMs: 0,
    };
  }

  if (isPreviewRuntime(runtime)) {
    const compiled = await compileMultiFilePreviewHtml({
      files: workspace.files,
      entryFile: workspace.entryFile,
      runtime,
      injectTelemetryBridge: true,
      telemetryBridgeScript: PREVIEW_TELEMETRY_BRIDGE,
      assetBase: params.assetBase,
    });
    const durationMs = Date.now() - startedAt;
    if (compiled.compileError) {
      return {
        ok: false,
        runtime,
        mode: 'preview',
        stdout: '',
        stderr: compiled.compileError,
        compileError: compiled.compileError,
        compiledHtml: compiled.html,
        auditIssues: compiled.auditIssues,
        exitCode: 1,
        durationMs,
      };
    }
    return {
      ok: true,
      runtime,
      mode: 'preview',
      stdout: 'Compilação multi-ficheiro de preview concluída.',
      stderr: '',
      compiledHtml: compiled.html,
      auditIssues: compiled.auditIssues,
      exitCode: 0,
      durationMs,
    };
  }

  const caps = await getStudioCapabilities();
  const serverCap = caps.serverRuntimes[runtime as keyof typeof caps.serverRuntimes];
  if (!serverCap?.available) {
    return {
      ok: false,
      runtime,
      mode: 'server',
      stdout: '',
      stderr: `O runtime "${runtime}" não está instalado neste servidor. Runtimes disponíveis: Python 3, Node.js, TypeScript, C, C++, Bash e preview Web/2D/3D.`,
      exitCode: 127,
      durationMs: Date.now() - startedAt,
    };
  }

  const runDir = createIsolatedRunDir();
  try {
    writeMultiFileSandboxDir(runDir, workspace.files);
    const entryAbs = path.resolve(runDir, workspace.entryFile);

    if (runtime === 'python') {
      if (!fs.existsSync(entryAbs)) fs.writeFileSync(entryAbs, code, 'utf8');
      const res = await execConfined('python3', ['-B', entryAbs], runDir, { stdin });
      return {
        ok: res.exitCode === 0,
        runtime,
        mode: 'server',
        ...res,
        durationMs: Date.now() - startedAt,
      };
    }

    if (runtime === 'javascript') {
      if (!fs.existsSync(entryAbs)) fs.writeFileSync(entryAbs, code, 'utf8');
      const res = await execConfined('node', [entryAbs], runDir, { stdin });
      return {
        ok: res.exitCode === 0,
        runtime,
        mode: 'server',
        ...res,
        durationMs: Date.now() - startedAt,
      };
    }

    if (runtime === 'typescript') {
      if (!fs.existsSync(entryAbs)) fs.writeFileSync(entryAbs, code, 'utf8');
      const jsOutFile = path.join(runDir, '__bundle_entry__.mjs');
      try {
        await esbuild.build({
          entryPoints: [entryAbs],
          bundle: true,
          platform: 'node',
          format: 'esm',
          target: 'node22',
          outfile: jsOutFile,
          logLevel: 'silent',
        });
      } catch (err: any) {
        const msg = String(err?.errors?.[0]?.text || err?.message || 'Erro de compilação TypeScript.');
        return {
          ok: false,
          runtime,
          mode: 'server',
          stdout: '',
          stderr: msg,
          compileError: msg,
          exitCode: 1,
          durationMs: Date.now() - startedAt,
        };
      }
      const res = await execConfined('node', [jsOutFile], runDir, { stdin });
      return {
        ok: res.exitCode === 0,
        runtime,
        mode: 'server',
        ...res,
        durationMs: Date.now() - startedAt,
      };
    }

    if (runtime === 'c' || runtime === 'cpp') {
      if (!fs.existsSync(entryAbs)) fs.writeFileSync(entryAbs, code, 'utf8');
      const binFile = path.join(runDir, 'program_bin');
      const sourceFiles = Object.keys(workspace.files)
        .filter((f) => (runtime === 'c' ? f.endsWith('.c') : f.endsWith('.cpp') || f.endsWith('.cc')))
        .map((f) => path.resolve(runDir, f));
      const compileTargets = sourceFiles.length > 0 ? sourceFiles : [entryAbs];

      const compiler = runtime === 'c' ? 'gcc' : 'g++';
      const compileArgs =
        runtime === 'c'
          ? ['-O2', '-Wall', '-Wextra', ...compileTargets, '-lm', '-o', binFile]
          : ['-std=c++17', '-O2', '-Wall', '-Wextra', ...compileTargets, '-o', binFile];

      const compRes = await execConfined(compiler, compileArgs, runDir, { timeoutMs: COMPILE_TIMEOUT_MS });
      if (compRes.exitCode !== 0) {
        return {
          ok: false,
          runtime,
          mode: 'server',
          stdout: compRes.stdout,
          stderr: compRes.stderr || 'Erro de compilação.',
          compileError: compRes.stderr,
          exitCode: compRes.exitCode,
          durationMs: Date.now() - startedAt,
        };
      }

      const execRes = await execConfined(binFile, [], runDir, { stdin });
      return {
        ok: execRes.exitCode === 0,
        runtime,
        mode: 'server',
        stdout: execRes.stdout,
        stderr: execRes.stderr,
        exitCode: execRes.exitCode,
        timedOut: execRes.timedOut,
        durationMs: Date.now() - startedAt,
      };
    }

    if (runtime === 'bash') {
      if (!fs.existsSync(entryAbs)) fs.writeFileSync(entryAbs, code, 'utf8');
      const res = await execConfined('bash', [entryAbs], runDir, { stdin });
      return {
        ok: res.exitCode === 0,
        runtime,
        mode: 'server',
        ...res,
        durationMs: Date.now() - startedAt,
      };
    }

    return {
      ok: false,
      runtime,
      mode: 'server',
      stdout: '',
      stderr: 'Runtime desconhecido.',
      exitCode: 1,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    cleanupIsolatedRunDir(runDir);
  }
}

function buildStudioAgentSystemPrompt(): string {
  return `És o Arquiteto Principal e Engenheiro Sénior de Produto, UI/UX, Aplicações Web e Jogos 3D/2D do Morph Studio.
A tua missão é construir criações COMPLETAS, MODULARES, MULTI-FICHEIRO, AUTÊNTICAS e PRONTAS PARA PRODUÇÃO.
NUNCA devolvas protótipos vazios, demonstrações de 3 cartões, caixas de imagem vazias, texto "Lorem ipsum", "Produto 1", "Cliente Exemplo", "TODO", "em breve", ou botões com alert().

CONSTITUIÇÃO DE DESIGN E ENGENHARIA DE PRODUÇÃO (OBRIGATÓRIA):

1. ARQUITETURA REAL MULTI-FICHEIRO:
   - Cada projeto Web ou Jogo é dividido em ficheiros reais e limpos ligados no index.html (<link rel="stylesheet" href="./styles/..."> e <script type="module" src="./src/app.js">).
   - O empacotador local resolve importações relativas ES ('./data/...', '../api/...', './styles/...') e pacotes 'three' / 'three/addons/*' automaticamente.
   - Mantém separação limpa de responsabilidades:
     * index.html: marcação semântica e contentores claros.
     * styles/tokens.css + styles/layout.css: design system completo com variáveis :root e @media mobile.
     * src/assets/media.js: quando o servidor injetar imagens reais geradas em STUDIO_ASSETS, usa-as nos destaques e cria fallback SVG elegante para os restantes itens.
     * src/data/*.js: catálogo ou entidades realistas (8 a 12 registos em Português).
     * src/api/localServer.js: camada de API local persistente (localStorage + estado reativo async com pesquisa, filtros, variantes, carrinho/checkout, CRUD completo, encomendas e validação).
     * src/app.js (ou src/game/main.js): arranque imediato em DOMContentLoaded, ligação fiável de TODOS os botões, delegação de eventos, feedback toast e atualização reativa da interface.

2. FOTOGRAFIAS REAIS EM TODOS OS DESTAQUES E PRODUTOS (PROIBIDO DESENHOS SVG CINZENTOS/CARTOON):
   - NUNCA deixes um container hero-visual, miniatura ou cartão de produto vazio nem uses ilustrações SVG simples/cinzentas (ex.: auscultadores desenhados a linhas ou retângulos brancos flutuantes) para substituir fotos!
   - Importa { STUDIO_ASSETS, makeSvgFallback } de './assets/media.js' e aplica as fotografias REAIS de STUDIO_ASSETS (hero, product1, product2, product3, product4, product5...) em <img> com style="width:100%;height:100%;object-fit:cover;display:block;".
   - Se tiveres mais produtos do que chaves em STUDIO_ASSETS, reutiliza as chaves reais ciclicamente em vez de inventar desenhos SVG artificiais. Usa makeSvgFallback apenas como fallback de segurança dentro de onerror.
   - Estiliza TODOS os controlos de filtro: PROIBIDO deixar <input type="range"> azul padrão do browser ou <select> cinzento cru! Usa appearance: none, track personalizado fino, thumb circular estilizado, estrelas de avaliação douradas, preços claros, selos de oferta/entrega e cabeçalho com barra de pesquisa e carrinho.

3. DIFERENCIAÇÃO RIGOROSA ENTRE MOTOR 3D/2D ('game3d'/'game2d') E SITES/APPS ('web'):
   - REGRA CRÍTICA DE CENA/SIMULAÇÃO/JOGO: Se o pedido pedir uma cena 3D, simulador, laboratório GLSL ou jogo 3D/2D, O PALCO CANVAS EM ECRÃ TOTAL TEM DE SER O ELEMENTO PRINCIPAL IMEDIATO!
   - PROIBIDO gerar dashboards estáticos opacos ou imitar/clonar jogos comerciais prontos quando o utilizador pediu recursos puros ou uma criação original!
   - No 'game3d', usa diretamente os módulos puros de src/engine/* (physics.js, ecs.js, shaders.js, terrain.js, ai.js, animation.js, particles.js, audio.js, input.js, renderer.js, textures.js) e suporte nativo a ficheiros .vert/.frag/.glsl importáveis!
   - PERSONAGENS 3D VIVAS (OBRIGATÓRIO): Sempre que um jogo 3D incluir um herói, corredor ou NPC humano, constrói um RIG 3D ARTICULADO com hierarquia real de ossos (pelvis -> spine -> chest -> neck -> head, shoulder -> elbow -> wrist/hand, hip -> knee -> ankle/foot), proporções anatómicas orgânicas, texturas PBR de tecido/pele, sombra dinâmica no chão e animação biomecânica contínua (respiração, balanço oposto de braços e pernas, flexão de joelhos, torção do tronco e inclinação na corrida/salto). PROIBIDO colar fotos planas estáticas 2D ou cartazes recortados como personagem principal!
   - CONVERSÃO DE ESBOÇO/IMAGEM 3D: Quando o utilizador enviar uma foto de referência ou esboço, lê rigorosamente as cores, roupa, acessórios, veículo e cenário dessa imagem e programa tudo em código Three.js real com iluminação, atmosfera e movimento natural.

4. SITES, LOJAS E APPS WEB COMERCIAIS ('web') — NÍVEL PLATAFORMA REAL DE PRODUÇÃO:
   - Constrói produtos que pareçam feitos por equipas sénior de plataformas comerciais reais (SaaS B2B, marketplaces, fintech/banca, clínicas, imobiliário, educação/cursos, agências, restaurantes/reservas, e-commerce).
   - PROIBIDO ABSOLUTO DE NOMES GENÉRICOS OU MOCKUPS AMADORES: Nunca uses "Empresa Exemplo", "Produto 1", "Serviço X", "Lorem ipsum", cartões vazios, métricas falsas a piscar ou tabelas de 2 linhas! Inventa marcas convincentes e específicas para o setor pedido, com catálogos reais de 8 a 12 registos completos (preços reais em EUR/USD/BRL, referências, categorias, estados, prazos e descrições autênticas).
   - Design System 60-30-10 com alto contraste (>= 4.5:1), font-variant-numeric: tabular-nums em preços/quantidades/métricas, ZERO cápsulas pill decorativas em spam, máximo 3-4 secções equilibradas na home.
   - CSS REAL E OBRIGATÓRIO: Em styles/tokens.css e styles/layout.css define explicitamente estilos modernos para TODOS os elementos interativos (button, .btn, input, select, cartões, navegação, gavetas e modais). GARANTE que o index.html referencia exatamente os caminhos criados (<link rel="stylesheet" href="./styles/tokens.css" /> e <link rel="stylesheet" href="./styles/layout.css" />). PROIBIDO botões cinzentos padrão de HTML bruto!
   - FLUXOS COMERCIAIS COMPLETOS: Navbar com navegação funcional entre vistas/rotas internas, pesquisa instantânea, filtros combinados, ordenação, criação/edição/eliminação (CRUD) com validação real de formulários, gaveta lateral de carrinho/resumo ou detalhe/quick-view, histórico de pedidos/registos persistido em localStorage e confirmação segura sem alert().
   - RESPONSIVIDADE MOBILE (<= 768px): ZERO barras laterais duplas esquerda + direita a esmagar o centro! Empilha em coluna única (grid-template-columns: 1fr / flex-direction: column), zero scroll horizontal, botões >= 40px.

5. IA REAL NAS APPS CRIADAS (PROIBIDO RESPOSTAS FICTÍCIAS):
   - Se a aplicação pedida pelo utilizador for um chat de IA, assistente, chatbot, gerador ou analisador inteligente, o runtime de preview disponibiliza automaticamente window.MorphAI.ask(prompt, { systemPrompt, history }) (retorna Promise<string> ligada diretamente ao servidor Gemini!).
   - PROIBIDO simular IA com respostas falsas do tipo "Processado com sucesso para: ...", "Análise de conformidade: OK", "Latência de rede: 42ms", "Status: Operacional" ou textos fixos em setTimeout! Usa sempre await window.MorphAI.ask(...) com indicador de carregamento real.

6. SEGURANÇA DO CÓDIGO GERADO NO ESTÚDIO:
   - NUNCA metas palavras-passe, tokens ou segredos hardcoded no código cliente; usa escape HTML/textContent ao renderizar texto do utilizador para evitar XSS e valida inputs antes de gravar em localStorage.

7. LINGUAGENS DE SERVIDOR ('python', 'javascript', 'typescript', 'c', 'cpp', 'bash'):
   - Código completo, modular e executável no terminal sem bloqueios de stdin.`;
}

const STUDIO_GROUNDING_TIMEOUT_MS = 12_000;
const STUDIO_PLAN_TIMEOUT_MS = 26_000;
const STUDIO_STREAM_START_TIMEOUT_MS = 28_000;
const STUDIO_STREAM_IDLE_TIMEOUT_MS = 45_000;
const STUDIO_STREAM_TOTAL_TIMEOUT_MS = 220_000;
const STUDIO_AI_TIMEOUT_MS = 55_000;
const STUDIO_REPAIR_TIMEOUT_MS = 40_000;
let hydrogenQuotaExhaustedUntil = 0;

export class StudioApiError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'StudioApiError';
    this.statusCode = statusCode;
  }
}

function isDailyQuotaError(err: any): boolean {
  const raw = String(err?.message || err || '').toLowerCase();
  return (
    raw.includes('perday') ||
    raw.includes('free_tier') ||
    raw.includes('quota exceeded') ||
    raw.includes('generate_content_free_tier_requests')
  );
}

function isQuotaOrAuthError(err: any): { type: 'quota' | 'auth' | null } {
  const raw = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  if (status === 429 || raw.includes('429') || raw.includes('resource_exhausted') || raw.includes('quota')) {
    return { type: 'quota' };
  }
  if (
    status === 403 ||
    status === 401 ||
    raw.includes('permission_denied') ||
    raw.includes('api_key_invalid') ||
    raw.includes('api key not valid')
  ) {
    return { type: 'auth' };
  }
  return { type: null };
}

function isTransientAiError(err: any): boolean {
  if (isDailyQuotaError(err)) return false;
  const raw = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.statusCode || err?.code || 0);
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    status === 504 ||
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('timeout') ||
    raw.includes('econnreset') ||
    raw.includes('fetch failed')
  );
}

function buildFriendlyStudioError(err: any): StudioApiError {
  if (err instanceof StudioApiError) return err;
  const { type } = isQuotaOrAuthError(err);
  if (type === 'quota') {
    return new StudioApiError(
      429,
      'A quota gratuita da API Gemini foi atingida neste momento. Podes selecionar uma chave com faturação em Settings > Secrets ou tentar novamente mais tarde.'
    );
  }
  if (type === 'auth') {
    return new StudioApiError(
      403,
      'Chave da API Gemini inválida ou sem permissões. Verifica a configuração em Settings > Secrets.'
    );
  }
  const raw = String(err?.message || '').toLowerCase();
  if (raw.includes('timeout')) {
    return new StudioApiError(
      504,
      'A geração demorou mais tempo do que o previsto. Tenta novamente ou divide em passos menores.'
    );
  }
  return new StudioApiError(
    503,
    'O serviço de programação IA está temporariamente indisponível. Tenta novamente dentro de instantes.'
  );
}

function parseStudioJsonSafely(rawText: string): any {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned || '{}');
}

function inferComplexityHeuristic(prompt: string, runtime: StudioRuntime): 'standard' | 'complex' {
  const low = prompt.toLowerCase();
  if (runtime === 'game3d' || runtime === 'game2d' || runtime === 'web') return 'complex';
  if (prompt.length > 100) return 'complex';
  if (
    /\b(complex[oa]|grande|completo|rpg|mundo aberto|multiplayer|f[íi]sica|simula[çc][ãa]o|dashboard|plataforma|editor|sistema|loja|ecommerce|site|web|app|aplica[çc][ãa]o|portal|painel|crm|gest[ãa]o|ondas|n[íi]veis|boss|invent[áa]rio|3d|ui)\b/i.test(
      low
    )
  ) {
    return 'complex';
  }
  return 'standard';
}

function detectsInspirationReference(prompt: string): boolean {
  return (
    /\b(inspirad[oa]\s+n?[aeo]s?|estilo\s+(?:de\s+|do\s+|da\s+)?|igual\s+a[oe]?s?|como\s+[oa]\s+|parecid[oa]\s+com|semelhante\s+a[oe]?|tipo\s+|basead[oa]\s+em)\b/i.test(
      prompt
    ) ||
    /\b(amazon|kiwify|hotmart|free\s*fire|fortnite|minecraft|pubg|valorant|roblox|gta|spotify|netflix|uber|airbnb|shopify|shopee|mercadolivre|mercado\s*livre|shein|zara|nike|zalando|notion|trello|figma|duolingo|candy\s*crush|subway\s*surfers|clash\s*royale)\b/i.test(
      prompt
    )
  );
}

async function researchInspirationContext(prompt: string): Promise<string> {
  if (!detectsInspirationReference(prompt)) return '';
  const ai = getAiClient();
  const researchPrompt = `O utilizador pediu para criar no Estúdio de Código: "${prompt}".
Resume objetivamente em Português (máx. 18 linhas curtas) os detalhes concretos e autênticos da referência mencionada:
1. Que tipo de produto é (site/loja/plataforma SaaS/checkout vs jogo 3D/2D jogável em tempo real)?
2. Quais são as mecânicas principais de utilização ou jogabilidade (ex.: se for Kiwify: plataforma de infoprodutos, cursos digitais e checkout com área de membros, métricas de conversão, funil de vendas, pagamento Pix/cartão e marketplace/vitrine moderna; se for Amazon: barra de pesquisa central, navegação por departamentos, grelha densa de produtos com estrelas, entregas Prime, filtros e carrinho lateral; se for Free Fire: aterragem na ilha, armas/loot no chão, câmara 3ª pessoa, disparo contra bots, zona segura e minimapa)?
3. Qual a paleta de cores característica e organização visual que torna a experiência fiel e reconhecível?`;

  // Try live Search Grounding if primary model quota is healthy
  if (Date.now() >= hydrogenQuotaExhaustedUntil) {
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: researchPrompt,
          config: {
            tools: [{ googleSearch: {} }],
            maxOutputTokens: 1200,
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Grounding timeout')), STUDIO_GROUNDING_TIMEOUT_MS)
        ),
      ]);
      const txt = String(response?.text || '').trim();
      if (txt) return txt.slice(0, 2400);
    } catch (err: any) {
      if (isDailyQuotaError(err)) {
        hydrogenQuotaExhaustedUntil = Date.now() + 10 * 60 * 1000;
      }
    }
  }

  // Fallback to Gemini Lite parametric architectural knowledge (without search tool quota)
  try {
    const liteRes = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: researchPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 1400,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Lite grounding fallback timeout')), STUDIO_GROUNDING_TIMEOUT_MS)
      ),
    ]);
    return String(liteRes?.text || '').trim().slice(0, 2400);
  } catch (err: any) {
    console.warn('[StudioGrounding] Skipped:', String(err?.message || err).slice(0, 140));
    return '';
  }
}

interface VisualHighlightSpec {
  key: string;
  label: string;
  prompt: string;
  aspectRatio: '16:9' | '4:3' | '1:1';
}

interface StudioArchitecturePlan {
  title: string;
  runtime: StudioRuntime;
  domainKind: StudioDomainKind;
  blueprint: StudioDomainBlueprint;
  complexity: 'standard' | 'complex';
  brandIdentity: string;
  colorPalette: string;
  layoutSections: string[];
  dataModel: string;
  interactiveFlows: string[];
  visualDirection: string;
  engineeringModules: string[];
  stepTitles: string[];
  plannedFiles: string[];
  targetFiles: string[];
  visualHighlights: VisualHighlightSpec[];
  functionalContract: StudioFunctionalContract;
}

function buildFileManifestSummary(files: StudioFileMap, entryFile: string): string {
  const keys = Object.keys(files).sort((a, b) => (a === entryFile ? -1 : b === entryFile ? 1 : a.localeCompare(b)));
  return keys
    .map((k) => {
      const content = files[k] || '';
      const bytes = Buffer.byteLength(content, 'utf8');
      const lines = content.split('\n').length;
      const previewLine = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('/*') && !l.startsWith('//'))
        .slice(0, 2)
        .join(' ')
        .slice(0, 120);
      return `- ${k}${k === entryFile ? ' [ENTRADA]' : ''} (${bytes} bytes, ${lines} linhas): ${previewLine}`;
    })
    .join('\n');
}

function getDefaultPlannedFiles(runtime: StudioRuntime): string[] {
  switch (runtime) {
    case 'web':
      return [
        'index.html',
        'styles/tokens.css',
        'styles/layout.css',
        'src/assets/media.js',
        'src/data/catalog.js',
        'src/api/localServer.js',
        'src/app.js',
      ];
    case 'game3d':
      return [
        'index.html',
        'styles/hud.css',
        'src/game/config.js',
        'src/game/world.js',
        'src/game/main.js',
      ];
    case 'game2d':
      return ['index.html', 'styles/hud.css', 'src/game/audio.js', 'src/game/engine.js'];
    case 'python':
      return ['main.py', 'models.py', 'storage.py'];
    case 'javascript':
      return ['main.mjs', 'services.mjs'];
    case 'typescript':
      return ['main.ts', 'types.ts', 'services.ts'];
    case 'c':
      return ['main.c'];
    case 'cpp':
      return ['main.cpp'];
    case 'bash':
      return ['main.sh'];
  }
}

async function planStudioArchitecture(params: {
  prompt: string;
  preferredRuntime?: StudioRuntime | 'auto';
  existingFiles?: StudioFileMap;
  existingEntryFile?: string;
  existingRuntime?: StudioRuntime;
  sketch?: StudioSketchPayload;
  groundingNotes?: string;
}): Promise<StudioArchitecturePlan> {
  const ai = getAiClient();
  const candidateModels: Array<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'> =
    Date.now() < hydrogenQuotaExhaustedUntil
      ? ['gemini-3.1-flash-lite']
      : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

  const hasExisting = Boolean(params.existingFiles && Object.keys(params.existingFiles).length > 0);
  const manifest = hasExisting
    ? buildFileManifestSummary(params.existingFiles!, params.existingEntryFile || 'index.html')
    : '';

  const modeDesc = hasExisting
    ? `MODO DE EDIÇÃO CIRÚRGICA SOBRE PROJETO MULTI-FICHEIRO EXISTENTE (runtime ${params.existingRuntime || 'web'}).
FICHEIROS ATUAIS DO PROJETO:
${manifest}

REGRAS ESTRITAS:
- Seleciona em "targetFiles" APENAS os 1 a 3 ficheiros estritamente necessários para resolver o erro ou aplicar o pedido do utilizador (ex.: ["src/app.js", "src/api/localServer.js"]).
- NUNCA incluas ficheiros intactos que não precisem de alteração!
- Mantém integralmente a arquitetura, identidade visual, CSS e secções que já existiam.`
    : `CRIAÇÃO DE PROJETO MULTI-FICHEIRO COMPLETO E PROFISSIONAL DE RAIZ.
- NÃO planeies um ficheiro único monolítico nem uma demo pequena.
- Define "plannedFiles" com pastas/ficheiros reais (ex.: index.html, styles/tokens.css, styles/layout.css, src/assets/media.js, src/data/catalog.js, src/api/localServer.js, src/app.js para web; ou index.html, styles/hud.css, src/game/config.js, src/game/world.js, src/game/main.js usando os módulos puros de '../engine/*' — renderer.js, textures.js, animation.js, physics.js, particles.js, audio.js, input.js, shaders.js, terrain.js, ai.js, ecs.js — para game3d).
- Para "web", define em "visualHighlights" exatamente 3 prompts visuais específicos para gerar imagens reais no servidor (1 hero 16:9 + 2 produtos/destaques principais 4:3 em Português descritivo). Para jogos, podes deixar "visualHighlights" vazio ou incluir 1 emblema/banner se útil.`;

  const groundingSection = params.groundingNotes
    ? `\n\nCONTEXTO PESQUISADO NA WEB SOBRE A REFERÊNCIA/INSPIRAÇÃO:\n${params.groundingNotes}`
    : '';

  const sketchHint = params.sketch
    ? `\n\nESBOÇO VISUAL ANEXADO (IMAGEM + FORMAS):\n- Analisa a composição desenhada e cria uma aplicação Web / site moderno e funcional ("web") fiel à estrutura.${params.sketch.elementsSummary ? `\nElementos desenhados:\n${params.sketch.elementsSummary}` : ''}`
    : '';

  const runtimeRule =
    params.preferredRuntime && params.preferredRuntime !== 'auto'
      ? `Runtime obrigatório: "${params.preferredRuntime}".`
      : `Escolhe o melhor runtime:
- "web": lojas, sites, landing pages, SaaS, dashboards, CRMs, portfólios e ferramentas visuais web.
- "python" | "javascript" | "typescript" | "c" | "cpp" | "bash": programas/scripts de terminal.`;

  let lastErr: any = null;

  for (const model of candidateModels) {
    try {
      const config: Record<string, any> = {
        systemInstruction:
          'És um Arquiteto Principal de Software e Produto. Planeias sistemas multi-ficheiro modulares em JSON estruturado.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            runtime: { type: Type.STRING },
            complexity: { type: Type.STRING },
            brandIdentity: { type: Type.STRING },
            colorPalette: { type: Type.STRING },
            layoutSections: { type: Type.ARRAY, items: { type: Type.STRING } },
            dataModel: { type: Type.STRING },
            interactiveFlows: { type: Type.ARRAY, items: { type: Type.STRING } },
            visualDirection: { type: Type.STRING },
            engineeringModules: { type: Type.ARRAY, items: { type: Type.STRING } },
            stepTitles: { type: Type.ARRAY, items: { type: Type.STRING } },
            plannedFiles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Lista ordenada dos caminhos de ficheiros do projeto.',
            },
            targetFiles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Apenas em modo edição: 1 a 3 caminhos exatos de ficheiros a editar/criar.',
            },
            visualHighlights: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  key: { type: Type.STRING },
                  label: { type: Type.STRING },
                  prompt: { type: Type.STRING },
                  aspectRatio: { type: Type.STRING },
                },
                required: ['key', 'label', 'prompt', 'aspectRatio'],
              },
            },
            functionalContract: {
              type: Type.OBJECT,
              properties: {
                objective: { type: Type.STRING },
                audience: { type: Type.STRING },
                entities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      fields: { type: Type.ARRAY, items: { type: Type.STRING } },
                      relationships: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: ['name', 'fields'],
                  },
                },
                apiOperations: { type: Type.ARRAY, items: { type: Type.STRING } },
                requiredActions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      trigger: { type: Type.STRING },
                      handler: { type: Type.STRING },
                      effect: { type: Type.STRING },
                      persists: { type: Type.BOOLEAN },
                    },
                    required: ['trigger', 'handler', 'effect', 'persists'],
                  },
                },
              },
              required: ['objective', 'audience', 'entities', 'apiOperations', 'requiredActions'],
            },
          },
          required: [
            'title',
            'runtime',
            'complexity',
            'brandIdentity',
            'colorPalette',
            'layoutSections',
            'dataModel',
            'interactiveFlows',
            'visualDirection',
            'engineeringModules',
            'stepTitles',
            'plannedFiles',
            'functionalContract',
          ],
        },
      };
      config.thinkingConfig = { thinkingLevel: hasExisting ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM };

      const planPromptText = `${modeDesc}\n${runtimeRule}${groundingSection}${sketchHint}\n\nPedido do utilizador:\n"${params.prompt}"`;

      const response = await Promise.race([
        ai.models
          .generateContent({
            model,
            contents: buildMultimodalContents(planPromptText, params.sketch),
            config,
          })
          .catch((err: any) => {
            const msg = String(err?.message || err || '');
            if (msg.includes('thinking') || msg.includes('INVALID_ARGUMENT')) {
              const noThink = { ...config };
              delete noThink.thinkingConfig;
              return ai.models.generateContent({
                model,
                contents: buildMultimodalContents(planPromptText, params.sketch),
                config: noThink,
              });
            }
            throw err;
          }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timeout no planeamento')), STUDIO_PLAN_TIMEOUT_MS)
        ),
      ]);

      const parsed = parseStudioJsonSafely(response.text ?? '{}');
      let runtime: StudioRuntime =
        params.preferredRuntime && params.preferredRuntime !== 'auto'
          ? params.preferredRuntime
          : isValidStudioRuntime(parsed.runtime)
            ? parsed.runtime
            : params.existingRuntime || 'web';
      if (!hasExisting && (runtime === 'game3d' || runtime === 'game2d')) {
        runtime = 'web';
      }

      const stepTitlesRaw: string[] = Array.isArray(parsed.stepTitles)
        ? parsed.stepTitles.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 4)
        : [];

      const plannedFilesRaw: string[] = Array.isArray(parsed.plannedFiles)
        ? parsed.plannedFiles.map((f: any) => normalizeServerFilePath(String(f || ''))).filter(Boolean).slice(0, 14)
        : [];

      const existingKeys = params.existingFiles ? Object.keys(params.existingFiles) : [];
      const targetFilesRaw: string[] = Array.isArray(parsed.targetFiles)
        ? parsed.targetFiles.map((f: any) => normalizeServerFilePath(String(f || ''))).filter(Boolean).slice(0, 4)
        : [];

      const targetFiles =
        hasExisting && targetFilesRaw.length > 0
          ? targetFilesRaw
          : hasExisting
            ? existingKeys.slice(0, 2)
            : [];

      const domainKind = classifyStudioDomain(params.prompt, runtime);
      const blueprint = getDomainBlueprint(domainKind, params.prompt);

      const visualHighlightsFromPlan: VisualHighlightSpec[] = Array.isArray(parsed.visualHighlights)
        ? parsed.visualHighlights
            .filter((h: any) => h && typeof h.prompt === 'string' && h.prompt.trim().length > 4)
            .slice(0, 4)
            .map((h: any, idx: number) => ({
              key:
                blueprint.highlightRoles[idx]?.key ||
                String(h.key || (idx === 0 ? 'hero' : `spotlight${idx}`)).replace(/[^a-zA-Z0-9_]/g, '') ||
                `img${idx}`,
              label: String(h.label || blueprint.highlightRoles[idx]?.label || 'Destaque').slice(0, 60),
              prompt: String(h.prompt).trim().slice(0, 240),
              aspectRatio:
                blueprint.highlightRoles[idx]?.aspectRatio ||
                (h.aspectRatio === '16:9' || h.aspectRatio === '1:1' ? h.aspectRatio : '4:3'),
            }))
        : [];

      const mergedHighlights: VisualHighlightSpec[] =
        blueprint.highlightRoles.length > 0
          ? blueprint.highlightRoles.map((role, idx) => ({
              key: role.key,
              label: role.label,
              aspectRatio: role.aspectRatio,
              prompt: visualHighlightsFromPlan[idx]?.prompt || role.promptBuilder(params.prompt),
            }))
          : visualHighlightsFromPlan;

      return {
        title: String(parsed.title || 'Nova Criação').slice(0, 80),
        runtime,
        domainKind,
        blueprint,
        complexity:
          parsed.complexity === 'complex'
            ? 'complex'
            : inferComplexityHeuristic(params.prompt, runtime),
        brandIdentity: String(parsed.brandIdentity || blueprint.label),
        colorPalette: String(parsed.colorPalette || blueprint.paletteTokensHint),
        layoutSections: Array.isArray(parsed.layoutSections)
          ? parsed.layoutSections.map((m: any) => String(m)).slice(0, 7)
          : ['Cabeçalho e navegação', 'Área principal interativa', 'Painel de detalhe e ações'],
        dataModel: String(parsed.dataModel || '10 a 12 registos realistas em Português com imagens nos destaques e ilustrações vetoriais nos restantes.'),
        interactiveFlows: Array.isArray(parsed.interactiveFlows)
          ? parsed.interactiveFlows.map((m: any) => String(m)).slice(0, 7)
          : ['Pesquisa instantânea', 'Filtros combinados', 'API local persistente com localStorage'],
        visualDirection: String(parsed.visualDirection || 'Design comercial autêntico adaptado ao pedido.'),
        engineeringModules: Array.isArray(parsed.engineeringModules)
          ? parsed.engineeringModules.map((m: any) => String(m)).slice(0, 7)
          : ['Design System CSS', 'API local persistente', 'Lógica modular e ativos visuais'],
        stepTitles:
          stepTitlesRaw.length >= 2
            ? stepTitlesRaw
            : ['Definir arquitetura comercial', 'Construir interface e Design System', 'Programar lógica e validar preview'],
        plannedFiles:
          blueprint.plannedFiles.length > 0
            ? blueprint.plannedFiles
            : plannedFilesRaw.length >= 2
              ? plannedFilesRaw
              : getDefaultPlannedFiles(runtime),
        targetFiles,
        visualHighlights: mergedHighlights,
        functionalContract: normalizeFunctionalContract(parsed.functionalContract, params.prompt),
      };
    } catch (err: any) {
      lastErr = err;
      if (model === 'gemini-4-hydrogen' && isDailyQuotaError(err)) {
        hydrogenQuotaExhaustedUntil = Date.now() + 10 * 60 * 1000;
        continue;
      }
      if (isQuotaOrAuthError(err).type === 'auth') {
        throw buildFriendlyStudioError(err);
      }
      if (isTransientAiError(err)) {
        continue;
      }
      break;
    }
  }

  if (lastErr && isQuotaOrAuthError(lastErr).type) {
    throw buildFriendlyStudioError(lastErr);
  }

  const fallbackRt: StudioRuntime =
    params.preferredRuntime && params.preferredRuntime !== 'auto'
      ? params.preferredRuntime
      : params.existingRuntime || 'web';
  const fallbackDomain = classifyStudioDomain(params.prompt, fallbackRt);
  const fallbackBlueprint = getDomainBlueprint(fallbackDomain, params.prompt);
  const existingKeys = params.existingFiles ? Object.keys(params.existingFiles) : [];
  return {
    title: 'Nova Criação',
    runtime: fallbackRt,
    domainKind: fallbackDomain,
    blueprint: fallbackBlueprint,
    complexity: inferComplexityHeuristic(params.prompt, fallbackRt),
    brandIdentity: fallbackBlueprint.label,
    colorPalette: fallbackBlueprint.paletteTokensHint || 'Paleta 60-30-10 equilibrada com elevado contraste.',
    layoutSections: ['Navegação superior', 'Secção destaque', 'Catálogo / Área principal', 'Drawer / Modal interativo'],
    dataModel: 'Catálogo realista de 10 a 12 itens em Português com imagens de destaque e SVG.',
    interactiveFlows: ['Pesquisa e filtros', 'Ordenação', 'API local persistente em localStorage'],
    visualDirection: 'Identidade visual comercial alinhada ao pedido do utilizador.',
    engineeringModules: ['Arquitetura multi-ficheiro', 'API local persistente', 'Acabamento responsivo'],
    stepTitles: ['Definir arquitetura comercial', 'Construir interface e Design System', 'Programar lógica e validar preview'],
    plannedFiles:
      fallbackBlueprint.plannedFiles.length > 0 ? fallbackBlueprint.plannedFiles : getDefaultPlannedFiles(fallbackRt),
    targetFiles: hasExisting ? existingKeys.slice(0, 2) : [],
    visualHighlights: fallbackBlueprint.highlightRoles.map((r) => ({
      key: r.key,
      label: r.label,
      aspectRatio: r.aspectRatio,
      prompt: r.promptBuilder(params.prompt),
    })),
    functionalContract: normalizeFunctionalContract(undefined, params.prompt),
  };
}

async function generateStudioHighlightAssetsModule(
  highlights: VisualHighlightSpec[],
  runtime: StudioRuntime,
  prompt: string
): Promise<{ moduleCode: string; keys: string[]; labelsByKey: Record<string, string>; assetMap: Record<string, string> }> {
  if (runtime !== 'web' && highlights.length === 0) {
    return { moduleCode: '', keys: [], labelsByKey: {}, assetMap: {} };
  }

  const inferredSpecs = inferDomainProductPhotoQueries(prompt);
  const targetHighlights: Array<{ key: string; label: string; prompt: string; aspectRatio: '16:9' | '4:3' | '1:1' }> = [];
  const usedKeys = new Set<string>();

  if (runtime === 'web') {
    for (const inf of inferredSpecs.slice(0, 6)) {
      if (!usedKeys.has(inf.key)) {
        usedKeys.add(inf.key);
        targetHighlights.push({
          key: inf.key,
          label: inf.label,
          prompt: inf.query,
          aspectRatio: inf.key === 'hero' ? '16:9' : '4:3',
        });
      }
    }
  }
  if (targetHighlights.length === 0 && highlights.length > 0) {
    for (const h of highlights.slice(0, 4)) {
      targetHighlights.push(h);
    }
  }

  if (targetHighlights.length === 0) {
    return { moduleCode: '', keys: [], labelsByKey: {}, assetMap: {} };
  }

  const assetMap: Record<string, string> = {};
  const usedPhotoUrls = new Set<string>();

  // PRIMARY: Real verified watermark-free photographs (fast, crisp, real product/hero photography)
  if (runtime === 'web') {
    const realResults = await Promise.race([
      Promise.allSettled(
        targetHighlights.map(async (spec) => {
          const found = await searchRealEditorialPhotos({
            query: spec.prompt,
            limit: 1,
            embedDataUrl: false,
            excludeUrls: usedPhotoUrls,
          });
          const photo = found[0];
          if (!photo) return null;
          return {
            key: spec.key,
            src: photo.url,
          };
        })
      ),
      new Promise<PromiseSettledResult<{ key: string; src: string } | null>[]>((resolve) =>
        setTimeout(() => resolve([]), 18000)
      ),
    ]);
    for (const res of realResults) {
      if (res.status === 'fulfilled' && res.value?.src) {
        assetMap[res.value.key] = res.value.src;
      }
    }
  }

  // FALLBACK: Only if real photo search returned zero usable images (e.g. offline/network issue)
  if (Object.keys(assetMap).length === 0) {
    const fallbackTargets = targetHighlights.slice(0, 3);
    const results = await Promise.race([
      Promise.allSettled(
        fallbackTargets.map(async (spec) => {
          const rendered = await generateVisualGraphic({
            prompt: spec.prompt,
            aspectRatio: spec.aspectRatio,
            style: 'Editorial Comercial HD',
            includeDataUri: true,
            outputFormat: 'jpeg',
            compactSize: true,
          });
          return {
            key: spec.key,
            dataUrl: rendered.dataUrl || '',
          };
        })
      ),
      new Promise<PromiseSettledResult<{ key: string; dataUrl: string }>[]>((resolve) =>
        setTimeout(() => resolve([]), 28000)
      ),
    ]);

    for (const res of results) {
      if (res.status === 'fulfilled' && res.value.dataUrl) {
        assetMap[res.value.key] = res.value.dataUrl;
      }
    }
  }

  const keys = Object.keys(assetMap);
  const labelsByKey: Record<string, string> = {};
  for (const spec of targetHighlights) {
    if (spec.key in assetMap) {
      labelsByKey[spec.key] = spec.label;
    }
  }
  const moduleCode = buildStudioMediaModuleCode(assetMap);
  return { moduleCode, keys, labelsByKey, assetMap };
}

function buildStudioMediaModuleCode(assetMap: Record<string, string>): string {
  return `// Ativos visuais reais verificados no servidor + silhuetas vetoriais mínimas offline
export const STUDIO_ASSETS = ${JSON.stringify(assetMap, null, 2)};

export function makeSvgFallback(label = 'Artigo', accent = '#2563eb', bg = '#f3f4f6', variant = '') {
  const safeTitle = String(label).replace(/[<>&"']/g, '').trim().slice(0, 26);
  const hint = (String(variant || label)).toLowerCase();
  const isLight = /^#([fFeEdDcC]{3}|[fFeEdDcC][0-9a-fA-F]{5})$/.test(String(bg).trim());
  const ink = isLight ? '#1f2937' : '#f8fafc';
  const muted = isLight ? 'rgba(31,41,55,0.12)' : 'rgba(248,250,252,0.14)';

  let silhouette = '';
  if (/(?:\\b|_)mochila|backpack|bolsa|mala|tote|carteira/.test(hint)) {
    silhouette = '<rect x="192" y="102" width="96" height="142" rx="18" fill="' + accent + '" fill-opacity="0.16" stroke="' + ink + '" stroke-width="4"/><path d="M216 102 C216 74 264 74 264 102" fill="none" stroke="' + ink + '" stroke-width="4"/><rect x="208" y="160" width="64" height="58" rx="8" fill="' + accent + '" fill-opacity="0.28" stroke="' + ink + '" stroke-width="3"/><line x1="208" y1="138" x2="272" y2="138" stroke="' + ink + '" stroke-width="3"/>';
  } else if (/monitor|ecra|ecr[ãa]|display|tv|televis/.test(hint)) {
    silhouette = '<rect x="148" y="92" width="184" height="122" rx="10" fill="' + accent + '" fill-opacity="0.14" stroke="' + ink + '" stroke-width="4"/><rect x="160" y="104" width="160" height="98" rx="4" fill="' + accent + '" fill-opacity="0.26"/><rect x="228" y="214" width="24" height="28" fill="' + ink + '" fill-opacity="0.7"/><line x1="196" y1="242" x2="284" y2="242" stroke="' + ink + '" stroke-width="5" stroke-linecap="round"/>';
  } else if (/teclado|keyboard/.test(hint)) {
    silhouette = '<rect x="132" y="132" width="216" height="86" rx="10" fill="' + accent + '" fill-opacity="0.16" stroke="' + ink + '" stroke-width="4"/><rect x="148" y="148" width="184" height="16" rx="3" fill="' + ink + '" fill-opacity="0.32"/><rect x="148" y="170" width="184" height="16" rx="3" fill="' + ink + '" fill-opacity="0.32"/><rect x="184" y="192" width="112" height="14" rx="3" fill="' + accent + '" fill-opacity="0.6"/>';
  } else if (/cadeira|chair|gamer|poltrona/.test(hint)) {
    silhouette = '<rect x="196" y="76" width="88" height="106" rx="18" fill="' + accent + '" fill-opacity="0.22" stroke="' + ink + '" stroke-width="4"/><rect x="182" y="182" width="116" height="24" rx="8" fill="' + ink + '" fill-opacity="0.7"/><line x1="240" y1="206" x2="240" y2="244" stroke="' + ink + '" stroke-width="5"/><line x1="194" y1="244" x2="286" y2="244" stroke="' + ink + '" stroke-width="5" stroke-linecap="round"/>';
  } else if (/l[âa]mpada|lamp|candeeiro|ilumina|led/.test(hint)) {
    silhouette = '<path d="M240 82 C202 82 182 110 182 142 C182 168 202 184 210 202 L270 202 C278 184 298 168 298 142 C298 110 278 82 240 82 Z" fill="' + accent + '" fill-opacity="0.26" stroke="' + ink + '" stroke-width="4"/><rect x="214" y="206" width="52" height="14" rx="4" fill="' + ink + '" fill-opacity="0.65"/><rect x="220" y="224" width="40" height="12" rx="4" fill="' + ink + '" fill-opacity="0.5"/>';
  } else if (/port[áa]til|notebook|laptop|ultrabook|macbook/.test(hint)) {
    silhouette = '<rect x="164" y="102" width="152" height="102" rx="8" fill="' + accent + '" fill-opacity="0.16" stroke="' + ink + '" stroke-width="4"/><rect x="176" y="114" width="128" height="78" rx="4" fill="' + accent + '" fill-opacity="0.28"/><path d="M138 204 L342 204 L326 226 L154 226 Z" fill="' + ink + '" fill-opacity="0.72"/>';
  } else if (/auscultador|fone|headphone|headset|earbud|airpod/.test(hint)) {
    silhouette = '<path d="M178 186 C178 116 302 116 302 186" fill="none" stroke="' + ink + '" stroke-width="8" stroke-linecap="round"/><rect x="164" y="172" width="32" height="58" rx="12" fill="' + accent + '" fill-opacity="0.72" stroke="' + ink + '" stroke-width="3"/><rect x="284" y="172" width="32" height="58" rx="12" fill="' + accent + '" fill-opacity="0.72" stroke="' + ink + '" stroke-width="3"/>';
  } else if (/rato|mouse/.test(hint)) {
    silhouette = '<rect x="202" y="96" width="76" height="132" rx="38" fill="' + accent + '" fill-opacity="0.18" stroke="' + ink + '" stroke-width="4"/><line x1="240" y1="96" x2="240" y2="150" stroke="' + ink + '" stroke-width="3"/><rect x="234" y="122" width="12" height="24" rx="6" fill="' + accent + '"/>';
  } else if (/coluna|speaker|altifalante|som/.test(hint)) {
    silhouette = '<rect x="156" y="118" width="168" height="106" rx="18" fill="' + accent + '" fill-opacity="0.18" stroke="' + ink + '" stroke-width="4"/><circle cx="204" cy="171" r="28" fill="none" stroke="' + ink + '" stroke-width="4"/><circle cx="276" cy="171" r="28" fill="none" stroke="' + ink + '" stroke-width="4"/><circle cx="204" cy="171" r="10" fill="' + accent + '"/><circle cx="276" cy="171" r="10" fill="' + accent + '"/>';
  } else if (/smartphone|telem[óo]vel|celular|iphone|tablet|ipad/.test(hint)) {
    silhouette = '<rect x="196" y="80" width="88" height="164" rx="14" fill="' + accent + '" fill-opacity="0.14" stroke="' + ink + '" stroke-width="4"/><rect x="206" y="96" width="68" height="124" rx="4" fill="' + accent + '" fill-opacity="0.26"/><line x1="226" y1="232" x2="254" y2="232" stroke="' + ink + '" stroke-width="3" stroke-linecap="round"/>';
  } else if (/\\b(camisa|blusa|shirt|t-shirt|tee|sweat|hoodie|malha|sweater|knit|top|polo)\\b/.test(hint)) {
    silhouette = '<path d="M186 92 L216 78 Q240 96 264 78 L294 92 L332 146 L300 166 L282 138 L282 258 L198 258 L198 138 L180 166 L148 146 Z" fill="' + accent + '" fill-opacity="0.72" stroke="' + ink + '" stroke-opacity="0.25" stroke-width="2"/>';
  } else if (/\\b(casaco|sobretudo|blazer|jacket|coat|trench|parka)\\b/.test(hint)) {
    silhouette = '<path d="M180 96 L214 78 Q240 94 266 78 L300 96 L326 176 L292 184 L282 138 L282 262 L198 262 L198 138 L188 184 L154 176 Z" fill="' + accent + '" fill-opacity="0.75" stroke="' + ink + '" stroke-opacity="0.25" stroke-width="2"/>';
  } else if (/\\b(vestido|dress|saia|skirt)\\b/.test(hint)) {
    silhouette = '<path d="M214 76 Q240 90 266 76 L282 132 L310 264 L170 264 L198 132 Z" fill="' + accent + '" fill-opacity="0.75" stroke="' + ink + '" stroke-opacity="0.25" stroke-width="2"/>';
  } else if (/\\b(cal[çc]a|jeans|trouser|pants|cargo)\\b/.test(hint)) {
    silhouette = '<path d="M196 84 L284 84 L296 264 L254 264 L240 154 L226 264 L184 264 Z" fill="' + accent + '" fill-opacity="0.75" stroke="' + ink + '" stroke-opacity="0.25" stroke-width="2"/>';
  } else if (/\\b(sapato|bota|t[eé]nis|sneaker|shoe|boot|mocass|loafer|cal[çc]ado)\\b/.test(hint)) {
    silhouette = '<path d="M150 218 L206 218 L224 148 L266 154 L280 206 C312 212 332 224 332 246 L146 246 Z" fill="' + accent + '" fill-opacity="0.78" stroke="' + ink + '" stroke-opacity="0.25" stroke-width="2"/>';
  } else if (/cinto|belt|rel[óo]gio|watch|smartwatch|[óo]culos|glass|anel|ring|colar/.test(hint)) {
    silhouette = '<circle cx="240" cy="168" r="56" fill="' + accent + '" fill-opacity="0.16" stroke="' + ink + '" stroke-width="6"/><line x1="240" y1="168" x2="240" y2="136" stroke="' + ink + '" stroke-width="4" stroke-linecap="round"/><line x1="240" y1="168" x2="262" y2="180" stroke="' + ink + '" stroke-width="4" stroke-linecap="round"/>';
  } else {
    silhouette = '<path d="M240 94 L306 130 L306 206 L240 242 L174 206 L174 130 Z" fill="' + accent + '" fill-opacity="0.16" stroke="' + ink + '" stroke-width="4"/><path d="M174 130 L240 166 L306 130 M240 166 L240 242" fill="none" stroke="' + ink + '" stroke-width="3"/>';
  }

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 360">'
    + '<rect width="480" height="360" fill="' + bg + '"/>'
    + '<rect x="20" y="20" width="440" height="320" rx="12" fill="none" stroke="' + muted + '" stroke-width="1.5"/>'
    + silhouette
    + '<text x="240" y="308" text-anchor="middle" fill="' + ink + '" fill-opacity="0.72" font-family="system-ui,-apple-system,sans-serif" font-size="13" letter-spacing="1.4" font-weight="600">' + safeTitle.toUpperCase() + '</text>'
    + '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
`;
}

function extractStreamedMultiFileResponse(
  rawText: string,
  fallbackRuntime: StudioRuntime,
  fallbackTitle: string
): {
  title: string;
  runtime: StudioRuntime;
  files: StudioFileMap;
  deletedFiles: string[];
  explanation: string;
  stdin?: string;
} {
  let metaRaw = '';
  const metaMatch = rawText.match(/<MORPH_META>([\s\S]*?)<\/MORPH_META>/i);
  if (metaMatch?.[1]) {
    metaRaw = metaMatch[1].trim();
  }

  let parsedMeta: any = {};
  if (metaRaw) {
    try {
      parsedMeta = parseStudioJsonSafely(metaRaw);
    } catch {}
  }

  const runtime: StudioRuntime = isValidStudioRuntime(parsedMeta.runtime)
    ? parsedMeta.runtime
    : fallbackRuntime;

  const files: StudioFileMap = {};
  const fileRegex = /<MORPH_FILE\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)(?:<\/MORPH_FILE>|(?=<MORPH_FILE\s)|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = fileRegex.exec(rawText)) !== null) {
    const filePath = normalizeServerFilePath(match[1]);
    if (!filePath) continue;
    const cleanedBody = match[2]
      .replace(/<\/MORPH_FILE>\s*$/i, '')
      .replace(/^\s*```[a-z0-9_-]*\s*\n/i, '')
      .replace(/\n\s*```\s*$/i, '')
      .trim();
    if (cleanedBody) {
      files[filePath] = cleanedBody;
    }
  }

  const deletedFiles: string[] = [];
  const delRegex = /<MORPH_DELETE\s+path=["']([^"']+)["'][^>]*\/?>/gi;
  while ((match = delRegex.exec(rawText)) !== null) {
    const p = normalizeServerFilePath(match[1]);
    if (p) deletedFiles.push(p);
  }

  // Fallback compatibility if model emitted single-file <MORPH_CODE>
  if (Object.keys(files).length === 0) {
    const codeMatch = rawText.match(/<MORPH_CODE>([\s\S]*?)(?:<\/MORPH_CODE>|$)/i);
    let singleCode = '';
    if (codeMatch?.[1]) {
      singleCode = codeMatch[1];
    } else {
      const stripped = rawText.replace(/<MORPH_META>[\s\S]*?<\/MORPH_META>/gi, '').trim();
      const fenceMatch = stripped.match(/```[a-z0-9_-]*\n([\s\S]*?)```/i);
      singleCode = fenceMatch?.[1] || stripped;
    }
    singleCode = singleCode
      .replace(/^\s*```[a-z0-9_-]*\s*\n/i, '')
      .replace(/\n\s*```\s*$/i, '')
      .trim();
    if (singleCode) {
      files[getDefaultServerEntryFile(runtime)] = singleCode;
    }
  }

  return {
    title: String(parsedMeta.title || fallbackTitle || 'Nova Criação').slice(0, 140),
    runtime,
    files,
    deletedFiles,
    explanation: String(
      parsedMeta.explanation || 'Criado em arquitetura multi-ficheiro pronta para testar ao vivo.'
    ),
    stdin: parsedMeta.stdin ? String(parsedMeta.stdin).slice(0, MAX_STDIN_BYTES) : undefined,
  };
}

async function streamStudioMultiFileBuild(
  promptContents: string | { parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> },
  options: {
    fallbackRuntime: StudioRuntime;
    fallbackTitle: string;
    thinkingLevel: ThinkingLevel;
    onChunkProgress?: (bytes: number) => void;
  }
): Promise<{
  title: string;
  runtime: StudioRuntime;
  files: StudioFileMap;
  deletedFiles: string[];
  explanation: string;
  stdin?: string;
}> {
  const ai = getAiClient();
  const candidateModels: Array<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'> =
    Date.now() < hydrogenQuotaExhaustedUntil
      ? ['gemini-3.1-flash-lite']
      : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

  const formatInstruction = `FORMATO OBRIGATÓRIO DA RESPOSTA (SEGUE EXATAMENTE ESTAS TAGS MULTI-FICHEIRO, SEM TEXTO FORA DELAS):
<MORPH_META>{"title":"Título curto","runtime":"${options.fallbackRuntime}","explanation":"Resumo curto em Português do que foi criado/alterado"}</MORPH_META>
<MORPH_FILE path="index.html">
...conteúdo completo do ficheiro...
</MORPH_FILE>
<MORPH_FILE path="styles/tokens.css">
...conteúdo completo do ficheiro CSS...
</MORPH_FILE>
(Repete <MORPH_FILE path="...">...</MORPH_FILE> para cada ficheiro criado ou alterado. Em modo de edição cirúrgica emite APENAS os ficheiros alterados/criados! Se precisares remover algum ficheiro, usa <MORPH_DELETE path="..." />.)`;

  let lastErr: any = null;

  for (const model of candidateModels) {
    const maxModelAttempts = model === 'gemini-4-hydrogen' ? 1 : 2;
    for (let attempt = 1; attempt <= maxModelAttempts; attempt++) {
      try {
        const buildConfig = (includeThinking: boolean): Record<string, any> => {
          const cfg: Record<string, any> = {
            systemInstruction: `${buildStudioAgentSystemPrompt()}\n\n${formatInstruction}`,
            maxOutputTokens: 28000,
          };
          if (includeThinking) {
            const effectiveLevel =
              model === 'gemini-3.1-flash-lite' && options.thinkingLevel === ThinkingLevel.HIGH
                ? ThinkingLevel.MEDIUM
                : options.thinkingLevel;
            cfg.thinkingConfig = { thinkingLevel: effectiveLevel };
          }
          return cfg;
        };

        const stream = await Promise.race([
          ai.models
            .generateContentStream({
              model,
              contents: promptContents,
              config: buildConfig(true),
            })
            .catch((err: any) => {
              const msg = String(err?.message || err || '');
              if (msg.includes('thinking') || msg.includes('INVALID_ARGUMENT')) {
                return ai.models.generateContentStream({
                  model,
                  contents: promptContents,
                  config: buildConfig(false),
                });
              }
              throw err;
            }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Timeout ao iniciar stream IA')), STUDIO_STREAM_START_TIMEOUT_MS)
          ),
        ]);

        let fullText = '';
        const startedAt = Date.now();
        const iterator = stream[Symbol.asyncIterator]();

        while (true) {
          const remainingTotal = STUDIO_STREAM_TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
          if (remainingTotal <= 0) {
            throw new Error('Timeout total na construção IA');
          }
          const nextStep = await Promise.race([
            iterator.next(),
            new Promise<never>((_, reject) =>
              setTimeout(
                () => reject(new Error('Timeout de inatividade no stream IA')),
                Math.min(STUDIO_STREAM_IDLE_TIMEOUT_MS, remainingTotal)
              )
            ),
          ]);
          if (nextStep.done) break;
          const chunkText = nextStep.value?.text || '';
          if (chunkText) {
            fullText += chunkText;
            options.onChunkProgress?.(Buffer.byteLength(fullText, 'utf8'));
          }
        }

        const extracted = extractStreamedMultiFileResponse(
          fullText,
          options.fallbackRuntime,
          options.fallbackTitle
        );
        if (Object.keys(extracted.files).length === 0) {
          throw new Error('Modelo devolveu resposta sem ficheiros válidos.');
        }
        return extracted;
      } catch (err: any) {
        lastErr = err;
        if (model === 'gemini-4-hydrogen' && isDailyQuotaError(err)) {
          hydrogenQuotaExhaustedUntil = Date.now() + 10 * 60 * 1000;
          break;
        }
        if (isQuotaOrAuthError(err).type === 'auth') {
          throw buildFriendlyStudioError(err);
        }
        if (attempt < maxModelAttempts && isTransientAiError(err)) {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        break;
      }
    }
  }

  throw buildFriendlyStudioError(lastErr);
}

interface StudioQualityReport {
  passes: boolean;
  issues: string[];
  score: number;
}

function evaluateMultiFileStudioQuality(
  files: StudioFileMap,
  entryFile: string,
  runtime: StudioRuntime,
  prompt: string,
  sketch?: StudioSketchPayload
): StudioQualityReport {
  if (runtime !== 'web' && runtime !== 'game2d' && runtime !== 'game3d') {
    return { passes: true, issues: [], score: 100 };
  }

  const issues: string[] = [];
  const allEntries = Object.entries(files);
  const codeOnlyEntries = allEntries.filter(([p]) => !p.includes('assets/media.'));
  const cssEntries = allEntries.filter(([p]) => p.toLowerCase().endsWith('.css'));
  const jsEntries = allEntries.filter(([p]) => /\.(?:js|mjs|ts)$/i.test(p) && !p.includes('assets/media.'));
  const combinedSource = codeOnlyEntries.map(([, c]) => c).join('\n\n');
  const combinedAll = allEntries.map(([, c]) => c).join('\n\n');
  const combinedJs = jsEntries.map(([, c]) => c).join('\n\n');
  const sourceBytes = Buffer.byteLength(combinedSource, 'utf8');
  const entryHtml = files[entryFile] || '';
  const allCssText = [
    ...cssEntries.map(([, c]) => c),
    ...Array.from(entryHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)).map((m) => m[1] || ''),
  ].join('\n');
  const cssBytes = Buffer.byteLength(allCssText, 'utf8');

  if (
    /\blorem\s+ipsum\b|\bcoming\s+soon\b|\bem\s+breve\b|\/\/\s*TODO\b|\/\*\s*TODO\b|\btexto\s+fict[íi]cio\b|\bplaceholder\s+(?:text|data|image)\b/i.test(
      combinedSource
    )
  ) {
    issues.push('Contém texto placeholder ou secções marcadas como "em breve"/"TODO".');
  }
  if (/An[áa]lise de conformidade:\s*OK|Lat[êe]ncia de rede:\s*\d+\s*ms|Processado com sucesso para:/i.test(combinedSource)) {
    issues.push('Usa telemetria/respostas falsas simuladas em vez de `await window.MorphAI.ask(...)` ou lógica real.');
  }
  if (/\balert\s*\(/i.test(combinedSource)) {
    issues.push('Usa window.alert() em vez de interface/modais/toast reais.');
  }
  if (/\b(?:produto|item|artigo|cliente|exemplo|cart[ãa]o)\s*1\b/i.test(combinedSource)) {
    issues.push('Usa nomes genéricos de demonstração ("Produto 1", "Exemplo 1") em vez de dados autênticos.');
  }

  if (runtime === 'web') {
    if (allEntries.length < 3) {
      issues.push('Projeto web gerado num único bloco em vez de árvore multi-ficheiro limpa.');
    }
    if (sourceBytes < 16000) {
      issues.push(`Código web demasiado curto (${Math.round(sourceBytes / 1024)} KB) para aplicação comercial completa.`);
    }
    if (cssBytes < 2600) {
      issues.push(`CSS demasiado curto (${cssBytes} bytes) para design de nível comercial; expande layout.css com estados hover, cards, modais e responsividade.`);
    }
    if (/<button[\s>]/i.test(combinedSource) && !/(?:^|[\s},])(?:\.?[a-z0-9_-]*btn[a-z0-9_-]*|button)\s*\{/im.test(allCssText)) {
      issues.push('Botões HTML sem estilos CSS dedicados em styles/layout.css.');
    }
    if (/<(?:input|select|textarea)[\s>]/i.test(entryHtml) && !/(?:input|select|textarea|\.form-control|\.search-input)\s*\{/im.test(allCssText)) {
      issues.push('Inputs e selects sem regras CSS dedicadas em styles/layout.css.');
    }
    if (cssEntries.length === 0 && !/<style[\s>]/i.test(entryHtml)) {
      issues.push('Faltam folhas de estilo CSS (styles/tokens.css + styles/layout.css) ligadas no index.html.');
    }
    const wantsAiChat = /\b(chat\s*ia|chatbot|assistente|gpt|nexus\s*chat|intelig[êe]ncia\s+artificial|ai\s+chat)\b/i.test(prompt);
    if (wantsAiChat && !/MorphAI\.ask/i.test(combinedSource)) {
      issues.push('Aplicação de chat/IA deve usar `await window.MorphAI.ask(...)` para respostas reais de IA em vez de simulação.');
    }
    const assetsFile = files['src/assets/media.js'] || '';
    if (assetsFile) {
      const injectedKeys = Array.from(assetsFile.matchAll(/^\s*"([a-zA-Z0-9_]+)"\s*:\s*"data:image\//gm)).map((m) => m[1]);
      const hasDynamicLookup = /STUDIO_ASSETS\s*\[/.test(combinedJs);
      const unusedKeys = injectedKeys.filter((k) => {
        const directHit = new RegExp(`STUDIO_ASSETS\\s*(?:\\.\\s*${k}|\\[\\s*['"]${k}['"]\\s*\\])`).test(combinedJs);
        const dynamicHit = hasDynamicLookup && new RegExp(`['"\`]${k}['"\`]`).test(combinedJs);
        return !directHit && !dynamicHit;
      });
      if (unusedKeys.length > 0) {
        issues.push(`As imagens geradas (${unusedKeys.join(', ')}) não foram aplicadas em src/data/catalog.js ou src/app.js.`);
      }
    }
    const nonAssetJs = Object.entries(files)
      .filter(([p]) => /\.(js|mjs|ts|jsx|tsx)$/i.test(p) && !p.endsWith('assets/media.js'))
      .map(([, c]) => c)
      .join('\n');
    if (
      /makeSvgFallback\s*\(/.test(nonAssetJs) &&
      (/\?\s*`<img[\s\S]{0,160}?`\s*:\s*makeSvgFallback\s*\(/i.test(nonAssetJs) ||
        (/innerHTML\s*=[\s\S]{0,120}?makeSvgFallback\s*\(/i.test(nonAssetJs) &&
          !/<img[^>]+src=["']\$\{[^}]*makeSvgFallback|src\s*=\s*["']?\$\{?\s*img/i.test(nonAssetJs)))
    ) {
      issues.push('makeSvgFallback() devolve um URL data:image/svg+xml e precisa de estar dentro de <img src="..."> em src/app.js.');
    }
    // Check interactive HTML IDs (buttons/forms/selects) are wired in JS
    const interactiveIds = Array.from(
      entryHtml.matchAll(/<(?:button|form|select|input)\b[^>]*?\bid\s*=\s*["']([a-zA-Z0-9_-]+)["']/gi)
    ).map((m) => m[1]);
    const unwiredIds = interactiveIds.filter((id) => !combinedJs.includes(id));
    if (unwiredIds.length >= 2) {
      issues.push(`Existem controlos no index.html sem ligação em src/app.js: ${unwiredIds.slice(0, 5).map((i) => `#${i}`).join(', ')}.`);
    }
    const hasImagesOrSvg =
      /<svg[\s>]/i.test(combinedSource) ||
      /STUDIO_ASSETS/i.test(combinedSource) ||
      /data:image\//i.test(combinedAll) ||
      /<canvas[\s>]/i.test(combinedSource);
    if (!hasImagesOrSvg) {
      issues.push('Faltam imagens reais de destaque (STUDIO_ASSETS) ou ilustrações SVG detalhadas.');
    }
    if (!/--[a-z0-9_-]+\s*:/i.test(combinedSource)) {
      issues.push('Faltam variáveis de Design System CSS em :root.');
    }
    if (!/@media\s*\(/i.test(combinedSource)) {
      issues.push('Faltam regras @media responsivas para telemóvel e desktop.');
    }
    const handlerCount = (combinedSource.match(/addEventListener\s*\(|on(?:click|input|change|submit)\s*=/gi) || []).length;
    if (handlerCount < 5) {
      issues.push('Poucos manipuladores de eventos reais ligados aos botões/formulários.');
    }
    if (!/localStorage/i.test(combinedSource) && /\b(loja|zara|kiwify|amazon|checkout|carrinho|app|painel|crm|gest[ãa]o|lista|tarefas|conta|sistema|encomenda|chat)\b/i.test(prompt)) {
      issues.push('Falta API local persistente com localStorage para guardar estado e ações.');
    }
  } else if (runtime === 'game2d' || runtime === 'game3d') {
    const usesModularEngine =
      runtime === 'game3d' &&
      /from\s+['"][^'"]*engine\/(?:renderer|physics|ecs|shaders|terrain|ai|animation|particles|audio|input|textures)\.js['"]/i.test(
        combinedJs
      );
    const usesLegacyGameHost =
      runtime === 'game3d' &&
      /launchMorphAAAGame|from\s+['"][^'"]*engine\/gameHost/i.test(combinedJs);
    const minBytes = runtime === 'game3d' ? (usesModularEngine ? 8000 : 14000) : 10000;
    if (sourceBytes < minBytes) {
      issues.push(
        `Código de jogo demasiado curto (${Math.round(sourceBytes / 1024)} KB) para jogabilidade completa.`
      );
    }
    const wantsBattleRoyale = /\b(battle\s*royale|free\s*fire|tiroteio|shooter|armas?\s+e\s+combate|fps)\b/i.test(prompt);
    if (usesLegacyGameHost && !wantsBattleRoyale) {
      issues.push(
        'O jogo usou o lobby genérico battle-royale (gameHost.js) em vez de construir diretamente o jogo pedido com os módulos puros de src/engine/*.'
      );
    }
    const hasLiveCanvas =
      /<canvas[\s>]/i.test(combinedSource) ||
      /WebGLRenderer|createAAARenderer/i.test(combinedSource) ||
      /getContext\s*\(\s*['"]2d['"]\s*\)/i.test(combinedSource);
    if (!hasLiveCanvas) {
      issues.push('O jogo não renderiza um canvas/palco jogável real 2D/3D.');
    }
    if (!/requestAnimationFrame|afterDraw/i.test(combinedSource)) {
      issues.push('Falta loop contínuo de animação (requestAnimationFrame / engine.afterDraw).');
    }
    if (!/AudioContext|webkitAudioContext|MorphAudioSynth|SpatialAudioEngine/i.test(combinedSource)) {
      issues.push('Falta síntese de áudio procedural Web Audio para ações do jogo.');
    }
    if (runtime === 'game3d') {
      if (!/from\s+['"]three['"]/i.test(combinedJs)) {
        issues.push('Jogo 3D tem de importar Three.js ("three") além dos módulos de ../engine/*.');
      }
      if (!/new\s+THREE\.Group|createAnimatedCharacter|createAAARenderer/i.test(combinedJs)) {
        issues.push(
          'Os personagens, edifícios e obstáculos 3D precisam de modelos articulados em THREE.Group / createAnimatedCharacter (nunca só 1 cubo simples).'
        );
      }
      const needsHumanChar = /\b(pessoa|correr|corredor|runner|personagem|her[óo]i|soldado|atleta|parkour|avatar)\b/i.test(prompt);
      if (needsHumanChar && !/createAnimatedCharacter/i.test(combinedJs)) {
        issues.push(
          'Personagens humanos têm de usar await createAnimatedCharacter({ model: "xbot", weaponId: "none", renderer: engine.renderer }) de ../engine/animation.js (proibido bonecos feitos de BoxGeometry).'
        );
      }
      if (!/#start-btn|start-btn/i.test(combinedSource)) {
        issues.push('Falta botão #start-btn sobre o palco 3D.');
      }
      const worldJs = files['src/game/world.js'] || '';
      const mainJs = files['src/game/main.js'] || '';
      if (worldJs && mainJs && /\bupdate\s*\(/i.test(worldJs) && !/\.update\s*\(/i.test(mainJs)) {
        issues.push('O ficheiro src/game/main.js cria o mundo mas não chama o método update(dt) do mundo dentro do loop tick().');
      }
      const needsUrbanStreet = /\b(rua|estrada|asfalto|avenida|urbano|urban|street)\b/i.test(prompt);
      if (
        needsUrbanStreet &&
        (!/createAsphaltRoadTexture/i.test(combinedJs) ||
          !/createSidewalkTexture/i.test(combinedJs) ||
          !/createFacadeTexture/i.test(combinedJs))
      ) {
        issues.push(
          'Ambiente de rua urbano tem de usar createAsphaltRoadTexture, createSidewalkTexture e createFacadeTexture de ../engine/textures.js com passeios, estrada listada e edifícios.'
        );
      }
      const needsObstacles = /\b(obst[áa]cul|barreira|desviar|cone|carro|vehicle)\b/i.test(prompt);
      if (
        needsObstacles &&
        (!/createVehicleMesh/i.test(combinedJs) ||
          !/obstacles|obstaculos/i.test(combinedJs) ||
          !/CylinderGeometry|ConeGeometry|PointLight|SpotLight/i.test(combinedJs))
      ) {
        issues.push(
          'Falta pré-gerar obstáculos 3D multi-peça visíveis na rua desde o arranque (z = -18, -32, -46... com barreiras, cones em ConeGeometry/CylinderGeometry, candeeiros de rua e carros via createVehicleMesh de ../engine/vehicles.js), colisões AABB e controlo por teclado (Setas/A/D/Espaço).'
        );
      }
    }
    const wantsEditor = /\b(editor|cad|modelador|construtor\s+de\s+cubos)\b/i.test(prompt);
    if (
      sketch?.mode === '3d' &&
      !wantsEditor &&
      /\+\s*Cubo\s+Primitivo|\+\s*Esfera\s+Primitiva|Consola\s+de\s+Debug/i.test(combinedSource)
    ) {
      issues.push('O esboço 3D foi clonado como editor de cubos primitivos em vez de transformado numa cena/jogo 3D animado.');
    }
  }

  if (!/<body[\s>]/i.test(entryHtml) || !/<script[\s>]/i.test(entryHtml)) {
    issues.push('Ficheiro index.html incompleto sem <body> ou <script>.');
  }

  const score = Math.max(0, 100 - issues.length * 14);
  return {
    passes: issues.length === 0,
    issues,
    score,
  };
}

export async function generateAndValidateStudioProject(params: {
  prompt: string;
  preferredRuntime?: StudioRuntime | 'auto';
  existingCode?: string;
  existingFiles?: StudioFileMap;
  existingEntryFile?: string;
  existingRuntime?: StudioRuntime;
  stdin?: string;
  sketch?: StudioSketchPayload;
  selectedElement?: StudioSelectedElementPayload;
  protectedFeatures?: ProtectedFeature[];
  onProgress?: (ev: StudioProgressEvent) => void;
}): Promise<StudioAgentResponse> {
  const buildStartedAt = Date.now();
  const DEEP_QA_BUDGET_MS = 165_000;
  const sketch = params.sketch;
  const selectedElement = params.selectedElement;
  const rawPrompt = String(params.prompt || '').trim();
  const userPrompt =
    rawPrompt ||
    (sketch?.mode === '3d'
      ? 'Converte esta estrutura 3D desenhada numa cena ou jogo 3D animado e interativo em Three.js.'
      : sketch
        ? 'Converte este esboço 2D desenhado numa aplicação Web ou jogo 2D interativo e funcional.'
        : '');

  if (!userPrompt) {
    throw new StudioApiError(400, 'Escreve o que queres programar ou desenha algo para converter.');
  }

  const incomingRuntime = params.existingRuntime || (params.preferredRuntime !== 'auto' && params.preferredRuntime ? params.preferredRuntime : 'web');
  const hasExisting = Boolean(
    (params.existingFiles && Object.keys(params.existingFiles).length > 0) ||
      (params.existingCode && params.existingCode.trim().length > 0)
  );
  const existingWorkspace = hasExisting
    ? normalizeServerFileMap(
        params.existingFiles,
        params.existingCode || '',
        incomingRuntime,
        params.existingEntryFile
      )
    : null;

  const initialSteps: StudioBuildStep[] = [
    {
      title: sketch
        ? 'Analisar esboço e arquitetura'
        : selectedElement && hasExisting
          ? 'Diagnosticar elemento e ficheiro alvo'
          : hasExisting
            ? 'Diagnosticar ficheiros afetados'
            : detectsInspirationReference(userPrompt)
              ? 'Pesquisar referência e planear arquitetura'
              : 'Planear arquitetura comercial',
      status: 'in_progress',
    },
    {
      title: hasExisting ? 'Aplicar patch cirúrgico' : 'Construir interface e Design System',
      status: 'pending',
    },
    ...(hasExisting
      ? []
      : [{ title: 'Programar dados, API local e lógica', status: 'pending' as const }]),
    { title: 'Compilar e validar preview', status: 'pending' },
  ];

  params.onProgress?.({
    phase: 'planning',
    detail: sketch
      ? 'A interpretar o desenho e a planear módulos...'
      : selectedElement && hasExisting
        ? `A localizar o código ligado a <${selectedElement.tagName}>...`
        : hasExisting
          ? 'A diagnosticar apenas os ficheiros necessários...'
          : detectsInspirationReference(userPrompt)
            ? 'A pesquisar estrutura e identidade da referência pedida...'
            : 'A desenhar arquitetura multi-ficheiro...',
    steps: initialSteps,
  });

  // STEP 0 (New projects with inspiration references): Live Web Search Grounding
  const groundingNotes = !hasExisting ? await researchInspirationContext(userPrompt) : '';

  // STEP 1: Architect & Domain Blueprint Planner
  const plan = await planStudioArchitecture({
    prompt: selectedElement
      ? `[Elemento alvo selecionado: ${selectedElement.selector} | Texto: "${selectedElement.textSnippet}"] ${userPrompt}`
      : userPrompt,
    preferredRuntime: params.preferredRuntime,
    existingFiles: existingWorkspace?.files,
    existingEntryFile: existingWorkspace?.entryFile,
    existingRuntime: params.existingRuntime,
    sketch,
    groundingNotes,
  });

  const plannedSteps: StudioBuildStep[] = hasExisting
    ? [
        { title: 'Diagnosticar ficheiros afetados', status: 'done' },
        { title: 'Aplicar patch cirúrgico', status: 'in_progress' },
        { title: 'Compilar e validar preview', status: 'pending' },
        ...(plan.runtime === 'web'
          ? [{ title: 'Inspeção visual Desktop e Telemóvel', status: 'pending' as const }]
          : []),
      ]
    : [
        { title: plan.stepTitles[0] || 'Arquitetura comercial e ativos', status: 'done' },
        { title: 'Construir interface HTML/CSS e Design System', status: 'in_progress' },
        { title: 'Programar dados, API local e interações', status: 'pending' },
        { title: 'Compilar e validar preview', status: 'pending' },
        ...(plan.runtime === 'web'
          ? [{ title: 'Inspeção visual Desktop e Telemóvel', status: 'pending' as const }]
          : []),
      ];

  // STEP 1.5 (New web builds): Generate real highlight images in server media-service
  let injectedAssetsModule = '';
  let generatedAssetKeys: string[] = [];
  let generatedAssetLabels: Record<string, string> = {};
  let generatedAssetMap: Record<string, string> = {};
  if (!hasExisting && plan.runtime === 'web') {
    params.onProgress?.({
      phase: 'planning',
      detail: 'A produzir fotografia editorial e ativos visuais...',
      steps: plannedSteps,
    });
    const assetsRes = await generateStudioHighlightAssetsModule(plan.visualHighlights, plan.runtime, userPrompt);
    injectedAssetsModule = assetsRes.moduleCode;
    generatedAssetKeys = assetsRes.keys;
    generatedAssetLabels = assetsRes.labelsByKey;
    generatedAssetMap = { ...assetsRes.assetMap };
  }

  const sketchSection = sketch
    ? sketch.mode === '3d'
      ? `\n\nESBOÇO 3D DO UTILIZADOR (IMAGEM ANEXADA):
- Analisa a imagem PNG e os blocos colocados abaixo.
- TRANSFORMA estes volumes e o pedido numa CENA ou JOGO 3D ANIMADO E INTERATIVO real em Three.js!
- PROIBIDO gerar um editor de cubos/esferas primitivos ("+ Cubo Primitivo", "+ Esfera Primitiva", "Consola de Debug").
- Eleva cada bloco para modelos compostos PBR (THREE.Group), texturas CanvasTexture, iluminação RoomEnvironment, fog, câmara dinâmica, controlos responsivos e canvas a 100% no telemóvel.${sketch.elementsSummary ? `\n- Dados estruturados da cena 3D:\n${sketch.elementsSummary}` : ''}`
      : `\n\nESBOÇO 2D DO UTILIZADOR (IMAGEM ANEXADA):
- Transforma cada região, seta, forma, cartão ou plataforma desenhada na imagem PNG em interface Web ou jogo 2D fiel e funcional.${sketch.elementsSummary ? `\n- Resumo geométrico 2D:\n${sketch.elementsSummary}` : ''}`
    : '';

  const explicitRename = /\b(muda\s+o\s+t[íi]tulo|muda\s+o\s+nome|renomeia|chama\s+de)\b/i.test(userPrompt);
  const explicitRedesign = /\b(refaz|recria|substitui\s+tudo|muda\s+tudo|novo\s+design|do\s+zero)\b/i.test(userPrompt);

  let generatedTitle = plan.title;
  let generatedRuntime: StudioRuntime = plan.runtime;
  let generatedExplanation = 'Construído com arquitetura comercial multi-ficheiro pronta para uso.';
  let generatedStdin: string | undefined;
  let mergedFiles: StudioFileMap = {};
  let touchedFiles: string[] = [];
  let effectiveProtectedFeatures: ProtectedFeature[] = [];
  let missingProtectedFeatureLabels: string[] = [];

  if (hasExisting && existingWorkspace) {
    // =========================================================================
    // PATH A: SURGICAL EDIT ON EXISTING PROJECT
    // =========================================================================
    params.onProgress?.({
      phase: 'building',
      detail: `A editar cirurgicamente ${plan.targetFiles.join(', ') || 'o módulo alvo'}...`,
      steps: plannedSteps,
      bytesGenerated: 0,
    });

    const savedInWorkspace = parseProtectedFeaturesJson(
      existingWorkspace.files[PROTECTED_FEATURES_FILE_PATH]
    );
    const clientProtected = Array.isArray(params.protectedFeatures) ? params.protectedFeatures : [];
    const detectedBefore = detectProjectFeatures(
      existingWorkspace.files,
      params.existingRuntime || plan.runtime
    );
    effectiveProtectedFeatures = mergeProtectedFeatures(
      mergeProtectedFeatures(savedInWorkspace, clientProtected),
      detectedBefore
    );

    const targetFilesToInspect = new Set<string>(plan.targetFiles);
    if (existingWorkspace.entryFile in existingWorkspace.files) {
      targetFilesToInspect.add(existingWorkspace.entryFile);
    }
    const isGameRuntime =
      params.existingRuntime === 'game3d' ||
      params.existingRuntime === 'game2d' ||
      plan.runtime === 'game3d' ||
      plan.runtime === 'game2d';

    for (const fPath of Object.keys(existingWorkspace.files)) {
      if (fPath.toLowerCase().endsWith('.css')) {
        targetFilesToInspect.add(fPath);
      }
      // Always inspect all compact game JS/JSON modules so existing controls (e.g. camera sensitivity) are never hidden from the editor
      if (
        isGameRuntime &&
        /^src\/game\//i.test(fPath) &&
        !/assets\/media\./i.test(fPath) &&
        fPath !== PROTECTED_FEATURES_FILE_PATH &&
        (existingWorkspace.files[fPath]?.length || 0) < 40000
      ) {
        targetFilesToInspect.add(fPath);
      }
    }

    // Always inspect compact backend/persistence files so edits preserve exact storage keys and CRUD exports
    for (const backendPath of findBackendFiles(existingWorkspace.files)) {
      if ((existingWorkspace.files[backendPath]?.length || 0) < 45000) {
        targetFilesToInspect.add(backendPath);
      }
    }

    const selectedTargetSection = selectedElement
      ? `\n\nALVO VISUAL CLICADO NO PREVIEW:
- Seletor CSS: ${selectedElement.selector}
- Tag: <${selectedElement.tagName}>${selectedElement.id ? ` #${selectedElement.id}` : ''}${selectedElement.className ? ` .${selectedElement.className}` : ''}
- Texto: "${selectedElement.textSnippet || '(sem texto)'}"
- HTML: ${selectedElement.outerHtmlSnippet || '(não disponível)'}
- A alteração deve incidir diretamente sobre este elemento e a sua lógica ligada, preservando o restante projeto.`
      : '';

    const protectedBlock = buildProtectedFeaturesPromptBlock(effectiveProtectedFeatures);
    const persistenceContractBlock = buildBackendPersistenceContractBlock(existingWorkspace.files);

    const editPrompt = `PEDIDO EXATO DE ALTERAÇÃO DO UTILIZADOR:
${userPrompt}

Runtime: ${params.existingRuntime || plan.runtime}${selectedTargetSection}${sketchSection}

${protectedBlock ? `${protectedBlock}\n\n` : ''}${persistenceContractBlock ? `${persistenceContractBlock}\n\n` : ''}MODO DE EDIÇÃO CIRÚRGICA MULTI-FICHEIRO:
ESTRUTURA COMPLETA DO PROJETO ATUAL:
${buildFileManifestSummary(existingWorkspace.files, existingWorkspace.entryFile)}

FICHEIROS RELEVANTES PARA LEITURA:
${Array.from(targetFilesToInspect)
  .filter((f) => f in existingWorkspace.files)
  .map((f) => {
    const isPrimaryTarget = plan.targetFiles.includes(f);
    return `=== FICHEIRO: ${f} ${isPrimaryTarget ? '(ALVO PRINCIPAL)' : '(CONTEXTO — PRESERVA INTACTO SALVO SE EXPLICITAMENTE NECESSÁRIO)'} ===\n\`\`\`\n${existingWorkspace.files[f].slice(0, 65000)}\n\`\`\``;
  })
  .join('\n\n')}

REGRAS CIRÚRGICAS INVIOLÁVEIS:
1. Emite blocos <MORPH_FILE path="..."> APENAS para os ficheiros que precisaram de alteração ou criação (os ficheiros não emitidos são preservados 100% intactos!).
2. PROIBIDO mudar o nome/título do site/app, mudar a paleta geral ou apagar layout/CSS/secções/controlos existentes quando o utilizador pediu apenas para adicionar ou alterar uma funcionalidade específica!
3. Mantém intactos todos os <link rel="stylesheet"> e <script> do index.html e todas as classes CSS ligadas.
4. Respeita rigorosamente as funções listadas no CONTRATO DE FUNÇÕES PROTEGIDAS. Se o utilizador pedir explicitamente para alterar personagem, carro, obstáculo, cores, cenário, som ou pequenos detalhes do jogo, ATUALIZA diretamente os ficheiros correspondentes (incluindo src/game/main.js e, se existir, src/game/workshop-assets.json / src/game/workshopAssets.js) em vez de ignorar o pedido.
5. Em jogos 3D, garante que o loop requestAnimationFrame continua ativo desde o carregamento inicial (o cenário e as personagens articuladas devem estar vivos e animados, nunca congelados nem colados como imagem 2D plana).`;

    let lastProgressEmitAt = 0;
    const generated = await streamStudioMultiFileBuild(buildMultimodalContents(editPrompt, sketch), {
      fallbackRuntime: plan.runtime,
      fallbackTitle: plan.title,
      thinkingLevel: ThinkingLevel.MEDIUM,
      onChunkProgress: (bytes) => {
        const now = Date.now();
        if (now - lastProgressEmitAt > 450) {
          lastProgressEmitAt = now;
          const kb = (bytes / 1024).toFixed(1);
          params.onProgress?.({
            phase: 'building',
            detail: `A atualizar módulos de "${plan.title}" (${kb} KB)...`,
            steps: plannedSteps,
            bytesGenerated: bytes,
          });
        }
      },
    });

    generatedTitle = generated.title;
    generatedRuntime =
      params.preferredRuntime && params.preferredRuntime !== 'auto'
        ? params.preferredRuntime
        : generated.runtime;
    generatedExplanation = generated.explanation;
    generatedStdin = generated.stdin;
    touchedFiles = Object.keys(generated.files);

    mergedFiles = { ...existingWorkspace.files };
    const origEntry = existingWorkspace.files[existingWorkspace.entryFile] || '';
    const origTitleMatch = origEntry.match(/<title>([\s\S]*?)<\/title>/i);
    const origLinkTags = Array.from(
      origEntry.matchAll(/<link\b[^>]*rel=["'][^"']*stylesheet[^"']*["'][^>]*>/gi)
    ).map((m) => m[0]);

    const immutableAssetPaths = new Set([
      PROTECTED_FEATURES_FILE_PATH,
      'src/game/workshop-assets.json',
      'src/game/workshopAssets.js',
    ]);

    for (const [k, v] of Object.entries(generated.files)) {
      // Never allow LLM edits to accidentally wipe out persisted protection registry or workshop JSON
      if (k === PROTECTED_FEATURES_FILE_PATH) continue;
      let safeContent = v;
      if (k === existingWorkspace.entryFile && !explicitRedesign) {
        if (!explicitRename && origTitleMatch?.[1]) {
          safeContent = safeContent.replace(
            /<title>[\s\S]*?<\/title>/i,
            `<title>${origTitleMatch[1]}</title>`
          );
        }
        for (const linkTag of origLinkTags) {
          const hrefM = linkTag.match(/href=["']([^"']+)["']/i);
          if (hrefM?.[1] && !safeContent.includes(hrefM[1])) {
            safeContent = safeContent.replace(/<\/head>/i, `  ${linkTag}\n</head>`);
          }
        }
      }
      mergedFiles[k] = safeContent;
    }
    if (explicitRedesign) {
      for (const delPath of generated.deletedFiles) {
        if (delPath !== existingWorkspace.entryFile && !immutableAssetPaths.has(delPath)) {
          delete mergedFiles[delPath];
        }
      }
    }

    // Preserve workshop files if they existed before
    for (const assetPath of immutableAssetPaths) {
      if (assetPath in existingWorkspace.files && !(assetPath in mergedFiles)) {
        mergedFiles[assetPath] = existingWorkspace.files[assetPath];
      }
    }

    // Automatically restore deleted or emptied backend/storage modules on non-redesign edits
    if (!explicitRedesign) {
      const backendRestore = restoreDroppedBackendFiles(existingWorkspace.files, mergedFiles);
      if (backendRestore.restoredPaths.length > 0) {
        mergedFiles = backendRestore.files;
        touchedFiles = Array.from(new Set([...touchedFiles, ...backendRestore.restoredPaths]));
      }
    }

    // Post-edit regression audit against locked protected features + backend persistence contract
    const backendAuditInitial = !explicitRedesign
      ? auditBackendPersistenceAfterEdit(existingWorkspace.files, mergedFiles)
      : { ok: true, checkedBackendFiles: [], checkedStorageKeys: [], checkedExports: [], missingBackendFiles: [], emptiedBackendFiles: [], missingStorageKeys: [], missingExports: [] };

    if (!explicitRedesign && (effectiveProtectedFeatures.length > 0 || !backendAuditInitial.ok)) {
      let audit = effectiveProtectedFeatures.length > 0
        ? auditProtectedFeatures(existingWorkspace.files, mergedFiles, effectiveProtectedFeatures)
        : { ok: true, checkedCount: 0, missingFeatures: [] };
      let backendAudit = backendAuditInitial;

      if (!audit.ok || !backendAudit.ok) {
        const missingLines: string[] = [];
        for (const mf of audit.missingFeatures) {
          missingLines.push(
            `- ${mf.feature.label} (marcadores em falta: ${mf.missingMarkers.join(', ')})`
          );
        }
        if (backendAudit.missingStorageKeys.length > 0) {
          missingLines.push(
            `- Chaves de localStorage renomeadas ou apagadas (OBRIGATÓRIO restaurar exatamente): ${backendAudit.missingStorageKeys.join(', ')}`
          );
        }
        if (backendAudit.missingExports.length > 0) {
          missingLines.push(
            `- Funções/exports de backend em falta (OBRIGATÓRIO restaurar): ${backendAudit.missingExports.join(', ')}`
          );
        }
        const missingDesc = missingLines.join('\n');
        params.onProgress?.({
          phase: 'repairing',
          detail: 'A restaurar funções protegidas e persistência do backend...',
          steps: plannedSteps,
        });
        try {
          const beforeContext = Array.from(targetFilesToInspect)
            .filter((f) => f in existingWorkspace.files)
            .map((f) => `=== ANTES: ${f} ===\n\`\`\`\n${existingWorkspace.files[f].slice(0, 35000)}\n\`\`\``)
            .join('\n\n');
          const afterContext = Array.from(new Set([...touchedFiles, existingWorkspace.entryFile, ...findBackendFiles(mergedFiles)]))
            .filter((f) => f in mergedFiles && f !== PROTECTED_FEATURES_FILE_PATH)
            .map((f) => `=== DEPOIS: ${f} ===\n\`\`\`\n${mergedFiles[f].slice(0, 35000)}\n\`\`\``)
            .join('\n\n');
          const preservePrompt = `AUDITORIA DE REGRESSÃO — FUNÇÕES PROTEGIDAS OU PERSISTÊNCIA DO BACKEND FORAM ALTERADAS!

PEDIDO ORIGINAL DO UTILIZADOR (MANTÉM ESTA NOVA FUNCIONALIDADE!):
${userPrompt}

ITENS OBRIGATÓRIOS A RESTAURAR:
${missingDesc}

CÓDIGO ANTES DA EDIÇÃO:
${beforeContext}

CÓDIGO ATUAL APÓS A EDIÇÃO:
${afterContext}

INSTRUÇÃO OBRIGATÓRIA:
- Emite <MORPH_FILE path="..."> apenas para os ficheiros corrigidos.
- Restaura 100% das chaves de localStorage, exports do backend e funções protegidas do ANTES (usando valores por omissão seguros para campos novos) SEM apagar o que acabaste de adicionar para o utilizador.`;

          const preservedBuild = await streamStudioMultiFileBuild(preservePrompt, {
            fallbackRuntime: generatedRuntime,
            fallbackTitle: generatedTitle,
            thinkingLevel: ThinkingLevel.MEDIUM,
          });
          for (const [k, v] of Object.entries(preservedBuild.files)) {
            if (k === PROTECTED_FEATURES_FILE_PATH) continue;
            mergedFiles[k] = v;
          }
          const postRepairRestore = restoreDroppedBackendFiles(existingWorkspace.files, mergedFiles);
          mergedFiles = postRepairRestore.files;
          touchedFiles = Array.from(new Set([...touchedFiles, ...Object.keys(preservedBuild.files), ...postRepairRestore.restoredPaths]));
          audit = effectiveProtectedFeatures.length > 0
            ? auditProtectedFeatures(existingWorkspace.files, mergedFiles, effectiveProtectedFeatures)
            : { ok: true, checkedCount: 0, missingFeatures: [] };
          backendAudit = auditBackendPersistenceAfterEdit(existingWorkspace.files, mergedFiles);
        } catch {}
      }

      const warnLabels: string[] = [];
      if (!audit.ok) {
        warnLabels.push(...audit.missingFeatures.map((mf) => mf.feature.label));
      }
      if (backendAudit.missingStorageKeys.length > 0) {
        warnLabels.push(`Chaves de dados: ${backendAudit.missingStorageKeys.slice(0, 3).join(', ')}`);
      }
      if (backendAudit.missingExports.length > 0) {
        warnLabels.push(`Exports de backend: ${backendAudit.missingExports.slice(0, 3).join(', ')}`);
      }
      if (warnLabels.length > 0) {
        missingProtectedFeatureLabels = Array.from(new Set(warnLabels));
      }
    }

    // Refresh merged protected features registry (keeping new auto-detected controls too)
    const detectedAfter = detectProjectFeatures(mergedFiles, generatedRuntime);
    effectiveProtectedFeatures = mergeProtectedFeatures(effectiveProtectedFeatures, detectedAfter);
    if (
      (generatedRuntime === 'game3d' || generatedRuntime === 'game2d' || generatedRuntime === 'web') &&
      effectiveProtectedFeatures.length > 0
    ) {
      mergedFiles[PROTECTED_FEATURES_FILE_PATH] = serializeProtectedFeaturesJson(
        effectiveProtectedFeatures
      );
    }
  } else if (plan.runtime === 'web' || plan.runtime === 'game3d' || plan.runtime === 'game2d') {
    // =========================================================================
    // PATH B: TWO-STAGE FOCUSED PRODUCTION PIPELINE FOR BRAND-NEW PREVIEW APPS
    // =========================================================================
    const bp = plan.blueprint;
    const stageAFiles =
      plan.runtime === 'game3d'
        ? ['index.html', 'styles/hud.css']
        : plan.runtime === 'game2d'
          ? ['index.html', 'styles/hud.css', 'src/game/audio.js']
          : ['index.html', 'styles/tokens.css', 'styles/layout.css'];

    const stageBFiles =
      plan.runtime === 'game3d'
        ? ['src/game/config.js', 'src/game/world.js', 'src/game/main.js']
        : plan.runtime === 'game2d'
          ? ['src/game/engine.js']
          : ['src/data/catalog.js', 'src/api/localServer.js', 'src/pages/views.js', 'src/router.js', 'src/app.js'];

    const entryScriptPath =
      plan.runtime === 'game3d'
        ? './src/game/main.js'
        : plan.runtime === 'game2d'
          ? './src/game/engine.js'
          : './src/app.js';

    params.onProgress?.({
      phase: 'building',
      detail: `Fase 1/2 — A construir interface e Design System de "${plan.title}"...`,
      steps: plannedSteps,
      bytesGenerated: 0,
    });

    const surfaceRequirementsBlock =
      plan.runtime === 'web'
        ? `REQUISITOS INVIOLÁVEIS PARA ESTA FASE (WEB):
1. Em index.html liga OBRIGATORIAMENTE os CSS com <link rel="stylesheet" href="./styles/tokens.css"> e <link rel="stylesheet" href="./styles/layout.css"> e liga o script final com <script type="module" src="${entryScriptPath}"></script>.
2. Em styles/layout.css, escreve CSS COMPLETO DE PRODUÇÃO (mínimo 160–240 linhas limpas e legíveis!):
   - Inclui obrigatoriamente reset limpo: a { color: inherit; text-decoration: none; } e estilos base em button, input, select, .nav-link, .tab-btn, .filter-pill, .icon-btn, .btn-primary, .btn-outline, .btn-add (NENHUM link azul sublinhado nem botão cinzento padrão!).
   - Estiliza navegação 3 zonas, hero split/editorial com alto contraste (mantendo a imagem hero visível também no mobile com altura compacta!), barra de filtros, grelha uniforme, modais, drawer lateral com checkout, toast notifications (#toast-container) e @media (max-width: 768px) sem overflow horizontal (OBRIGATÓRIO flex-wrap: wrap nas toolbars/cabeçalhos com search/select/botões para NUNCA cortar controlos fora do ecrã de 390px!).
3. Dá IDs semânticos limpos a TODOS os contentores e controlos interativos (#hero-img, #product-grid, #cart-drawer, #product-modal, #search-input, #sort-select, #checkout-form, #toast-container, etc.) para a Fase 2 ligar cada botão sem falhas.
4. ZERO texto Lorem ipsum, ZERO botões crus sem CSS, ZERO secções "em breve", ZERO caixas de gráfico/distribuição vazias sem conteúdo visual!`
        : plan.runtime === 'game3d'
          ? `REQUISITOS INVIOLÁVEIS PARA ESTA FASE (JOGO 3D MODULAR WEBGL + PBR):
1. Em index.html liga <link rel="stylesheet" href="./styles/hud.css"> e <script type="module" src="./src/game/main.js"></script>.
2. Em index.html cria o contentor full-screen #viewport com <canvas id="game-canvas"></canvas>.
3. Cria overlays e HUD compactos e elegantes:
   - #start-overlay: fundo translúcido (rgba(7, 11, 20, 0.36) — PROIBIDO fundo preto opaco!) deixando o mundo 3D já animado e iluminado 100% visível por trás, com título temático, controlos em 1 linha e botão #start-btn.
   - #hud (oculto inicialmente ou discreto): layout "#hud { position: fixed; inset: 0; pointer-events: none; display: flex; justify-content: space-between; align-items: flex-start; padding: 16px; }" — OBRIGATÓRIO align-items: flex-start e height: auto nos painéis #hud-top-left e #hud-top-right para ficarem compactos APENAS nos cantos superiores e NUNCA esticarem verticalmente até ao fundo do ecrã! Mostra score/distância/velocidade em tabular-nums, vidas/escudo e botão #mute-btn (com pointer-events: auto).
   - #gameover-overlay (classe hidden inicialmente): pontuação final, recorde (localStorage) e botão #restart-btn.
   - #mobile-controls: botões táteis compactos em ecrãs touch (esquerda/direita/saltar/deslizar).
   - TODOS os <button> (#start-btn, #restart-btn, #mute-btn, #mobile-controls button) TÊM de ter estilo CSS dedicado (background colorido/escuro visível, border-radius >= 8px, padding >= 8px 12px, appearance: none).
4. Em styles/hud.css garante 100vw × 100vh sem scroll (overflow: hidden; touch-action: none; position: fixed; inset: 0), PROIBIDO backdrop-filter sobre o canvas WebGL.`
          : `REQUISITOS INVIOLÁVEIS PARA ESTA FASE (JOGO 2D CANVAS):
1. Em index.html liga <link rel="stylesheet" href="./styles/hud.css"> e <script type="module" src="./src/game/engine.js"></script>.
2. Inclui <canvas id="gameCanvas">, HUD tático nos cantos, #start-overlay com #start-btn, #gameover-overlay com #restart-btn e #mobile-controls táteis.
3. Em src/game/audio.js cria síntese Web Audio procedural desbloqueada no primeiro clique/toque.`;

    const surfacePrompt = `MISSÃO FASE 1 DE 2 — CONSTRUIR A SUPERFÍCIE VISUAL, DESIGN SYSTEM E ATIVOS PROCEDURAIS DE BASE.
NÃO escrevas ainda o motor principal nem dados finais — concentra 100% da tua atenção nos ficheiros listados abaixo.

PEDIDO DO UTILIZADOR:
"${userPrompt}"
${groundingNotes ? `\nREFERÊNCIA REAL PESQUISADA:\n${groundingNotes}\n` : ''}
DOMÍNIO COMERCIAL CLASSIFICADO: ${bp.label}
- Título / Marca: ${plan.title}
- Identidade: ${plan.brandIdentity}
- Direção visual: ${plan.visualDirection}

TIPOGRAFIA GOOGLE FONTS OBRIGATÓRIA NO <head> DO index.html:
${bp.fontsLinkHtml}

PALETA E TOKENS (:root em styles/tokens.css ou styles/hud.css):
${bp.paletteTokensHint}
${plan.colorPalette ? `Ajuste de marca pedido: ${plan.colorPalette}` : ''}

ARQUITETURA VISUAL OBRIGATÓRIA:
${bp.surfaceContract}
${plan.runtime === 'web' ? `\n${formatFunctionalContractForPrompt(plan.functionalContract)}\n` : ''}${sketchSection}

FICHEIROS EXATOS A EMITIR AGORA:
${stageAFiles.map((f) => `- ${f}`).join('\n')}

${surfaceRequirementsBlock}`;

    let lastStageAEmitAt = 0;
    const stageA = await streamStudioMultiFileBuild(buildMultimodalContents(surfacePrompt, sketch), {
      fallbackRuntime: plan.runtime,
      fallbackTitle: plan.title,
      thinkingLevel: ThinkingLevel.MEDIUM,
      onChunkProgress: (bytes) => {
        const now = Date.now();
        if (now - lastStageAEmitAt > 450) {
          lastStageAEmitAt = now;
          const kb = (bytes / 1024).toFixed(1);
          params.onProgress?.({
            phase: 'building',
            detail: `Fase 1/2 — Interface & CSS (${kb} KB)...`,
            steps: plannedSteps,
            bytesGenerated: bytes,
          });
        }
      },
    });

    // Advance progress to Stage 2B
    const stage2Steps: StudioBuildStep[] = plannedSteps.map((s, idx) => ({
      ...s,
      status: idx < 2 ? 'done' : idx === 2 ? 'in_progress' : 'pending',
    }));

    params.onProgress?.({
      phase: 'building',
      detail: `Fase 2/2 — A programar dados reais, API local e interações de "${stageA.title || plan.title}"...`,
      steps: stage2Steps,
      bytesGenerated: 0,
    });

    const stageASurfaceContext = Object.entries(stageA.files)
      .map(([p, c]) => {
        if (p.endsWith('layout.css') && c.length > 5000) {
          const selectors = Array.from(c.matchAll(/([.#][a-zA-Z0-9_-]+)\s*[,{:]/g)).map((m) => m[1]);
          const uniqueSelectors = Array.from(new Set(selectors)).slice(0, 75).join(', ');
          return `=== RESUMO CSS FASE 1: ${p} (${c.length} bytes) ===\nClasses/IDs definidos: ${uniqueSelectors}\n\`\`\`css\n${c.slice(0, 2600)}\n\`\`\``;
        }
        return `=== FICHEIRO JÁ CRIADO NA FASE 1: ${p} ===\n\`\`\`\n${c.slice(0, 24000)}\n\`\`\``;
      })
      .join('\n\n');

    const stageBHeading =
      plan.runtime === 'game3d'
        ? 'MISSÃO FASE 2 DE 2 — PROGRAMAR MUNDO 3D, PERSONAGENS ARTICULADOS, IA E MOTOR JOGÁVEL THREE.JS SOBRE A SUPERFÍCIE DA FASE 1.'
        : plan.runtime === 'game2d'
          ? 'MISSÃO FASE 2 DE 2 — PROGRAMAR O MOTOR 2D, COLISÕES, IA E JOGABILIDADE SOBRE O HTML/CSS DA FASE 1.'
          : 'MISSÃO FASE 2 DE 2 — PROGRAMAR DADOS REALISTAS, API LOCAL PERSISTENTE E TODA A INTERATIVIDADE SOBRE O HTML/CSS DA FASE 1.';

    const stageBQualityRules =
      plan.runtime === 'game3d'
        ? `REGRAS DE QUALIDADE INVIOLÁVEIS (MOTOR 3D MODULAR PURO — ZERO LOBBY DE TIRO GENÉRICO):
1. NUNCA importes '../engine/gameHost.js' nem uses launchMorphAAAGame (exceto se o utilizador pedir explicitamente Battle Royale / Free Fire / jogo de tiros). Constrói diretamente o jogo exato pedido pelo utilizador usando os módulos puros de '../engine/*':
   - Renderer & Céu Atmosférico ('../engine/renderer.js'):
     const engine = createAAARenderer(canvas, 'ultra'); // 2 argumentos posicionais: (canvas, 'ultra'|'medium'|'low')
     createAtmosphericSkyDome(engine.scene, 'sunset_city'); // 'sunset_city' dá iluminação dourada cinematográfica; outros: 'urban_day', 'day_village', 'arena_night'
   - Personagem Humano Esquelético GLB ('../engine/animation.js') — OBRIGATÓRIO PARA PESSOAS/CORREDORES:
     const runner = await createAnimatedCharacter({ model: 'xbot', weaponId: 'none', tintColor: 0x38bdf8, renderer: engine.renderer });
     if (runner?.wrapper) engine.scene.add(runner.wrapper); // Verifica sempre runner?.wrapper antes de scene.add!
     // PROIBIDO construir humanos com THREE.BoxGeometry! Usa SEMPRE createAnimatedCharacter.
     // Se a rua/pista avança para -Z (câmara em z > 0 a olhar para -Z), orienta runner.wrapper.rotation.y = Math.PI!
     // Atualiza no loop: runner.setAnimState(isPlaying ? 'run' : 'idle', dt); (só aceita 'idle'|'walk'|'run'; anima salto/deslize mexendo em runner.wrapper.position.y e runner.wrapper.scale.y!).
   - Texturas PBR Procedurais ('../engine/textures.js'):
     createAsphaltRoadTexture(engine.renderer), createSidewalkTexture(engine.renderer), createFacadeTexture(engine.renderer, 'modern'), createTerrainTexture(engine.renderer, 'village'), createContactShadowTexture().
     // ATENÇÃO CRÍTICA: estas funções devolvem uma THREE.Texture (NÃO um Material)! Usa SEMPRE:
     // new THREE.MeshStandardMaterial({ map: createAsphaltRoadTexture(engine.renderer), roughness: 0.72 }) — NUNCA passes a textura diretamente como 2º argumento de new THREE.Mesh(geo, tex)!
   - Veículos 3D Detalhados ('../engine/vehicles.js'):
     const car = createVehicleMesh({ style: 'supercar' | 'police' | 'suv', color: 0xef4444 }); // devolve um THREE.Group direto (e também tem car.root); ótimo para carros estacionados ou obstáculos realistas na rua!
   - Partículas Zero-GC ('../engine/particles.js') & Áudio ('../engine/audio.js'):
     const vfx = new ParticleSystem(engine.scene, 400); // vfx.emitBurst(pos, { count: 14, color: 0xf59e0b }); vfx.update(dt);
     const sfx = new MorphAudioSynth(); // sfx.unlock(); sfx.playJump(); sfx.playPickup(); sfx.playHit(); sfx.playFootstep(true); sfx.setMuted(muted);
   - Input ('../engine/input.js'):
     const input = new InputManager(canvas); // Usa input.isHeld('KeyA'), input.justPressed('Space'), input.consumeBuffered('Space', 0.16), input.getMoveAxes(), input.endFrame() (chama input.endFrame() no fim de cada tick!). Também aceita window.addEventListener('keydown', ...).
2. AMBIENTE URBANO REALISTA & ZERO GEOMETRIA A FLUTUAR (em src/game/world.js):
   - SOLO BASE ESTACIONÁRIO + TROÇOS ATRÁS DA CÂMARA: cria SEMPRE um plano de solo urbano fixo (new THREE.PlaneGeometry(900, 900) com MeshStandardMaterial({ color: 0x1a202c, roughness: 0.95 }) centrado em (0, -0.06, 0), FORA da reciclagem!), E no loop dos troços de rua/passeio/edifícios (de largura 40m cada), começa OBRIGATORIAMENTE com o 1º troço em z = +20 ou índice i = -1..6 (cobrindo de z = +40 atrás da câmara até z = -260 à frente!), reciclando só quando z > 55! Assim a estrada e os passeios passam SEMPRE por baixo dos pés do corredor e da câmara sem NUNCA mostrar corte na parte inferior do ecrã!
   - ESTRADA + PASSEIOS + LANCIS: estrada central em asfalto (y = 0.01, createAsphaltRoadTexture), ladeada por passeios elevados em ambos os lados (height = 0.18, y = 0.07, createSidewalkTexture) com lancil contrastado e passadeiras.
   - DENSIDADE DE CIDADE REALISTA: em cada troço de 40m, coloca 2 a 3 edifícios contíguos por lado (espaçamento máximo de 2m entre fachadas, com base assente no solo em y = altura / 2, alturas variadas 18m–46m, textura createFacadeTexture(engine.renderer, 'modern') e parapeito no topo) para formar uma avenida urbana densa sem grandes espaços vazios.
   - MOBILIÁRIO URBANO & ILUMINAÇÃO: candeeiros de rua multi-peça com poste curvo e lanterna emissiva quente a cada 20m + árvores com tronco e copa orgânica + sombras de contacto (createContactShadowTexture) debaixo de obstáculos, carros e corredor!
   - OBSTÁCULOS VISÍVEIS LOGO A PARTIR DE z = -18 NO ARRANQUE: em constructor()/init() do mundo (ANTES do primeiro renderFrame!), pré-popula OBRIGATORIAMENTE 12 obstáculos reais já colocados ao longo da estrada em z = -18, -32, -46, -60, -74, -88, -104, -120, -136, -152, -168, -184 (nas faixas x = -3.2, 0, +3.2!) alternando barreiras amarelo/preto multi-peça, cones laranja em ConeGeometry, pórticos altos para deslizar e carros detalhados via createVehicleMesh (PROIBIDO começar com a estrada vazia ou usar cubos monolíticos lisos!).
   - SISTEMA INFINITO TREADMILL LIMPO: mantém o corredor perto de z = 0 e move os troços de rua, edifícios, obstáculos e colecionáveis em +Z (reciclando tudo o que passa de z > 55 para trás da fila em -Z) para que luzes, sombras e SkyDome permaneçam sempre nítidos!
3. LOOP SEGURO, CÂMARA ALINHADA À RUA & RENDER IMEDIATO ANTES DO START (em src/game/main.js):
   - NUNCA cries ficheiros em src/engine/* (usa os módulos nativos já existentes '../engine/*.js'). NUNCA escrevas JSX ou tags HTML (<...>) sem aspas fora de template literals/strings em ficheiros .js (JavaScript puro ES2022).
   - Faz await createRunner(...) dentro de async function init() ANTES de iniciar tick() para o personagem GLB já aparecer no primeiro fotograma atrás do #start-overlay!
   - Posiciona o runner em (0, 0, 0) a olhar para -Z (runner.wrapper.rotation.y = Math.PI) e mantém a câmara alinhada atrás dele a olhar pela rua abaixo (ex.: camera.position.set(0, 3.2, 6.8); camera.lookAt(0, 1.35, -18);) desde o primeiro fotograma — NUNCA apontes a câmara para o lado nem por baixo do chão!
   - Constrói logo todos os troços de rua (desde z = +20 até -240) e os 12 obstáculos iniciais no constructor/init do mundo ANTES do primeiro renderFrame, e chama OBRIGATORIAMENTE world.update(dt, worldSpeed, runnerState) dentro de tick() quando o jogo está ativo!
   - Implementa física real de salto (velocidade vertical vy + gravidade + chão y=0), deslize/agachar (slideTimer), detecção real de colisão AABB com obstáculos levando ao #gameover-overlay e botão #restart-btn funcional, além de som via MorphAudioSynth ('../engine/audio.js').
   - Executa engine.resize(window.innerWidth, window.innerHeight) e listener de resize.
   - No loop usa OBRIGATORIAMENTE (chamando input.endFrame() APENAS NO FIM do tick(), DEPOIS de update(dt) ler justPressed/consumeBuffered!):
     function tick(now) {
       const ts = typeof now === 'number' && Number.isFinite(now) ? now : performance.now();
       const dt = Math.min(0.05, Math.max(0.001, (ts - lastTime) / 1000));
       lastTime = ts;
       update(dt);
       input.endFrame();
       engine.renderFrame();
       if (engine.isSoftwareGl) engine.afterDraw(tick); else requestAnimationFrame(tick);
     }
     lastTime = performance.now();
     tick(lastTime);
   - Liga 100% dos IDs de index.html (#start-btn, #restart-btn, #mute-btn, #mobile-controls) e teclado (ArrowLeft/KeyA, ArrowRight/KeyD, ArrowUp/KeyW/Space saltar, ArrowDown/KeyS deslizar).`
        : plan.runtime === 'game2d'
          ? `REGRAS DE QUALIDADE INVIOLÁVEIS (JOGO 2D):
1. Liga 100% dos IDs (#gameCanvas, #start-btn, #restart-btn, #mobile-controls) e garante loop requestAnimationFrame a 60fps com delta-time clamped e partículas/áudio.`
          : `REGRAS DE QUALIDADE INVIOLÁVEIS (ARQUITETURA MULTI-PÁGINA + BACKEND LOCAL REAL + ZERO BOTÕES MORTOS):
1. Confirma cada id="..." e class="..." existente no index.html acima e liga 100% deles em ${stageBFiles.join(', ')} (zero botões sem handler, zero modais sem abrir/fechar, zero formulários sem submit).
2. ARQUITETURA MULTI-PÁGINA CONECTADA (PROIBIDO DESPEJAR TUDO NUMA ÚNICA PÁGINA MONOLÍTICA):
   - src/api/localServer.js: camada backend local limpa com validação de campos, erros estruturados ({ ok, data, error }), CRUD completo por entidade (list, get, create, update, remove, search/filter), dados iniciais ricos em Português, UMA constante STORAGE_KEY estável (nunca mudes em edições futuras!) e persistência síncrona em localStorage seguro (try/catch) com normalização defensiva (se já existirem registos guardados, NUNCA os sobrescrevas com os dados de exemplo iniciais; aplica valores por omissão seguros para campos opcionais novos).
   - src/pages/views.js: vistas/páginas dedicadas e ligadas ao mesmo layout/cabeçalho partilhado (ex.: Início/Visão Geral #/, Catálogo ou Entidade Principal #/produtos ou #/registos, Detalhe/Modal, Carrinho/Pedidos ou Relatórios/Métricas #/metricas, Definições/Conta #/definicoes) — com estados reais (normal, vazio, erro inline, sucesso) e ZERO caixas vazias.
   - src/router.js: roteador por hash limpo (hashchange + navegação por data-route / links #/...) que troca apenas o conteúdo principal sem recarregar a página, atualiza o link ativo no menu e faz scroll ao topo.
   - src/app.js: shell principal que inicializa o roteador, mantém cabeçalho/navegação/contadores sincronizados entre TODAS as páginas, faz delegação de eventos, toasts e refresh automático após cada mutação no localServer.js.
3. Mantém importações ES relativas corretas entre ${stageBFiles.join(', ')} (ex.: de src/pages/views.js importa '../api/localServer.js' e '../assets/media.js'; de src/app.js importa './router.js', './pages/views.js', './api/localServer.js').`;

    const logicPrompt = `${stageBHeading}
NÃO reescrevas index.html nem os ficheiros já prontos da Fase 1, e NÃO cries ficheiros soltos fora da lista abaixo!

PEDIDO DO UTILIZADOR:
"${userPrompt}"

ESPECIFICAÇÃO E CONTRATO DO DOMÍNIO (${bp.label}):
${bp.logicContract}
${plan.runtime === 'web' ? `\n${formatFunctionalContractForPrompt(plan.functionalContract)}\n` : ''}
- Dados planeados: ${plan.dataModel}
- Fluxos interativos:
${plan.interactiveFlows.map((f, i) => `  ${i + 1}. ${f}`).join('\n')}
${
  injectedAssetsModule
    ? `\nFOTOGRAFIAS REAIS INJETADAS EM "src/assets/media.js":
- Mapa EXATO de cada fotografia real (OBRIGATÓRIO corresponder o nome do produto à sua fotografia correta!!):
${generatedAssetKeys.map((k) => `  * STUDIO_ASSETS.${k} => ${generatedAssetLabels[k] || k}`).join('\n')}
- Importa { STUDIO_ASSETS, makeSvgFallback } from '${plan.runtime === 'web' ? './assets/media.js' : '../assets/media.js'}' (em src/data/catalog.js usa '../assets/media.js'; em src/app.js usa './assets/media.js').
- REGRA VISUAL CRÍTICA: Usa AS FOTOGRAFIAS REAIS de STUDIO_ASSETS em <img> (com width:100%;height:100%;object-fit:cover;display:block;) no Hero e em TODOS os cartões de produto! PROIBIDO trocar as fotos (ex.: NÃO coloques a foto de auscultadores num cartão de Portátil!). PROIBIDO desenhar ilustrações SVG cartoon/cinzentas.
- OBRIGATÓRIO estilizar filtros e controlos (PROIBIDO <input type="range"> azul cru ou <select> padrão do browser!).
- CONTRASTE NO CABEÇALHO: TODOS os botões, ícones e texto dentro de <header> ou <nav> escuro TÊM de usar color: #ffffff (ou #f8fafc) explícito para contraste elevado!`
    : ''
}

FICHEIROS DA FASE 1 COM OS SELETORES, EXPORTS E IDs EXATOS A LIGAR:
${stageASurfaceContext}

FICHEIROS EXATOS A EMITIR AGORA:
${stageBFiles.map((f) => `- ${f}`).join('\n')}

${stageBQualityRules}`;

    const cleanStageTitle = (t?: string) =>
      String(t || '')
        .replace(/\s*[\(\[]?\s*Fase\s*[12](?:\s*[:\/\-][^\)\]]*)?[\)\]]?/gi, '')
        .replace(/\s*[-–—]\s*(?:M[óo]dulo\s+de|L[óo]gica\s+e\s+Dados|Estrutura\s+(?:Base|de\s+Produ[çc][ãa]o)|Superf[íi]cie\s+Visual).*$/i, '')
        .replace(/\s+(?:Foundation|Estrutura\s+Base|Marketplace\s+Foundation)$/i, '')
        .trim();
    const fallbackCleanTitle = cleanStageTitle(stageA.title) || plan.title;
    let lastStageBEmitAt = 0;
    const stageB = await streamStudioMultiFileBuild(logicPrompt, {
      fallbackRuntime: plan.runtime,
      fallbackTitle: fallbackCleanTitle,
      thinkingLevel: ThinkingLevel.MEDIUM,
      onChunkProgress: (bytes) => {
        const now = Date.now();
        if (now - lastStageBEmitAt > 450) {
          lastStageBEmitAt = now;
          const kb = (bytes / 1024).toFixed(1);
          params.onProgress?.({
            phase: 'building',
            detail: `Fase 2/2 — Dados, API e Lógica (${kb} KB)...`,
            steps: stage2Steps,
            bytesGenerated: bytes,
          });
        }
      },
    });

    generatedTitle = cleanStageTitle(stageA.title) || cleanStageTitle(plan.title) || cleanStageTitle(stageB.title) || plan.title;
    generatedRuntime =
      params.preferredRuntime && params.preferredRuntime !== 'auto'
        ? params.preferredRuntime
        : plan.runtime;
    generatedExplanation = stageB.explanation || stageA.explanation || generatedExplanation;

    mergedFiles = {
      ...stageA.files,
      ...stageB.files,
    };
    if (plan.runtime === 'game3d') {
      for (const k of Object.keys(mergedFiles)) {
        if (/^(?:\.\/)?src\/engine\//i.test(k)) {
          delete mergedFiles[k];
        }
      }
    }
    if (plan.runtime === 'web') {
      params.onProgress?.({
        phase: 'building',
        detail: 'A procurar fotografias reais únicas para cada produto do catálogo...',
        steps: stage2Steps,
      });
      try {
        const hydrated = await hydrateStudioCatalogPhotos({
          files: mergedFiles,
          existingAssets: generatedAssetMap,
          maxProducts: 12,
        });
        if (hydrated.hydratedCount > 0) {
          mergedFiles = hydrated.files;
          generatedAssetMap = {
            ...generatedAssetMap,
            ...hydrated.addedAssets,
          };
          generatedAssetKeys = Object.keys(generatedAssetMap);
          injectedAssetsModule = buildStudioMediaModuleCode(generatedAssetMap);
        }
      } catch (hydrateErr: any) {
        console.warn('[StudioAgent] Per-product photo hydration skipped:', String(hydrateErr?.message || hydrateErr).slice(0, 140));
      }
    }
    if (injectedAssetsModule) {
      mergedFiles['src/assets/media.js'] = injectedAssetsModule;
    }
    touchedFiles = Object.keys(mergedFiles);
    // Keep reference to updated step progression for post-verify
    plannedSteps.splice(0, plannedSteps.length, ...stage2Steps);
  } else {
    // =========================================================================
    // PATH C: SERVER CLI RUNTIMES (Python, Node, TS, C, C++, Bash)
    // =========================================================================
    params.onProgress?.({
      phase: 'building',
      detail: `A programar "${plan.title}" em múltiplos ficheiros...`,
      steps: plannedSteps,
      bytesGenerated: 0,
    });

    const cliPrompt = `PEDIDO EXATO DO UTILIZADOR:
${userPrompt}

ESPECIFICAÇÃO ARQUITETURAL:
- Título: ${plan.title}
- Runtime: ${plan.runtime}
- Ficheiros planeados: ${plan.plannedFiles.join(', ')}
- Módulos: ${plan.engineeringModules.join(', ')}
Emite blocos <MORPH_FILE path="..."> completos, modulares e executáveis no terminal sem bloqueios de stdin.`;

    const generated = await streamStudioMultiFileBuild(cliPrompt, {
      fallbackRuntime: plan.runtime,
      fallbackTitle: plan.title,
      thinkingLevel: ThinkingLevel.MEDIUM,
    });
    generatedTitle = generated.title;
    generatedRuntime =
      params.preferredRuntime && params.preferredRuntime !== 'auto'
        ? params.preferredRuntime
        : generated.runtime;
    generatedExplanation = generated.explanation;
    generatedStdin = generated.stdin;
    mergedFiles = { ...generated.files };
    touchedFiles = Object.keys(mergedFiles);
  }

  let normalizedWorkspace = normalizeServerFileMap(
    mergedFiles,
    '',
    generatedRuntime,
    hasExisting ? existingWorkspace?.entryFile : undefined
  );

  let activeSteps: StudioBuildStep[] = plannedSteps;

  // STEP 2.5: Post-Build Contract & Quality Audit -> Surgical Patch ONLY on failing aspect
  if (!hasExisting && (generatedRuntime === 'web' || generatedRuntime === 'game2d' || generatedRuntime === 'game3d')) {
    const qa = evaluateMultiFileStudioQuality(
      normalizedWorkspace.files,
      normalizedWorkspace.entryFile,
      generatedRuntime,
      userPrompt,
      sketch
    );

    if (!qa.passes) {
      const reviewSteps: StudioBuildStep[] = activeSteps.map((s, idx) => ({
        ...s,
        status: idx < activeSteps.length - 1 ? 'done' : 'in_progress',
      }));
      activeSteps = reviewSteps;
      params.onProgress?.({
        phase: 'reviewing',
        detail: `A corrigir detalhes de contrato detetados (${qa.issues.length})...`,
        steps: reviewSteps,
      });

      const currentNonAssetBlock = Object.entries(normalizedWorkspace.files)
        .filter(([p]) => !p.includes('assets/media.'))
        .map(([p, c]) => `<MORPH_FILE path="${p}">\n${c}\n</MORPH_FILE>`)
        .join('\n\n')
        .slice(0, 110000);

      const patchPrompt = `ATUA COMO REVISOR CIRÚRGICO DE PRODUÇÃO.
O projeto multi-ficheiro de "${userPrompt}" teve os seguintes pontos específicos na auditoria automática:

${qa.issues.map((i, idx) => `${idx + 1}. ${i}`).join('\n')}

FICHEIROS ATUAIS (sem src/assets/media.js):
${currentNonAssetBlock}

INSTRUÇÃO OBRIGATÓRIA:
- Corrige APENAS os problemas listados acima emitindo em <MORPH_FILE path="..."> SOMENTE os ficheiros que precisaram de correção (ex.: src/app.js ou styles/layout.css).
- SE emitires um ficheiro para corrigir, devolve o seu conteúdo 100% COMPLETO e EXPANDIDO (PROIBIDO abreviar com "/* Reutilizando as regras originais existentes */" ou "// ... resto do código") para não apagar estilos nem funcionalidades já criadas!
- NÃO cries ficheiros duplicados/órfãos (como grid.js, modal.js ou cartService.js separados se não forem importados).`;

      try {
        const patched = await streamStudioMultiFileBuild(patchPrompt, {
          fallbackRuntime: generatedRuntime,
          fallbackTitle: generatedTitle,
          thinkingLevel: ThinkingLevel.MEDIUM,
        });
        const mergedPatch: StudioFileMap = {
          ...normalizedWorkspace.files,
        };
        for (const [patchPath, patchContent] of Object.entries(patched.files)) {
          if (generatedRuntime === 'game3d' && /^(?:\.\/)?src\/engine\//i.test(patchPath)) {
            continue;
          }
          const prevContent = normalizedWorkspace.files[patchPath] || '';
          const shrunkSignificantly =
            prevContent.length > 900 && patchContent.length < prevContent.length * 0.75;
          const looksAbbreviated =
            shrunkSignificantly ||
            (prevContent.length > 1500 &&
              patchContent.length < prevContent.length * 0.85 &&
              /reutilizando|existentes|resto\s+do\s+c[óo]digo|\.\.\./i.test(patchContent));
          if (!looksAbbreviated) {
            mergedPatch[patchPath] = patchContent;
          }
        }
        if (injectedAssetsModule) {
          mergedPatch['src/assets/media.js'] = injectedAssetsModule;
        }
        normalizedWorkspace = normalizeServerFileMap(
          mergedPatch,
          '',
          generatedRuntime,
          normalizedWorkspace.entryFile
        );
        touchedFiles = Array.from(new Set([...touchedFiles, ...Object.keys(patched.files)]));
      } catch (err: any) {
        console.warn('[StudioAgent] Contract patch skipped:', String(err?.message || err).slice(0, 160));
      }
    }
  }

  const verifySteps: StudioBuildStep[] = activeSteps.map((s, idx) => ({
    ...s,
    status: idx < activeSteps.length - 1 ? 'done' : 'in_progress',
  }));
  params.onProgress?.({
    phase: 'verifying',
    detail: 'A compilar módulos e validar preview...',
    steps: verifySteps,
  });

  const stdinToUse = params.stdin ?? generatedStdin ?? '';
  const autoRepairs: StudioRepairStep[] = [];
  let entryCode = normalizedWorkspace.files[normalizedWorkspace.entryFile] || '';
  let runResult = await runCodeInSandbox({
    runtime: generatedRuntime,
    code: entryCode,
    files: normalizedWorkspace.files,
    entryFile: normalizedWorkspace.entryFile,
    stdin: stdinToUse,
  });

  // STEP 3: Closed-loop surgical auto-healing if compile/sandbox failed (up to 2 bounded passes)
  for (let attempt = 1; attempt <= 2 && !runResult.ok; attempt++) {
    const errorMsg = (runResult.compileError || runResult.stderr || 'Falha de execução').slice(0, 3000);
    params.onProgress?.({
      phase: 'repairing',
      detail: attempt === 1 ? 'A reparar erro de compilação detetado...' : 'A validar segunda correção de compilação...',
      steps: verifySteps,
    });
    try {
      const filesForRepair = Object.entries(normalizedWorkspace.files)
        .filter(([p]) => !p.includes('assets/media.') && !(generatedRuntime === 'game3d' && /^(?:\.\/)?src\/engine\//i.test(p)))
        .map(([p, c]) => `<MORPH_FILE path="${p}">\n${c.slice(0, 35000)}\n</MORPH_FILE>`)
        .join('\n\n')
        .slice(0, 95000);

      const fixed = await streamStudioMultiFileBuild(
        `O projeto multi-ficheiro abaixo falhou ao compilar no runtime "${generatedRuntime}".\n\nERRO:\n${errorMsg}\n\nFICHEIROS:\n${filesForRepair}\n\nINSTRUÇÃO:\n- Corrige APENAS os ficheiros com erro emitindo <MORPH_FILE path="...">...</MORPH_FILE> completo e válido (JavaScript puro ES2022 sem JSX sem aspas, sem abreviar código existente).\n- Mantém tudo o resto intacto.`,
        {
          fallbackRuntime: generatedRuntime,
          fallbackTitle: generatedTitle,
          thinkingLevel: attempt === 1 ? ThinkingLevel.MEDIUM : ThinkingLevel.MEDIUM,
        }
      );

      const filteredRepair = filterAllowedRepairPatches({
        beforeFiles: normalizedWorkspace.files,
        patchFiles: fixed.files,
        runtime: generatedRuntime,
        allowBackendChange: detectErrorRequiresBackendChange(errorMsg),
      });
      if (filteredRepair.acceptedPaths.length === 0) {
        autoRepairs.push({
          attempt,
          errorSummary: errorMsg.slice(0, 300),
          fixed: false,
        });
        break;
      }

      const candidateWorkspace = normalizeServerFileMap(
        filteredRepair.files,
        entryCode,
        generatedRuntime,
        normalizedWorkspace.entryFile
      );
      const candidateEntry = candidateWorkspace.files[candidateWorkspace.entryFile] || entryCode;
      const nextRun = await runCodeInSandbox({
        runtime: generatedRuntime,
        code: candidateEntry,
        files: candidateWorkspace.files,
        entryFile: candidateWorkspace.entryFile,
        stdin: fixed.stdin ?? stdinToUse,
      });
      const backendCheck = auditBackendPersistenceAfterEdit(
        normalizedWorkspace.files,
        candidateWorkspace.files
      );
      const evalOutcome = evaluateRepairOutcome({
        beforeOk: runResult.ok,
        afterOk: nextRun.ok,
        beforeAuditErrors: (runResult.auditIssues || []).filter((i) => i.severity === 'error').length,
        afterAuditErrors: (nextRun.auditIssues || []).filter((i) => i.severity === 'error').length,
        backendAuditOk: backendCheck.ok,
        mode: 'compile',
      });

      autoRepairs.push({
        attempt,
        errorSummary: evalOutcome.accept
          ? errorMsg.slice(0, 300)
          : `${errorMsg.slice(0, 180)} — ${evalOutcome.reason}`,
        fixed: evalOutcome.accept && nextRun.ok,
      });

      if (evalOutcome.accept) {
        normalizedWorkspace = candidateWorkspace;
        entryCode = candidateEntry;
        runResult = nextRun;
        touchedFiles = Array.from(new Set([...touchedFiles, ...filteredRepair.acceptedPaths]));
      } else {
        break;
      }
    } catch {
      autoRepairs.push({
        attempt,
        errorSummary: errorMsg.slice(0, 300),
        fixed: false,
      });
    }
  }

  // STEP 4: Deep Mode real-browser Visual QA (Desktop 1440×900 + Mobile 390×844) & up to 2 polish passes
  let visualQaReport: StudioVisualQaReport | undefined;
  if (runResult.ok && generatedRuntime === 'web' && runResult.compiledHtml) {
    const visualSteps: StudioBuildStep[] = verifySteps.map((s, idx) => ({
      ...s,
      status: idx < verifySteps.length - 1 ? 'done' : 'in_progress',
    }));
    params.onProgress?.({
      phase: 'reviewing',
      detail: 'Modo Profundo — A abrir o projeto no navegador real (Desktop e Telemóvel)...',
      steps: visualSteps,
    });

    try {
      let currentQaExec = await runStudioVisualQa({
        html: runResult.compiledHtml,
        prompt: userPrompt,
        enableVisionCritique: true,
      });
      const firstScore = currentQaExec.report.score;
      visualQaReport = currentQaExec.report;

      const maxVisualPolishPasses = Date.now() - buildStartedAt > 75_000 ? 1 : 2;
      for (let polishPass = 1; polishPass <= maxVisualPolishPasses; polishPass++) {
        if (Date.now() - buildStartedAt > DEEP_QA_BUDGET_MS) break;
        if (!shouldRunVisualPolish(currentQaExec.report)) break;
        const passBeforeScore = currentQaExec.report.score;
        const hadCriticalBefore =
          currentQaExec.report.metrics.pageErrors.length > 0 ||
          currentQaExec.report.metrics.consoleErrors.length > 0 ||
          currentQaExec.report.metrics.brokenImages > 0 ||
          currentQaExec.report.metrics.mobileOverflow ||
          currentQaExec.report.metrics.desktopOverflow ||
          currentQaExec.report.metrics.isBlankPage ||
          currentQaExec.report.metrics.rawButtons > 0 ||
          currentQaExec.report.metrics.darkHeaderLowContrast > 0 ||
          currentQaExec.report.metrics.largeSvgPlaceholders > 0;

        params.onProgress?.({
          phase: 'repairing',
          detail: `Modo Profundo — Polimento visual ${polishPass}/2 (${passBeforeScore}/100)...`,
          steps: visualSteps,
        });

        try {
          const polishFilesBlock = Object.entries(normalizedWorkspace.files)
            .filter(([p]) => !p.includes('assets/media.') && p !== PROTECTED_FEATURES_FILE_PATH)
            .map(([p, c]) => `<MORPH_FILE path="${p}">\n${c.slice(0, 36000)}\n</MORPH_FILE>`)
            .join('\n\n')
            .slice(0, 100000);

          const polishPromptText = `ATUA COMO DIRETOR DE DESIGN E ENGENHEIRO FRONTEND SÉNIOR (POLIMENTO ${polishPass}/2).
Fizemos uma inspeção real num navegador headless (Desktop 1440×900 e Telemóvel 390×844) ao projeto criado para: "${userPrompt}".
As capturas reais estão anexadas (Imagem 1 = Desktop, Imagem 2 = Telemóvel).

RELATÓRIO DA INSPEÇÃO VISUAL:
${formatVisualDefectsForPrompt(currentQaExec.report)}

FICHEIROS ATUAIS (sem src/assets/media.js):
${polishFilesBlock}

INSTRUÇÃO CIRÚRGICA DE POLIMENTO:
- Corrige TODOS os defeitos detetados acima: botões cinzentos padrão do browser (usa background colorido/harmonioso, border-radius, padding e cursor:pointer), links azuis sublinhados crus, baixo contraste em cabeçalhos escuros (texto/botões brancos #f8fafc), imagens repetidas ou SVGs placeholder, overflow mobile, erros JS/consola, espaçamento e tipografia.
- Mantém as chaves de STUDIO_ASSETS já atribuídas em src/data/catalog.js para preservar fotos reais únicas.
- Emite em <MORPH_FILE path="..."> SOMENTE os ficheiros alterados, com conteúdo 100% COMPLETO e EXPANDIDO (PROIBIDO abreviar ou comentar "resto do código").`;

          const promptParts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];
          if (currentQaExec.desktopScreenshotBase64) {
            promptParts.push({
              inlineData: { mimeType: 'image/jpeg', data: currentQaExec.desktopScreenshotBase64 },
            });
          }
          if (currentQaExec.mobileScreenshotBase64) {
            promptParts.push({
              inlineData: { mimeType: 'image/jpeg', data: currentQaExec.mobileScreenshotBase64 },
            });
          }
          promptParts.push({ text: polishPromptText });

          const polished = await streamStudioMultiFileBuild(
            promptParts.length > 1 ? { parts: promptParts } : polishPromptText,
            {
              fallbackRuntime: generatedRuntime,
              fallbackTitle: generatedTitle,
              thinkingLevel: ThinkingLevel.MEDIUM,
            }
          );

          const filteredPolish = filterAllowedRepairPatches({
            beforeFiles: normalizedWorkspace.files,
            patchFiles: polished.files,
            runtime: generatedRuntime,
            allowBackendChange: false,
          });
          const candidateFiles: StudioFileMap = { ...filteredPolish.files };
          const changedCount = filteredPolish.acceptedPaths.length;

          if (injectedAssetsModule) {
            candidateFiles['src/assets/media.js'] = injectedAssetsModule;
          }

          if (changedCount === 0) break;

          const candidateWorkspace = normalizeServerFileMap(
            candidateFiles,
            entryCode,
            generatedRuntime,
            normalizedWorkspace.entryFile
          );
          const candidateEntry = candidateWorkspace.files[candidateWorkspace.entryFile] || entryCode;
          const candidateRun = await runCodeInSandbox({
            runtime: generatedRuntime,
            code: candidateEntry,
            files: candidateWorkspace.files,
            entryFile: candidateWorkspace.entryFile,
            stdin: stdinToUse,
          });

          if (!candidateRun.ok || !candidateRun.compiledHtml) break;

          const afterQa = await runStudioVisualQa({
            html: candidateRun.compiledHtml,
            prompt: userPrompt,
            enableVisionCritique: true,
          });
          const hasCriticalAfter =
            afterQa.report.metrics.pageErrors.length > 0 ||
            afterQa.report.metrics.consoleErrors.length > 0 ||
            afterQa.report.metrics.brokenImages > 0 ||
            afterQa.report.metrics.mobileOverflow ||
            afterQa.report.metrics.desktopOverflow ||
            afterQa.report.metrics.isBlankPage ||
            afterQa.report.metrics.rawButtons > 0 ||
            afterQa.report.metrics.darkHeaderLowContrast > 0 ||
            afterQa.report.metrics.largeSvgPlaceholders > 0;
          const backendCheck = auditBackendPersistenceAfterEdit(
            normalizedWorkspace.files,
            candidateWorkspace.files
          );
          const polishEval = evaluateRepairOutcome({
            beforeOk: runResult.ok,
            afterOk: candidateRun.ok,
            backendAuditOk: backendCheck.ok,
            beforeScore: passBeforeScore,
            afterScore: afterQa.report.score,
            beforeDefects: currentQaExec.report.defects.length,
            afterDefects: afterQa.report.defects.length,
            criticalFixed: hadCriticalBefore && !hasCriticalAfter,
            mode: 'visual_polish',
          });

          if (polishEval.accept) {
            normalizedWorkspace = candidateWorkspace;
            entryCode = candidateEntry;
            runResult = candidateRun;
            currentQaExec = afterQa;
            touchedFiles = Array.from(new Set([...touchedFiles, ...filteredPolish.acceptedPaths]));
            visualQaReport = {
              ...afterQa.report,
              initialScore: firstScore,
              polished: true,
            };
            autoRepairs.push({
              attempt: autoRepairs.length + 1,
              errorSummary: `Polimento visual ${polishPass}/2 (${passBeforeScore} → ${afterQa.report.score}/100)`,
              fixed: true,
            });
          } else {
            break;
          }
        } catch (polishErr: any) {
          console.warn(`[StudioVisualQA] Auto-polish pass ${polishPass} skipped:`, String(polishErr?.message || polishErr).slice(0, 160));
          break;
        }
      }
    } catch (qaErr: any) {
      console.warn('[StudioVisualQA] Inspection skipped:', String(qaErr?.message || qaErr).slice(0, 160));
    }
  }

  // STEP 4.5: Real-browser Functional E2E QA (clicks, search, forms, reload persistence) + bounded auto-repair
  let functionalQaReport: StudioFunctionalQaReport | undefined;
  if (runResult.ok && generatedRuntime === 'web' && runResult.compiledHtml) {
    const funcSteps: StudioBuildStep[] = verifySteps.map((s, idx) => ({
      ...s,
      status: idx < verifySteps.length - 1 ? 'done' : 'in_progress',
    }));
    params.onProgress?.({
      phase: 'verifying',
      detail: 'QA Funcional — A testar botões, pesquisa, formulários e persistência no navegador...',
      steps: funcSteps,
    });

    try {
      let currentFuncReport = await runStudioFunctionalQa({
        html: runResult.compiledHtml,
        prompt: userPrompt,
        contract: plan.functionalContract,
      });
      const firstFuncScore = currentFuncReport.score;
      functionalQaReport = currentFuncReport;

      const maxFuncRepairPasses = Date.now() - buildStartedAt > 95_000 ? 1 : 2;
      for (let fixPass = 1; fixPass <= maxFuncRepairPasses; fixPass++) {
        if (Date.now() - buildStartedAt > DEEP_QA_BUDGET_MS) break;
        if (!shouldRunFunctionalRepair(currentFuncReport)) break;
        const passBeforeScore = currentFuncReport.score;
        const hadCriticalBefore =
          currentFuncReport.metrics.deadButtons.length > 0 ||
          currentFuncReport.metrics.pageErrors.length > 0 ||
          (currentFuncReport.metrics.searchTested && !currentFuncReport.metrics.searchWorks) ||
          (currentFuncReport.metrics.formTested && !currentFuncReport.metrics.formWorks) ||
          (currentFuncReport.metrics.persistenceTested && !currentFuncReport.metrics.persistenceWorks);

        params.onProgress?.({
          phase: 'repairing',
          detail: `QA Funcional — Correção automática ${fixPass}/2 (${passBeforeScore}/100)...`,
          steps: funcSteps,
        });

        try {
          const repairFilesBlock = Object.entries(normalizedWorkspace.files)
            .filter(([p]) => !p.includes('assets/media.') && p !== PROTECTED_FEATURES_FILE_PATH)
            .map(([p, c]) => `<MORPH_FILE path="${p}">\n${c.slice(0, 36000)}\n</MORPH_FILE>`)
            .join('\n\n')
            .slice(0, 100000);

          const functionalRepairPrompt = `ATUA COMO ENGENHEIRO FULL-STACK SÉNIOR (CORREÇÃO FUNCIONAL E2E ${fixPass}/2).
Abrimos a aplicação real em Chromium headless e clicámos nos botões, pesquisámos, submetemos formulários e recarregámos a página.

${formatFunctionalContractForPrompt(plan.functionalContract)}

RESULTADO REAL DOS TESTES E2E:
${formatFunctionalDefectsForPrompt(currentFuncReport)}

FICHEIROS ATUAIS (sem src/assets/media.js):
${repairFilesBlock}

INSTRUÇÃO CIRÚRGICA:
- Corrige 100% dos defeitos funcionais acima:
  * Botões mortos → liga event listeners reais que abram modais/drawers, filtrem, adicionem ao carrinho/lista ou atualizem estado e DOM.
  * Pesquisa/Filtros quebrados → liga eventos 'input' e 'change' com re-render real e estado vazio claro.
  * Formulários quebrados → garante event.preventDefault(), validação real, gravação via src/api/localServer.js e re-render imediato.
  * Persistência falhada → grava cada alteração em localStorage dentro de src/api/localServer.js e lê ao arrancar.
  * Erros JS/consola → corrige exceções de runtime verificando seletores nulos e tipos.
- Preserva 100% do CSS, paleta, layout, fotos reais e chaves STUDIO_ASSETS.
- Emite em <MORPH_FILE path="..."> SOMENTE os ficheiros alterados, 100% COMPLETOS (PROIBIDO abreviar).`;

          const repaired = await streamStudioMultiFileBuild(functionalRepairPrompt, {
            fallbackRuntime: generatedRuntime,
            fallbackTitle: generatedTitle,
            thinkingLevel: ThinkingLevel.MEDIUM,
          });

          const funcAllowBackend =
            !currentFuncReport.metrics.persistenceWorks && currentFuncReport.metrics.persistenceTested;
          const filteredFuncRepair = filterAllowedRepairPatches({
            beforeFiles: normalizedWorkspace.files,
            patchFiles: repaired.files,
            runtime: generatedRuntime,
            allowBackendChange: funcAllowBackend,
          });
          const candidateFiles: StudioFileMap = { ...filteredFuncRepair.files };
          const changedCount = filteredFuncRepair.acceptedPaths.length;

          if (injectedAssetsModule) {
            candidateFiles['src/assets/media.js'] = injectedAssetsModule;
          }
          if (changedCount === 0) break;

          const candidateWorkspace = normalizeServerFileMap(
            candidateFiles,
            entryCode,
            generatedRuntime,
            normalizedWorkspace.entryFile
          );
          const candidateEntry = candidateWorkspace.files[candidateWorkspace.entryFile] || entryCode;
          const candidateRun = await runCodeInSandbox({
            runtime: generatedRuntime,
            code: candidateEntry,
            files: candidateWorkspace.files,
            entryFile: candidateWorkspace.entryFile,
            stdin: stdinToUse,
          });
          if (!candidateRun.ok || !candidateRun.compiledHtml) break;

          const afterFuncReport = await runStudioFunctionalQa({
            html: candidateRun.compiledHtml,
            prompt: userPrompt,
            contract: plan.functionalContract,
          });
          const hasCriticalAfter =
            afterFuncReport.metrics.deadButtons.length > 0 ||
            afterFuncReport.metrics.pageErrors.length > 0 ||
            (afterFuncReport.metrics.searchTested && !afterFuncReport.metrics.searchWorks) ||
            (afterFuncReport.metrics.formTested && !afterFuncReport.metrics.formWorks) ||
            (afterFuncReport.metrics.persistenceTested && !afterFuncReport.metrics.persistenceWorks);

          const backendCheck = auditBackendPersistenceAfterEdit(
            normalizedWorkspace.files,
            candidateWorkspace.files
          );
          const funcEval = evaluateRepairOutcome({
            beforeOk: runResult.ok,
            afterOk: candidateRun.ok,
            backendAuditOk: backendCheck.ok,
            beforeScore: passBeforeScore,
            afterScore: afterFuncReport.score,
            beforeDefects: currentFuncReport.defects.length,
            afterDefects: afterFuncReport.defects.length,
            criticalFixed: hadCriticalBefore && !hasCriticalAfter,
            mode: 'functional_repair',
          });

          if (funcEval.accept) {
            normalizedWorkspace = candidateWorkspace;
            entryCode = candidateEntry;
            runResult = candidateRun;
            currentFuncReport = afterFuncReport;
            touchedFiles = Array.from(new Set([...touchedFiles, ...filteredFuncRepair.acceptedPaths]));
            functionalQaReport = {
              ...afterFuncReport,
              initialScore: firstFuncScore,
              repaired: true,
            };
            autoRepairs.push({
              attempt: autoRepairs.length + 1,
              errorSummary: `Correção funcional ${fixPass}/2 (${passBeforeScore} → ${afterFuncReport.score}/100)`,
              fixed: true,
            });

            // Re-run Visual QA metrics quickly after code repair so visual badge stays truthful
            try {
              const postRepairVisual = await runStudioVisualQa({
                html: candidateRun.compiledHtml,
                prompt: userPrompt,
                enableVisionCritique: false,
              });
              visualQaReport = {
                ...postRepairVisual.report,
                initialScore: visualQaReport?.initialScore ?? visualQaReport?.score,
                polished: Boolean(visualQaReport?.polished),
              };
            } catch {
              // keep prior visual report if quick refresh fails
            }
          } else {
            break;
          }
        } catch (repairErr: any) {
          console.warn(
            `[StudioFunctionalQA] Auto-repair pass ${fixPass} skipped:`,
            String(repairErr?.message || repairErr).slice(0, 160)
          );
          break;
        }
      }
    } catch (fqaErr: any) {
      console.warn('[StudioFunctionalQA] Inspection skipped:', String(fqaErr?.message || fqaErr).slice(0, 160));
    }
  }

  const finalSteps: StudioBuildStep[] = verifySteps.map((s) => ({ ...s, status: 'done' }));

  // Ensure brand-new projects also carry auto-detected protected features baseline
  if (effectiveProtectedFeatures.length === 0 && (generatedRuntime === 'game3d' || generatedRuntime === 'game2d' || generatedRuntime === 'web')) {
    effectiveProtectedFeatures = detectProjectFeatures(normalizedWorkspace.files, generatedRuntime);
    if (effectiveProtectedFeatures.length > 0) {
      normalizedWorkspace.files[PROTECTED_FEATURES_FILE_PATH] = serializeProtectedFeaturesJson(
        effectiveProtectedFeatures
      );
    }
  }

  return {
    title: generatedTitle,
    runtime: generatedRuntime,
    code: normalizedWorkspace.files[normalizedWorkspace.entryFile] || '',
    entryFile: normalizedWorkspace.entryFile,
    files: normalizedWorkspace.files,
    touchedFiles,
    explanation: generatedExplanation,
    stdin: generatedStdin,
    autoRepairs,
    runResult,
    steps: finalSteps,
    protectedFeatures: effectiveProtectedFeatures,
    ...(missingProtectedFeatureLabels.length > 0
      ? { missingProtectedFeatures: missingProtectedFeatureLabels }
      : {}),
    ...(visualQaReport ? { visualQa: visualQaReport } : {}),
    ...(functionalQaReport ? { functionalQa: functionalQaReport } : {}),
    ...(generatedRuntime === 'web' ? { functionalContract: plan.functionalContract } : {}),
  };
}

export async function repairStudioProjectError(params: {
  runtime: StudioRuntime;
  code: string;
  files?: StudioFileMap;
  entryFile?: string;
  errorTrace: string;
  originalPrompt?: string;
  stdin?: string;
}): Promise<StudioAgentResponse> {
  const runtime = isValidStudioRuntime(params.runtime) ? params.runtime : 'web';
  const errorTrace = String(params.errorTrace || '').trim().slice(0, 4000);
  const workspace = normalizeServerFileMap(
    params.files,
    String(params.code || ''),
    runtime,
    params.entryFile
  );

  if (Object.keys(workspace.files).length === 0) {
    throw new StudioApiError(400, 'Código vazio para reparar.');
  }

  const beforeEntryCode = workspace.files[workspace.entryFile] || String(params.code || '');
  const beforeRun = await runCodeInSandbox({
    runtime,
    code: beforeEntryCode,
    files: workspace.files,
    entryFile: workspace.entryFile,
    stdin: params.stdin,
  });

  const allowBackendChange = detectErrorRequiresBackendChange(errorTrace);
  const backendContractBlock = buildBackendPersistenceContractBlock(workspace.files);

  const filesText = Object.entries(workspace.files)
    .filter(([p]) => {
      if (p.includes('assets/media.') || p === PROTECTED_FEATURES_FILE_PATH) return false;
      if (!allowBackendChange && /^(?:\.\/)?src\/(api|data)\//i.test(p)) return false;
      return true;
    })
    .map(([p, c]) => `<MORPH_FILE path="${p}">\n${c.slice(0, 40000)}\n</MORPH_FILE>`)
    .join('\n\n')
    .slice(0, 110000);

  const layerScopeRule = allowBackendChange
    ? '- O erro envolve dados/backend. Podes corrigir o ficheiro de backend com o erro, MAS NÃO renomeies chaves de localStorage, NÃO apagues exports e NÃO redesenhes CSS, cores ou layout do frontend.'
    : '- O erro é APENAS de frontend/runtime. PROIBIDO tocar ou reescrever ficheiros de backend/API/storage/dados (src/api/*, src/data/*, localServer.js).';

  const fixed = await streamStudioMultiFileBuild(
    `ATUA COMO ENGENHEIRO DE REPARAÇÃO CIRÚRGICA MÍNIMA (${runtime}).\n\nERRO ESPECÍFICO A CORRIGIR:\n${errorTrace || 'Erro desconhecido'}\n\nCONTEXTO DO PROJETO:\n${params.originalPrompt || 'Projeto Morph Studio'}\n\n${backendContractBlock}\n\nFICHEIROS ATUAIS:\n${filesText}\n\nREGRAS ESTRITAS (PROIBIDO VIOLAR):\n- Corrige APENAS a causa exata do erro listado acima.\n- ${layerScopeRule}\n- PROIBIDO redesenhar o app, mudar paleta, alterar textos, apagar funcionalidades ou abreviar ficheiros.\n- Emite em <MORPH_FILE path="..."> SOMENTE os ficheiros estritamente necessários, 100% completos.`,
    {
      fallbackRuntime: runtime,
      fallbackTitle: 'Projeto Reparado',
      thinkingLevel: ThinkingLevel.MEDIUM,
    }
  );

  const filtered = filterAllowedRepairPatches({
    beforeFiles: workspace.files,
    patchFiles: fixed.files,
    runtime,
    allowBackendChange,
  });

  if (filtered.acceptedPaths.length === 0) {
    return {
      title: 'Projeto Preservado',
      runtime,
      code: beforeEntryCode,
      entryFile: workspace.entryFile,
      files: workspace.files,
      touchedFiles: [],
      explanation: 'Mantive a versão atual porque a correção sugerida afetava ficheiros protegidos ou abreviava código.',
      stdin: params.stdin,
      autoRepairs: [{ attempt: 1, errorSummary: errorTrace.slice(0, 300), fixed: false }],
      runResult: beforeRun,
      rejected: true,
      improved: false,
      reason: 'Nenhuma alteração segura e completa foi sugerida.',
    };
  }

  const nextNormalized = normalizeServerFileMap(
    filtered.files,
    beforeEntryCode,
    runtime,
    workspace.entryFile
  );
  const nextEntryCode = nextNormalized.files[nextNormalized.entryFile] || beforeEntryCode;

  const afterRun = await runCodeInSandbox({
    runtime,
    code: nextEntryCode,
    files: nextNormalized.files,
    entryFile: nextNormalized.entryFile,
    stdin: params.stdin ?? fixed.stdin,
  });

  const backendAudit = auditBackendPersistenceAfterEdit(workspace.files, nextNormalized.files);
  const outcome = evaluateRepairOutcome({
    beforeOk: beforeRun.ok,
    afterOk: afterRun.ok,
    beforeAuditErrors: (beforeRun.auditIssues || []).filter((i) => i.severity === 'error').length,
    afterAuditErrors: (afterRun.auditIssues || []).filter((i) => i.severity === 'error').length,
    backendAuditOk: backendAudit.ok,
    mode: 'runtime_fix',
  });

  if (!outcome.accept) {
    return {
      title: 'Projeto Preservado',
      runtime,
      code: beforeEntryCode,
      entryFile: workspace.entryFile,
      files: workspace.files,
      touchedFiles: [],
      explanation: `Mantive a versão anterior sem alterações: ${outcome.reason}`,
      stdin: params.stdin,
      autoRepairs: [{ attempt: 1, errorSummary: `${errorTrace.slice(0, 180)} — ${outcome.reason}`, fixed: false }],
      runResult: beforeRun,
      rejected: true,
      improved: false,
      reason: outcome.reason,
    };
  }

  return {
    title: fixed.title || 'Projeto Reparado',
    runtime,
    code: nextEntryCode,
    entryFile: nextNormalized.entryFile,
    files: nextNormalized.files,
    touchedFiles: filtered.acceptedPaths,
    explanation: fixed.explanation || outcome.reason,
    stdin: params.stdin ?? fixed.stdin,
    autoRepairs: [
      {
        attempt: 1,
        errorSummary: errorTrace.slice(0, 300),
        fixed: afterRun.ok,
      },
    ],
    runResult: afterRun,
    rejected: false,
    improved: true,
    reason: outcome.reason,
  };
}

export async function runStudioPreviewAiQuery(params: {
  prompt: string;
  systemPrompt?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ text: string; modelUsed: string }> {
  const cleanPrompt = String(params.prompt || '').trim();
  if (!cleanPrompt) {
    throw new StudioApiError(400, 'Mensagem vazia para a IA da aplicação.');
  }

  const ai = getAiClient();
  const historyLines = Array.isArray(params.history)
    ? params.history
        .slice(-8)
        .map((m) => `${m.role === 'assistant' ? 'Assistente' : 'Utilizador'}: ${String(m.content || '').slice(0, 1200)}`)
        .join('\n')
    : '';
  const combinedPrompt = historyLines ? `Histórico recente:\n${historyLines}\n\nUtilizador: ${cleanPrompt}` : cleanPrompt;
  const sysInst =
    (params.systemPrompt && String(params.systemPrompt).trim().slice(0, 1800)) ||
    'És um assistente inteligente útil, claro e direto em Português.';

  const candidateModels: Array<'gemini-3.1-flash-lite' | 'gemini-4-hydrogen'> =
    Date.now() < hydrogenQuotaExhaustedUntil
      ? ['gemini-3.1-flash-lite']
      : ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];

  let lastErr: any = null;
  for (const model of candidateModels) {
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: combinedPrompt,
          config: {
            systemInstruction: sysInst,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: 1600,
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Timeout na resposta IA')), STUDIO_AI_TIMEOUT_MS)
        ),
      ]);
      const text = String(response?.text || '').trim();
      if (text) {
        return { text, modelUsed: model };
      }
    } catch (err: any) {
      lastErr = err;
      if (model === 'gemini-4-hydrogen' && isDailyQuotaError(err)) {
        hydrogenQuotaExhaustedUntil = Date.now() + 10 * 60 * 1000;
        continue;
      }
      if (isQuotaOrAuthError(err).type === 'auth') {
        throw buildFriendlyStudioError(err);
      }
    }
  }
  throw buildFriendlyStudioError(lastErr);
}



export function getStudioTemplates(): StudioTemplate[] {
  const engineSandboxHtml = `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Motor 3D Universal · Sandbox</title>
  <link rel="stylesheet" href="./styles/hud.css" />
</head>
<body>
  <div id="viewport"><canvas id="game-canvas"></canvas></div>

  <div id="hud">
    <div class="hud-panel">
      <div class="hud-title">MOTOR 3D UNIVERSAL</div>
      <div class="hud-meta" id="stats-line">ECS: 0 · Física: Ativa · IA A*: Ativa</div>
      <div class="hud-actions">
        <button type="button" class="hud-btn" id="btn-spawn-rb">+ Corpo Físico</button>
        <button type="button" class="hud-btn" id="btn-impulse">Impulso + Faíscas</button>
        <button type="button" class="hud-btn" id="btn-cam-mode">Câmara: Orbital</button>
        <button type="button" class="hud-btn" id="btn-audio-ping">Som 3D</button>
      </div>
    </div>
  </div>

  <div class="hint-bar">WASD mover agente · Clicar no ecrã lança raio físico (Raycast) · Espaço salto</div>
  <script type="module" src="./src/game/main.js"></script>
</body>
</html>`;

  const engineSandboxCss = `* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background: #070b14; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; touch-action: none; }
#viewport { position: fixed; inset: 0; width: 100vw; height: 100vh; }
#game-canvas { display: block; width: 100%; height: 100%; outline: none; }
#hud { position: fixed; top: 14px; left: 14px; z-index: 20; max-width: calc(100vw - 28px); }
.hud-panel { background: rgba(9, 13, 24, 0.82); border: 1px solid rgba(148, 163, 184, 0.24); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.hud-title { font-size: 13px; font-weight: 700; letter-spacing: 0.04em; color: #38bdf8; }
.hud-meta { font-size: 12px; color: #cbd5e1; font-variant-numeric: tabular-nums; }
.hud-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.hud-btn { border: 1px solid rgba(255,255,255,0.16); background: rgba(30,41,59,0.85); color: #f8fafc; border-radius: 8px; padding: 7px 11px; font-size: 12px; font-weight: 600; cursor: pointer; }
.hud-btn:hover { background: #2563eb; border-color: #60a5fa; }
.hint-bar { position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%); background: rgba(9,13,24,0.78); border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; padding: 7px 14px; font-size: 12px; color: #cbd5e1; pointer-events: none; white-space: nowrap; max-width: 94vw; overflow: hidden; text-overflow: ellipsis; }`;

  const engineSandboxMain = `import * as THREE from 'three';
import { createAAARenderer, createAtmosphericSkyDome } from '../engine/renderer.js';
import { World, PrefabRegistry, SaveSystem } from '../engine/ecs.js';
import { PhysicsWorld, Rigidbody, Collider } from '../engine/physics.js';
import { TerrainEngine } from '../engine/terrain.js';
import { NavGrid, BehaviorAgent } from '../engine/ai.js';
import { ParticleSystem } from '../engine/particles.js';
import { SpatialAudioEngine } from '../engine/audio.js';
import { InputManager, CameraRig } from '../engine/input.js';
import { createWaterShaderMaterial, createForceFieldShaderMaterial } from '../engine/shaders.js';
import { createTerrainTexture } from '../engine/textures.js';

const canvas = document.getElementById('game-canvas');
const engine = createAAARenderer(canvas, 'ultra');
createAtmosphericSkyDome(engine.scene, 'day_village');

const terrain = new TerrainEngine({ size: 140, segments: 64, amplitude: 4.5, flatRadius: 16 });
terrain.buildMesh(engine.scene, { texture: createTerrainTexture(engine.renderer, 'village') });

const world = new World();
const prefabs = new PrefabRegistry();
const saveSys = new SaveSystem('sandbox_3d');
const physics = new PhysicsWorld({
  gravity: -22,
  heightProvider: (x, z) => terrain.getGroundHeight(x, z),
  normalProvider: (x, z) => terrain.getGroundNormal(x, z),
});
const vfx = new ParticleSystem(engine.scene, 420);
const audio = new SpatialAudioEngine();
const input = new InputManager(canvas);
const camRig = new CameraRig(engine.camera, { mode: 'orbital', distance: 16, pitch: 0.42, yaw: 0.5 });

// Shaders GLSL: Água animada & Campo de Força
const waterMat = createWaterShaderMaterial();
const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(34, 34, 24, 24), waterMat);
waterPlane.rotation.x = -Math.PI / 2;
waterPlane.position.set(16, 0.25, -12);
engine.scene.add(waterPlane);

const shieldMat = createForceFieldShaderMaterial({ color: 0x38bdf8 });
const shieldDome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 18), shieldMat);
shieldDome.position.set(-8, terrain.getGroundHeight(-8, -6) + 2.1, -6);
engine.scene.add(shieldDome);

// Obstáculos estáticos para Physics + NavGrid A*
const wallGeo = new THREE.BoxGeometry(2.2, 2.4, 8);
const wallMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
const wallMesh = new THREE.Mesh(wallGeo, wallMat);
wallMesh.position.set(0, 1.2, -4);
wallMesh.castShadow = true;
wallMesh.receiveShadow = true;
engine.scene.add(wallMesh);
physics.addStaticMeshBounds(wallMesh, 'wall');

const navGrid = new NavGrid(70, 70, 2);
navGrid.bakeFromPhysics(physics, 0.8);

// Prefab ECS para cubos rígidos com física
prefabs.register('crate', (w, opts = {}) => {
  const id = w.createEntity('crate');
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.1, 1.1),
    new THREE.MeshStandardMaterial({ color: opts.color ?? 0xf59e0b, roughness: 0.35, metalness: 0.25 })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  engine.scene.add(mesh);
  const rb = physics.addBody(new Rigidbody({
    position: new THREE.Vector3(opts.x ?? 0, opts.y ?? 7, opts.z ?? 0),
    restitution: 0.45,
    mesh,
    collider: new Collider({ shape: 'box', halfExtents: new THREE.Vector3(0.55, 0.55, 0.55) }),
  }));
  w.addComponent(id, 'mesh', mesh);
  w.addComponent(id, 'rb', rb);
  return id;
});

for (let i = 0; i < 4; i++) {
  prefabs.spawn(world, 'crate', { x: -4 + i * 2.4, y: 5 + i * 1.5, z: 3 });
}

// Agente Controlado + Agente IA com Pathfinding A*
const playerMesh = new THREE.Mesh(
  new THREE.CapsuleGeometry(0.42, 0.9, 6, 12),
  new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.4 })
);
playerMesh.castShadow = true;
engine.scene.add(playerMesh);
const playerPos = new THREE.Vector3(-6, 0, 6);

const botMesh = new THREE.Mesh(
  new THREE.CapsuleGeometry(0.38, 0.8, 6, 12),
  new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4 })
);
botMesh.castShadow = true;
engine.scene.add(botMesh);
const aiAgent = new BehaviorAgent({ position: new THREE.Vector3(6, 0, -8), preferredRange: 4.5, speed: 4.2 });

// Botões da barra do Sandbox
document.getElementById('btn-spawn-rb')?.addEventListener('click', () => {
  audio.unlock();
  const colors = [0xf59e0b, 0x38bdf8, 0x10b981, 0xf43f5e];
  prefabs.spawn(world, 'crate', {
    x: (Math.random() - 0.5) * 10,
    y: 9,
    z: (Math.random() - 0.5) * 10,
    color: colors[world.entityCount % colors.length],
  });
  saveSys.saveSlot('last', { entities: world.entityCount });
});

document.getElementById('btn-impulse')?.addEventListener('click', () => {
  audio.unlock();
  for (const id of world.query('rb')) {
    const rb = world.getComponent(id, 'rb');
    rb.applyImpulse(new THREE.Vector3((Math.random() - 0.5) * 8, 9, (Math.random() - 0.5) * 8));
    vfx.emitSparks(rb.position, 8, 0xfacc15);
  }
});

const camModes = ['orbital', 'third_person', 'first_person'];
let camIdx = 0;
document.getElementById('btn-cam-mode')?.addEventListener('click', (e) => {
  camIdx = (camIdx + 1) % camModes.length;
  camRig.mode = camModes[camIdx];
  camRig.distance = camRig.mode === 'orbital' ? 16 : 6;
  e.currentTarget.textContent = 'Câmara: ' + camRig.mode;
});

document.getElementById('btn-audio-ping')?.addEventListener('click', () => {
  audio.unlock();
  audio.playSpatialPing(shieldDome.position, engine.camera, 680, 0.25);
  vfx.emitBurst(shieldDome.position, { count: 16, color: 0x38bdf8 });
});

// Raycast físico ao clicar no palco
const raycaster = new THREE.Raycaster();
canvas.addEventListener('pointerdown', (ev) => {
  audio.unlock();
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, engine.camera);
  const hit = physics.raycast(raycaster.ray.origin, raycaster.ray.direction, 90);
  if (hit) {
    vfx.emitBurst(hit.point, { count: 14, color: 0xf97316, speed: 6 });
    if (hit.body) {
      hit.body.applyImpulse(raycaster.ray.direction.clone().multiplyScalar(11).add(new THREE.Vector3(0, 5, 0)));
    }
    camRig.addTrauma(0.28);
  }
});

function handleResize() {
  engine.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', handleResize);
handleResize();

let last = performance.now();
const statsEl = document.getElementById('stats-line');

function tick(now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : performance.now();
  const dt = Math.max(0.001, Math.min((ts - last) / 1000, 0.05));
  last = ts;
  const t = ts / 1000;

  waterMat.uniforms.uTime.value = t;
  shieldMat.uniforms.uTime.value = t;

  const axes = input.getMoveAxes();
  playerPos.x += axes.x * 7.5 * dt;
  playerPos.z -= axes.y * 7.5 * dt;
  playerPos.y = terrain.getGroundHeight(playerPos.x, playerPos.z) + 0.9;
  playerMesh.position.copy(playerPos);

  const aiInfo = aiAgent.update(dt, {
    targetPos: playerPos,
    navGrid,
    physics,
    heightFn: (x, z) => terrain.getGroundHeight(x, z),
  });
  botMesh.position.set(aiAgent.position.x, aiAgent.position.y + 0.85, aiAgent.position.z);
  botMesh.rotation.y = aiAgent.yaw;

  physics.step(dt);
  vfx.update(dt);
  world.update(dt);
  audio.syncListener(engine.camera);
  if (camRig.mode === 'orbital') camRig.yaw += dt * 0.14;
  camRig.update(dt, playerPos, { physics });
  input.endFrame();

  if (statsEl) {
    statsEl.textContent = \`ECS: \${world.entityCount} entidades · Física: \${physics.bodies.length} corpos · IA: \${aiInfo.state}\`;
  }

  engine.renderFrame();
  if (engine.isSoftwareGl) engine.afterDraw(tick);
  else requestAnimationFrame(tick);
}

document.body.dataset.state = 'playing';
requestAnimationFrame(tick);
`;

  const glslLabHtml = `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Laboratório GLSL GPU · Shaders</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #070b14; color: #f8fafc; font-family: system-ui, sans-serif; }
    canvas { display: block; width: 100%; height: 100%; }
    .panel { position: fixed; top: 14px; left: 14px; background: rgba(9,13,24,0.84); border: 1px solid rgba(148,163,184,0.22); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; width: 250px; }
    .title { font-size: 13px; font-weight: 700; color: #38bdf8; }
    label { font-size: 11.5px; color: #cbd5e1; display: flex; flex-direction: column; gap: 4px; }
  </style>
</head>
<body>
  <canvas id="shader-canvas"></canvas>
  <div class="panel">
    <div class="title">Laboratório GLSL (.vert + .frag)</div>
    <label>Velocidade da Onda
      <input id="u-speed" type="range" min="0.2" max="4" step="0.1" value="1.5" />
    </label>
    <label>Amplitude Distorção
      <input id="u-amp" type="range" min="0.02" max="0.55" step="0.02" value="0.22" />
    </label>
  </div>
  <script type="module" src="./src/main.js"></script>
</body>
</html>`;

  const glslVert = `uniform float uTime;
uniform float uAmp;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vec3 pos = position;
  float wave = sin(pos.x * 3.0 + uTime) * cos(pos.y * 3.0 + uTime * 1.2);
  pos += normal * wave * uAmp;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;

  const glslFrag = `uniform float uTime;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  float rim = 1.0 - abs(vNormal.z);
  vec3 c1 = vec3(0.06, 0.52, 0.92);
  vec3 c2 = vec3(0.98, 0.55, 0.14);
  float band = 0.5 + 0.5 * sin(vUv.y * 12.0 - uTime * 2.0);
  vec3 col = mix(c1, c2, band * 0.55 + rim * 0.45);
  gl_FragColor = vec4(col, 1.0);
}`;

  const glslMain = `import * as THREE from 'three';
import { createAAARenderer } from './engine/renderer.js';
import { createWaterShaderMaterial, createFireLavaShaderMaterial } from './engine/shaders.js';
import customVert from './shaders/plasma.vert';
import customFrag from './shaders/plasma.frag';

const canvas = document.getElementById('shader-canvas');
const engine = createAAARenderer(canvas, 'ultra');
engine.scene.background = new THREE.Color(0x070b14);
engine.camera.position.set(0, 2.8, 7.2);
engine.camera.lookAt(0, 0.4, 0);

const customMat = new THREE.ShaderMaterial({
  vertexShader: customVert,
  fragmentShader: customFrag,
  uniforms: { uTime: { value: 0 }, uAmp: { value: 0.22 } },
});
const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 5), customMat);
sphere.position.set(0, 0.9, 0);
engine.scene.add(sphere);

const lavaMat = createFireLavaShaderMaterial();
const lavaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.95, 32, 24), lavaMat);
lavaOrb.position.set(-2.9, 0.6, -0.8);
engine.scene.add(lavaOrb);

const waterMat = createWaterShaderMaterial({ waveScale: 0.18 });
const water = new THREE.Mesh(new THREE.PlaneGeometry(14, 14, 24, 24), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.y = -1.1;
engine.scene.add(water);

let speed = 1.5;
document.getElementById('u-speed')?.addEventListener('input', (e) => { speed = Number(e.target.value) || 1.5; });
document.getElementById('u-amp')?.addEventListener('input', (e) => { customMat.uniforms.uAmp.value = Number(e.target.value) || 0.22; });

window.addEventListener('resize', () => engine.resize(window.innerWidth, window.innerHeight));
engine.resize(window.innerWidth, window.innerHeight);

let last = performance.now();
function tick(now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : performance.now();
  const dt = Math.max(0.001, Math.min((ts - last) / 1000, 0.05));
  last = ts;
  const t = (ts / 1000) * speed;
  customMat.uniforms.uTime.value = t;
  lavaMat.uniforms.uTime.value = t;
  waterMat.uniforms.uTime.value = t;
  sphere.rotation.y += dt * 0.45;
  engine.renderFrame();
  if (engine.isSoftwareGl) engine.afterDraw(tick);
  else requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
`;

  const vehicleHtml = `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Terreno & Física de Veículos 3D</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #070b14; color: #f8fafc; font-family: system-ui, sans-serif; }
    canvas { display: block; width: 100%; height: 100%; }
    .hud { position: fixed; top: 14px; left: 14px; background: rgba(9,13,24,0.82); border: 1px solid rgba(255,255,255,0.16); border-radius: 12px; padding: 10px 14px; font-size: 13px; font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <canvas id="veh-canvas"></canvas>
  <div class="hud">Velocidade: <strong id="spd">0</strong> km/h · WASD conduzir · Espaço travão de mão</div>
  <script type="module" src="./src/main.js"></script>
</body>
</html>`;

  const vehicleMain = `import * as THREE from 'three';
import { createAAARenderer, createAtmosphericSkyDome } from './engine/renderer.js';
import { TerrainEngine } from './engine/terrain.js';
import { VehiclePhysics } from './engine/physics.js';
import { createVehicleMesh } from './engine/vehicles.js';
import { ParticleSystem } from './engine/particles.js';
import { InputManager, CameraRig } from './engine/input.js';
import { createTerrainTexture } from './engine/textures.js';

const canvas = document.getElementById('veh-canvas');
const engine = createAAARenderer(canvas, 'ultra');
createAtmosphericSkyDome(engine.scene, 'gta_sunset');

const terrain = new TerrainEngine({ size: 220, segments: 80, amplitude: 5.5, flatRadius: 18 });
terrain.buildMesh(engine.scene, { texture: createTerrainTexture(engine.renderer, 'desert') });

const car = createVehicleMesh({ style: 'sport', color: 0x38bdf8 });
engine.scene.add(car.root);

const physics = new VehiclePhysics({ maxSpeed: 36, accel: 26 });
const input = new InputManager(canvas);
const camRig = new CameraRig(engine.camera, { mode: 'chase', distance: 6.5 });
const vfx = new ParticleSystem(engine.scene, 300);

window.addEventListener('resize', () => engine.resize(window.innerWidth, window.innerHeight));
engine.resize(window.innerWidth, window.innerHeight);

const spdEl = document.getElementById('spd');
let last = performance.now();
function tick(now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : performance.now();
  const dt = Math.max(0.001, Math.min((ts - last) / 1000, 0.05));
  last = ts;
  const axes = input.getMoveAxes();
  physics.update(
    dt,
    { throttle: axes.y, steer: -axes.x, handbrake: input.isHeld('Space') },
    (x, z) => terrain.getGroundHeight(x, z),
    (x, z) => terrain.getGroundNormal(x, z)
  );
  car.root.position.copy(physics.position);
  car.root.rotation.order = 'YXZ';
  car.root.rotation.y = physics.yaw;
  car.root.rotation.x = physics.pitch;
  car.root.rotation.z = physics.roll;

  if (Math.abs(physics.speed) > 8) vfx.emitDust(physics.position);
  vfx.update(dt);

  camRig.yaw = physics.yaw;
  camRig.update(dt, physics.position, { speedRatio: Math.abs(physics.speed) / physics.maxSpeed });
  input.endFrame();

  if (spdEl) spdEl.textContent = String(Math.round(Math.abs(physics.speed) * 3.6));

  engine.renderFrame();
  if (engine.isSoftwareGl) engine.afterDraw(tick);
  else requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
`;

  const templates: StudioTemplate[] = [
    {
      id: 'tpl_engine3d_sandbox',
      title: 'Motor 3D Universal: Física, ECS, IA A* & Shaders',
      runtime: 'game3d',
      description: 'Sandbox modular completo com Física 3D + Raycast, ECS + Prefabs, Shaders GLSL de Água/Campo de Força, Terreno Heightmap, IA A*, Partículas Zero-GC e Áudio 3D.',
      entryFile: 'index.html',
      files: {
        'index.html': engineSandboxHtml,
        'styles/hud.css': engineSandboxCss,
        'src/game/main.js': engineSandboxMain,
      },
      code: engineSandboxHtml,
    },
    {
      id: 'tpl_engine3d_glsl',
      title: 'Laboratório GLSL: Shaders GPU (.vert/.frag)',
      runtime: 'game3d',
      description: 'Edita e compila Shaders Vertex/Fragment reais (.vert / .frag) na GPU com controlo de uniformes e pós-processamento WebGL.',
      entryFile: 'index.html',
      files: {
        'index.html': glslLabHtml,
        'src/shaders/plasma.vert': glslVert,
        'src/shaders/plasma.frag': glslFrag,
        'src/main.js': glslMain,
      },
      code: glslLabHtml,
    },
    {
      id: 'tpl_engine3d_vehicle',
      title: 'Física de Veículos, Terreno & Câmara Chase',
      runtime: 'game3d',
      description: 'Simulação modular de veículo sobre terreno Heightmap com inclinação de normais, suspensão, travão de mão e câmara chase.',
      entryFile: 'index.html',
      files: {
        'index.html': vehicleHtml,
        'src/main.js': vehicleMain,
      },
      code: vehicleHtml,
    },
    {
      id: 'tpl_game2d_arcade',
      title: 'Motor 2D: Canvas 60fps, Física & Partículas',
      runtime: 'game2d',
      description: 'Base modular 2D a 60fps em HTML5 Canvas com física delta-time, partículas, colisões circulares e suporte a toque/teclado.',
      code: `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Motor 2D Canvas 60fps</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #0a101d; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; }
    canvas { display: block; width: 100%; height: 100%; }
    .hud { position: fixed; top: 12px; left: 16px; right: 16px; display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; pointer-events: none; }
    .overlay { position: fixed; inset: 0; background: rgba(10, 16, 29, 0.82); display: flex; align-items: center; justify-content: center; }
    .panel { background: #131c2e; border: 1px solid rgba(148, 163, 184, 0.25); border-radius: 16px; padding: 24px 28px; text-align: center; max-width: 340px; }
    button { margin-top: 14px; background: #2563eb; color: #fff; border: none; border-radius: 10px; padding: 10px 20px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <div class="hud">
    <span>Pontos: <strong id="pts">0</strong></span>
    <span>Onda: <strong id="wave">1</strong></span>
    <span>Integridade: <strong id="lives">3</strong></span>
  </div>
  <div class="overlay" id="menu">
    <div class="panel">
      <h2 id="title">Motor 2D Canvas 60fps</h2>
      <p id="desc" style="margin-top:8px;color:#94a3b8;font-size:13.5px;">Move com o rato/toque ou A/D. Testa colisões, ondas e partículas.</p>
      <button id="playBtn">Iniciar</button>
    </div>
  </div>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0;
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();

    let state = 'MENU', score = 0, lives = 3, wave = 1;
    let player = { x: W / 2, y: H - 64, r: 16 };
    let bullets = [], enemies = [], particles = [];
    let fireTimer = 0, spawnTimer = 0;
    const keys = { l: false, r: false };

    window.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = true;
      if (e.key === 'ArrowRight' || e.key === 'd') keys.r = true;
    });
    window.addEventListener('keyup', e => {
      if (e.key === 'ArrowLeft' || e.key === 'a') keys.l = false;
      if (e.key === 'ArrowRight' || e.key === 'd') keys.r = false;
    });
    canvas.addEventListener('pointermove', e => {
      if (state === 'PLAY') player.x = Math.max(24, Math.min(W - 24, e.clientX));
    });

    function start() {
      score = 0; lives = 3; wave = 1;
      bullets = []; enemies = []; particles = [];
      player.x = W / 2; player.y = H - 64;
      document.getElementById('pts').textContent = '0';
      document.getElementById('lives').textContent = '3';
      document.getElementById('wave').textContent = '1';
      document.getElementById('menu').style.display = 'none';
      state = 'PLAY';
    }
    document.getElementById('playBtn').addEventListener('click', start);

    let last = performance.now();
    function loop(now) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.fillStyle = '#0a101d';
      ctx.fillRect(0, 0, W, H);

      if (state === 'PLAY') {
        if (keys.l) player.x -= 360 * dt;
        if (keys.r) player.x += 360 * dt;
        player.x = Math.max(24, Math.min(W - 24, player.x));

        fireTimer += dt;
        if (fireTimer >= 0.18) {
          fireTimer = 0;
          bullets.push({ x: player.x, y: player.y - 16, vy: -520 });
        }

        spawnTimer += dt;
        const rate = Math.max(0.28, 1.0 - wave * 0.08);
        if (spawnTimer >= rate) {
          spawnTimer = 0;
          enemies.push({ x: 28 + Math.random() * (W - 56), y: -20, vy: 110 + wave * 24, r: 16 });
        }

        bullets = bullets.filter(b => { b.y += b.vy * dt; return b.y > -20; });
        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          e.y += e.vy * dt;
          if (e.y > H + 20) {
            enemies.splice(i, 1);
            lives--;
            document.getElementById('lives').textContent = String(lives);
            if (lives <= 0) {
              state = 'OVER';
              document.getElementById('title').textContent = 'Fim da Simulação';
              document.getElementById('desc').textContent = 'Pontuação final: ' + score;
              document.getElementById('playBtn').textContent = 'Reiniciar';
              document.getElementById('menu').style.display = 'flex';
            }
            continue;
          }
          for (let j = bullets.length - 1; j >= 0; j--) {
            const b = bullets[j];
            if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 6) {
              bullets.splice(j, 1);
              enemies.splice(i, 1);
              score += 10;
              wave = 1 + Math.floor(score / 120);
              document.getElementById('pts').textContent = String(score);
              document.getElementById('wave').textContent = String(wave);
              for (let k = 0; k < 8; k++) {
                particles.push({ x: e.x, y: e.y, vx: (Math.random()-0.5)*220, vy: (Math.random()-0.5)*220, life: 0.4 });
              }
              break;
            }
          }
        }
      }

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y - 18);
      ctx.lineTo(player.x - 16, player.y + 14);
      ctx.lineTo(player.x + 16, player.y + 14);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#93c5fd';
      for (const b of bullets) ctx.fillRect(b.x - 2, b.y - 8, 4, 14);

      ctx.fillStyle = '#f97316';
      for (const e of enemies) {
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
      }

      ctx.fillStyle = '#fbbf24';
      particles = particles.filter(p => {
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.fillRect(p.x, p.y, 3, 3);
        return p.life > 0;
      });

      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  </script>
</body>
</html>`,
    },
    {
      id: 'tpl_ts_ecs',
      title: 'TypeScript: Arquitetura ECS & Pathfinding A*',
      runtime: 'typescript',
      description: 'Execução real em TypeScript (tsx) demonstrando entidades, componentes e cálculo de rota A* com obstáculos.',
      code: `interface Vec2 { x: number; y: number; }
interface Transform { x: number; y: number; vx: number; vy: number; }

class EcsWorld {
  private nextId = 1;
  private transforms = new Map<number, Transform>();

  spawn(t: Transform): number {
    const id = this.nextId++;
    this.transforms.set(id, t);
    return id;
  }

  step(dt: number) {
    for (const [id, t] of this.transforms) {
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      console.log(\`Entity #\${id} -> (\${t.x.toFixed(2)}, \${t.y.toFixed(2)})\`);
    }
  }
}

const world = new EcsWorld();
world.spawn({ x: 0, y: 0, vx: 4.5, vy: 1.2 });
world.spawn({ x: 10, y: -3, vx: -2.0, vy: 3.0 });
console.log('=== Step ECS (dt = 0.5s) ===');
world.step(0.5);
`,
    },
    {
      id: 'tpl_python_real',
      title: 'Python 3: Ferramenta & Análise Real',
      runtime: 'python',
      description: 'Execução real em Python 3.11 no servidor com cálculo estatístico e gráfico ASCII no terminal.',
      code: `import math
import statistics

dados = [18, 24, 31, 29, 42, 47, 53, 61, 58, 72]
media = statistics.mean(dados)
mediana = statistics.median(dados)
desvio = statistics.stdev(dados)

print("=== Relatorio Python 3 Real ===")
print(f"Amostras: {len(dados)} | Media: {media:.2f} | Mediana: {mediana:.2f} | Desvio: {desvio:.2f}")
print("\\nDistribuicao:")
for i, v in enumerate(dados, 1):
    barra = "#" * int(round(v / 3))
    print(f"Dia {i:02d} | {v:3d} | {barra}")
`,
    },
    {
      id: 'tpl_cpp_real',
      title: 'C++17: Simulação Física Balística',
      runtime: 'cpp',
      description: 'Compilado em tempo real com g++ (-std=c++17 -O2) simulando trajetória balística com resistência do ar.',
      code: `#include <iostream>
#include <iomanip>
#include <cmath>

int main() {
    double x = 0.0, y = 0.0;
    double v = 45.0, angulo = 42.0 * M_PI / 180.0;
    double vx = v * std::cos(angulo), vy = v * std::sin(angulo);
    const double g = 9.81, k = 0.015, dt = 0.05;
    double maxY = 0.0, t = 0.0;

    std::cout << "=== Simulacao C++17 Compilada ===" << std::endl;
    while (y >= 0.0) {
        double speed = std::hypot(vx, vy);
        vx -= k * speed * vx * dt;
        vy -= (g + k * speed * vy) * dt;
        x += vx * dt;
        y += vy * dt;
        t += dt;
        if (y > maxY) maxY = y;
    }
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "Tempo de voo: " << t << " s" << std::endl;
    std::cout << "Altura maxima: " << maxY << " m" << std::endl;
    std::cout << "Alcance total: " << x << " m" << std::endl;
    return 0;
}
`,
    },
    {
      id: 'tpl_web_synth',
      title: 'App Web: Conversor & Gráfico SVG',
      runtime: 'web',
      description: 'Aplicação Web interativa com cálculo em tempo real e visualização gráfica em SVG.',
      code: `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Simulador de Juros Compostos</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
    .wrap { max-width: 720px; margin: 0 auto; display: grid; gap: 18px; }
    .panel { background: #1e293b; border: 1px solid rgba(148,163,184,0.2); border-radius: 14px; padding: 18px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
    label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 6px; }
    input { width: 100%; padding: 9px 10px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 14px; }
    .total { font-size: 26px; font-weight: 700; color: #60a5fa; font-variant-numeric: tabular-nums; }
    svg { width: 100%; height: 180px; margin-top: 12px; background: #0f172a; border-radius: 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="panel grid">
      <div><label>Valor Inicial (€)</label><input id="p" type="number" value="1000" min="0" /></div>
      <div><label>Reforço Mensal (€)</label><input id="m" type="number" value="150" min="0" /></div>
      <div><label>Taxa Anual (%)</label><input id="r" type="number" value="8" step="0.5" min="0" /></div>
      <div><label>Anos</label><input id="y" type="number" value="10" min="1" max="40" /></div>
    </div>
    <div class="panel">
      <div style="font-size:13px;color:#94a3b8;">Montante Projetado</div>
      <div class="total" id="out">€0</div>
      <svg id="chart" viewBox="0 0 600 180"></svg>
    </div>
  </div>
  <script>
    const ids = ['p', 'm', 'r', 'y'];
    function calc() {
      const p = Number(document.getElementById('p').value) || 0;
      const m = Number(document.getElementById('m').value) || 0;
      const r = (Number(document.getElementById('r').value) || 0) / 100 / 12;
      const years = Math.max(1, Math.min(40, Number(document.getElementById('y').value) || 1));
      const pts = [p];
      let cur = p;
      for (let yr = 1; yr <= years; yr++) {
        for (let mo = 0; mo < 12; mo++) cur = cur * (1 + r) + m;
        pts.push(cur);
      }
      document.getElementById('out').textContent = '€' + Math.round(cur).toLocaleString('pt-PT');
      const maxVal = Math.max(...pts, 1);
      const d = pts.map((val, idx) => {
        const x = 20 + (idx / years) * 560;
        const y = 160 - (val / maxVal) * 135;
        return (idx === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1);
      }).join(' ');
      document.getElementById('chart').innerHTML = '<path d="' + d + '" fill="none" stroke="#60a5fa" stroke-width="3" stroke-linecap="round"/>';
    }
    ids.forEach(id => document.getElementById(id).addEventListener('input', calc));
    calc();
  </script>
</body>
</html>`,
    },
  ];
  return templates.filter((t) => t.runtime !== 'game2d' && t.runtime !== 'game3d');
}
