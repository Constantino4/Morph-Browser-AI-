import { GoogleGenAI } from '@google/genai';
import * as fs from 'fs';
import * as path from 'path';
import { chromium, type Browser } from 'playwright';

export interface GeneratedMediaRecord {
  id: string;
  title: string;
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3';
  width: number;
  height: number;
  pngBuffer: Buffer;
  svgSource?: string;
  createdAt: number;
}

const MAX_STORED_IMAGES = 35;
const generatedMediaStore = new Map<string, GeneratedMediaRecord>();

let sharedMediaBrowserPromise: Promise<Browser> | null = null;

function resolveChromiumExecutable(): string | undefined {
  try {
    const defaultExec = chromium.executablePath();
    if (defaultExec && fs.existsSync(defaultExec)) {
      return defaultExec;
    }
  } catch {}

  const candidates = [
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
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
    } catch {}
  }
  return undefined;
}

async function getRenderBrowser(): Promise<Browser> {
  if (!sharedMediaBrowserPromise) {
    const executablePath = resolveChromiumExecutable();
    sharedMediaBrowserPromise = chromium
      .launch({
        ...(executablePath ? { executablePath } : {}),
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      })
      .then((b) => {
        b.on('disconnected', () => {
          sharedMediaBrowserPromise = null;
        });
        return b;
      })
      .catch((err) => {
        sharedMediaBrowserPromise = null;
        throw err;
      });
  }
  return sharedMediaBrowserPromise;
}

function getDimensionsForAspect(aspectRatio?: string): {
  ratio: '1:1' | '16:9' | '9:16' | '4:3';
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '16:9':
      return { ratio: '16:9', width: 1280, height: 720 };
    case '9:16':
      return { ratio: '9:16', width: 720, height: 1280 };
    case '4:3':
      return { ratio: '4:3', width: 1024, height: 768 };
    default:
      return { ratio: '1:1', width: 1024, height: 1024 };
  }
}

export function getGeneratedMedia(id: string): GeneratedMediaRecord | undefined {
  return generatedMediaStore.get(id);
}

function storeMediaRecord(record: GeneratedMediaRecord) {
  generatedMediaStore.set(record.id, record);
  if (generatedMediaStore.size > MAX_STORED_IMAGES) {
    const oldestKey = generatedMediaStore.keys().next().value;
    if (oldestKey) generatedMediaStore.delete(oldestKey);
  }
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/```(?:html|svg|xml)?\s*([\s\S]*?)```/i);
  return (match ? match[1] : trimmed).trim();
}

export async function generateVisualGraphic(params: {
  prompt: string;
  aspectRatio?: string;
  style?: string;
  includeDataUri?: boolean;
  outputFormat?: 'png' | 'jpeg';
  compactSize?: boolean;
}): Promise<{
  id: string;
  url: string;
  svgUrl?: string;
  dataUrl?: string;
  svgSource?: string;
  title: string;
  prompt: string;
  width: number;
  height: number;
  aspectRatio: string;
  modeNote: string;
}> {
  const cleanPrompt = String(params.prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('Descrição da imagem não pode estar vazia.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor. Verifica em Settings > Secrets.');
  }

  const baseDims = getDimensionsForAspect(params.aspectRatio);
  const scale = params.compactSize ? 0.625 : 1;
  const ratio = baseDims.ratio;
  const width = Math.round(baseDims.width * scale);
  const height = Math.round(baseDims.height * scale);
  const styleHint = params.style ? `Estilo pretendido: ${params.style}.` : '';

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const designPrompt = [
    `És um diretor de arte e ilustrador vetorial sénior.`,
    `Cria um documento HTML5 completo e autocontido (SEM URLs externos) que renderize a composição visual pedida no tamanho exato ${width}x${height}px.`,
    `Pedido: "${cleanPrompt}".`,
    styleHint,
    `Regras obrigatórias:`,
    `1. <body style="margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden;"> com fundo artístico rico, profundidade e gradientes cinematográficos.`,
    `2. Usa um <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"> elegante e limpo (20 a 42 elementos vetoriais bem compostos: sombras, reflexos, gradientes <defs> lineares/radiais e silhuetas expressivas) com aspeto editorial premium.`,
    `3. Nunca coloques texto placeholder ("Lorem ipsum", "Mockup") nem etiquetas genéricas.`,
    `4. Responde APENAS com o código HTML/SVG (<!DOCTYPE html>...</html>), sem explicações.`,
  ].join('\n');

  const callGeminiHtml = async () =>
    ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: designPrompt,
      config: {
        maxOutputTokens: 2200,
      },
    });

  let rawHtml = '';
  let usedFallback = false;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response: any = await Promise.race([
        callGeminiHtml(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Tempo limite ao desenhar composição visual.')), 22000)
        ),
      ]);
      const candidate = stripMarkdownFences(response.text || '');
      if (candidate && (candidate.includes('<svg') || candidate.includes('<html') || candidate.includes('<div'))) {
        rawHtml = candidate;
        break;
      }
    } catch (err: any) {
      const msg = String(err?.message || err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand') || msg.includes('Tempo limite');
      console.info(`[media-service] Gemini attempt ${attempt} fallback:`, msg.slice(0, 140));
      if (isTransient && attempt < 2) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      break;
    }
  }

  if (!rawHtml) {
    usedFallback = true;
    rawHtml = buildProceduralStudioHtml(cleanPrompt, width, height, params.style);
  }

  const fullHtml = rawHtml.toLowerCase().includes('<html')
    ? rawHtml
    : `<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0;padding:0}html,body{width:${width}px;height:${height}px;overflow:hidden;}</style></head><body>${rawHtml}</body></html>`;

  const svgMatch = fullHtml.match(/<svg[\s\S]*?<\/svg>/i);
  const browser = await getRenderBrowser();
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });

  try {
    await context.route('**/*', (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('about:')) {
        return route.continue();
      }
      return route.abort();
    });
    const page = await context.newPage();
    await page.setContent(fullHtml, { waitUntil: 'domcontentloaded', timeout: 8000 });
    await page.waitForTimeout(120);
    const useJpeg = params.outputFormat === 'jpeg';
    const pngBuffer = await page.screenshot({
      type: useJpeg ? 'jpeg' : 'png',
      ...(useJpeg ? { quality: 84 } : {}),
      clip: { x: 0, y: 0, width, height },
    });

    const id = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const title = cleanPrompt.slice(0, 80);

    storeMediaRecord({
      id,
      title,
      prompt: cleanPrompt,
      aspectRatio: ratio,
      width,
      height,
      pngBuffer,
      svgSource: svgMatch ? svgMatch[0] : undefined,
      createdAt: Date.now(),
    });

    const svgText = svgMatch ? svgMatch[0] : undefined;
    const mimeOut = useJpeg ? 'image/jpeg' : 'image/png';
    const dataUrl = params.includeDataUri
      ? `data:${mimeOut};base64,${pngBuffer.toString('base64')}`
      : undefined;

    return {
      id,
      url: `/api/media/generated/${id}`,
      svgUrl: svgText ? `/api/media/generated/${id}?format=svg` : undefined,
      ...(dataUrl ? { dataUrl } : {}),
      ...(params.includeDataUri && svgText ? { svgSource: svgText } : {}),
      title,
      prompt: cleanPrompt,
      width,
      height,
      aspectRatio: ratio,
      modeNote: usedFallback
        ? 'Composição vetorial renderizada em alta definição (motor local).'
        : 'Composição visual e gráfica renderizada em alta definição.',
    };
  } finally {
    await context.close().catch(() => {});
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildProceduralStudioHtml(prompt: string, width: number, height: number, style?: string): string {
  let hash = 2166136261;
  for (let i = 0; i < prompt.length; i++) {
    hash ^= prompt.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hueA = Math.abs(hash) % 360;
  const hueB = (hueA + 38) % 360;
  const hueAccent = (hueA + 150) % 360;
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);
  const minDim = Math.min(width, height);
  const rOuter = Math.round(minDim * 0.31);
  const rInner = Math.round(minDim * 0.19);
  const cardW = Math.round(minDim * 0.44);
  const cardH = Math.round(minDim * 0.3);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    html,body{width:${width}px;height:${height}px;overflow:hidden;background:#09090b;}
  </style>
</head>
<body>
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="hsl(${hueA}, 52%, 18%)"/>
        <stop offset="55%" stop-color="hsl(${hueB}, 44%, 12%)"/>
        <stop offset="100%" stop-color="#09090b"/>
      </linearGradient>
      <radialGradient id="orbGlow" cx="50%" cy="46%" r="54%">
        <stop offset="0%" stop-color="hsl(${hueAccent}, 82%, 62%)" stop-opacity="0.42"/>
        <stop offset="55%" stop-color="hsl(${hueA}, 72%, 50%)" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="surfaceGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="hsl(${hueAccent}, 82%, 68%)"/>
        <stop offset="100%" stop-color="hsl(${hueA}, 74%, 52%)"/>
      </linearGradient>
      <linearGradient id="glassCard" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="rgba(255,255,255,0.16)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0.03)"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#bgGrad)"/>
    <rect width="${width}" height="${height}" fill="url(#orbGlow)"/>
    <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="none" stroke="url(#surfaceGrad)" stroke-width="2" opacity="0.35"/>
    <circle cx="${cx}" cy="${cy}" r="${Math.round(rOuter * 1.28)}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1" stroke-dasharray="10 10"/>
    <rect x="${cx - Math.round(cardW * 0.56)}" y="${cy - Math.round(cardH * 0.52)}" width="${cardW}" height="${cardH}" rx="22" fill="url(#glassCard)" stroke="rgba(255,255,255,0.16)" stroke-width="1.5" transform="rotate(-7 ${cx} ${cy})"/>
    <rect x="${cx - Math.round(cardW * 0.44)}" y="${cy - Math.round(cardH * 0.42)}" width="${cardW}" height="${cardH}" rx="22" fill="hsl(${hueA}, 46%, 16%)" fill-opacity="0.92" stroke="url(#surfaceGrad)" stroke-width="2"/>
    <circle cx="${cx - Math.round(cardW * 0.14)}" cy="${cy - Math.round(cardH * 0.04)}" r="${Math.round(rInner * 0.42)}" fill="url(#surfaceGrad)" opacity="0.9"/>
    <rect x="${cx + Math.round(cardW * 0.02)}" y="${cy - Math.round(cardH * 0.18)}" width="${Math.round(cardW * 0.34)}" height="12" rx="6" fill="rgba(248,250,252,0.78)"/>
    <rect x="${cx + Math.round(cardW * 0.02)}" y="${cy - Math.round(cardH * 0.02)}" width="${Math.round(cardW * 0.24)}" height="10" rx="5" fill="rgba(248,250,252,0.36)"/>
    <rect x="${cx + Math.round(cardW * 0.02)}" y="${cy + Math.round(cardH * 0.14)}" width="${Math.round(cardW * 0.18)}" height="14" rx="7" fill="url(#surfaceGrad)" opacity="0.9"/>
  </svg>
</body>
</html>`;
}

export function isSafePublicMediaUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
