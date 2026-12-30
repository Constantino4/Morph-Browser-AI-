import * as fs from 'fs';
import * as path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  normalizeWorkshopAssets,
  SKY_PRESETS,
  type WorkshopAssetsConfig,
  type EnvironmentSkyPreset,
} from '../src/utils/workshopAssets';

export type WorkshopAiAction = 'analyze_photo' | 'suggest_pack' | 'refine';

export interface WorkshopAiRequest {
  action: WorkshopAiAction;
  prompt?: string;
  imageDataUrl?: string;
  imageUrl?: string;
  currentConfig?: Partial<WorkshopAssetsConfig>;
  targetGameTitle?: string;
}

export interface WorkshopAiResponse {
  explanation: string;
  suggestedTitle: string;
  patch: Partial<WorkshopAssetsConfig>;
  mergedConfig: WorkshopAssetsConfig;
}

const WORKSHOP_AI_SCHEMA = {
  type: 'object',
  properties: {
    explanation: {
      type: 'string',
      description: 'Explicação curta em português (1 a 3 frases) do que foi analisado ou melhorado.',
    },
    suggestedTitle: {
      type: 'string',
      description: 'Nome curto e criativo para o pacote ou personagem.',
    },
    character: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        renderMode: { type: 'string', enum: ['photo25d', 'pbr3d'] },
        skinColor: { type: 'string', description: 'Hex #rrggbb' },
        hairColor: { type: 'string', description: 'Hex #rrggbb' },
        shirtColor: { type: 'string', description: 'Hex #rrggbb' },
        vestColor: { type: 'string', description: 'Hex #rrggbb' },
        pantsColor: { type: 'string', description: 'Hex #rrggbb' },
        shoeColor: { type: 'string', description: 'Hex #rrggbb' },
        clothRoughness: { type: 'number' },
        accessoryVest: { type: 'boolean' },
        accessorySunglasses: { type: 'boolean' },
        accessoryBraids: { type: 'boolean' },
        accessoryWatch: { type: 'boolean' },
        accessoryBackpack: { type: 'boolean' },
        accessoryCap: { type: 'boolean' },
      },
    },
    vehicle: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        bodyStyle: { type: 'string', enum: ['sedan', 'sport', 'suv'] },
        bodyColor: { type: 'string', description: 'Hex #rrggbb' },
        accentColor: { type: 'string', description: 'Hex #rrggbb' },
        paintMetalness: { type: 'number' },
        paintRoughness: { type: 'number' },
        headlightsOn: { type: 'boolean' },
        headlightColor: { type: 'string', description: 'Hex #rrggbb' },
      },
    },
    obstacle: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        style: { type: 'string', enum: ['barrier', 'lamppost', 'cone', 'bollard', 'crate', 'tree'] },
        primaryColor: { type: 'string', description: 'Hex #rrggbb' },
        stripeColor: { type: 'string', description: 'Hex #rrggbb' },
        weathering: { type: 'number' },
        emissiveOn: { type: 'boolean' },
      },
    },
    environment: {
      type: 'object',
      properties: {
        skyPreset: { type: 'string', enum: ['day', 'sunset', 'dusk', 'night'] },
        roadStyle: { type: 'string', enum: ['mountain', 'city', 'coastal', 'highway'] },
        fogColor: { type: 'string', description: 'Hex #rrggbb' },
        fogDensity: { type: 'number' },
        keyLightColor: { type: 'string', description: 'Hex #rrggbb' },
        keyLightIntensity: { type: 'number' },
        hemiIntensity: { type: 'number' },
        rimLightIntensity: { type: 'number' },
      },
    },
    audio: {
      type: 'object',
      properties: {
        ambiencePreset: { type: 'string', enum: ['mountain_breeze', 'city_night', 'ocean_wave', 'action_pulse', 'silent'] },
        musicEnabled: { type: 'boolean' },
        sfxEnabled: { type: 'boolean' },
        voiceName: { type: 'string', enum: ['Fenrir', 'Kore', 'Puck', 'Charon', 'Zephyr'] },
        voiceLineText: { type: 'string' },
        voiceStyle: { type: 'string' },
      },
    },
  },
  required: ['explanation', 'suggestedTitle'],
};

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!m) return null;
  const mimeType = m[1] === 'image/jpg' ? 'image/jpeg' : m[1];
  return { mimeType, data: m[2] };
}

function readLocalPublicAsset(urlPath: string): { mimeType: string; data: string } | null {
  const clean = urlPath.trim().split('?')[0];
  if (!clean.startsWith('/assets/workshop/') && !clean.startsWith('/assets/aistudio/')) {
    return null;
  }
  const normalized = path.posix.normalize(clean);
  if (!normalized.startsWith('/assets/')) return null;
  const diskPath = path.resolve(process.cwd(), 'public', normalized.slice(1));
  const publicRoot = path.resolve(process.cwd(), 'public', 'assets');
  if (!diskPath.startsWith(publicRoot) || !fs.existsSync(diskPath)) return null;
  const stat = fs.statSync(diskPath);
  if (!stat.isFile() || stat.size > 5_000_000) return null;
  const ext = path.extname(diskPath).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { mimeType, data: fs.readFileSync(diskPath).toString('base64') };
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('Chave GEMINI_API_KEY não configurada no servidor.') as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mergeWorkshopConfig(base: WorkshopAssetsConfig, patch: Partial<WorkshopAssetsConfig>): WorkshopAssetsConfig {
  const skyPresetCandidate = patch.environment?.skyPreset as EnvironmentSkyPreset | undefined;
  const skyDefaults =
    skyPresetCandidate && SKY_PRESETS[skyPresetCandidate]
      ? {
          skyImageUrl: SKY_PRESETS[skyPresetCandidate].defaultSkyImage,
          fogColor: SKY_PRESETS[skyPresetCandidate].fogColor,
          fogDensity: SKY_PRESETS[skyPresetCandidate].fogDensity,
          keyLightColor: SKY_PRESETS[skyPresetCandidate].keyLightColor,
          keyLightIntensity: SKY_PRESETS[skyPresetCandidate].keyLightIntensity,
          hemiIntensity: SKY_PRESETS[skyPresetCandidate].hemiIntensity,
          rimLightIntensity: SKY_PRESETS[skyPresetCandidate].rimLightIntensity,
          roadStyle: SKY_PRESETS[skyPresetCandidate].defaultRoadStyle,
        }
      : {};

  return normalizeWorkshopAssets({
    ...base,
    character: {
      ...base.character,
      ...(patch.character || {}),
      photoUrl:
        patch.character && Object.prototype.hasOwnProperty.call(patch.character, 'photoUrl')
          ? patch.character.photoUrl
          : base.character.photoUrl,
    },
    vehicle: {
      ...base.vehicle,
      ...(patch.vehicle || {}),
    },
    obstacle: {
      ...base.obstacle,
      ...(patch.obstacle || {}),
    },
    environment: {
      ...base.environment,
      ...skyDefaults,
      ...(patch.environment || {}),
      skyImageUrl:
        patch.environment && Object.prototype.hasOwnProperty.call(patch.environment, 'skyImageUrl')
          ? patch.environment.skyImageUrl
          : skyDefaults.skyImageUrl || base.environment.skyImageUrl,
    },
    audio: {
      ...base.audio,
      ...(patch.audio || {}),
      voiceAudioDataUrl: base.audio.voiceAudioDataUrl,
    },
  });
}

export async function runWorkshopAi(req: WorkshopAiRequest): Promise<WorkshopAiResponse> {
  const ai = getAiClient();
  const baseConfig = normalizeWorkshopAssets(req.currentConfig);
  const action: WorkshopAiAction = req.action;

  const systemInstruction = `És o Diretor de Arte 3D AAA da Oficina 3D do Estúdio (inspirado em Unity HDRP e Unreal Engine 5).
Responde SEMPRE em JSON válido seguindo o schema fornecido, com explicações curtas e claras em português.
Regras:
- Cores SEMPRE em hexadecimal #rrggbb realista (evita néon artificial salvo se pedido).
- Escolhe skyPreset entre day, sunset, dusk, night e roadStyle entre mountain, city, coastal, highway.
- Escolhe acessórios do personagem (vest, sunglasses, braids, watch, backpack, cap) que correspondam à foto ou pedido.
- Mantém coerência cinematográfica entre personagem, veículo, obstáculos e iluminação.`;

  const promptText = String(req.prompt || '').trim();
  let imagePayload: { mimeType: string; data: string } | null = null;
  if (req.imageDataUrl) {
    imagePayload = parseDataUrl(req.imageDataUrl);
  } else if (req.imageUrl) {
    imagePayload = readLocalPublicAsset(req.imageUrl);
  }

  let userText = '';
  if (action === 'analyze_photo') {
    userText = `Analisa esta imagem com rigor artístico de jogo 3D AAA (Free Fire / GTA / Unreal Engine 5).
Converte a pessoa/tema visível numa personagem 3D ARTICULADA COM OSSOS (define SEMPRE renderMode: "pbr3d").
Extrai com máxima fidelidade os tons hex reais de pele, cabelo, camiseta/top, colete/jaqueta, calça e ténis.
Ativa os acessórios que realmente aparecem na imagem (accessoryVest, accessorySunglasses, accessoryBraids, accessoryWatch, accessoryBackpack, accessoryCap).
Escolhe também um cenário coerente (skyPreset, roadStyle, neblina, iluminação 3 pontos, ambiencePreset e voz).
${promptText ? `Pedido extra do utilizador: ${promptText}` : ''}`;
  } else if (action === 'suggest_pack') {
    userText = `Cria uma configuração 3D ÚNICA e fiel ao pedido do utilizador (ZERO padrões genéricos repetidos!), com personagem 3D ARTICULADA (renderMode: "pbr3d"), veículo, obstáculo/objeto, iluminação cinematográfica e áudio ambiente coerentes:
"${promptText || 'Corrida urbana realista de ação ao pôr do sol estilo GTA / Free Fire'}"
${req.targetGameTitle ? `Jogo alvo: "${req.targetGameTitle}".` : ''}
Cria cores, nome, acessórios, veículo e atmosfera 100% ajustados ao pedido.`;
  } else {
    userText = `Aplica APENAS os detalhes pedidos pelo utilizador à configuração 3D atual, preservando tudo o que não foi pedido para mudar:
"${promptText || 'Melhora o realismo, o contraste da iluminação e os materiais PBR.'}"
Mantém renderMode: "pbr3d" salvo se o utilizador pedir explicitamente outra coisa.
Configuração atual: ${JSON.stringify(baseConfig)}`;
  }

  const input: string | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> =
    imagePayload
      ? [
          { type: 'image', mime_type: imagePayload.mimeType, data: imagePayload.data },
          { type: 'text', text: userText },
        ]
      : userText;

  let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
  let lastErr: unknown = null;
  for (const model of ['gemini-4-hydrogen', 'gemini-helium'] as const) {
    try {
      interaction = await ai.interactions.create({
        model,
        system_instruction: systemInstruction,
        input,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: WORKSHOP_AI_SCHEMA,
        },
      });
      break;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!/503|429|high demand|overloaded|UNAVAILABLE/i.test(msg)) {
        throw err;
      }
    }
  }
  if (!interaction) {
    throw lastErr instanceof Error ? lastErr : new Error('Serviço Gemini temporariamente ocupado.');
  }

  const rawText = interaction.output_text || '';
  if (!rawText.trim()) {
    throw new Error('A IA não devolveu nenhuma sugestão. Tenta novamente.');
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('Resposta da IA em formato inválido.');
    }
    parsed = JSON.parse(rawText.slice(start, end + 1));
  }

  const patch: Partial<WorkshopAssetsConfig> = {};
  if (parsed.character && typeof parsed.character === 'object') patch.character = parsed.character;
  if (parsed.vehicle && typeof parsed.vehicle === 'object') patch.vehicle = parsed.vehicle;
  if (parsed.obstacle && typeof parsed.obstacle === 'object') patch.obstacle = parsed.obstacle;
  if (parsed.environment && typeof parsed.environment === 'object') patch.environment = parsed.environment;
  if (parsed.audio && typeof parsed.audio === 'object') patch.audio = parsed.audio;

  const mergedConfig = mergeWorkshopConfig(baseConfig, patch);
  return {
    explanation: String(parsed.explanation || 'Sugestão pronta para aplicar na Oficina 3D.').trim(),
    suggestedTitle: String(parsed.suggestedTitle || mergedConfig.character.name).trim().slice(0, 64),
    patch,
    mergedConfig,
  };
}
