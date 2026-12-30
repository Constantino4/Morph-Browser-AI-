import type { StudioFileMap } from '../types/agent';

export type WorkshopCategory = 'character' | 'vehicle' | 'obstacle' | 'environment';
export type CharacterAnimationId = 'idle' | 'walk' | 'run' | 'jump';
export type CharacterRenderMode = 'photo25d' | 'pbr3d';
export type CharacterCutoutMode = 'auto' | 'key' | 'soft';
export type VehicleBodyStyle = 'sedan' | 'sport' | 'suv';
export type ObstacleStyle = 'barrier' | 'lamppost' | 'cone' | 'bollard' | 'crate' | 'tree';
export type EnvironmentSkyPreset = 'day' | 'sunset' | 'dusk' | 'night';
export type EnvironmentRoadStyle = 'mountain' | 'city' | 'coastal' | 'highway';
export type AudioAmbiencePreset = 'mountain_breeze' | 'city_night' | 'ocean_wave' | 'action_pulse' | 'silent';
export type WorkshopVoiceId = 'Fenrir' | 'Kore' | 'Puck' | 'Charon' | 'Zephyr';

export interface WorkshopCharacterConfig {
  name: string;
  renderMode: CharacterRenderMode;
  photoUrl?: string;
  cutoutMode: CharacterCutoutMode;
  skinColor: string;
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  shoeColor: string;
  vestColor: string;
  scale: number; // 0.75 - 1.4
  animation: CharacterAnimationId;
  speedMultiplier: number; // 0.6 - 1.6
  clothRoughness: number; // 0.25 - 0.95
  accessoryVest: boolean;
  accessorySunglasses: boolean;
  accessoryBraids: boolean;
  accessoryWatch: boolean;
  accessoryBackpack: boolean;
  accessoryCap: boolean;
}

export interface WorkshopVehicleConfig {
  name: string;
  bodyStyle: VehicleBodyStyle;
  bodyColor: string;
  accentColor: string;
  wheelScale: number; // 0.75 - 1.35
  paintMetalness: number; // 0.1 - 0.98
  paintRoughness: number; // 0.08 - 0.85
  headlightsOn: boolean;
  headlightColor: string;
  skinUrl?: string;
}

export interface WorkshopObstacleConfig {
  name: string;
  style: ObstacleStyle;
  primaryColor: string;
  stripeColor: string;
  scale: number; // 0.7 - 1.5
  weathering: number; // 0.0 - 1.0
  emissiveOn: boolean;
}

export interface WorkshopEnvironmentConfig {
  skyPreset: EnvironmentSkyPreset;
  roadStyle: EnvironmentRoadStyle;
  skyImageUrl?: string;
  customTextureUrl?: string;
  fogColor: string;
  fogDensity: number; // 0.002 - 0.025
  keyLightColor: string;
  keyLightIntensity: number; // 0.8 - 4.0
  hemiIntensity: number; // 0.4 - 2.2
  rimLightIntensity: number; // 0.0 - 3.0
}

export interface WorkshopAudioConfig {
  ambiencePreset: AudioAmbiencePreset;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  volume: number; // 0.0 - 1.0
  voiceName: WorkshopVoiceId;
  voiceLineText: string;
  voiceStyle: string;
  voiceAudioDataUrl?: string;
}

export interface WorkshopAssetsConfig {
  version: number;
  updatedAt: number;
  character: WorkshopCharacterConfig;
  vehicle: WorkshopVehicleConfig;
  obstacle: WorkshopObstacleConfig;
  environment: WorkshopEnvironmentConfig;
  audio: WorkshopAudioConfig;
}

export const WORKSHOP_JSON_PATH = 'src/game/workshop-assets.json';
export const WORKSHOP_JS_PATH = 'src/game/workshopAssets.js';

export const SKY_PRESETS: Record<
  EnvironmentSkyPreset,
  {
    label: string;
    skyTop: string;
    skyHorizon: string;
    fogColor: string;
    fogDensity: number;
    keyLightColor: string;
    keyLightIntensity: number;
    hemiIntensity: number;
    rimLightIntensity: number;
    ambientTint: string;
    defaultSkyImage: string;
    defaultRoadStyle: EnvironmentRoadStyle;
  }
> = {
  day: {
    label: 'Costa ensolarada',
    skyTop: '#2b6cb0',
    skyHorizon: '#cfe8ff',
    fogColor: '#bfdcf5',
    fogDensity: 0.0045,
    keyLightColor: '#fff5e1',
    keyLightIntensity: 2.9,
    hemiIntensity: 1.35,
    rimLightIntensity: 1.1,
    ambientTint: '#dbeafe',
    defaultSkyImage: '/assets/workshop/sky_coastal_day.jpg',
    defaultRoadStyle: 'coastal',
  },
  sunset: {
    label: 'Serra dourada',
    skyTop: '#2d3a68',
    skyHorizon: '#f59e56',
    fogColor: '#c98862',
    fogDensity: 0.0055,
    keyLightColor: '#ffcf96',
    keyLightIntensity: 3.1,
    hemiIntensity: 1.05,
    rimLightIntensity: 1.65,
    ambientTint: '#fed7aa',
    defaultSkyImage: '/assets/workshop/sky_mountain_sunset.jpg',
    defaultRoadStyle: 'mountain',
  },
  dusk: {
    label: 'Crepúsculo',
    skyTop: '#161f3b',
    skyHorizon: '#6d5488',
    fogColor: '#3a3457',
    fogDensity: 0.0075,
    keyLightColor: '#b7c7ff',
    keyLightIntensity: 2.0,
    hemiIntensity: 0.8,
    rimLightIntensity: 1.85,
    ambientTint: '#c7d2fe',
    defaultSkyImage: '/assets/workshop/sky_night_city.jpg',
    defaultRoadStyle: 'highway',
  },
  night: {
    label: 'Noite urbana',
    skyTop: '#070b14',
    skyHorizon: '#162440',
    fogColor: '#0e1729',
    fogDensity: 0.0085,
    keyLightColor: '#a8c7ff',
    keyLightIntensity: 1.6,
    hemiIntensity: 0.65,
    rimLightIntensity: 2.2,
    ambientTint: '#93c5fd',
    defaultSkyImage: '/assets/workshop/sky_night_city.jpg',
    defaultRoadStyle: 'city',
  },
};

export function createDefaultWorkshopAssets(): WorkshopAssetsConfig {
  return {
    version: 2,
    updatedAt: Date.now(),
    character: {
      name: 'Herói Tático da Serra',
      renderMode: 'pbr3d',
      photoUrl: undefined,
      cutoutMode: 'auto',
      skinColor: '#6f462f',
      hairColor: '#161210',
      shirtColor: '#f1f5f9',
      pantsColor: '#1e3a5f',
      shoeColor: '#f8fafc',
      vestColor: '#254a73',
      scale: 1.0,
      animation: 'run',
      speedMultiplier: 1.0,
      clothRoughness: 0.78,
      accessoryVest: true,
      accessorySunglasses: true,
      accessoryBraids: true,
      accessoryWatch: true,
      accessoryBackpack: false,
      accessoryCap: false,
    },
    vehicle: {
      name: 'Coupé GT Metálico',
      bodyStyle: 'sport',
      bodyColor: '#b91c1c',
      accentColor: '#e2e8f0',
      wheelScale: 1.04,
      paintMetalness: 0.82,
      paintRoughness: 0.19,
      headlightsOn: true,
      headlightColor: '#fef08a',
    },
    obstacle: {
      name: 'Barreira Jersey Urbana',
      style: 'barrier',
      primaryColor: '#d97706',
      stripeColor: '#f8fafc',
      scale: 1.0,
      weathering: 0.45,
      emissiveOn: true,
    },
    environment: {
      skyPreset: 'sunset',
      roadStyle: 'mountain',
      skyImageUrl: '/assets/workshop/sky_mountain_sunset.jpg',
      fogColor: '#c98862',
      fogDensity: 0.0055,
      keyLightColor: '#ffcf96',
      keyLightIntensity: 3.1,
      hemiIntensity: 1.05,
      rimLightIntensity: 1.65,
    },
    audio: {
      ambiencePreset: 'mountain_breeze',
      musicEnabled: true,
      sfxEnabled: true,
      volume: 0.65,
      voiceName: 'Fenrir',
      voiceLineText: 'Vamos dominar esta estrada!',
      voiceStyle: 'Energético e confiante, estilo herói de ação',
    },
  };
}

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeHex(value: unknown, fallback: string): string {
  const s = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function safeAssetUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const s = value.trim();
  if (!s) return undefined;
  if (s.startsWith('/assets/')) return s;
  if (/^data:image\/(png|jpe?g|webp);base64,/i.test(s) && s.length < 4_500_000) return s;
  if (/^https?:\/\//i.test(s)) return s;
  return undefined;
}

export function normalizeWorkshopAssets(
  input: Partial<WorkshopAssetsConfig> | null | undefined
): WorkshopAssetsConfig {
  const def = createDefaultWorkshopAssets();
  if (!input || typeof input !== 'object') return def;

  const ch = (input.character || {}) as Partial<WorkshopCharacterConfig>;
  const vh = (input.vehicle || {}) as Partial<WorkshopVehicleConfig>;
  const ob = (input.obstacle || {}) as Partial<WorkshopObstacleConfig>;
  const en = (input.environment || {}) as Partial<WorkshopEnvironmentConfig>;
  const au = (input.audio || {}) as Partial<WorkshopAudioConfig>;

  const anim: CharacterAnimationId = ['idle', 'walk', 'run', 'jump'].includes(String(ch.animation))
    ? (ch.animation as CharacterAnimationId)
    : def.character.animation;
  const renderMode: CharacterRenderMode = ['photo25d', 'pbr3d'].includes(String(ch.renderMode))
    ? (ch.renderMode as CharacterRenderMode)
    : def.character.renderMode;
  const cutoutMode: CharacterCutoutMode = ['auto', 'key', 'soft'].includes(String(ch.cutoutMode))
    ? (ch.cutoutMode as CharacterCutoutMode)
    : def.character.cutoutMode;
  const bodyStyle: VehicleBodyStyle = ['sedan', 'sport', 'suv'].includes(String(vh.bodyStyle))
    ? (vh.bodyStyle as VehicleBodyStyle)
    : def.vehicle.bodyStyle;
  const obStyle: ObstacleStyle = ['barrier', 'lamppost', 'cone', 'bollard', 'crate', 'tree'].includes(String(ob.style))
    ? (ob.style as ObstacleStyle)
    : def.obstacle.style;
  const skyPreset: EnvironmentSkyPreset = ['day', 'sunset', 'dusk', 'night'].includes(String(en.skyPreset))
    ? (en.skyPreset as EnvironmentSkyPreset)
    : def.environment.skyPreset;
  const roadStyle: EnvironmentRoadStyle = ['mountain', 'city', 'coastal', 'highway'].includes(String(en.roadStyle))
    ? (en.roadStyle as EnvironmentRoadStyle)
    : SKY_PRESETS[skyPreset].defaultRoadStyle;

  const hasExplicitPhotoProp = Object.prototype.hasOwnProperty.call(ch, 'photoUrl');
  const photoUrl = hasExplicitPhotoProp ? safeAssetUrl(ch.photoUrl) : def.character.photoUrl;

  const hasExplicitSkyImage = Object.prototype.hasOwnProperty.call(en, 'skyImageUrl');
  const skyImageUrl = hasExplicitSkyImage
    ? safeAssetUrl(en.skyImageUrl)
    : SKY_PRESETS[skyPreset].defaultSkyImage;

  const ambiencePreset: AudioAmbiencePreset = [
    'mountain_breeze',
    'city_night',
    'ocean_wave',
    'action_pulse',
    'silent',
  ].includes(String(au.ambiencePreset))
    ? (au.ambiencePreset as AudioAmbiencePreset)
    : def.audio.ambiencePreset;
  const voiceName: WorkshopVoiceId = ['Fenrir', 'Kore', 'Puck', 'Charon', 'Zephyr'].includes(String(au.voiceName))
    ? (au.voiceName as WorkshopVoiceId)
    : def.audio.voiceName;
  const voiceAudioDataUrl =
    typeof au.voiceAudioDataUrl === 'string' &&
    /^data:audio\/(wav|mpeg|mp3|ogg);base64,/i.test(au.voiceAudioDataUrl.trim()) &&
    au.voiceAudioDataUrl.length < 2_500_000
      ? au.voiceAudioDataUrl.trim()
      : undefined;

  return {
    version: 2,
    updatedAt: Date.now(),
    character: {
      name: String(ch.name || def.character.name).trim().slice(0, 48) || def.character.name,
      renderMode,
      photoUrl,
      cutoutMode,
      skinColor: safeHex(ch.skinColor, def.character.skinColor),
      hairColor: safeHex(ch.hairColor, def.character.hairColor),
      shirtColor: safeHex(ch.shirtColor, def.character.shirtColor),
      pantsColor: safeHex(ch.pantsColor, def.character.pantsColor),
      shoeColor: safeHex(ch.shoeColor, def.character.shoeColor),
      vestColor: safeHex(ch.vestColor, def.character.vestColor),
      scale: Number(clampNum(ch.scale, def.character.scale, 0.75, 1.4).toFixed(2)),
      animation: anim,
      speedMultiplier: Number(clampNum(ch.speedMultiplier, def.character.speedMultiplier, 0.6, 1.6).toFixed(2)),
      clothRoughness: Number(clampNum(ch.clothRoughness, def.character.clothRoughness, 0.25, 0.95).toFixed(2)),
      accessoryVest: ch.accessoryVest !== undefined ? Boolean(ch.accessoryVest) : def.character.accessoryVest,
      accessorySunglasses:
        ch.accessorySunglasses !== undefined ? Boolean(ch.accessorySunglasses) : def.character.accessorySunglasses,
      accessoryBraids:
        ch.accessoryBraids !== undefined ? Boolean(ch.accessoryBraids) : def.character.accessoryBraids,
      accessoryWatch: ch.accessoryWatch !== undefined ? Boolean(ch.accessoryWatch) : def.character.accessoryWatch,
      accessoryBackpack:
        ch.accessoryBackpack !== undefined ? Boolean(ch.accessoryBackpack) : def.character.accessoryBackpack,
      accessoryCap: ch.accessoryCap !== undefined ? Boolean(ch.accessoryCap) : def.character.accessoryCap,
    },
    vehicle: {
      name: String(vh.name || def.vehicle.name).trim().slice(0, 48) || def.vehicle.name,
      bodyStyle,
      bodyColor: safeHex(vh.bodyColor, def.vehicle.bodyColor),
      accentColor: safeHex(vh.accentColor, def.vehicle.accentColor),
      wheelScale: Number(clampNum(vh.wheelScale, def.vehicle.wheelScale, 0.75, 1.35).toFixed(2)),
      paintMetalness: Number(clampNum(vh.paintMetalness, def.vehicle.paintMetalness, 0.1, 0.98).toFixed(2)),
      paintRoughness: Number(clampNum(vh.paintRoughness, def.vehicle.paintRoughness, 0.08, 0.85).toFixed(2)),
      headlightsOn: vh.headlightsOn !== false,
      headlightColor: safeHex(vh.headlightColor, def.vehicle.headlightColor),
      skinUrl: safeAssetUrl(vh.skinUrl),
    },
    obstacle: {
      name: String(ob.name || def.obstacle.name).trim().slice(0, 48) || def.obstacle.name,
      style: obStyle,
      primaryColor: safeHex(ob.primaryColor, def.obstacle.primaryColor),
      stripeColor: safeHex(ob.stripeColor, def.obstacle.stripeColor),
      scale: Number(clampNum(ob.scale, def.obstacle.scale, 0.7, 1.5).toFixed(2)),
      weathering: Number(clampNum(ob.weathering, def.obstacle.weathering, 0, 1).toFixed(2)),
      emissiveOn: ob.emissiveOn !== false,
    },
    environment: {
      skyPreset,
      roadStyle,
      skyImageUrl,
      customTextureUrl: safeAssetUrl(en.customTextureUrl),
      fogColor: safeHex(en.fogColor, SKY_PRESETS[skyPreset].fogColor),
      fogDensity: Number(clampNum(en.fogDensity, SKY_PRESETS[skyPreset].fogDensity, 0.002, 0.025).toFixed(4)),
      keyLightColor: safeHex(en.keyLightColor, SKY_PRESETS[skyPreset].keyLightColor),
      keyLightIntensity: Number(clampNum(en.keyLightIntensity, SKY_PRESETS[skyPreset].keyLightIntensity, 0.8, 4.0).toFixed(2)),
      hemiIntensity: Number(clampNum(en.hemiIntensity, SKY_PRESETS[skyPreset].hemiIntensity, 0.4, 2.2).toFixed(2)),
      rimLightIntensity: Number(clampNum(en.rimLightIntensity, SKY_PRESETS[skyPreset].rimLightIntensity, 0, 3.0).toFixed(2)),
    },
    audio: {
      ambiencePreset,
      musicEnabled: au.musicEnabled !== false,
      sfxEnabled: au.sfxEnabled !== false,
      volume: Number(clampNum(au.volume, def.audio.volume, 0, 1).toFixed(2)),
      voiceName,
      voiceLineText: String(au.voiceLineText ?? def.audio.voiceLineText).trim().slice(0, 220) || def.audio.voiceLineText,
      voiceStyle: String(au.voiceStyle ?? def.audio.voiceStyle).trim().slice(0, 140) || def.audio.voiceStyle,
      voiceAudioDataUrl,
    },
  };
}

export function resolveWorkshopAssetUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('/assets/')) {
    const win = typeof window !== 'undefined' ? (window as unknown as { __MORPH_ASSET_BASE__?: string }) : undefined;
    const base = win?.__MORPH_ASSET_BASE__ || '';
    return `${base}${url}`;
  }
  return url;
}

export function parseWorkshopAssetsFromFiles(files: StudioFileMap | undefined | null): WorkshopAssetsConfig {
  if (!files) return createDefaultWorkshopAssets();
  const raw = files[WORKSHOP_JSON_PATH];
  if (!raw) return createDefaultWorkshopAssets();
  try {
    return normalizeWorkshopAssets(JSON.parse(raw));
  } catch {
    return createDefaultWorkshopAssets();
  }
}

export function generateWorkshopAssetsJsModule(config: WorkshopAssetsConfig): string {
  const safe = normalizeWorkshopAssets(config);
  const sky = SKY_PRESETS[safe.environment.skyPreset];
  return `// Gerado automaticamente pela Oficina 3D do Estúdio — PBR + Foto IA 2.5D.
import * as THREE from 'three';

export const WORKSHOP_ASSETS = ${JSON.stringify(
    {
      character: safe.character,
      vehicle: safe.vehicle,
      obstacle: safe.obstacle,
      environment: {
        ...safe.environment,
        skyTop: sky.skyTop,
        skyHorizon: sky.skyHorizon,
      },
      audio: safe.audio,
    },
    null,
    2
  )};

export function resolveAssetUrl(url) {
  if (!url) return '';
  if (url.startsWith('/assets/')) {
    const base = (typeof window !== 'undefined' && window.__MORPH_ASSET_BASE__) || '';
    return base + url;
  }
  return url;
}

function makeCanvasTexture(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function makeBumpTexture(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function createFabricMaps(baseHex, weaveStrength = 0.14) {
  const map = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? \`rgba(255,255,255,\${weaveStrength * 0.45})\` : \`rgba(0,0,0,\${weaveStrength * 0.55})\`;
      ctx.fillRect(0, y, w, 2);
    }
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? \`rgba(255,255,255,\${weaveStrength * 0.3})\` : \`rgba(0,0,0,\${weaveStrength * 0.38})\`;
      ctx.fillRect(x, 0, 2, h);
    }
    for (let i = 0; i < 650; i++) {
      const px = (i * 73) % w;
      const py = (i * 151) % h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(px, py, 2, 2);
    }
  }, 2, 2);
  const bumpMap = makeBumpTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? '#a8a8a8' : '#585858';
      ctx.fillRect(0, y, w, 2);
    }
  }, 3, 3);
  return { map, bumpMap };
}

export function createAsphaltMaps(roadStyle = 'mountain') {
  const isCity = roadStyle === 'city';
  const baseTone = isCity ? '#1f2430' : '#2a2d33';
  const map = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = baseTone;
    ctx.fillRect(0, 0, w, h);
    // Subtle worn tire tracks
    const gL = ctx.createLinearGradient(w * 0.16, 0, w * 0.38, 0);
    gL.addColorStop(0, 'rgba(0,0,0,0)');
    gL.addColorStop(0.5, 'rgba(12,14,18,0.28)');
    gL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gL;
    ctx.fillRect(0, 0, w, h);
    const gR = ctx.createLinearGradient(w * 0.62, 0, w * 0.84, 0);
    gR.addColorStop(0, 'rgba(0,0,0,0)');
    gR.addColorStop(0.5, 'rgba(12,14,18,0.28)');
    gR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gR;
    ctx.fillRect(0, 0, w, h);
    // Mineral aggregate noise
    for (let i = 0; i < 6500; i++) {
      const px = (i * 197 + (i % 7) * 31) % w;
      const py = (i * 353 + (i % 11) * 19) % h;
      const bright = i % 3 === 0 ? 78 : i % 3 === 1 ? 52 : 24;
      ctx.fillStyle = \`rgb(\${bright},\${bright + 2},\${bright + 5})\`;
      ctx.fillRect(px, py, (i % 2) + 1, (i % 2) + 1);
    }
    // Hairline crack
    ctx.strokeStyle = 'rgba(10,10,14,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, 0);
    ctx.lineTo(w * 0.37, h * 0.32);
    ctx.lineTo(w * 0.33, h * 0.67);
    ctx.lineTo(w * 0.36, h);
    ctx.stroke();
    // Shoulder edge lines
    ctx.fillStyle = roadStyle === 'mountain' || roadStyle === 'highway' ? 'rgba(234,179,8,0.82)' : 'rgba(241,245,249,0.78)';
    ctx.fillRect(18, 0, 10, h);
    ctx.fillRect(w - 28, 0, 10, h);
  }, 1, 14);
  const bumpMap = makeBumpTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#777777';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3600; i++) {
      const px = (i * 127) % w;
      const py = (i * 251) % h;
      const v = i % 2 === 0 ? 155 : 88;
      ctx.fillStyle = \`rgb(\${v},\${v},\${v})\`;
      ctx.fillRect(px, py, 2, 2);
    }
  }, 2, 18);
  return { map, bumpMap };
}

export function createHazardConcreteMap(primaryHex, stripeHex, weathering = 0.45) {
  return makeCanvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#7a7f86';
    ctx.fillRect(0, 0, w, h);
    // Diagonal warning band across top half
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 12, w, h * 0.46);
    ctx.clip();
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripeHex;
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x - 16, h);
      ctx.lineTo(x - 40, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Grime & concrete speckles
    const specks = Math.floor(800 + weathering * 1800);
    for (let i = 0; i < specks; i++) {
      const px = (i * 89) % w;
      const py = (i * 193) % h;
      ctx.fillStyle = i % 2 === 0 ? \`rgba(20,22,25,\${0.08 + weathering * 0.14})\` : \`rgba(255,255,255,\${0.04 + weathering * 0.06})\`;
      ctx.fillRect(px, py, 2, 2);
    }
  }, 1, 1);
}

function buildContactShadow(radius = 0.52) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.24)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 1.45),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  return mesh;
}

function processCharacterPhotoCanvas(img, cutoutMode = 'auto') {
  const maxW = 512;
  const ratio = img.naturalWidth > 0 ? Math.min(1, maxW / img.naturalWidth) : 1;
  const w = Math.max(2, Math.round((img.naturalWidth || 384) * ratio));
  const h = Math.max(2, Math.round((img.naturalHeight || 512) * ratio));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas: c, aspect: w / h };
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample corners to detect uniform studio backdrop
  const sample = (sx, sy) => {
    const idx = (Math.min(h - 1, Math.max(0, sy)) * w + Math.min(w - 1, Math.max(0, sx))) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  };
  const corners = [
    sample(4, 4),
    sample(w - 5, 4),
    sample(4, Math.floor(h * 0.25)),
    sample(w - 5, Math.floor(h * 0.25)),
    sample(4, Math.floor(h * 0.5)),
    sample(w - 5, Math.floor(h * 0.5)),
  ];
  const avg = corners.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1], acc[2] + p[2]], [0, 0, 0]).map((v) => v / corners.length);
  const maxSpread = corners.reduce((m, p) => Math.max(m, Math.hypot(p[0] - avg[0], p[1] - avg[1], p[2] - avg[2])), 0);
  const shouldKey = cutoutMode === 'key' || (cutoutMode === 'auto' && maxSpread < 38);

  if (shouldKey) {
    const tol = cutoutMode === 'key' ? 24 : 18;
    const feather = 8;
    const visited = new Uint8Array(w * h);
    const q = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    const push = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      visited[p] = 1;
      q[tail++] = p;
    };
    for (let x = 0; x < w; x++) {
      push(x, 0);
      push(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      push(0, y);
      push(w - 1, y);
    }
    while (head < tail) {
      const p = q[head++];
      const i4 = p * 4;
      const r = data[i4];
      const g = data[i4 + 1];
      const b = data[i4 + 2];
      // Protect warm skin/hair tones from cool studio backdrop keying
      const wallIsCool = avg[2] > avg[0] + 5;
      if (wallIsCool && r > b + 8) continue;
      const dist = Math.hypot(r - avg[0], g - avg[1], b - avg[2]);
      if (dist <= tol + feather) {
        if (dist <= tol) {
          data[i4 + 3] = 0;
          const x = p % w;
          const y = (p - x) / w;
          if (x > 0) push(x - 1, y);
          if (x < w - 1) push(x + 1, y);
          if (y > 0) push(x, y - 1);
          if (y < h - 1) push(x, y + 1);
        } else {
          const t = (dist - tol) / feather;
          data[i4 + 3] = Math.min(data[i4 + 3], Math.round(t * 255));
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    // Auto-crop transparent margins so shoes plant exactly on the road at y=0
    let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 28) {
          found = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (found && maxX > minX + 16 && maxY > minY + 24) {
      const padX = 6;
      const padTop = 4;
      const sx = Math.max(0, minX - padX);
      const sy = Math.max(0, minY - padTop);
      const sw = Math.min(w - sx, maxX - minX + padX * 2);
      const sh = Math.min(h - sy, maxY - minY + padTop);
      const cropped = document.createElement('canvas');
      cropped.width = sw;
      cropped.height = sh;
      const cctx = cropped.getContext('2d');
      if (cctx) {
        cctx.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
        return { canvas: cropped, aspect: sw / sh };
      }
    }
  } else {
    // Soft feathered portrait mask for scenic real-world photos
    const mask = document.createElement('canvas');
    mask.width = w;
    mask.height = h;
    const mctx = mask.getContext('2d');
    if (mctx) {
      mctx.clearRect(0, 0, w, h);
      mctx.save();
      mctx.translate(w * 0.5, h * 0.5);
      mctx.scale(w * 0.48, h * 0.49);
      const rg = mctx.createRadialGradient(0, 0, 0.36, 0, 0, 1.0);
      rg.addColorStop(0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.58, 'rgba(255,255,255,0.92)');
      rg.addColorStop(0.84, 'rgba(255,255,255,0.35)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = rg;
      mctx.fillRect(-1.2, -1.2, 2.4, 2.4);
      mctx.restore();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  return { canvas: c, aspect: w / h };
}

function buildDetailedPbrCharacter(cfg) {
  const rig = new THREE.Group();
  const shirtMaps = createFabricMaps(cfg.shirtColor, 0.12);
  const pantsMaps = createFabricMaps(cfg.pantsColor, 0.22);
  const vestMaps = createFabricMaps(cfg.vestColor || '#254a73', 0.26);

  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinColor, roughness: 0.56, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor, roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({ map: shirtMaps.map, bumpMap: shirtMaps.bumpMap, bumpScale: 0.014, roughness: cfg.clothRoughness || 0.74 });
  const vestMat = new THREE.MeshStandardMaterial({ map: vestMaps.map, bumpMap: vestMaps.bumpMap, bumpScale: 0.022, roughness: Math.min(0.95, (cfg.clothRoughness || 0.74) + 0.08) });
  const pantsMat = new THREE.MeshStandardMaterial({ map: pantsMaps.map, bumpMap: pantsMaps.bumpMap, bumpScale: 0.02, roughness: 0.82 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: cfg.shoeColor, roughness: 0.36, metalness: 0.06 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.42, metalness: 0.3 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.22, metalness: 0.88 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.08, metalness: 0.92 });

  const baseHipY = 0.92;
  const pelvis = new THREE.Group();
  pelvis.name = 'bone_pelvis';
  pelvis.position.y = baseHipY;
  rig.add(pelvis);

  // Rounded hips & denim belt
  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.16, 8, 14), pantsMat);
  hips.rotation.z = Math.PI / 2;
  hips.scale.set(1.0, 1.0, 0.86);
  hips.position.y = 0.03;
  hips.castShadow = true;
  pelvis.add(hips);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.162, 0.046, 18), darkTrimMat);
  belt.scale.set(1.18, 1, 0.78);
  belt.position.y = 0.115;
  pelvis.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.024), metalMat);
  buckle.position.set(0, 0.115, 0.128);
  pelvis.add(buckle);

  // Spine bone (counter-twists against hips during walk/run!)
  const spine = new THREE.Group();
  spine.name = 'bone_spine';
  spine.position.y = 0.12;
  pelvis.add(spine);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.145, 0.24, 18), shirtMat);
  waist.scale.set(1.18, 1, 0.76);
  waist.position.y = 0.12;
  waist.castShadow = true;
  spine.add(waist);

  // Chest / upper torso bone
  const chestPivot = new THREE.Group();
  chestPivot.name = 'bone_chest';
  chestPivot.position.y = 0.24;
  spine.add(chestPivot);

  const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.165, 0.28, 18), shirtMat);
  chestMesh.scale.set(1.18, 1, 0.74);
  chestMesh.position.y = 0.14;
  chestMesh.castShadow = true;
  chestPivot.add(chestMesh);

  const collarRing = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.28, 8, 14), shirtMat);
  collarRing.rotation.z = Math.PI / 2;
  collarRing.scale.set(0.95, 1, 0.88);
  collarRing.position.y = 0.28;
  collarRing.castShadow = true;
  chestPivot.add(collarRing);

  // Optional denim / tactical vest attached to spine+chest so it twists naturally
  if (cfg.accessoryVest) {
    const vestLower = new THREE.Mesh(new THREE.CylinderGeometry(0.206, 0.168, 0.44, 18, 1, false, Math.PI * 0.22, Math.PI * 1.56), vestMat);
    vestLower.scale.set(1.2, 1, 0.78);
    vestLower.position.y = 0.06;
    vestLower.castShadow = true;
    chestPivot.add(vestLower);
    for (const side of [-1, 1]) {
      const frontFlap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.05), vestMat);
      frontFlap.position.set(side * 0.128, 0.065, 0.118);
      frontFlap.rotation.y = side * -0.14;
      frontFlap.castShadow = true;
      chestPivot.add(frontFlap);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.085, 0.024), vestMat);
      pocket.position.set(side * 0.132, 0.145, 0.145);
      chestPivot.add(pocket);
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.014, 10), metalMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(side * 0.066, 0.09, 0.148);
      chestPivot.add(btn);
    }
    const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.024, 8, 16, Math.PI * 1.35), vestMat);
    collarTrim.rotation.set(Math.PI / 2, 0, Math.PI * 0.82);
    collarTrim.position.set(0, 0.305, -0.01);
    chestPivot.add(collarTrim);
  }

  // Optional tactical backpack
  if (cfg.accessoryBackpack) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), darkTrimMat);
    pack.position.set(0, 0.09, -0.2);
    pack.castShadow = true;
    chestPivot.add(pack);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.04), vestMat);
    flap.position.set(0, 0.18, -0.285);
    chestPivot.add(flap);
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.24), darkTrimMat);
      strap.position.set(side * 0.13, 0.16, -0.02);
      chestPivot.add(strap);
    }
  }

  // Neck + Head bone
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.11, 14), skinMat);
  neck.position.y = 0.35;
  chestPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'bone_head';
  headPivot.position.y = 0.4;
  chestPivot.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.148, 22, 18), skinMat);
  cranium.scale.set(0.92, 1.05, 0.96);
  cranium.position.y = 0.145;
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Subtle jaw / chin contour
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), skinMat);
  jaw.scale.set(0.92, 0.82, 0.92);
  jaw.position.set(0, 0.075, 0.042);
  headPivot.add(jaw);

  // Ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), skinMat);
    ear.scale.set(0.45, 1.0, 0.72);
    ear.position.set(side * 0.136, 0.138, 0.0);
    headPivot.add(ear);
  }

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.048, 8), skinMat);
  nose.rotation.x = Math.PI * 0.46;
  nose.position.set(0, 0.128, 0.146);
  headPivot.add(nose);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.156, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hairCap.position.set(0, 0.165, -0.014);
  hairCap.castShadow = true;
  headPivot.add(hairCap);

  if (cfg.accessoryBraids) {
    for (let i = -3; i <= 3; i++) {
      const sideX = i * 0.042;
      const zOff = i === 0 ? -0.132 : -0.088 - (3 - Math.abs(i)) * 0.018;
      const braid = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.21, 4, 6), hairMat);
      braid.position.set(sideX, 0.085, zOff);
      braid.rotation.z = sideX * 0.35;
      braid.castShadow = true;
      headPivot.add(braid);
    }
    for (const side of [-1, 1]) {
      const sideBraid = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.19, 4, 6), hairMat);
      sideBraid.position.set(side * 0.136, 0.09, -0.018);
      sideBraid.rotation.z = -side * 0.1;
      headPivot.add(sideBraid);
    }
  } else {
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), hairMat);
    hairBack.scale.set(0.95, 0.72, 0.65);
    hairBack.position.set(0, 0.135, -0.075);
    headPivot.add(hairBack);
  }

  if (cfg.accessoryCap) {
    const capMat = new THREE.MeshStandardMaterial({ color: cfg.vestColor || '#1e293b', roughness: 0.6 });
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
    crown.position.set(0, 0.175, -0.005);
    headPivot.add(crown);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.14), capMat);
    visor.position.set(0, 0.198, 0.148);
    visor.rotation.x = 0.08;
    headPivot.add(visor);
  }

  if (cfg.accessorySunglasses) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.016, 0.028), darkTrimMat);
    frame.position.set(0, 0.165, 0.138);
    headPivot.add(frame);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.044, 0.018), lensMat);
      lens.position.set(side * 0.052, 0.148, 0.145);
      headPivot.add(lens);
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.14), darkTrimMat);
      temple.position.set(side * 0.112, 0.16, 0.076);
      headPivot.add(temple);
    }
  } else {
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), scleraMat);
      sclera.position.set(side * 0.05, 0.148, 0.135);
      headPivot.add(sclera);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), eyeMat);
      pupil.position.set(side * 0.05, 0.148, 0.151);
      headPivot.add(pupil);
    }
  }

  const makeArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'bone_shoulder_l' : 'bone_shoulder_r';
    shoulder.position.set(side * 0.268, 0.265, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.076, 14, 12), shirtMat);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.185, 8, 12), cfg.accessoryVest ? skinMat : shirtMat);
    upper.position.y = -0.13;
    upper.castShadow = true;
    shoulder.add(upper);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.069, 0.11, 14), shirtMat);
    sleeve.position.y = -0.055;
    shoulder.add(sleeve);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'bone_elbow_l' : 'bone_elbow_r';
    elbow.position.y = -0.265;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.195, 8, 12), skinMat);
    forearm.position.y = -0.12;
    forearm.castShadow = true;
    elbow.add(forearm);

    if (cfg.accessoryWatch && side === -1) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.032, 14), darkTrimMat);
      strap.position.y = -0.195;
      elbow.add(strap);
      const dial = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.044, 0.016), metalMat);
      dial.position.set(0, -0.195, 0.05);
      elbow.add(dial);
    }

    const wrist = new THREE.Group();
    wrist.name = side < 0 ? 'bone_wrist_l' : 'bone_wrist_r';
    wrist.position.y = -0.245;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), skinMat);
    palm.scale.set(0.75, 1.15, 1.0);
    palm.position.y = -0.015;
    wrist.add(palm);

    elbow.add(wrist);
    shoulder.add(elbow);
    chestPivot.add(shoulder);
    return { shoulder, elbow, wrist };
  };

  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'bone_hip_l' : 'bone_hip_r';
    hip.position.set(side * 0.112, 0.0, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.27, 8, 12), pantsMat);
    thigh.position.y = -0.215;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'bone_knee_l' : 'bone_knee_r';
    knee.position.y = -0.43;

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.061, 0.27, 8, 12), pantsMat);
    shin.position.y = -0.2;
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.name = side < 0 ? 'bone_ankle_l' : 'bone_ankle_r';
    ankle.position.set(0, -0.415, 0.0);

    const upperShoe = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.074, 0.245), shoeMat);
    upperShoe.position.set(0, -0.01, 0.048);
    upperShoe.castShadow = true;
    ankle.add(upperShoe);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), shoeMat);
    toeCap.scale.set(1, 0.56, 1.05);
    toeCap.position.set(0, -0.016, 0.165);
    ankle.add(toeCap);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.142, 0.036, 0.28), soleMat);
    sole.position.set(0, -0.056, 0.058);
    ankle.add(sole);

    knee.add(ankle);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, ankle };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  return { rig, pelvis, spine, chestPivot, headPivot, leftArm, rightArm, leftLeg, rightLeg, baseHipY };
}

export function createWorkshopCharacter(opts = {}) {
  const cfg = { ...WORKSHOP_ASSETS.character, ...opts };
  const root = new THREE.Group();
  root.name = 'workshop_character';

  const shadow = buildContactShadow(0.54);
  root.add(shadow);

  const pbr = buildDetailedPbrCharacter(cfg);
  root.add(pbr.rig);

  // 2.5D Photorealistic Photo Character Layer
  const photoGroup = new THREE.Group();
  photoGroup.visible = false;
  const photoMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 1.9),
    new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.06, side: THREE.DoubleSide })
  );
  photoMesh.position.y = 0.96;
  photoGroup.add(photoMesh);
  root.add(photoGroup);

  const usePhoto = cfg.renderMode === 'photo25d' && Boolean(cfg.photoUrl);
  if (usePhoto) {
    const src = resolveAssetUrl(cfg.photoUrl);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const { canvas, aspect } = processCharacterPhotoCanvas(img, cfg.cutoutMode || 'auto');
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const height = 1.92;
        const width = Math.max(0.85, Math.min(2.1, height * aspect));
        photoMesh.geometry.dispose();
        photoMesh.geometry = new THREE.PlaneGeometry(width, height);
        photoMesh.position.y = height * 0.5 + 0.01;
        photoMesh.material.map = tex;
        photoMesh.material.needsUpdate = true;
        photoGroup.visible = true;
        pbr.rig.visible = false;
      } catch {
        photoGroup.visible = false;
        pbr.rig.visible = true;
      }
    };
    img.onerror = () => {
      photoGroup.visible = false;
      pbr.rig.visible = true;
    };
    img.src = src;
  }

  root.scale.setScalar(cfg.scale || 1);
  let phase = 0;

  return {
    root,
    update(dt, animOverride) {
      const mode = animOverride || cfg.animation || 'run';
      const spd = (cfg.speedMultiplier || 1) * (mode === 'run' ? 10.2 : mode === 'walk' ? 5.6 : mode === 'jump' ? 4.2 : 2.1);
      phase += dt * spd;

      if (photoGroup.visible) {
        if (mode === 'idle') {
          photoGroup.position.y = Math.sin(phase) * 0.018;
          photoGroup.rotation.set(0, 0, Math.sin(phase * 0.5) * 0.012);
          photoGroup.scale.set(1 + Math.sin(phase) * 0.006, 1 - Math.sin(phase) * 0.006, 1);
        } else if (mode === 'jump') {
          const arc = Math.abs(Math.sin(phase * 0.55));
          photoGroup.position.y = arc * 0.85;
          photoGroup.rotation.set(0, 0, Math.sin(phase * 0.55) * 0.045);
          photoGroup.scale.set(0.97, 1.04, 1);
        } else {
          const isRun = mode === 'run';
          const s = Math.sin(phase);
          photoGroup.position.y = Math.abs(s) * (isRun ? 0.095 : 0.045);
          photoGroup.rotation.set(0, 0, s * (isRun ? 0.055 : 0.025));
          const squash = Math.abs(s) * (isRun ? 0.028 : 0.012);
          photoGroup.scale.set(1 - squash * 0.5, 1 + squash, 1);
        }
        return;
      }

      if (mode === 'idle') {
        const b = Math.sin(phase);
        pbr.pelvis.position.y = pbr.baseHipY + b * 0.012;
        pbr.pelvis.rotation.set(0, Math.sin(phase * 0.45) * 0.04, Math.sin(phase * 0.4) * 0.018);
        pbr.spine.rotation.set(0.02 + b * 0.015, -Math.sin(phase * 0.45) * 0.04, 0);
        pbr.chestPivot.rotation.set(b * 0.02, 0, 0);
        pbr.headPivot.rotation.set(-0.02, Math.sin(phase * 0.35) * 0.11, 0);
        pbr.leftArm.shoulder.rotation.set(0.04 + b * 0.03, 0, -0.1);
        pbr.rightArm.shoulder.rotation.set(-0.04 - b * 0.03, 0, 0.1);
        pbr.leftArm.elbow.rotation.x = -0.22 - b * 0.04;
        pbr.rightArm.elbow.rotation.x = -0.22 - b * 0.04;
        pbr.leftLeg.hip.rotation.x = -0.03;
        pbr.rightLeg.hip.rotation.x = 0.03;
        pbr.leftLeg.knee.rotation.x = 0.04;
        pbr.rightLeg.knee.rotation.x = 0.04;
        pbr.leftLeg.ankle.rotation.x = -0.01;
        pbr.rightLeg.ankle.rotation.x = -0.01;
        shadow.scale.setScalar(1.0);
        shadow.material.opacity = 1.0;
      } else if (mode === 'jump') {
        const arc = Math.abs(Math.sin(phase * 0.55));
        pbr.pelvis.position.y = pbr.baseHipY + arc * 0.85;
        pbr.pelvis.rotation.set(0.16, 0, 0);
        pbr.spine.rotation.set(0.1, 0, 0);
        pbr.chestPivot.rotation.set(0.06, 0, 0);
        pbr.headPivot.rotation.set(-0.18, 0, 0);
        pbr.leftArm.shoulder.rotation.set(-1.35 * arc - 0.2, 0, -0.28);
        pbr.rightArm.shoulder.rotation.set(-1.05 * arc - 0.1, 0, 0.28);
        pbr.leftArm.elbow.rotation.x = -0.65;
        pbr.rightArm.elbow.rotation.x = -0.6;
        pbr.leftLeg.hip.rotation.x = -0.78 * arc - 0.15;
        pbr.rightLeg.hip.rotation.x = 0.42 * arc;
        pbr.leftLeg.knee.rotation.x = 1.15 * arc + 0.15;
        pbr.rightLeg.knee.rotation.x = 0.55 * arc;
        pbr.leftLeg.ankle.rotation.x = 0.35;
        pbr.rightLeg.ankle.rotation.x = 0.25;
        shadow.scale.setScalar(Math.max(0.5, 1.0 - arc * 0.42));
        shadow.material.opacity = Math.max(0.28, 1.0 - arc * 0.62);
      } else {
        const isRun = mode === 'run';
        const amp = isRun ? 0.82 : 0.46;
        const bob = isRun ? 0.088 : 0.036;
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        pbr.pelvis.position.y = pbr.baseHipY + Math.abs(s) * bob - (isRun ? 0.03 : 0.0);
        pbr.pelvis.rotation.set(isRun ? 0.08 : 0.02, -s * (isRun ? 0.12 : 0.06), c * (isRun ? 0.05 : 0.03));
        pbr.spine.rotation.set(isRun ? 0.14 : 0.04, s * (isRun ? 0.22 : 0.11), -c * (isRun ? 0.04 : 0.02));
        pbr.chestPivot.rotation.set(0.04, s * (isRun ? 0.12 : 0.06), 0);
        pbr.headPivot.rotation.set(isRun ? -0.18 : -0.05, -s * (isRun ? 0.18 : 0.08), 0);
        pbr.leftLeg.hip.rotation.x = s * amp;
        pbr.rightLeg.hip.rotation.x = -s * amp;
        pbr.leftLeg.knee.rotation.x = Math.max(0, -s) * (isRun ? 1.18 : 0.56) + (isRun ? 0.12 : 0.04);
        pbr.rightLeg.knee.rotation.x = Math.max(0, s) * (isRun ? 1.18 : 0.56) + (isRun ? 0.12 : 0.04);
        pbr.leftLeg.ankle.rotation.x = -s * (isRun ? 0.35 : 0.18);
        pbr.rightLeg.ankle.rotation.x = s * (isRun ? 0.35 : 0.18);
        pbr.leftArm.shoulder.rotation.set(-s * amp * (isRun ? 1.05 : 0.78), 0, isRun ? -0.14 : -0.08);
        pbr.rightArm.shoulder.rotation.set(s * amp * (isRun ? 1.05 : 0.78), 0, isRun ? 0.14 : 0.08);
        pbr.leftArm.elbow.rotation.x = isRun ? -1.35 + Math.max(0, s) * 0.35 : -0.36;
        pbr.rightArm.elbow.rotation.x = isRun ? -1.35 + Math.max(0, -s) * 0.35 : -0.36;
        shadow.scale.setScalar(1.0 - Math.abs(s) * (isRun ? 0.12 : 0.04));
        shadow.material.opacity = 1.0;
      }
    },
  };
}

export function createWorkshopVehicle(opts = {}) {
  const cfg = { ...WORKSHOP_ASSETS.vehicle, ...opts };
  const root = new THREE.Group();
  root.name = 'workshop_vehicle';
  root.root = root;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: cfg.bodyColor,
    roughness: cfg.paintRoughness ?? 0.2,
    metalness: cfg.paintMetalness ?? 0.78,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: cfg.accentColor, roughness: 0.3, metalness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c192c, roughness: 0.06, metalness: 0.9, clearcoat: 1.0 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.2, metalness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({
    color: cfg.headlightColor,
    emissive: cfg.headlightsOn ? cfg.headlightColor : 0x000000,
    emissiveIntensity: cfg.headlightsOn ? 2.4 : 0,
    roughness: 0.18,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: cfg.headlightsOn ? 0xdc2626 : 0x000000,
    emissiveIntensity: cfg.headlightsOn ? 1.8 : 0,
  });

  const dims =
    cfg.bodyStyle === 'suv'
      ? { len: 4.35, wid: 1.96, h: 0.76, cabH: 0.72, cabLen: 2.55, cabZ: -0.25 }
      : cfg.bodyStyle === 'sport'
        ? { len: 4.35, wid: 2.0, h: 0.5, cabH: 0.44, cabLen: 1.72, cabZ: -0.18 }
        : { len: 4.18, wid: 1.86, h: 0.6, cabH: 0.54, cabLen: 2.05, cabZ: -0.12 };

  const baseY = 0.36 * cfg.wheelScale + dims.h * 0.5;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(dims.wid + 0.05, 0.15, dims.len + 0.08), darkMat);
  skirt.position.y = baseY - dims.h * 0.44;
  skirt.castShadow = true;
  root.add(skirt);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(dims.wid, dims.h, dims.len), bodyMat);
  chassis.position.y = baseY;
  chassis.castShadow = true;
  root.add(chassis);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.94, 0.09, dims.len * 0.36), bodyMat);
  hood.position.set(0, baseY + dims.h * 0.5, dims.len * 0.28);
  hood.rotation.x = 0.06;
  root.add(hood);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.85, dims.cabH, dims.cabLen), glassMat);
  cabin.position.set(0, baseY + dims.h * 0.5 + dims.cabH * 0.44, dims.cabZ);
  cabin.castShadow = true;
  root.add(cabin);

  // Sloped windshield & rear glass accent
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.82, dims.cabH * 0.95, 0.08), glassMat);
  windshield.position.set(0, cabin.position.y, dims.cabZ + dims.cabLen * 0.56);
  windshield.rotation.x = -0.58;
  root.add(windshield);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.82, 0.075, dims.cabLen * 0.9), accentMat);
  roof.position.set(0, cabin.position.y + dims.cabH * 0.5, dims.cabZ);
  root.add(roof);

  if (cfg.bodyStyle === 'sport') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.92, 0.06, 0.32), accentMat);
    wing.position.set(0, baseY + dims.h * 0.88, -dims.len * 0.44);
    root.add(wing);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.14), darkMat);
      strut.position.set(side * (dims.wid * 0.32), baseY + dims.h * 0.68, -dims.len * 0.43);
      root.add(strut);
    }
  } else if (cfg.bodyStyle === 'suv') {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, dims.cabLen * 0.78), darkMat);
      rail.position.set(side * (dims.wid * 0.35), roof.position.y + 0.07, dims.cabZ);
      root.add(rail);
    }
  }

  // Grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.48, 0.22, 0.08), darkMat);
  grille.position.set(0, baseY - 0.05, dims.len * 0.5 + 0.01);
  root.add(grille);

  // Side mirrors
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.14), bodyMat);
    mirror.position.set(side * (dims.wid * 0.52), baseY + dims.h * 0.45, dims.cabZ + dims.cabLen * 0.36);
    root.add(mirror);
  }

  const wheelRadius = 0.36 * cfg.wheelScale;
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.29, 22);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.58, wheelRadius * 0.58, 0.31, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.22, wheelRadius * 0.22, 0.33, 10);
  hubGeo.rotateZ(Math.PI / 2);

  const wheelCoords = [
    [-dims.wid * 0.49, wheelRadius, dims.len * 0.31],
    [dims.wid * 0.49, wheelRadius, dims.len * 0.31],
    [-dims.wid * 0.49, wheelRadius, -dims.len * 0.31],
    [dims.wid * 0.49, wheelRadius, -dims.len * 0.31],
  ];
  for (const [wx, wy, wz] of wheelCoords) {
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    root.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, wy, wz);
    root.add(rim);
    const hub = new THREE.Mesh(hubGeo, darkMat);
    hub.position.set(wx, wy, wz);
    root.add(hub);
  }

  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.08), headMat);
    lamp.position.set(side * (dims.wid * 0.34), baseY + 0.06, dims.len * 0.505);
    root.add(lamp);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.08), tailMat);
    tail.position.set(side * (dims.wid * 0.32), baseY + 0.08, -dims.len * 0.505);
    root.add(tail);
    if (cfg.headlightsOn) {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 4.2, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: cfg.headlightColor,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(side * (dims.wid * 0.34), baseY - 0.12, dims.len * 0.5 + 2.1);
      root.add(beam);
    }
  }

  const shadow = buildContactShadow(1.65);
  shadow.scale.set(1.05, 2.0, 1);
  root.add(shadow);

  return root;
}

export function createWorkshopObstacle(opts = {}) {
  const cfg = { ...WORKSHOP_ASSETS.obstacle, ...opts };
  const root = new THREE.Group();
  root.name = 'workshop_obstacle';

  const primaryMat = new THREE.MeshStandardMaterial({ color: cfg.primaryColor, roughness: 0.58 + (cfg.weathering || 0) * 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: cfg.stripeColor,
    emissive: cfg.emissiveOn ? cfg.stripeColor : 0x000000,
    emissiveIntensity: cfg.emissiveOn ? 0.4 : 0,
    roughness: 0.36,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.34, metalness: 0.78 });

  if (cfg.style === 'lamppost') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.5, 14), metalMat);
    base.position.y = 0.25;
    root.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.095, 4.1, 14), primaryMat);
    pole.position.y = 2.25;
    pole.castShadow = true;
    root.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.085, 0.085), metalMat);
    arm.position.set(0.5, 4.2, 0);
    root.add(arm);
    const lampHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.12, 0.24),
      new THREE.MeshStandardMaterial({
        color: cfg.stripeColor,
        emissive: cfg.emissiveOn ? cfg.stripeColor : 0x000000,
        emissiveIntensity: cfg.emissiveOn ? 2.4 : 0,
      })
    );
    lampHead.position.set(0.92, 4.12, 0);
    root.add(lampHead);
    if (cfg.emissiveOn) {
      const glow = new THREE.Mesh(
        new THREE.ConeGeometry(1.6, 3.8, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: cfg.stripeColor, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })
      );
      glow.position.set(0.92, 2.2, 0);
      root.add(glow);
    }
  } else if (cfg.style === 'cone') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.09, 0.72), metalMat);
    base.position.y = 0.045;
    root.add(base);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.88, 18), primaryMat);
    body.position.y = 0.52;
    body.castShadow = true;
    root.add(body);
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.15, 18), stripeMat);
    s1.position.y = 0.64;
    root.add(s1);
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.215, 0.11, 18), stripeMat);
    s2.position.y = 0.36;
    root.add(s2);
  } else if (cfg.style === 'bollard') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.1, 16), metalMat);
    base.position.y = 0.05;
    root.add(base);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 1.05, 18), primaryMat);
    body.position.y = 0.57;
    body.castShadow = true;
    root.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 10), metalMat);
    cap.position.y = 1.09;
    root.add(cap);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.14, 18), stripeMat);
    band.position.y = 0.88;
    root.add(band);
  } else if (cfg.style === 'crate') {
    const crateTex = createHazardConcreteMap(cfg.primaryColor, cfg.stripeColor, cfg.weathering ?? 0.4);
    const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.65, metalness: 0.25 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.96, 1.15), crateMat);
    box.position.y = 0.48;
    box.castShadow = true;
    root.add(box);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 1.22), metalMat);
    rim.position.y = 0.95;
    root.add(rim);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 1.22), metalMat);
    bot.position.y = 0.05;
    root.add(bot);
  } else if (cfg.style === 'tree') {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: cfg.primaryColor, roughness: 0.85 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: cfg.stripeColor, roughness: 0.8 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 2.2, 10), barkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    root.add(trunk);
    const tiers = [
      { y: 2.3, r: 1.4, h: 1.6, m: leafMat },
      { y: 3.3, r: 1.12, h: 1.45, m: leafLightMat },
      { y: 4.15, r: 0.78, h: 1.25, m: leafMat },
    ];
    for (const t of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 12), t.m);
      cone.position.y = t.y;
      cone.castShadow = true;
      root.add(cone);
    }
  } else {
    const hazardMap = createHazardConcreteMap(cfg.primaryColor, cfg.stripeColor, cfg.weathering ?? 0.45);
    const jerseyMat = new THREE.MeshStandardMaterial({ map: hazardMap, roughness: 0.76 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.28, 0.56), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 }));
    base.position.y = 0.14;
    base.castShadow = true;
    root.add(base);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.68, 0.34), jerseyMat);
    board.position.y = 0.6;
    board.castShadow = true;
    root.add(board);
    for (const bx of [-0.92, 0.92]) {
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: cfg.emissiveOn ? 0xf59e0b : 0x000000,
          emissiveIntensity: cfg.emissiveOn ? 2.2 : 0,
        })
      );
      beacon.position.set(bx, 1.01, 0);
      root.add(beacon);
    }
  }

  root.add(buildContactShadow(cfg.style === 'barrier' ? 1.1 : cfg.style === 'tree' ? 1.4 : 0.62));
  root.scale.setScalar(cfg.scale || 1);
  return root;
}

export function applyWorkshopEnvironment(scene, keyLight, hemiLight, rimLight) {
  const env = WORKSHOP_ASSETS.environment;
  if (scene) {
    scene.background = new THREE.Color(env.fogColor);
    scene.fog = new THREE.FogExp2(env.fogColor, env.fogDensity);
    if (env.skyImageUrl) {
      const src = resolveAssetUrl(env.skyImageUrl);
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      loader.load(src, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        scene.background = tex;
      });
    }
  }
  if (keyLight) {
    keyLight.color.set(env.keyLightColor);
    keyLight.intensity = env.keyLightIntensity;
  }
  if (hemiLight) {
    hemiLight.intensity = env.hemiIntensity;
  }
  if (rimLight) {
    rimLight.intensity = env.rimLightIntensity ?? 1.5;
  }
}

export function createWorkshopAudioEngine() {
  const cfg = WORKSHOP_ASSETS.audio || { ambiencePreset: 'mountain_breeze', musicEnabled: true, sfxEnabled: true, volume: 0.65 };
  let ctx = null;
  let master = null;
  let muted = false;
  let started = false;
  let stepAccum = 0;
  let pulseTimer = null;

  function ensureCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : (cfg.volume ?? 0.65);
    master.connect(ctx.destination);
    return ctx;
  }

  function startAmbience() {
    if (started || !cfg.musicEnabled || cfg.ambiencePreset === 'silent') return;
    const ac = ensureCtx();
    if (!ac || !master) return;
    started = true;

    if (cfg.ambiencePreset === 'action_pulse') {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 65;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      gain.gain.value = 0.08;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start();
      let beat = 0;
      pulseTimer = setInterval(() => {
        if (!ac || muted) return;
        const notes = [65.4, 65.4, 77.8, 87.3, 65.4, 98.0, 87.3, 73.4];
        osc.frequency.setTargetAtTime(notes[beat % notes.length], ac.currentTime, 0.04);
        beat++;
      }, 280);
    } else {
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const ch = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        ch[i] = (last + 0.02 * white) / 1.02;
        last = ch[i];
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = cfg.ambiencePreset === 'city_night' ? 180 : cfg.ambiencePreset === 'ocean_wave' ? 320 : 540;
      filter.Q.value = 0.8;
      const gain = ac.createGain();
      gain.gain.value = 0.16;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    }
  }

  function playJump() {
    if (!cfg.sfxEnabled || muted) return;
    const ac = ensureCtx();
    if (!ac || !master) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, ac.currentTime);
    osc.frequency.exponentialRampToValueAtTime(420, ac.currentTime + 0.16);
    g.gain.setValueAtTime(0.18, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.19);
    osc.connect(g);
    g.connect(master);
    osc.start();
    osc.stop(ac.currentTime + 0.2);
  }

  function tickFootstep(dt, speed = 1) {
    if (!cfg.sfxEnabled || muted) return;
    stepAccum += dt * speed;
    if (stepAccum < 0.34) return;
    stepAccum = 0;
    if (!ctx || ctx.state !== 'running' || !master) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + 0.055);
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
    osc.connect(g);
    g.connect(master);
    osc.start();
    osc.stop(ctx.currentTime + 0.065);
  }

  function playVoice() {
    if (muted || !cfg.voiceAudioDataUrl) return;
    try {
      const a = new Audio(cfg.voiceAudioDataUrl);
      a.volume = Math.min(1, cfg.volume ?? 0.75);
      a.play().catch(() => {});
    } catch {}
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : (cfg.volume ?? 0.65), ctx.currentTime, 0.03);
    if (!muted) startAmbience();
  }

  function unlock() {
    ensureCtx();
    startAmbience();
  }

  return { unlock, startAmbience, playJump, tickFootstep, playVoice, setMuted };
}
`;
}

export function applyWorkshopAssetsToFiles(
  existingFiles: StudioFileMap,
  config: WorkshopAssetsConfig
): { files: StudioFileMap; touchedFiles: string[]; injectedIntoShowcase: boolean } {
  const safe = normalizeWorkshopAssets(config);
  const nextFiles: StudioFileMap = {
    ...existingFiles,
    [WORKSHOP_JSON_PATH]: JSON.stringify(safe, null, 2),
    [WORKSHOP_JS_PATH]: generateWorkshopAssetsJsModule(safe),
  };
  const touchedFiles = [WORKSHOP_JSON_PATH, WORKSHOP_JS_PATH];

  const mainKey = 'src/game/main.js' in nextFiles ? 'src/game/main.js' : null;
  if (mainKey && !/workshopAssets/i.test(nextFiles[mainKey])) {
    const src = nextFiles[mainKey];
    const hasSceneImport = /import\s+[\s\S]*?\s+from\s+['"]three['"]/.test(src);
    if (hasSceneImport) {
      nextFiles[mainKey] = `import { WORKSHOP_ASSETS, applyWorkshopEnvironment } from './workshopAssets.js';\n${src}\n// Oficina 3D: aplica atmosfera personalizada automaticamente se o motor existir\ntry {\n  if (typeof engine !== 'undefined' && engine?.scene) {\n    applyWorkshopEnvironment(engine.scene, engine.sunLight || engine.keyLight, engine.hemiLight);\n  }\n  window.__WORKSHOP_ASSETS__ = WORKSHOP_ASSETS;\n} catch {}\n`;
      touchedFiles.push(mainKey);
    }
  }

  return { files: nextFiles, touchedFiles, injectedIntoShowcase: false };
}

export function createWorkshopShowcaseFiles(config: WorkshopAssetsConfig): StudioFileMap {
  const safe = normalizeWorkshopAssets(config);
  const sky = SKY_PRESETS[safe.environment.skyPreset];
  return {
    'index.html': `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Cenário 3D · ${safe.character.name}</title>
  <link rel="stylesheet" href="./styles/hud.css" />
</head>
<body>
  <div id="viewport"><canvas id="game-canvas"></canvas></div>
  <div id="hud">
    <div id="hud-top-left">
      <div class="hud-title">${safe.character.name}</div>
      <div class="hud-stat" id="score-readout">Distância: 0 m</div>
    </div>
    <div id="hud-top-right">
      <label class="sens-control" for="cam-sensitivity">
        <span>Sensibilidade</span>
        <input id="cam-sensitivity" type="range" min="0.3" max="2.5" step="0.1" value="1.0" aria-label="Sensibilidade da câmara" />
      </label>
      <button type="button" id="voice-btn">Fala</button>
      <button type="button" id="mute-btn">Som</button>
    </div>
  </div>
  <div id="mobile-controls">
    <button type="button" id="btn-left">◀</button>
    <button type="button" id="btn-jump">Saltar</button>
    <button type="button" id="btn-right">▶</button>
  </div>
  <div class="hint-line">WASD / Setas para mover · Arrastar para girar a câmara · Espaço para saltar</div>
  <script type="module" src="./src/game/main.js"></script>
</body>
</html>`,
    'styles/hud.css': `* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 100%; height: 100%; overflow: hidden; background: ${sky.fogColor}; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; touch-action: none; }
#viewport { position: fixed; inset: 0; width: 100vw; height: 100vh; }
#game-canvas { display: block; width: 100%; height: 100%; outline: none; }
#hud { position: fixed; inset: 0; pointer-events: none; display: flex; justify-content: space-between; align-items: flex-start; padding: 14px; z-index: 20; }
#hud-top-left, #hud-top-right { background: rgba(10, 14, 24, 0.78); border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; padding: 10px 14px; display: flex; align-items: center; gap: 12px; pointer-events: auto; }
#hud-top-left { flex-direction: column; align-items: flex-start; gap: 2px; }
.hud-title { font-size: 13px; font-weight: 600; color: #f8fafc; }
.hud-stat { font-size: 12px; font-variant-numeric: tabular-nums; color: #fbbf24; }
.sens-control { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #e2e8f0; }
.sens-control input { width: 88px; accent-color: #f59e0b; cursor: pointer; }
#voice-btn, #mute-btn, #mobile-controls button { appearance: none; border: 1px solid rgba(255,255,255,0.18); background: #1e293b; color: #f8fafc; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
#voice-btn { background: #0c4a6e; border-color: rgba(56,189,248,0.45); color: #e0f2fe; }
#voice-btn:hover { background: #0284c7; }
#mute-btn:hover, #mobile-controls button:hover { background: #d97706; }
#mobile-controls { position: fixed; bottom: 44px; left: 50%; transform: translateX(-50%); display: none; gap: 10px; z-index: 20; }
.hint-line { position: fixed; bottom: 12px; left: 50%; transform: translateX(-50%); background: rgba(10, 14, 24, 0.74); border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; padding: 6px 12px; font-size: 11.5px; color: #cbd5e1; pointer-events: none; white-space: nowrap; }
@media (pointer: coarse) { #mobile-controls { display: flex; } }`,
    [WORKSHOP_JSON_PATH]: JSON.stringify(safe, null, 2),
    [WORKSHOP_JS_PATH]: generateWorkshopAssetsJsModule(safe),
    'src/game/main.js': `import * as THREE from 'three';
import {
  WORKSHOP_ASSETS,
  createAsphaltMaps,
  createWorkshopCharacter,
  createWorkshopVehicle,
  createWorkshopObstacle,
  applyWorkshopEnvironment,
  createWorkshopAudioEngine,
  resolveAssetUrl,
} from './workshopAssets.js';

const canvas = document.getElementById('game-canvas');
const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isSoftwareGl, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = !isSoftwareGl;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 280);

const hemiLight = new THREE.HemisphereLight(0xfff1dc, 0x2d3a2e, WORKSHOP_ASSETS.environment.hemiIntensity);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(WORKSHOP_ASSETS.environment.keyLightColor, WORKSHOP_ASSETS.environment.keyLightIntensity);
keyLight.position.set(16, 22, 16);
keyLight.castShadow = !isSoftwareGl;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xffb36b, WORKSHOP_ASSETS.environment.rimLightIntensity || 1.5);
rimLight.position.set(-14, 10, -24);
scene.add(rimLight);

applyWorkshopEnvironment(scene, keyLight, hemiLight, rimLight);

// Panoramic horizon backdrop plane (always crisp ahead of the road)
if (WORKSHOP_ASSETS.environment.skyImageUrl) {
  const skyLoader = new THREE.TextureLoader();
  skyLoader.setCrossOrigin('anonymous');
  skyLoader.load(resolveAssetUrl(WORKSHOP_ASSETS.environment.skyImageUrl), (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    const skyBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 96),
      new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false })
    );
    skyBackdrop.position.set(0, 16, -116);
    scene.add(skyBackdrop);
  });
}

const roadStyle = WORKSHOP_ASSETS.environment.roadStyle || 'mountain';
const isCity = roadStyle === 'city';
const groundColor = isCity ? 0x181f2b : roadStyle === 'coastal' ? 0x3b6e4c : 0x32462e;

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(240, 260),
  new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.96 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Flanking rolling hills (mountain / coastal) or city blocks
const hills = [];
for (let side of [-1, 1]) {
  for (let i = 0; i < 8; i++) {
    const zPos = 18 - i * 18;
    if (isCity) {
      const h = 10 + ((i * 7) % 16);
      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(9 + (i % 3) * 2.5, h, 10),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x1e293b : 0x263449, roughness: 0.65, metalness: 0.35 })
      );
      bldg.position.set(side * (13.5 + (i % 2) * 3.5), h * 0.5, zPos);
      scene.add(bldg);
      hills.push(bldg);
    } else {
      const r = 7 + (i % 3) * 2.6;
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(r, 12, 10),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x354d30 : 0x2c422a, roughness: 0.98 })
      );
      hill.scale.set(1.5, 0.28 + (i % 3) * 0.12, 1.35);
      hill.position.set(side * (24 + (i % 2) * 7), -1.6, zPos);
      scene.add(hill);
      hills.push(hill);
    }
  }
}

// PBR Asphalt Road
const asphalt = createAsphaltMaps(roadStyle);
const road = new THREE.Mesh(
  new THREE.PlaneGeometry(10.4, 240),
  new THREE.MeshStandardMaterial({ map: asphalt.map, bumpMap: asphalt.bumpMap, bumpScale: 0.035, roughness: 0.82 })
);
road.rotation.x = -Math.PI / 2;
road.position.y = 0.02;
road.receiveShadow = true;
scene.add(road);

// Gravel shoulders
for (const side of [-1, 1]) {
  const shoulder = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 240),
    new THREE.MeshStandardMaterial({ color: isCity ? 0x334155 : 0x5c5346, roughness: 0.96 })
  );
  shoulder.rotation.x = -Math.PI / 2;
  shoulder.position.set(side * 6.3, 0.015, 0);
  scene.add(shoulder);
}

const stripes = [];
for (let z = -96; z <= 30; z += 7.5) {
  const s = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 3.3),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
  );
  s.rotation.x = -Math.PI / 2;
  s.position.set(0, 0.032, z);
  scene.add(s);
  stripes.push(s);
}

const player = createWorkshopCharacter();
scene.add(player.root);

const vehicles = [];
for (let i = 0; i < 3; i++) {
  const car = createWorkshopVehicle();
  car.position.set(i % 2 === 0 ? -3.0 : 3.0, 0, -22 - i * 28);
  scene.add(car);
  vehicles.push(car);
}

const obstacles = [];
for (let i = 0; i < 6; i++) {
  const ob = createWorkshopObstacle();
  const side = i % 2 === 0 ? -6.2 : 6.2;
  ob.position.set(side, 0, 12 - i * 17);
  scene.add(ob);
  obstacles.push(ob);
}

const audio = createWorkshopAudioEngine();
let voicePlayedOnce = false;
const unlockAudio = () => {
  audio.unlock();
  if (!voicePlayedOnce && WORKSHOP_ASSETS.audio?.voiceAudioDataUrl) {
    voicePlayedOnce = true;
    audio.playVoice();
  }
};
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });

const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space' && playerY <= 0.01) { velY = 8.4; audio.playJump(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

let lookSensitivity = 1.0;
const sensInput = document.getElementById('cam-sensitivity');
sensInput?.addEventListener('input', (e) => {
  lookSensitivity = Number(e.target.value) || 1.0;
});

document.getElementById('voice-btn')?.addEventListener('click', () => {
  audio.unlock();
  audio.playVoice();
});

let muted = false;
document.getElementById('mute-btn')?.addEventListener('click', (e) => {
  muted = !muted;
  audio.setMuted(muted);
  e.currentTarget.textContent = muted ? 'Sem Som' : 'Som';
});

document.getElementById('btn-left')?.addEventListener('touchstart', () => keys.add('ArrowLeft'));
document.getElementById('btn-left')?.addEventListener('touchend', () => keys.delete('ArrowLeft'));
document.getElementById('btn-right')?.addEventListener('touchstart', () => keys.add('ArrowRight'));
document.getElementById('btn-right')?.addEventListener('touchend', () => keys.delete('ArrowRight'));
document.getElementById('btn-jump')?.addEventListener('touchstart', () => { if (playerY <= 0.01) { velY = 8.4; audio.playJump(); } });

let camYaw = 0;
let camPitch = 0.24;
let dragging = false;
let lastPx = 0;
let lastPy = 0;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lastPx = e.clientX; lastPy = e.clientY; });
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  camYaw -= (e.clientX - lastPx) * 0.005 * lookSensitivity;
  camPitch = Math.max(0.1, Math.min(0.82, camPitch + (e.clientY - lastPy) * 0.004 * lookSensitivity));
  lastPx = e.clientX;
  lastPy = e.clientY;
});

let playerX = 0;
let playerY = 0;
let velY = 0;
let distance = 0;
const scoreEl = document.getElementById('score-readout');

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', resize);
resize();

let lastTs = performance.now();
function tick(now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : performance.now();
  const dt = Math.max(0.001, Math.min((ts - lastTs) / 1000, 0.05));
  lastTs = ts;

  const moveX = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  playerX = Math.max(-4.3, Math.min(4.3, playerX + moveX * 7.8 * dt));

  velY -= 22 * dt;
  playerY += velY * dt;
  if (playerY <= 0) { playerY = 0; velY = 0; }

  player.root.position.set(playerX, playerY, 0);
  player.update(dt, playerY > 0.08 ? 'jump' : WORKSHOP_ASSETS.character.animation);
  if (playerY <= 0.02 && WORKSHOP_ASSETS.character.animation === 'run') {
    audio.tickFootstep(dt, WORKSHOP_ASSETS.character.speedMultiplier || 1);
  }

  const worldSpeed = 12 * (WORKSHOP_ASSETS.character.speedMultiplier || 1);
  distance += worldSpeed * dt;
  asphalt.map.offset.y -= worldSpeed * dt * 0.05;
  asphalt.bumpMap.offset.y -= worldSpeed * dt * 0.05;

  for (const s of stripes) {
    s.position.z += worldSpeed * dt;
    if (s.position.z > 30) s.position.z -= 126;
  }
  for (const h of hills) {
    h.position.z += worldSpeed * dt * 0.72;
    if (h.position.z > 34) h.position.z -= 144;
  }
  for (const car of vehicles) {
    car.position.z += worldSpeed * 1.15 * dt;
    if (car.position.z > 20) car.position.z -= 96;
  }
  for (const ob of obstacles) {
    ob.position.z += worldSpeed * dt;
    if (ob.position.z > 20) ob.position.z -= 102;
  }

  const dist = 7.4;
  camera.position.set(
    playerX + Math.sin(camYaw) * Math.cos(camPitch) * dist,
    1.85 + Math.sin(camPitch) * dist,
    Math.cos(camYaw) * Math.cos(camPitch) * dist
  );
  camera.lookAt(playerX, 1.38, -4.5);

  if (scoreEl) scoreEl.textContent = \`Distância: \${Math.floor(distance)} m\`;

  renderer.render(scene, camera);
  if (isSoftwareGl) {
    setTimeout(() => requestAnimationFrame(tick), 33);
  } else {
    requestAnimationFrame(tick);
  }
}

document.body.dataset.state = 'playing';
requestAnimationFrame(tick);
`,
  };
}
