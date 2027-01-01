import * as fs from 'fs';
import * as path from 'path';
import * as esbuild from 'esbuild';
import type { StudioRuntime } from './studio-service';
import { getGame3DEngineFiles } from './game-engine/core';
import { injectStudioPreviewNavGuard } from '../src/utils/studioPreviewGuard';

export type StudioFileMap = Record<string, string>;

export function getDefaultServerEntryFile(runtime: StudioRuntime): string {
  switch (runtime) {
    case 'python':
      return 'main.py';
    case 'javascript':
      return 'main.mjs';
    case 'typescript':
      return 'main.ts';
    case 'c':
      return 'main.c';
    case 'cpp':
      return 'main.cpp';
    case 'bash':
      return 'main.sh';
    case 'game3d':
    case 'game2d':
    case 'web':
    default:
      return 'index.html';
  }
}

export function normalizeServerFilePath(rawPath: string): string {
  const cleaned = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/');
  if (!cleaned) return '';
  const segments = cleaned
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..');
  if (segments.length === 0) return '';
  return segments.join('/').slice(0, 180);
}

export function normalizeServerFileMap(
  rawFiles: Record<string, unknown> | undefined | null,
  fallbackCode: string,
  runtime: StudioRuntime,
  preferredEntry?: string
): { entryFile: string; files: StudioFileMap } {
  const files: StudioFileMap = {};
  if (rawFiles && typeof rawFiles === 'object') {
    for (const [k, v] of Object.entries(rawFiles)) {
      if (typeof v !== 'string') continue;
      const p = normalizeServerFilePath(k);
      if (!p) continue;
      files[p] = v;
    }
  }

  let entryFile = normalizeServerFilePath(preferredEntry || '') || getDefaultServerEntryFile(runtime);

  if (Object.keys(files).length === 0) {
    files[entryFile] = String(fallbackCode || '');
  } else if (!(entryFile in files)) {
    if ('index.html' in files) {
      entryFile = 'index.html';
    } else {
      const first = Object.keys(files)[0];
      if (first) entryFile = first;
    }
  }

  return { entryFile, files };
}

function getLoaderForPath(filePath: string): esbuild.Loader {
  const ext = path.posix.extname(filePath).toLowerCase();
  if (ext === '.tsx') return 'tsx';
  if (ext === '.ts') return 'ts';
  if (ext === '.jsx') return 'jsx';
  if (ext === '.json') return 'json';
  if (ext === '.css') return 'css';
  if (ext === '.glsl' || ext === '.vert' || ext === '.frag' || ext === '.wgsl') return 'text';
  if (ext === '.svg' || ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') {
    return 'dataurl';
  }
  return 'js';
}

function normalizeThreeSpecifiers(code: string): string {
  return code
    .replace(
      /https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm|esm\.sh)\/three(?:@[^/'"]+)?\/examples\/jsm\/([^'"]+)/gi,
      'three/addons/$1'
    )
    .replace(
      /https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm|esm\.sh)\/three(?:@[^/'"]+)?\/build\/three\.module\.js/gi,
      'three'
    )
    .replace(/https?:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm|esm\.sh)\/three(?:@[^/'"]+)?/gi, 'three');
}

function resolveVirtualRelativePath(fromFile: string, specifier: string, files: StudioFileMap): string | null {
  const baseDir = fromFile === '__entry__.tsx' || !fromFile.includes('/') ? '' : path.posix.dirname(fromFile);
  const rawJoined = specifier.startsWith('/')
    ? specifier.slice(1)
    : path.posix.normalize(baseDir ? `${baseDir}/${specifier}` : specifier);
  const clean = normalizeServerFilePath(rawJoined);
  if (!clean) return null;

  const candidates = [
    clean,
    `${clean}.js`,
    `${clean}.mjs`,
    `${clean}.ts`,
    `${clean}.tsx`,
    `${clean}.jsx`,
    `${clean}.json`,
    `${clean}.css`,
    `${clean}.glsl`,
    `${clean}.vert`,
    `${clean}.frag`,
    `${clean}/index.js`,
    `${clean}/index.ts`,
  ];
  for (const c of candidates) {
    if (c in files) return c;
  }
  if (clean.startsWith('engine/')) {
    const srcEngineCandidates = [`src/${clean}`, `src/${clean}.js`, `src/${clean}.ts`];
    for (const c of srcEngineCandidates) {
      if (c in files) return c;
    }
  }
  return null;
}

export interface StudioDiagnosticIssue {
  id: string;
  severity: 'error' | 'warning';
  source: 'compile' | 'static' | 'runtime' | 'dom';
  message: string;
  filePath?: string;
}

function resolveFileRef(hrefOrSrc: string, entryFile: string, files: StudioFileMap): string | null {
  const cleanSpec = String(hrefOrSrc || '').split(/[?#]/)[0].trim();
  if (!cleanSpec || /^https?:\/\//i.test(cleanSpec) || cleanSpec.startsWith('data:')) return null;
  const direct = resolveVirtualRelativePath(entryFile, cleanSpec, files);
  if (direct) return direct;

  // Smart basename/suffix salvage if the LLM linked css/tokens.css while emitting styles/tokens.css
  const normalizedSpec = normalizeServerFilePath(cleanSpec);
  if (!normalizedSpec) return null;
  const specBase = path.posix.basename(normalizedSpec);
  const specExt = path.posix.extname(normalizedSpec).toLowerCase();
  const matchingKeys = Object.keys(files).filter((k) => {
    if (k === normalizedSpec || k.endsWith(`/${normalizedSpec}`)) return true;
    return specBase.length > 0 && path.posix.basename(k) === specBase && path.posix.extname(k).toLowerCase() === specExt;
  });
  return matchingKeys.length === 1 ? matchingKeys[0] : null;
}

export function auditMultiFilePreviewStatic(
  files: StudioFileMap,
  entryFile: string,
  runtime: StudioRuntime
): StudioDiagnosticIssue[] {
  if (runtime !== 'web' && runtime !== 'game2d' && runtime !== 'game3d') return [];
  const issues: StudioDiagnosticIssue[] = [];
  const rawHtml = files[entryFile] || '';
  const allEntries = Object.entries(files);
  const codeEntries = allEntries.filter(([p]) => !p.includes('assets/media.') && !p.startsWith('src/engine/'));
  const combinedCode = codeEntries.map(([, c]) => c).join('\n\n');
  const cssEntries = allEntries.filter(([p]) => p.toLowerCase().endsWith('.css'));
  const allCssText = [
    ...cssEntries.map(([, c]) => c),
    ...Array.from(rawHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)).map((m) => m[1] || ''),
  ].join('\n');

  // 1. Check unresolved local <link rel="stylesheet" href="...">
  for (const m of rawHtml.matchAll(/<link\b([^>]*?)>/gi)) {
    const attrs = m[1] || '';
    if (!/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(attrs)) continue;
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;
    const href = hrefMatch[1].trim();
    if (/^https?:\/\//i.test(href) || href.startsWith('data:')) continue;
    if (!resolveFileRef(href, entryFile, files)) {
      issues.push({
        id: `missing_css_${href}`,
        severity: 'error',
        source: 'static',
        filePath: entryFile,
        message: `Folha de estilos referenciada em ${entryFile} não encontrada: "${href}".`,
      });
    }
  }

  // 2. Check unresolved local <script src="...">
  for (const m of rawHtml.matchAll(/<script\b([^>]*?)>/gi)) {
    const attrs = m[1] || '';
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch?.[1]) continue;
    const src = srcMatch[1].trim();
    if (/^https?:\/\//i.test(src) || src.startsWith('data:')) continue;
    if (!resolveFileRef(src, entryFile, files)) {
      issues.push({
        id: `missing_js_${src}`,
        severity: 'error',
        source: 'static',
        filePath: entryFile,
        message: `Script referenciado em ${entryFile} não encontrado: "${src}".`,
      });
    }
  }

  // 3. Check CSS files created but never linked from index.html or imported in JS
  for (const [cssPath] of cssEntries) {
    const base = path.posix.basename(cssPath);
    const referencedInHtml = new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(rawHtml);
    const referencedInJs = new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(combinedCode);
    if (!referencedInHtml && !referencedInJs) {
      issues.push({
        id: `unlinked_css_${cssPath}`,
        severity: 'warning',
        source: 'static',
        filePath: cssPath,
        message: `O ficheiro CSS "${cssPath}" existe mas não está ligado no ${entryFile}.`,
      });
    }
  }

  // 4. Check HTML buttons vs CSS button styling
  const hasButtonsInMarkup = /<button[\s>]/i.test(combinedCode);
  const hasButtonCssRule = /(?:^|[\s},])(?:\.?[a-z0-9_-]*btn[a-z0-9_-]*|button)\s*\{/im.test(allCssText);
  if (hasButtonsInMarkup && !hasButtonCssRule) {
    issues.push({
      id: 'unstyled_buttons_css',
      severity: 'error',
      source: 'static',
      filePath: cssEntries[0]?.[0] || entryFile,
      message: 'Existem botões HTML sem regras CSS dedicadas (podem aparecer como botões cinzentos padrão do browser).',
    });
  }

  // 5. Check fake mock AI telemetry / placeholder copy
  if (
    /An[áa]lise de conformidade:\s*OK|Lat[êe]ncia de rede:\s*\d+\s*ms|Processado com sucesso para:/i.test(
      combinedCode
    )
  ) {
    issues.push({
      id: 'fake_ai_telemetry',
      severity: 'error',
      source: 'static',
      message: 'A aplicação está a responder com texto fictício simulado em vez de usar window.MorphAI.ask() ou lógica real.',
    });
  }

  if (/\blorem\s+ipsum\b|\bcoming\s+soon\b|\bem\s+breve\b|\/\/\s*TODO\b/i.test(combinedCode)) {
    issues.push({
      id: 'placeholder_copy',
      severity: 'warning',
      source: 'static',
      message: 'Foram detetados textos provisórios ("Lorem ipsum" / "em breve" / "TODO") no código.',
    });
  }

  if (/\balert\s*\(/i.test(combinedCode)) {
    issues.push({
      id: 'native_alert',
      severity: 'warning',
      source: 'static',
      message: 'Usa alert() nativo que bloqueia o iframe; substituir por toast ou modal no próprio UI.',
    });
  }

  const assetsFile = files['src/assets/media.js'] || '';
  if (assetsFile) {
    const injectedKeys = Array.from(assetsFile.matchAll(/^\s*"([a-zA-Z0-9_]+)"\s*:\s*"data:image\//gm)).map((m) => m[1]);
    const hasDynamicLookup = /STUDIO_ASSETS\s*\[/.test(combinedCode);
    const unusedKeys = injectedKeys.filter((k) => {
      const directHit = new RegExp(`STUDIO_ASSETS\\s*(?:\\.\\s*${k}|\\[\\s*['"]${k}['"]\\s*\\])`).test(combinedCode);
      const dynamicHit = hasDynamicLookup && new RegExp(`['"\`]${k}['"\`]`).test(combinedCode);
      return !directHit && !dynamicHit;
    });
    if (unusedKeys.length > 0) {
      issues.push({
        id: 'unused_studio_assets',
        severity: 'warning',
        source: 'static',
        filePath: 'src/app.js',
        message: `Imagens reais geradas (${unusedKeys.join(', ')}) não foram aplicadas em nenhum <img> do catálogo/hero.`,
      });
    }
  }

  // Detect common mistake: interpolating makeSvgFallback(...) as raw HTML instead of <img src="...">
  const appAndOtherJs = Object.entries(files)
    .filter(([p]) => /\.(js|mjs|ts|jsx|tsx)$/i.test(p) && !p.endsWith('assets/media.js'))
    .map(([, c]) => c)
    .join('\n');
  if (
    /makeSvgFallback\s*\(/.test(appAndOtherJs) &&
    (/\?\s*`<img[\s\S]{0,160}?`\s*:\s*makeSvgFallback\s*\(/i.test(appAndOtherJs) ||
      /innerHTML\s*=[\s\S]{0,120}?makeSvgFallback\s*\(/i.test(appAndOtherJs) &&
        !/<img[^>]+src=["']\$\{[^}]*makeSvgFallback|src\s*=\s*["']?\$\{?\s*img/i.test(appAndOtherJs))
  ) {
    issues.push({
      id: 'raw_svg_fallback_text',
      severity: 'error',
      source: 'static',
      filePath: 'src/app.js',
      message: 'makeSvgFallback() devolve um URL data:image/svg+xml e precisa de estar dentro de <img src="..."> para não imprimir texto bruto no cartão.',
    });
  }

  if (runtime === 'game3d') {
    const usesModularEngine = /from\s+['"][^'"]*engine\/[a-zA-Z0-9_-]+(?:\.js)?['"]|launchMorphAAAGame/i.test(combinedCode);
    const hasThreeImport = usesModularEngine || /from\s+['"]three['"]|THREE\.WebGLRenderer/i.test(combinedCode);
    if (!hasThreeImport) {
      issues.push({
        id: 'missing_threejs_engine',
        severity: 'error',
        source: 'static',
        filePath: 'src/game/main.js',
        message: 'Projeto 3D não importa o motor 3D nem inicializa Three.js.',
      });
    }
    const hasArticulatedOrScene =
      usesModularEngine ||
      /new\s+THREE\.(Group|Scene|Mesh|InstancedMesh|ShaderMaterial)\s*\(/.test(combinedCode);
    if (!hasArticulatedOrScene) {
      issues.push({
        id: 'missing_threejs_groups',
        severity: 'error',
        source: 'static',
        filePath: 'src/game/main.js',
        message: 'Projeto 3D deve usar módulos do motor (src/engine/*) ou objetos/shaders Three.js.',
      });
    }
    if (/new\s+THREE\.Mesh\s*\([^,]+,\s*create(?:AsphaltRoad|Sidewalk|Facade|Terrain|StonePlatform|CyberArenaFloor|RoofTile|YellowCamo|ContactShadow)Texture\s*\(/i.test(combinedCode)) {
      issues.push({
        id: 'texture_as_material',
        severity: 'error',
        source: 'static',
        filePath: 'src/game/world.js',
        message: 'Funções create*Texture(...) devolvem THREE.Texture e têm de ser passadas em new THREE.MeshStandardMaterial({ map: tex }), nunca diretamente como 2º argumento de new THREE.Mesh().',
      });
    }
  }

  return issues;
}

async function bundleVirtualScriptWithVfs(
  entryContent: string,
  entryVirtualPath: string,
  files: StudioFileMap,
  collectedCssFromImports: string[]
): Promise<string> {
  const vfsPlugin: esbuild.Plugin = {
    name: 'morph-studio-vfs',
    setup(build) {
      const cwdPrefix = process.cwd().replace(/\\/g, '/').replace(/\/+$/, '') + '/';
      build.onResolve({ filter: /^(\.\.?\/|\/)/ }, (args) => {
        if (args.importer && args.importer.includes('node_modules')) return null;
        let rawImporter = args.importer || '';
        if (!rawImporter || rawImporter === '<stdin>' || rawImporter.endsWith(':<stdin>')) {
          rawImporter = entryVirtualPath;
        } else if (rawImporter.replace(/\\/g, '/').startsWith(cwdPrefix)) {
          rawImporter = rawImporter.replace(/\\/g, '/').slice(cwdPrefix.length);
        }
        const resolved = resolveVirtualRelativePath(
          rawImporter,
          args.path,
          files
        );
        if (resolved) {
          return { path: resolved, namespace: 'morph-vfs' };
        }
        return null;
      });

      build.onLoad({ filter: /.*/, namespace: 'morph-vfs' }, (args) => {
        const content = files[args.path] ?? '';
        const ext = path.posix.extname(args.path).toLowerCase();
        if (ext === '.css') {
          collectedCssFromImports.push(`/* ${args.path} */\n${content}`);
          return { contents: 'export default "";', loader: 'js' };
        }
        if (ext === '.glsl' || ext === '.vert' || ext === '.frag' || ext === '.wgsl') {
          return { contents: `export default ${JSON.stringify(content)};`, loader: 'js' };
        }
        if (ext === '.svg') {
          const uri = content.trim().startsWith('data:')
            ? content.trim()
            : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
          return { contents: `export default ${JSON.stringify(uri)};`, loader: 'js' };
        }
        return {
          contents: normalizeThreeSpecifiers(content),
          loader: getLoaderForPath(args.path),
          resolveDir: process.cwd(),
        };
      });
    },
  };

  const normalizedEntryContent = normalizeThreeSpecifiers(entryContent).replace(
    /^([ \t]*)await\s+(launchMorphAAAGame\s*\()/gm,
    '$1$2'
  );

  const result = await esbuild.build({
    stdin: {
      contents: normalizedEntryContent,
      loader: getLoaderForPath(entryVirtualPath),
      resolveDir: process.cwd(),
      sourcefile: entryVirtualPath,
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['es2022'],
    nodePaths: [path.resolve(process.cwd(), 'node_modules')],
    plugins: [vfsPlugin],
    logLevel: 'silent',
  });

  const out = result.outputFiles?.[0]?.text || '';
  return out.replace(/<\/script>/gi, '<\\/script>');
}

function wrapRawBrowserScriptIntoHtml(code: string, runtime: StudioRuntime): string {
  const trimmed = code.trim();
  const isHtmlDoc =
    /<!doctype\s+html/i.test(trimmed) ||
    /<html[\s>]/i.test(trimmed) ||
    /<body[\s>]/i.test(trimmed) ||
    /<canvas[\s>]/i.test(trimmed);

  if (isHtmlDoc) return trimmed;

  const isGame = runtime === 'game3d' || runtime === 'game2d';
  return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${runtime === 'game3d' ? 'Jogo 3D' : runtime === 'game2d' ? 'Jogo 2D' : 'App Web'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: ${isGame ? 'hidden' : 'auto'}; background: #0f172a; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; }
  </style>
</head>
<body>
${runtime === 'game2d' ? '<canvas id="gameCanvas" style="display:block;width:100%;height:100%;"></canvas>' : ''}
<script type="module">
${trimmed}
</script>
</body>
</html>`;
}

export async function compileMultiFilePreviewHtml(params: {
  files: StudioFileMap;
  entryFile?: string;
  runtime: StudioRuntime;
  injectTelemetryBridge?: boolean;
  telemetryBridgeScript?: string;
  assetBase?: string;
}): Promise<{ html: string; compileError?: string; auditIssues?: StudioDiagnosticIssue[] }> {
  const effectiveFiles: StudioFileMap =
    params.runtime === 'game3d'
      ? { ...getGame3DEngineFiles(), ...params.files }
      : params.files;

  const entryFile = params.entryFile && params.entryFile in effectiveFiles
    ? params.entryFile
    : 'index.html' in effectiveFiles
      ? 'index.html'
      : Object.keys(effectiveFiles)[0] || 'index.html';

  const auditIssues = auditMultiFilePreviewStatic(effectiveFiles, entryFile, params.runtime);
  const rawEntry = effectiveFiles[entryFile] || '';
  let html = wrapRawBrowserScriptIntoHtml(rawEntry, params.runtime);
  const inlinedCssPaths = new Set<string>();

  // 1. Inline local <link rel="stylesheet" href="..."> references from virtual files
  html = html.replace(/<link\b([^>]*?)>/gi, (fullMatch, attrs) => {
    const isStylesheet = /\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(attrs);
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!isStylesheet || !hrefMatch?.[1]) return fullMatch;
    const resolvedPath = resolveFileRef(hrefMatch[1], entryFile, effectiveFiles);
    if (!resolvedPath) return fullMatch;
    inlinedCssPaths.add(resolvedPath);
    const cssText = effectiveFiles[resolvedPath] || '';
    return `<style data-studio-file="${resolvedPath}">\n${cssText}\n</style>`;
  });

  // 1b. Auto-inject any virtual .css files that were created in the project but missed a <link> tag
  const unlinkedCssBlocks: string[] = [];
  for (const [filePath, fileContent] of Object.entries(effectiveFiles)) {
    if (filePath.toLowerCase().endsWith('.css') && !inlinedCssPaths.has(filePath) && fileContent.trim()) {
      unlinkedCssBlocks.push(`<style data-studio-auto-css="${filePath}">\n${fileContent}\n</style>`);
    }
  }
  if (unlinkedCssBlocks.length > 0) {
    const block = unlinkedCssBlocks.join('\n');
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${block}\n</head>`);
    } else {
      html = `${block}\n${html}`;
    }
  }

  // 1c. Inject zero-specificity safety CSS reset for 'web' builds so raw grey buttons,
  //     blue underlined links, or broken box-sizing never bleed through if a class is missed.
  if (params.runtime === 'web' && !html.includes('data-morph-safety-reset')) {
    const safetyReset = `<style data-morph-safety-reset="1">
:where(*, *::before, *::after) { box-sizing: border-box; }
:where(html) { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
:where(body) { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.5; background: #f8fafc; color: #0f172a; overflow-x: hidden; }
:where(img, picture, video) { max-width: 100%; display: block; }
:where(a) { color: inherit; text-decoration: none; }
:where(button, [role="button"], input[type="submit"], input[type="button"]) { font: inherit; color: inherit; background: transparent; border: 1px solid transparent; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
:where(button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible) { outline: 2px solid #2563eb; outline-offset: 2px; }
:where(input, select, textarea) { font: inherit; color: inherit; max-width: 100%; }
:where(input[type="range"]) { -webkit-appearance: none; appearance: none; background: transparent; cursor: pointer; }
:where(input[type="range"]::-webkit-slider-runnable-track) { height: 6px; border-radius: 999px; background: #cbd5e1; }
:where(input[type="range"]::-webkit-slider-thumb) { -webkit-appearance: none; appearance: none; width: 18px; height: 18px; margin-top: -6px; border-radius: 50%; background: var(--primary, var(--accent, #f59e0b)); border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,0.25); }
:where(select) { padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; }
:where(header a, header button, nav a, nav button) { text-decoration: none; }
@media (prefers-reduced-motion: reduce) { :where(*, *::before, *::after) { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
</style>`;
    if (/<head\b[^>]*>/i.test(html)) {
      html = html.replace(/<head\b[^>]*>/i, (m) => `${m}\n${safetyReset}`);
    } else {
      html = `${safetyReset}\n${html}`;
    }
  }

  // 2. Inline local SVG / asset references in <img src="./assets/...">
  html = html.replace(/(<img\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>)/gi, (full, pre, srcVal, post) => {
    const resolvedPath = resolveFileRef(srcVal, entryFile, effectiveFiles);
    if (!resolvedPath) return full;
    const assetText = (effectiveFiles[resolvedPath] || '').trim();
    if (!assetText) return full;
    if (assetText.startsWith('data:')) {
      return `${pre}${assetText}${post}`;
    }
    if (resolvedPath.endsWith('.svg')) {
      return `${pre}data:image/svg+xml;charset=utf-8,${encodeURIComponent(assetText)}${post}`;
    }
    return full;
  });

  // 3. Bundle external-src local scripts and inline module/ts scripts via VFS esbuild
  const collectedCssFromImports: string[] = [];
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const matches = Array.from(html.matchAll(scriptRegex));

  if (matches.length > 0) {
    let rebuilt = '';
    let lastIdx = 0;

    for (const m of matches) {
      const fullMatch = m[0];
      const attrs = m[1] || '';
      const body = m[2] || '';
      const start = m.index ?? 0;

      rebuilt += html.slice(lastIdx, start);
      lastIdx = start + fullMatch.length;

      const isImportMap = /type\s*=\s*["']importmap["']/i.test(attrs);
      if (isImportMap) {
        rebuilt += fullMatch;
        continue;
      }

      const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
      if (srcMatch?.[1]) {
        const resolvedScriptPath = resolveFileRef(srcMatch[1], entryFile, effectiveFiles);
        if (resolvedScriptPath) {
          const scriptText = effectiveFiles[resolvedScriptPath] || '';
          try {
            const bundled = await bundleVirtualScriptWithVfs(
              scriptText,
              resolvedScriptPath,
              effectiveFiles,
              collectedCssFromImports
            );
            rebuilt += `<script data-studio-file="${resolvedScriptPath}">\n${bundled}\n</script>`;
          } catch (err: any) {
            const firstErr = err?.errors?.[0];
            const loc = firstErr?.location;
            const locTag = loc ? `:${loc.line}:${loc.column}` : '';
            const lineCtx = loc?.lineText ? ` | linha: ${String(loc.lineText).trim().slice(0, 140)}` : '';
            const errFile = loc?.file && !loc.file.startsWith('<') ? loc.file.replace(/^morph-vfs:/, '') : resolvedScriptPath;
            const errText = String(firstErr?.text || err?.message || `Erro em ${resolvedScriptPath}`);
            const errMsg = `${errFile}${locTag}: ${errText}${lineCtx}`;
            return {
              html,
              compileError: errMsg,
              auditIssues: [
                {
                  id: `compile_${resolvedScriptPath}`,
                  severity: 'error',
                  source: 'compile',
                  filePath: errFile,
                  message: errMsg,
                },
                ...auditIssues,
              ],
            };
          }
        } else {
          rebuilt += fullMatch;
        }
        continue;
      }

      const isModuleOrTs =
        /type\s*=\s*["']module["']/i.test(attrs) ||
        /type\s*=\s*["']text\/(typescript|tsx|jsx)["']/i.test(attrs) ||
        /\bimport\s+[\s\S]*?\s+from\s+['"]/m.test(body);

      if (isModuleOrTs && body.trim().length > 0) {
        try {
          const inlineVirtualDir = entryFile.includes('/') ? path.posix.dirname(entryFile) : '';
          const inlineVirtualPath = inlineVirtualDir
            ? `${inlineVirtualDir}/__inline_entry__.tsx`
            : '__inline_entry__.tsx';
          const bundled = await bundleVirtualScriptWithVfs(
            body,
            entryFile.endsWith('.html') ? inlineVirtualPath : entryFile,
            effectiveFiles,
            collectedCssFromImports
          );
          rebuilt += `<script>\n${bundled}\n</script>`;
        } catch (err: any) {
          const firstErr = err?.errors?.[0];
          const loc = firstErr?.location;
          const locTag = loc ? `:${loc.line}:${loc.column}` : '';
          const lineCtx = loc?.lineText ? ` | linha: ${String(loc.lineText).trim().slice(0, 140)}` : '';
          const errMsg = `${String(firstErr?.text || err?.message || 'Erro de compilação JavaScript/TypeScript.')}${locTag}${lineCtx}`;
          return {
            html,
            compileError: errMsg,
            auditIssues: [
              { id: 'compile_inline', severity: 'error', source: 'compile', filePath: entryFile, message: errMsg },
              ...auditIssues,
            ],
          };
        }
      } else if (body.trim().length > 0) {
        try {
          await esbuild.transform(body, { loader: 'js' });
          rebuilt += fullMatch;
        } catch (err: any) {
          const firstErr = err?.errors?.[0];
          const loc = firstErr?.location;
          const locTag = loc ? `:${loc.line}:${loc.column}` : '';
          const lineCtx = loc?.lineText ? ` | linha: ${String(loc.lineText).trim().slice(0, 140)}` : '';
          const errMsg = `${String(firstErr?.text || err?.message || 'Erro de sintaxe JavaScript.')}${locTag}${lineCtx}`;
          return {
            html,
            compileError: errMsg,
            auditIssues: [
              { id: 'compile_syntax', severity: 'error', source: 'compile', filePath: entryFile, message: errMsg },
              ...auditIssues,
            ],
          };
        }
      } else {
        rebuilt += fullMatch;
      }
    }
    rebuilt += html.slice(lastIdx);
    html = rebuilt;
  }

  if (collectedCssFromImports.length > 0) {
    const extraStyle = `<style data-studio-bundled-css>\n${collectedCssFromImports.join('\n\n')}\n</style>`;
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${extraStyle}\n</head>`);
    } else {
      html = `${extraStyle}\n${html}`;
    }
  }

  const safeStorageShim = `<script data-morph-safe-storage>
(function(){
  var MAX_SYNC_BYTES = 262144;
  var syncTimer = null;
  var pendingExplicitClear = false;
  var pendingRemovedKeys = {};
  var activeStorageRef = null;
  var isDirty = false;
  function readSeed(){
    try {
      var seed = window.__MORPH_INITIAL_STORAGE__;
      if (seed && typeof seed === 'object' && !Array.isArray(seed)) return seed;
    } catch (e) {}
    return null;
  }
  function snapshotFrom(st){
    var out = {};
    try {
      for (var i = 0; i < st.length; i++) {
        var k = st.key(i);
        if (k !== null && k !== '__morph_storage_probe__' && k !== '__morph_pub_vid__') {
          out[String(k)] = String(st.getItem(k) || '');
        }
      }
    } catch (e) {}
    return out;
  }
  function emitSyncNow(){
    if (!isDirty || !activeStorageRef) return;
    if (!window.parent || window.parent === window) return;
    try {
      var snap = snapshotFrom(activeStorageRef);
      var removedKeys = Object.keys(pendingRemovedKeys);
      var explicitClear = pendingExplicitClear;
      var encoded = JSON.stringify(snap);
      if (encoded.length <= MAX_SYNC_BYTES) {
        window.parent.postMessage({
          source: 'morph-studio-preview',
          type: 'storage_sync',
          storage: snap,
          explicitClear: explicitClear,
          removedKeys: removedKeys
        }, '*');
        pendingExplicitClear = false;
        pendingRemovedKeys = {};
        isDirty = false;
      }
    } catch (e) {}
  }
  function scheduleSync(st){
    try {
      activeStorageRef = st;
      isDirty = true;
      if (!window.parent || window.parent === window) return;
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(function(){
        syncTimer = null;
        emitSyncNow();
      }, 60);
    } catch (e) {}
  }
  try {
    window.addEventListener('pagehide', emitSyncNow);
    window.addEventListener('beforeunload', emitSyncNow);
  } catch (e) {}
  function makeMemStorage(seed, notifyHost){
    var store = Object.create(null);
    if (seed) {
      Object.keys(seed).forEach(function(k){
        store[String(k)] = String(seed[k]);
      });
    }
    var api = {
      getItem: function(k){ return Object.prototype.hasOwnProperty.call(store, String(k)) ? store[String(k)] : null; },
      setItem: function(k, v){
        var key = String(k);
        store[key] = String(v);
        if (notifyHost) {
          delete pendingRemovedKeys[key];
          scheduleSync(api);
        }
      },
      removeItem: function(k){
        var key = String(k);
        delete store[key];
        if (notifyHost) {
          pendingRemovedKeys[key] = true;
          scheduleSync(api);
        }
      },
      clear: function(){
        store = Object.create(null);
        if (notifyHost) {
          pendingExplicitClear = true;
          pendingRemovedKeys = {};
          scheduleSync(api);
        }
      },
      key: function(i){ return Object.keys(store)[i] || null; },
      get length(){ return Object.keys(store).length; }
    };
    return api;
  }
  var initialSeed = readSeed();
  ['localStorage', 'sessionStorage'].forEach(function(name){
    var isLocal = name === 'localStorage';
    try {
      var st = window[name];
      var probe = '__morph_storage_probe__';
      st.setItem(probe, '1');
      st.removeItem(probe);
      if (isLocal && initialSeed) {
        Object.keys(initialSeed).forEach(function(k){
          try { if (st.getItem(k) === null) st.setItem(k, String(initialSeed[k])); } catch (e) {}
        });
      }
      if (isLocal && window.parent && window.parent !== window) {
        var origSet = st.setItem.bind(st);
        var origRemove = st.removeItem.bind(st);
        var origClear = st.clear.bind(st);
        st.setItem = function(k, v){
          var key = String(k);
          origSet(key, v);
          if (key !== probe) {
            delete pendingRemovedKeys[key];
            scheduleSync(st);
          }
        };
        st.removeItem = function(k){
          var key = String(k);
          origRemove(key);
          if (key !== probe) {
            pendingRemovedKeys[key] = true;
            scheduleSync(st);
          }
        };
        st.clear = function(){
          origClear();
          pendingExplicitClear = true;
          pendingRemovedKeys = {};
          scheduleSync(st);
        };
      }
    } catch (err) {
      try {
        Object.defineProperty(window, name, {
          value: makeMemStorage(isLocal ? initialSeed : null, isLocal),
          configurable: true
        });
      } catch (e2) {}
    }
  });
})();
</script>`;

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n${safeStorageShim}`);
  } else {
    html = `${safeStorageShim}\n${html}`;
  }

  if (params.assetBase) {
    const assetBaseTag = `<script data-morph-asset-base>window.__MORPH_ASSET_BASE__=${JSON.stringify(params.assetBase.replace(/\/+$/, ''))};</script>`;
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>\n${assetBaseTag}`);
    } else {
      html = `${assetBaseTag}\n${html}`;
    }
  }

  if (params.injectTelemetryBridge && params.telemetryBridgeScript) {
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head([^>]*)>/i, `<head$1>${params.telemetryBridgeScript}`);
    } else {
      html = `${params.telemetryBridgeScript}\n${html}`;
    }
  }

  html = injectStudioPreviewNavGuard(html);

  return { html, auditIssues };
}

export function writeMultiFileSandboxDir(runDir: string, files: StudioFileMap): void {
  const resolvedRoot = path.resolve(runDir);
  for (const [rawPath, content] of Object.entries(files)) {
    const safeRel = normalizeServerFilePath(rawPath);
    if (!safeRel) continue;
    const dest = path.resolve(resolvedRoot, safeRel);
    if (!dest.startsWith(resolvedRoot + path.sep)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf8');
  }
}
