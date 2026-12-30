import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import { GoogleGenAI } from '@google/genai';

export interface StudioVisualDefect {
  severity: 'high' | 'medium' | 'low';
  source: 'runtime' | 'layout' | 'media' | 'design';
  area: string;
  description: string;
  fix: string;
}

export interface StudioVisualQaMetrics {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  brokenImages: number;
  totalImages: number;
  desktopOverflow: boolean;
  desktopOverflowPx: number;
  mobileOverflow: boolean;
  mobileOverflowPx: number;
  isBlankPage: boolean;
  bodyTextLength: number;
  unstyledLinks: number;
  tinyFonts: number;
  missingH1: boolean;
  clippedElements: number;
  buttonCount: number;
  sectionCount: number;
  hasCustomStyling: boolean;
  largeSvgPlaceholders: number;
  rawRangeInputs: number;
  rawButtons: number;
  darkHeaderLowContrast: number;
  duplicateImages: number;
}

export interface StudioVisualQaReport {
  score: number;
  initialScore?: number;
  passes: boolean;
  desktopChecked: boolean;
  mobileChecked: boolean;
  polished: boolean;
  critiqueUsed: boolean;
  summary: string;
  metrics: StudioVisualQaMetrics;
  defects: StudioVisualDefect[];
  checkedAt: number;
}

export interface StudioVisualQaExecutionResult {
  report: StudioVisualQaReport;
  desktopScreenshotBase64?: string;
  mobileScreenshotBase64?: string;
}

const DEFAULT_QA_TIMEOUT_MS = 18_000;
const VISION_CRITIQUE_TIMEOUT_MS = 18_000;
const MAX_STORED_ERRORS = 6;
const MAX_DEFECTS = 10;

let sharedQaBrowserPromise: Promise<Browser> | null = null;
let qaBrowserUnavailableReason: string | null = null;

function resolveChromiumExecutable(): string | undefined {
  try {
    const defaultExec = chromium.executablePath();
    if (defaultExec && fs.existsSync(defaultExec)) {
      return defaultExec;
    }
  } catch {
    // ignore and try known paths
  }

  const directCandidates = [
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const candidate of directCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  for (const baseDir of ['/ms-playwright', path.join(process.env.HOME || '/root', '.cache/ms-playwright')]) {
    try {
      if (!fs.existsSync(baseDir)) continue;
      for (const entry of fs.readdirSync(baseDir)) {
        if (!entry.startsWith('chromium')) continue;
        const shellBin = path.join(baseDir, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (fs.existsSync(shellBin)) return shellBin;
        const chromeBin = path.join(baseDir, entry, 'chrome-linux', 'chrome');
        if (fs.existsSync(chromeBin)) return chromeBin;
      }
    } catch {
      // ignore
    }
  }

  return undefined;
}

export async function getSharedQaBrowser(): Promise<Browser> {
  if (qaBrowserUnavailableReason) {
    throw new Error(qaBrowserUnavailableReason);
  }
  if (!sharedQaBrowserPromise) {
    const executablePath = resolveChromiumExecutable();
    sharedQaBrowserPromise = chromium
      .launch({
        ...(executablePath ? { executablePath } : {}),
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
        ],
      })
      .then((browser) => {
        browser.on('disconnected', () => {
          sharedQaBrowserPromise = null;
        });
        return browser;
      })
      .catch((err: unknown) => {
        sharedQaBrowserPromise = null;
        const msg = err instanceof Error ? err.message : String(err);
        qaBrowserUnavailableReason = msg || 'Chromium unavailable for Visual QA';
        throw err;
      });
  }
  return sharedQaBrowserPromise;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function createEmptyMetrics(): StudioVisualQaMetrics {
  return {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    brokenImages: 0,
    totalImages: 0,
    desktopOverflow: false,
    desktopOverflowPx: 0,
    mobileOverflow: false,
    mobileOverflowPx: 0,
    isBlankPage: false,
    bodyTextLength: 0,
    unstyledLinks: 0,
    tinyFonts: 0,
    missingH1: false,
    clippedElements: 0,
    buttonCount: 0,
    sectionCount: 0,
    hasCustomStyling: true,
    largeSvgPlaceholders: 0,
    rawRangeInputs: 0,
    rawButtons: 0,
    darkHeaderLowContrast: 0,
    duplicateImages: 0,
  };
}

export function isBlockedLocalUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:') || lower.startsWith('about:')) {
    return false;
  }
  if (lower.startsWith('file:') || lower.startsWith('ftp:') || lower.startsWith('chrome:')) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return true;
    }
    if (/^127\./.test(host) || /^10\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host)) {
      return true;
    }
    const match172 = host.match(/^172\.(\d+)\./);
    if (match172) {
      const octet = Number(match172[1]);
      if (octet >= 16 && octet <= 31) return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function computeVisualQaMetricsScore(metrics: StudioVisualQaMetrics): number {
  let score = 100;

  if (metrics.isBlankPage) {
    return 10;
  }
  if (metrics.bodyTextLength < 20) {
    score -= 22;
  }

  if (metrics.pageErrors.length > 0) {
    score -= Math.min(32, metrics.pageErrors.length * 16);
  }
  if (metrics.consoleErrors.length > 0) {
    score -= Math.min(20, metrics.consoleErrors.length * 8);
  }
  if (metrics.brokenImages > 0) {
    score -= Math.min(28, metrics.brokenImages * 10);
  }
  if (metrics.mobileOverflow) {
    score -= metrics.mobileOverflowPx > 80 ? 18 : 12;
  }
  if (metrics.desktopOverflow) {
    score -= metrics.desktopOverflowPx > 80 ? 16 : 10;
  }
  if (!metrics.hasCustomStyling) {
    score -= 24;
  }
  if (metrics.unstyledLinks >= 2) {
    score -= Math.min(12, metrics.unstyledLinks * 3);
  }
  if (metrics.tinyFonts >= 3) {
    score -= Math.min(10, metrics.tinyFonts * 2);
  }
  if (metrics.missingH1) {
    score -= 5;
  }
  if (metrics.clippedElements >= 2) {
    score -= Math.min(10, metrics.clippedElements * 3);
  }
  if (metrics.largeSvgPlaceholders > 0) {
    score -= Math.min(28, metrics.largeSvgPlaceholders * 14);
  }
  if (metrics.rawRangeInputs > 0) {
    score -= Math.min(12, metrics.rawRangeInputs * 8);
  }
  if (metrics.rawButtons > 0) {
    score -= Math.min(24, metrics.rawButtons * 8);
  }
  if (metrics.darkHeaderLowContrast > 0) {
    score -= Math.min(20, metrics.darkHeaderLowContrast * 10);
  }
  if (metrics.duplicateImages > 0) {
    score -= Math.min(20, metrics.duplicateImages * 7);
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

export function buildObjectiveDefectsFromMetrics(metrics: StudioVisualQaMetrics): StudioVisualDefect[] {
  const defects: StudioVisualDefect[] = [];

  if (metrics.isBlankPage) {
    defects.push({
      severity: 'high',
      source: 'runtime',
      area: 'Página principal',
      description: 'A página renderizou praticamente vazia no navegador real.',
      fix: 'Garantir que o HTML inicial e o JS de arranque montam o conteúdo principal visível imediatamente sem depender de chamadas externas falhadas.',
    });
  }

  if (metrics.pageErrors.length > 0) {
    defects.push({
      severity: 'high',
      source: 'runtime',
      area: 'Execução JavaScript',
      description: `Erros não tratados no navegador: ${metrics.pageErrors.slice(0, 2).join(' | ')}`,
      fix: 'Corrigir os erros de runtime JavaScript e proteger seletores DOM e inicializações contra valores nulos.',
    });
  }

  if (metrics.consoleErrors.length > 0) {
    defects.push({
      severity: 'high',
      source: 'runtime',
      area: 'Consola do navegador',
      description: `Erros na consola detetados: ${metrics.consoleErrors.slice(0, 2).join(' | ')}`,
      fix: 'Eliminar referências inválidas, imports quebrados e erros de consola.',
    });
  }

  if (metrics.brokenImages > 0) {
    defects.push({
      severity: 'high',
      source: 'media',
      area: 'Imagens',
      description: `${metrics.brokenImages} de ${metrics.totalImages} imagem(ns) não carregaram (naturalWidth = 0).`,
      fix: 'Substituir URLs quebrados por ativos reais de src/assets/media.js, SVG inline limpo ou fallbacks data:image válidos.',
    });
  }

  if (metrics.mobileOverflow) {
    defects.push({
      severity: 'high',
      source: 'layout',
      area: 'Layout Telemóvel (390×844)',
      description: `Scroll horizontal indesejado no telemóvel (+${metrics.mobileOverflowPx}px além da largura do ecrã).`,
      fix: 'Aplicar box-sizing: border-box, max-width: 100%, min-width: 0 em filhos flex/grid, e empilhar colunas em ecrãs pequenos (@media (max-width: 768px)).',
    });
  }

  if (metrics.desktopOverflow) {
    defects.push({
      severity: 'medium',
      source: 'layout',
      area: 'Layout Desktop (1440×900)',
      description: `Excesso de largura horizontal no desktop (+${metrics.desktopOverflowPx}px).`,
      fix: 'Conter larguras fixas, usar width: 100% / max-width fluido e evitar elementos largos a sair da viewport.',
    });
  }

  if (!metrics.hasCustomStyling) {
    defects.push({
      severity: 'high',
      source: 'design',
      area: 'Estilos CSS',
      description: 'A página apareceu com estilos mínimos ou padrão do navegador.',
      fix: 'Garantir que os ficheiros CSS estão ligados e contêm design system completo (tipografia, paleta harmoniosa, espaçamento, botões e cartões).',
    });
  }

  if (metrics.unstyledLinks >= 2) {
    defects.push({
      severity: 'medium',
      source: 'design',
      area: 'Links / Navegação',
      description: `${metrics.unstyledLinks} links parecem estar com azul/sublinhado padrão do navegador.`,
      fix: 'Estilizar links com text-decoration: none, cor alinhada à paleta e estados hover claros.',
    });
  }

  if (metrics.tinyFonts >= 3) {
    defects.push({
      severity: 'low',
      source: 'design',
      area: 'Tipografia',
      description: `${metrics.tinyFonts} textos estão abaixo de 11px e podem ficar difíceis de ler no telemóvel.`,
      fix: 'Usar no mínimo 12px para labels/rodapés e 15px–16px para corpo de texto.',
    });
  }

  if (metrics.missingH1 && !metrics.isBlankPage) {
    defects.push({
      severity: 'low',
      source: 'design',
      area: 'Hierarquia',
      description: 'Falta um título principal <h1> visível para estabelecer hierarquia visual clara.',
      fix: 'Adicionar um <h1> bem destacado na secção principal/hero.',
    });
  }

  if (metrics.clippedElements >= 2) {
    defects.push({
      severity: 'medium',
      source: 'layout',
      area: 'Cortes de elemento',
      description: `${metrics.clippedElements} elemento(s) visíveis parecem cortados fora da margem direita no telemóvel.`,
      fix: 'Ajustar paddings, larguras e flex-wrap para que todos os botões e cartões caibam confortavelmente em 390px.',
    });
  }

  if (metrics.largeSvgPlaceholders > 0) {
    defects.push({
      severity: 'high',
      source: 'media',
      area: 'Imagens placeholder SVG',
      description: `Foram detetadas ${metrics.largeSvgPlaceholders} ilustração(ões) SVG grandes/artificiais a substituir fotografias reais.`,
      fix: 'Substituir desenhos SVG placeholder por fotografias reais em <img> (vindas de STUDIO_ASSETS ou URLs fotográficos reais verificados) com object-fit: cover.',
    });
  }

  if (metrics.rawRangeInputs > 0) {
    defects.push({
      severity: 'medium',
      source: 'design',
      area: 'Controlos nativos crus',
      description: `Existem ${metrics.rawRangeInputs} barra(s) <input type="range"> com aspeto azul padrão do navegador.`,
      fix: 'Estilizar input[type="range"] com appearance: none, track personalizado fino e thumb circular harmonizado com a paleta do site.',
    });
  }

  if (metrics.rawButtons > 0) {
    defects.push({
      severity: 'high',
      source: 'design',
      area: 'Botões sem estilo CSS',
      description: `Foram detetados ${metrics.rawButtons} botão(ões) com fundo cinzento/borda padrão crua do navegador.`,
      fix: 'Aplicar background colorido ou neutro de marca, border: none ou borda sutil, border-radius >= 8px, padding confortável e estado hover claro a todos os botões.',
    });
  }

  if (metrics.darkHeaderLowContrast > 0) {
    defects.push({
      severity: 'high',
      source: 'design',
      area: 'Contraste no cabeçalho',
      description: `${metrics.darkHeaderLowContrast} texto(s)/link(s) escuros estão sobre um cabeçalho/barra de navegação escura.`,
      fix: 'Definir explicitamente color: #f8fafc (ou #ffffff) em todos os links, botões e ícones dentro de <header> ou <nav> com fundo escuro.',
    });
  }

  if (metrics.duplicateImages > 0) {
    defects.push({
      severity: 'medium',
      source: 'media',
      area: 'Imagens repetidas',
      description: `Foram detetadas ${metrics.duplicateImages} imagem(ns) duplicada(s) a repetir a mesma fotografia em cartões diferentes.`,
      fix: 'Atribuir uma fotografia real única de STUDIO_ASSETS a cada produto do catálogo para eliminar repetições.',
    });
  }

  return defects;
}

export function parseVisualCritiqueJson(rawText: string): {
  score: number;
  summary: string;
  defects: StudioVisualDefect[];
} | null {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return null;

  const unfenced = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = unfenced.indexOf('{');
  const jsonEnd = unfenced.lastIndexOf('}');
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;

  try {
    const parsed = JSON.parse(unfenced.slice(jsonStart, jsonEnd + 1)) as Record<string, unknown>;
    const rawScore = Number(parsed.score);
    if (!Number.isFinite(rawScore)) return null;

    const score = Math.max(0, Math.min(100, Math.round(rawScore)));
    const summary = typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 320)
      : 'Revisão visual concluída.';

    const rawDefects = Array.isArray(parsed.defects) ? parsed.defects : [];
    const defects: StudioVisualDefect[] = rawDefects
      .slice(0, 8)
      .map((item): StudioVisualDefect | null => {
        if (!item || typeof item !== 'object') return null;
        const obj = item as Record<string, unknown>;
        const severityRaw = String(obj.severity || 'medium').toLowerCase();
        const severity: StudioVisualDefect['severity'] =
          severityRaw === 'high' ? 'high' : severityRaw === 'low' ? 'low' : 'medium';
        const area = String(obj.area || 'Interface').trim().slice(0, 60);
        const description = String(obj.description || '').trim().slice(0, 240);
        const fix = String(obj.fix || '').trim().slice(0, 280);
        if (!description || !fix) return null;
        return {
          severity,
          source: 'design',
          area,
          description,
          fix,
        };
      })
      .filter((d): d is StudioVisualDefect => d !== null);

    return { score, summary, defects };
  } catch {
    return null;
  }
}

export function combineVisualQaScore(
  metricsScore: number,
  critiqueScore: number | null,
  metrics?: StudioVisualQaMetrics
): number {
  const safeMetrics = Math.max(0, Math.min(100, Math.round(metricsScore)));
  let combined =
    critiqueScore === null
      ? safeMetrics
      : Math.round(safeMetrics * 0.45 + Math.max(0, Math.min(100, critiqueScore)) * 0.55);

  if (metrics) {
    if (metrics.isBlankPage) {
      combined = Math.min(combined, 20);
    } else if (metrics.pageErrors.length > 0 || metrics.brokenImages > 0) {
      combined = Math.min(combined, 72);
    } else if (metrics.mobileOverflow || metrics.consoleErrors.length > 0) {
      combined = Math.min(combined, 78);
    }
  }

  return Math.max(0, Math.min(100, combined));
}

export function shouldRunVisualPolish(report: StudioVisualQaReport): boolean {
  if (!report.desktopChecked && !report.mobileChecked) return false;
  if (report.score < 88) return true;
  if (report.metrics.isBlankPage) return true;
  if (report.metrics.pageErrors.length > 0 || report.metrics.consoleErrors.length > 0) return true;
  if (report.metrics.brokenImages > 0) return true;
  if (report.metrics.mobileOverflow || report.metrics.desktopOverflow) return true;
  if (report.metrics.rawButtons > 0 || report.metrics.darkHeaderLowContrast > 0) return true;
  if (report.metrics.largeSvgPlaceholders > 0) return true;
  return report.defects.some((d) => d.severity === 'high');
}

export function formatVisualDefectsForPrompt(report: StudioVisualQaReport, maxDefects = 8): string {
  const m = report.metrics;
  const lines: string[] = [
    `Pontuação atual da inspeção visual real: ${report.score}/100.`,
    `Métricas reais no navegador: erros JS=${m.pageErrors.length}, erros consola=${m.consoleErrors.length}, imagens quebradas=${m.brokenImages}/${m.totalImages}, imagens repetidas=${m.duplicateImages}, botões crus=${m.rawButtons}, baixo contraste cabeçalho=${m.darkHeaderLowContrast}, SVGs placeholder=${m.largeSvgPlaceholders}, overflow desktop=${m.desktopOverflow ? `+${m.desktopOverflowPx}px` : 'não'}, overflow telemóvel=${m.mobileOverflow ? `+${m.mobileOverflowPx}px` : 'não'}, textos minúsculos=${m.tinyFonts}, links sem estilo=${m.unstyledLinks}.`,
  ];

  const ordered = [...report.defects].sort((a, b) => {
    const rank = { high: 0, medium: 1, low: 2 };
    return rank[a.severity] - rank[b.severity];
  });

  const topDefects = ordered.slice(0, maxDefects);
  if (topDefects.length > 0) {
    lines.push('Defeitos prioritários encontrados nas capturas Desktop (1440×900) e Telemóvel (390×844):');
    topDefects.forEach((d, idx) => {
      lines.push(`${idx + 1}. [${d.severity.toUpperCase()} · ${d.area}] ${d.description} -> Correção: ${d.fix}`);
    });
  }

  return lines.join('\n');
}

async function runVisionCritique(params: {
  prompt: string;
  metrics: StudioVisualQaMetrics;
  desktopBase64: string;
  mobileBase64: string;
}): Promise<{ score: number; summary: string; defects: StudioVisualDefect[] } | null> {
  const ai = getAiClient();
  if (!ai) return null;

  const critiquePrompt = `És um diretor de design e engenheiro frontend sénior a rever 2 capturas reais de um site/app gerado para o pedido:
"${params.prompt.slice(0, 600)}"

Imagem 1: Desktop (1440×900)
Imagem 2: Telemóvel (390×844)

Métricas técnicas recolhidas automaticamente:
- Erros de JS: ${params.metrics.pageErrors.length}
- Erros de consola: ${params.metrics.consoleErrors.length}
- Imagens quebradas: ${params.metrics.brokenImages}/${params.metrics.totalImages}
- Overflow horizontal Desktop: ${params.metrics.desktopOverflow ? `SIM (+${params.metrics.desktopOverflowPx}px)` : 'Não'}
- Overflow horizontal Telemóvel: ${params.metrics.mobileOverflow ? `SIM (+${params.metrics.mobileOverflowPx}px)` : 'Não'}
- Comprimento do texto visível: ${params.metrics.bodyTextLength}

Avalia com rigor EXTREMO de diretor criativo de produto pronto a lançar (PROIBIDO dar notas acima de 80 a sites genéricos):
1. Fotografias reais vs. desenhos SVG feios ou repetidos: se um banner ou cartão de produto usar ilustração vetorial simples/cinzenta/cartoon, retângulos brancos flutuantes ou repetir a mesma foto em vários produtos, dá nota <= 58 e marca defeito severity "high".
2. Controlos e botões crus: se houver botões cinzentos padrão HTML, links azuis sublinhados crus, sliders <input type="range"> azuis padrão ou <select> sem estilo, dá nota <= 60 e marca severity "high".
3. Contraste no cabeçalho e hierarquia: se texto/links escuros aparecerem sobre <header>/<nav> escuro, dá nota <= 58 e marca severity "high".
4. Layout responsivo no telemóvel (cortes, botões apertados, sobreposições, alinhamento, cartões equilibrados, avaliações com estrelas e preços destacados).

Devolve APENAS JSON válido seguindo o schema solicitado, com críticas curtas, concretas e acionáveis em Português.`;

  const candidateModels = ['gemini-3.5-flash-lite', 'gemini-helium'];

  for (const model of candidateModels) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          input: [
            {
              type: 'image',
              mime_type: 'image/jpeg',
              data: params.desktopBase64,
            },
            {
              type: 'image',
              mime_type: 'image/jpeg',
              data: params.mobileBase64,
            },
            {
              type: 'text',
              text: critiquePrompt,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                score: { type: 'integer', description: 'Nota de 0 a 100 para a qualidade visual real.' },
                summary: { type: 'string', description: 'Resumo curto em Português (1 frase).' },
                defects: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      severity: { type: 'string', enum: ['high', 'medium', 'low'] },
                      area: { type: 'string' },
                      description: { type: 'string' },
                      fix: { type: 'string' },
                    },
                    required: ['severity', 'area', 'description', 'fix'],
                  },
                },
              },
              required: ['score', 'summary', 'defects'],
            },
          },
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Vision critique timeout')), VISION_CRITIQUE_TIMEOUT_MS)
        ),
      ]);

      const parsed = parseVisualCritiqueJson(interaction.output_text || '');
      if (parsed) return parsed;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[StudioVisualQA] Vision critique (${model}) skipped:`, msg.slice(0, 140));
    }
  }

  return null;
}

export async function runStudioVisualQa(params: {
  html: string;
  prompt: string;
  enableVisionCritique?: boolean;
  timeoutMs?: number;
}): Promise<StudioVisualQaExecutionResult> {
  const timeoutMs = params.timeoutMs ?? DEFAULT_QA_TIMEOUT_MS;
  const metrics = createEmptyMetrics();
  let desktopChecked = false;
  let mobileChecked = false;
  let desktopScreenshotBase64: string | undefined;
  let mobileScreenshotBase64: string | undefined;

  let browser: Browser | null = null;
  let context: Awaited<ReturnType<Browser['newContext']>> | null = null;

  try {
    browser = await Promise.race([
      getSharedQaBrowser(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Browser launch timeout')), Math.min(timeoutMs, 10_000))
      ),
    ]);

    context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      ignoreHTTPSErrors: true,
      javaScriptEnabled: true,
    });

    const page = await context.newPage();
    page.setDefaultTimeout(Math.min(timeoutMs, 10_000));

    await page.route('**/*', (route) => {
      const reqUrl = route.request().url();
      if (isBlockedLocalUrl(reqUrl)) {
        return route.abort();
      }
      return route.continue();
    });

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text().trim();
        if (text && metrics.consoleErrors.length < MAX_STORED_ERRORS) {
          // Ignore blocked local resource noise caused by sandbox isolation
          if (!/ERR_FAILED|net::ERR_BLOCKED_BY_CLIENT|favicon\.ico/i.test(text)) {
            metrics.consoleErrors.push(text.slice(0, 180));
          }
        }
      }
    });

    page.on('pageerror', (err) => {
      const text = String(err?.message || err || '').trim();
      if (text && metrics.pageErrors.length < MAX_STORED_ERRORS) {
        metrics.pageErrors.push(text.slice(0, 180));
      }
    });

    page.on('requestfailed', (req) => {
      const reqUrl = req.url();
      if (isBlockedLocalUrl(reqUrl)) return;
      if (/favicon\.ico/i.test(reqUrl)) return;
      if (metrics.failedRequests.length < MAX_STORED_ERRORS) {
        metrics.failedRequests.push(`${req.resourceType()}: ${reqUrl.slice(0, 100)}`);
      }
    });

    await page.setContent(params.html, {
      waitUntil: 'domcontentloaded',
      timeout: Math.min(timeoutMs, 10_000),
    });

    // Give images, fonts, and initial render scripts a brief moment to settle
    await page.waitForTimeout(750);

    // DESKTOP AUDIT (1440x900)
    const desktopAudit = await page.evaluate(() => {
      const body = document.body;
      const bodyText = (body?.innerText || '').trim();
      const scrollW = Math.max(document.documentElement.scrollWidth, body?.scrollWidth || 0);
      const clientW = document.documentElement.clientWidth || window.innerWidth;
      const overflowPx = Math.max(0, Math.round(scrollW - clientW));

      const imgs = Array.from(document.querySelectorAll('img'));
      const brokenImages = imgs.filter((img) => {
        const src = (img.getAttribute('src') || '').trim();
        if (!src) return true;
        return img.complete && img.naturalWidth === 0;
      }).length;

      const links = Array.from(document.querySelectorAll('a'));
      let unstyledLinks = 0;
      for (const a of links.slice(0, 40)) {
        const rect = a.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const style = window.getComputedStyle(a);
        const isDefaultBlue =
          style.color === 'rgb(0, 0, 238)' || style.color === 'rgb(85, 26, 139)';
        const isUnderlined = style.textDecorationLine.includes('underline');
        if (isDefaultBlue && isUnderlined) unstyledLinks++;
      }

      const styleSheetsCount = document.styleSheets.length;
      const inlineStylesCount = document.querySelectorAll('style').length;
      const bodyStyle = body ? window.getComputedStyle(body) : null;
      const hasCustomBg = Boolean(
        bodyStyle &&
          bodyStyle.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
          bodyStyle.backgroundColor !== 'rgb(255, 255, 255)'
      );
      const hasCustomStyling =
        styleSheetsCount > 0 ||
        inlineStylesCount > 0 ||
        hasCustomBg ||
        Boolean(bodyStyle && !/^times/i.test(bodyStyle.fontFamily));

      const hasVisibleH1 = Array.from(document.querySelectorAll('h1')).some((h1) => {
        const rect = h1.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && (h1.textContent || '').trim().length > 0;
      });

      const buttonCount = document.querySelectorAll('button, [role="button"], input[type="submit"]').length;
      const sectionCount = document.querySelectorAll('section, main, header, footer, article, nav').length;

      // Detect large SVG drawings masquerading as product/hero photography
      const inlineSvgs = Array.from(document.querySelectorAll('svg'));
      let largeSvgPlaceholders = 0;
      for (const svg of inlineSvgs) {
        if (svg.closest('.recharts-wrapper, [data-chart], .chart-container')) continue;
        const rect = svg.getBoundingClientRect();
        if (rect.width >= 130 && rect.height >= 90) {
          const shapes = svg.querySelectorAll('path, circle, ellipse, rect, polygon').length;
          if (shapes >= 3) largeSvgPlaceholders++;
        }
      }
      // Also detect data:image/svg+xml product/hero placeholders
      for (const img of imgs) {
        const src = (img.getAttribute('src') || '').trim().toLowerCase();
        const rect = img.getBoundingClientRect();
        if (src.startsWith('data:image/svg+xml') && rect.width >= 130 && rect.height >= 90) {
          largeSvgPlaceholders++;
        }
      }

      // Detect unstyled raw native <input type="range"> controls
      const rangeInputs = Array.from(document.querySelectorAll('input[type="range"]'));
      let rawRangeInputs = 0;
      for (const inp of rangeInputs) {
        const style = window.getComputedStyle(inp);
        const app = (style.appearance || style.webkitAppearance || '').toLowerCase();
        if (app !== 'none') rawRangeInputs++;
      }

      const buttons = Array.from(document.querySelectorAll('button')).slice(0, 60);
      let rawButtons = 0;
      for (const btn of buttons) {
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const style = window.getComputedStyle(btn);
        const isDefaultGreyBg = style.backgroundColor === 'rgb(239, 239, 239)' || style.backgroundColor === 'rgb(240, 240, 240)';
        const isOutsetBorder = style.borderTopStyle === 'outset' || style.borderTopColor === 'rgb(118, 118, 118)';
        const isSquare = parseFloat(style.borderRadius || '0') <= 2;
        if (isDefaultGreyBg && (isOutsetBorder || isSquare)) rawButtons++;
      }

      // Detect dark text/links sitting directly on a dark <header>/<nav> (no inner named functions for tsx/esbuild safety)
      let darkHeaderLowContrast = 0;
      const darkBars = Array.from(document.querySelectorAll('header, nav')).slice(0, 8);
      for (const bar of darkBars) {
        const bgMatch = window.getComputedStyle(bar).backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/i);
        if (!bgMatch) continue;
        const bgA = bgMatch[4] === undefined ? 1 : Number(bgMatch[4]);
        if (bgA < 0.7) continue;
        const bgR = Number(bgMatch[1]) / 255;
        const bgG = Number(bgMatch[2]) / 255;
        const bgB = Number(bgMatch[3]) / 255;
        const bgLum =
          0.2126 * (bgR <= 0.03928 ? bgR / 12.92 : Math.pow((bgR + 0.055) / 1.055, 2.4)) +
          0.7152 * (bgG <= 0.03928 ? bgG / 12.92 : Math.pow((bgG + 0.055) / 1.055, 2.4)) +
          0.0722 * (bgB <= 0.03928 ? bgB / 12.92 : Math.pow((bgB + 0.055) / 1.055, 2.4));
        if (bgLum >= 0.25) continue;

        const barItems = Array.from(bar.querySelectorAll('a, button, span')).slice(0, 25);
        for (const item of barItems) {
          const txt = (item.textContent || '').trim();
          if (!txt) continue;
          const rect = item.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          const itemStyle = window.getComputedStyle(item);
          const itemBgMatch = itemStyle.backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/i);
          if (itemBgMatch) {
            const ibA = itemBgMatch[4] === undefined ? 1 : Number(itemBgMatch[4]);
            if (ibA >= 0.7) {
              const ibR = Number(itemBgMatch[1]) / 255;
              const ibG = Number(itemBgMatch[2]) / 255;
              const ibB = Number(itemBgMatch[3]) / 255;
              const ibLum =
                0.2126 * (ibR <= 0.03928 ? ibR / 12.92 : Math.pow((ibR + 0.055) / 1.055, 2.4)) +
                0.7152 * (ibG <= 0.03928 ? ibG / 12.92 : Math.pow((ibG + 0.055) / 1.055, 2.4)) +
                0.0722 * (ibB <= 0.03928 ? ibB / 12.92 : Math.pow((ibB + 0.055) / 1.055, 2.4));
              if (ibLum >= 0.45) continue;
            }
          }
          const fgMatch = itemStyle.color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/i);
          if (!fgMatch) continue;
          const fgR = Number(fgMatch[1]) / 255;
          const fgG = Number(fgMatch[2]) / 255;
          const fgB = Number(fgMatch[3]) / 255;
          const fgLum =
            0.2126 * (fgR <= 0.03928 ? fgR / 12.92 : Math.pow((fgR + 0.055) / 1.055, 2.4)) +
            0.7152 * (fgG <= 0.03928 ? fgG / 12.92 : Math.pow((fgG + 0.055) / 1.055, 2.4)) +
            0.0722 * (fgB <= 0.03928 ? fgB / 12.92 : Math.pow((fgB + 0.055) / 1.055, 2.4));
          if (fgLum < 0.35) darkHeaderLowContrast++;
        }
      }

      // Detect duplicate product photos across visible <img> cards
      const seenImgSrc = new Set<string>();
      let duplicateImages = 0;
      for (const img of imgs) {
        const rect = img.getBoundingClientRect();
        if (rect.width < 80 || rect.height < 60) continue;
        const src = (img.currentSrc || img.getAttribute('src') || '').trim();
        if (!src || src.startsWith('data:image/svg+xml')) continue;
        if (seenImgSrc.has(src)) {
          duplicateImages++;
        } else {
          seenImgSrc.add(src);
        }
      }

      return {
        bodyTextLength: bodyText.length,
        isBlankPage: bodyText.length < 15 && imgs.length === 0 && !document.querySelector('canvas, svg'),
        overflowPx,
        totalImages: imgs.length,
        brokenImages,
        unstyledLinks,
        hasCustomStyling,
        missingH1: !hasVisibleH1,
        buttonCount,
        sectionCount,
        largeSvgPlaceholders,
        rawRangeInputs,
        rawButtons,
        darkHeaderLowContrast,
        duplicateImages,
      };
    });

    metrics.bodyTextLength = desktopAudit.bodyTextLength;
    metrics.isBlankPage = desktopAudit.isBlankPage;
    metrics.desktopOverflowPx = desktopAudit.overflowPx;
    metrics.desktopOverflow = desktopAudit.overflowPx > 4;
    metrics.totalImages = desktopAudit.totalImages;
    metrics.brokenImages = desktopAudit.brokenImages;
    metrics.unstyledLinks = desktopAudit.unstyledLinks;
    metrics.hasCustomStyling = desktopAudit.hasCustomStyling;
    metrics.missingH1 = desktopAudit.missingH1;
    metrics.buttonCount = desktopAudit.buttonCount;
    metrics.sectionCount = desktopAudit.sectionCount;
    metrics.largeSvgPlaceholders = desktopAudit.largeSvgPlaceholders;
    metrics.rawRangeInputs = desktopAudit.rawRangeInputs;
    metrics.rawButtons = desktopAudit.rawButtons;
    metrics.darkHeaderLowContrast = desktopAudit.darkHeaderLowContrast;
    metrics.duplicateImages = desktopAudit.duplicateImages;

    const desktopBuf = await page.screenshot({
      type: 'jpeg',
      quality: 72,
      animations: 'disabled',
      fullPage: false,
    });
    desktopScreenshotBase64 = desktopBuf.toString('base64');
    desktopChecked = true;

    // MOBILE AUDIT (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(320);

    const mobileAudit = await page.evaluate(() => {
      const body = document.body;
      const scrollW = Math.max(document.documentElement.scrollWidth, body?.scrollWidth || 0);
      const clientW = document.documentElement.clientWidth || window.innerWidth;
      const overflowPx = Math.max(0, Math.round(scrollW - clientW));

      let tinyFonts = 0;
      const textEls = Array.from(document.querySelectorAll('p, span, a, li, button, label, td, th'));
      for (const el of textEls.slice(0, 120)) {
        const text = (el.textContent || '').trim();
        if (!text) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const fontSize = parseFloat(window.getComputedStyle(el).fontSize || '16');
        if (fontSize > 0 && fontSize < 11) {
          tinyFonts++;
        }
      }

      let clippedElements = 0;
      const interactiveEls = Array.from(document.querySelectorAll('button, a, h1, h2, img, input, select, textarea'));
      for (const el of interactiveEls.slice(0, 80)) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > clientW + 12 && rect.left < clientW) {
          clippedElements++;
        }
      }

      return { overflowPx, tinyFonts, clippedElements };
    });

    metrics.mobileOverflowPx = mobileAudit.overflowPx;
    metrics.mobileOverflow = mobileAudit.overflowPx > 4;
    metrics.tinyFonts = mobileAudit.tinyFonts;
    metrics.clippedElements = mobileAudit.clippedElements;

    const mobileBuf = await page.screenshot({
      type: 'jpeg',
      quality: 72,
      animations: 'disabled',
      fullPage: false,
    });
    mobileScreenshotBase64 = mobileBuf.toString('base64');
    mobileChecked = true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[StudioVisualQA] Headless browser check skipped:', msg.slice(0, 180));
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
  }

  const objectiveDefects = buildObjectiveDefectsFromMetrics(metrics);
  const metricsScore = computeVisualQaMetricsScore(metrics);

  let critiqueResult: { score: number; summary: string; defects: StudioVisualDefect[] } | null = null;
  if (
    params.enableVisionCritique !== false &&
    desktopScreenshotBase64 &&
    mobileScreenshotBase64 &&
    !metrics.isBlankPage
  ) {
    critiqueResult = await runVisionCritique({
      prompt: params.prompt,
      metrics,
      desktopBase64: desktopScreenshotBase64,
      mobileBase64: mobileScreenshotBase64,
    });
  }

  const finalScore = combineVisualQaScore(
    metricsScore,
    critiqueResult ? critiqueResult.score : null,
    metrics
  );

  // Merge objective defects first (higher factual certainty), then unique AI visual defects
  const mergedDefects: StudioVisualDefect[] = [...objectiveDefects];
  if (critiqueResult) {
    for (const d of critiqueResult.defects) {
      if (mergedDefects.length >= MAX_DEFECTS) break;
      const isDuplicate = mergedDefects.some(
        (existing) => existing.description.toLowerCase().slice(0, 32) === d.description.toLowerCase().slice(0, 32)
      );
      if (!isDuplicate) mergedDefects.push(d);
    }
  }

  const summary =
    !desktopChecked && !mobileChecked
      ? 'Verificação visual ignorada temporariamente.'
      : critiqueResult?.summary ||
        (mergedDefects.length === 0
          ? 'Inspeção real Desktop e Telemóvel concluída sem defeitos críticos.'
          : `${mergedDefects.length} ponto(s) detetado(s) na inspeção real Desktop e Telemóvel.`);

  const report: StudioVisualQaReport = {
    score: finalScore,
    passes: finalScore >= 86 && !mergedDefects.some((d) => d.severity === 'high'),
    desktopChecked,
    mobileChecked,
    polished: false,
    critiqueUsed: Boolean(critiqueResult),
    summary,
    metrics,
    defects: mergedDefects,
    checkedAt: Date.now(),
  };

  return {
    report,
    desktopScreenshotBase64,
    mobileScreenshotBase64,
  };
}
