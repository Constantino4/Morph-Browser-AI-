import type { StudioFileMap, StudioRuntime } from '../types/agent';

export type ProtectedFeatureCategory =
  | 'camera'
  | 'controls'
  | 'hud'
  | 'audio'
  | 'physics'
  | 'assets'
  | 'custom';

export interface ProtectedFeature {
  id: string;
  label: string;
  category: ProtectedFeatureCategory;
  locked: boolean;
  autoDetected: boolean;
  /** Case-insensitive substrings or tokens expected to survive in project code */
  markers: string[];
  description?: string;
  createdAt: number;
}

export interface FeatureAuditResult {
  ok: boolean;
  checkedCount: number;
  missingFeatures: Array<{
    feature: ProtectedFeature;
    missingMarkers: string[];
  }>;
}

export const PROTECTED_FEATURES_FILE_PATH = 'src/game/protected-features.json';

interface DetectionRule {
  id: string;
  label: string;
  category: ProtectedFeatureCategory;
  description: string;
  /** If any regex matches, the feature is detected */
  detect: RegExp[];
  /** Representative marker tokens to check during regression audit */
  markerCandidates: string[];
}

const DETECTION_RULES: DetectionRule[] = [
  {
    id: 'feat_camera_sensitivity',
    label: 'Sensibilidade da câmara',
    category: 'camera',
    description: 'Controlo deslizante e variável de sensibilidade para rotação da câmara.',
    detect: [
      /sensibilidade|sensitivity|lookSensitivity|cameraSensitivity|dragSensitivity/i,
    ],
    markerCandidates: ['sensitivity', 'sensibilidade', 'lookSensitivity', 'cameraSensitivity'],
  },
  {
    id: 'feat_camera_orbit_look',
    label: 'Rotação e ângulo da câmara',
    category: 'camera',
    description: 'Movimento orbital ou arrasto de ponteiro para girar ângulos de visão.',
    detect: [
      /OrbitControls|camYaw|cameraYaw|pitch|pointermove.*(?:yaw|rot)|yaw\s*[-+]=/i,
    ],
    markerCandidates: ['OrbitControls', 'yaw', 'pitch', 'camYaw', 'cameraYaw'],
  },
  {
    id: 'feat_mobile_touch_controls',
    label: 'Controlos táteis (mobile)',
    category: 'controls',
    description: 'Botões de toque ou gestos móveis para jogar em ecrãs tácteis.',
    detect: [
      /mobile-controls|touchstart|touchmove|btn-left|btn-jump|joystick/i,
    ],
    markerCandidates: ['mobile-controls', 'touchstart', 'touchmove', 'btn-left', 'btn-jump', 'joystick'],
  },
  {
    id: 'feat_keyboard_controls',
    label: 'Controlos de teclado (WASD/Setas)',
    category: 'controls',
    description: 'Movimento principal via teclado (KeyW/ArrowUp/Space).',
    detect: [
      /ArrowLeft|ArrowRight|KeyW|KeyA|getMoveAxes|keydown/i,
    ],
    markerCandidates: ['ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'getMoveAxes', 'keydown'],
  },
  {
    id: 'feat_audio_engine',
    label: 'Sistema de áudio e som',
    category: 'audio',
    description: 'Efeitos sonoros procedurais e botão de silenciar áudio.',
    detect: [
      /SpatialAudioEngine|MorphAudio|AudioContext|mute-btn|toggleMute/i,
    ],
    markerCandidates: ['SpatialAudioEngine', 'MorphAudio', 'AudioContext', 'mute-btn', 'toggleMute'],
  },
  {
    id: 'feat_hud_score',
    label: 'HUD, pontuação e recorde',
    category: 'hud',
    description: 'Painel de pontuação, estado de jogo e gravação de recorde local.',
    detect: [
      /gameover-overlay|highScore|localStorage.*score|id=["']hud["']|id=["']score/i,
    ],
    markerCandidates: ['gameover-overlay', 'highScore', 'localStorage', 'id="hud"', 'score'],
  },
  {
    id: 'feat_workshop_assets',
    label: 'Ativos da Oficina 3D',
    category: 'assets',
    description: 'Personagem, veículo, obstáculos e ambiente personalizados na Oficina 3D.',
    detect: [
      /WORKSHOP_ASSETS|workshopAssets\.js/i,
    ],
    markerCandidates: ['WORKSHOP_ASSETS', 'workshopAssets'],
  },
  {
    id: 'feat_pause_restart',
    label: 'Botões de iniciar e reiniciar',
    category: 'hud',
    description: 'Fluxo de início e reinício imediato da partida.',
    detect: [
      /start-btn|restart-btn|startGame|resetGame/i,
    ],
    markerCandidates: ['start-btn', 'restart-btn', 'startGame', 'resetGame'],
  },
  {
    id: 'feat_backend_persistence',
    label: 'Backend local e persistência de dados',
    category: 'custom',
    description: 'Módulo de backend, funções CRUD e gravação persistente dos dados do utilizador entre edições.',
    detect: [
      /localServer|STORAGE_KEY|localStorage\.setItem|localStorage\.getItem/i,
    ],
    markerCandidates: ['localStorage', 'STORAGE_KEY', 'getItem', 'setItem'],
  },
];

function combineProjectText(files: StudioFileMap): string {
  const parts: string[] = [];
  for (const [p, content] of Object.entries(files)) {
    if (p === PROTECTED_FEATURES_FILE_PATH) continue;
    if (/assets\/media\.js$/i.test(p)) continue;
    parts.push(content);
  }
  return parts.join('\n');
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractPresentMarkers(haystack: string, candidates: string[]): string[] {
  const lower = haystack.toLowerCase();
  const found: string[] = [];
  for (const token of candidates) {
    if (lower.includes(token.toLowerCase())) {
      found.push(token);
    }
  }
  return found;
}

export function detectCustomUiControls(files: StudioFileMap): ProtectedFeature[] {
  const html = Object.entries(files)
    .filter(([p]) => p.toLowerCase().endsWith('.html'))
    .map(([, c]) => c)
    .join('\n');
  if (!html) return [];

  const features: ProtectedFeature[] = [];
  const seenIds = new Set<string>();
  const skipIds = new Set(['start-btn', 'restart-btn', 'mute-btn', 'btn-left', 'btn-right', 'btn-jump', 'btn-slide']);

  const btnRegex = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
  let m: RegExpExecArray | null;
  while ((m = btnRegex.exec(html)) !== null) {
    const attrs = m[1] || '';
    const inner = (m[2] || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    const id = idMatch?.[1] || '';
    if (!id || skipIds.has(id.toLowerCase()) || seenIds.has(id.toLowerCase())) continue;
    seenIds.add(id.toLowerCase());
    features.push({
      id: `feat_btn_${id.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`,
      label: inner ? `Botão: ${inner.slice(0, 32)}` : `Botão #${id}`,
      category: 'hud',
      locked: true,
      autoDetected: true,
      markers: [id],
      description: `Botão interativo #${id} adicionado ao ecrã.`,
      createdAt: Date.now(),
    });
  }

  const rangeRegex = /<input\b([^>]*type\s*=\s*["']range["'][^>]*)>/gi;
  while ((m = rangeRegex.exec(html)) !== null) {
    const attrs = m[1] || '';
    const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    const id = idMatch?.[1] || '';
    if (!id || seenIds.has(id.toLowerCase())) continue;
    seenIds.add(id.toLowerCase());
    const ariaMatch = attrs.match(/\baria-label\s*=\s*["']([^"']+)["']/i);
    const labelText = ariaMatch?.[1] || id;
    features.push({
      id: `feat_range_${id.toLowerCase().replace(/[^a-z0-9_]/g, '_')}`,
      label: `Controlo: ${labelText.slice(0, 34)}`,
      category: /sensib|sensit|cam/i.test(`${id} ${labelText}`) ? 'camera' : 'controls',
      locked: true,
      autoDetected: true,
      markers: [id],
      description: `Controlo deslizante #${id} preservado entre edições.`,
      createdAt: Date.now(),
    });
  }

  return features;
}

export function detectProjectFeatures(
  files: StudioFileMap | undefined | null,
  _runtime?: StudioRuntime
): ProtectedFeature[] {
  if (!files || typeof files !== 'object') return [];
  const haystack = combineProjectText(files);
  const now = Date.now();
  const detected: ProtectedFeature[] = [];

  for (const rule of DETECTION_RULES) {
    const matched = rule.detect.some((rx) => rx.test(haystack));
    if (!matched) continue;
    const markers = extractPresentMarkers(haystack, rule.markerCandidates);
    if (markers.length === 0) continue;
    detected.push({
      id: rule.id,
      label: rule.label,
      category: rule.category,
      locked: true,
      autoDetected: true,
      markers,
      description: rule.description,
      createdAt: now,
    });
  }

  const customControls = detectCustomUiControls(files);
  const existingIds = new Set(detected.map((d) => d.id));
  for (const c of customControls) {
    if (!existingIds.has(c.id)) {
      detected.push(c);
      existingIds.add(c.id);
    }
  }

  return detected;
}

export function parseProtectedFeaturesJson(raw: string | undefined): ProtectedFeature[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.features) ? parsed.features : [];
    return list
      .filter((item: any) => item && typeof item.id === 'string' && typeof item.label === 'string')
      .map((item: any): ProtectedFeature => ({
        id: String(item.id).slice(0, 80),
        label: String(item.label).slice(0, 80),
        category: (
          ['camera', 'controls', 'hud', 'audio', 'physics', 'assets', 'custom'].includes(item.category)
            ? item.category
            : 'custom'
        ) as ProtectedFeatureCategory,
        locked: item.locked !== false,
        autoDetected: Boolean(item.autoDetected),
        markers: Array.isArray(item.markers)
          ? item.markers.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 12)
          : [],
        ...(item.description ? { description: String(item.description).slice(0, 200) } : {}),
        createdAt: Number(item.createdAt) || Date.now(),
      }));
  } catch {
    return [];
  }
}

export function serializeProtectedFeaturesJson(features: ProtectedFeature[]): string {
  return JSON.stringify(
    {
      version: 1,
      updatedAt: Date.now(),
      features,
    },
    null,
    2
  );
}

export function mergeProtectedFeatures(
  existing: ProtectedFeature[],
  detected: ProtectedFeature[]
): ProtectedFeature[] {
  const byId = new Map<string, ProtectedFeature>();
  for (const feat of existing) {
    byId.set(feat.id, feat);
  }
  for (const det of detected) {
    const prev = byId.get(det.id);
    if (!prev) {
      byId.set(det.id, det);
    } else {
      // Preserve user's lock choice while keeping marker list fresh
      const mergedMarkers = Array.from(new Set([...prev.markers, ...det.markers])).slice(0, 12);
      byId.set(det.id, {
        ...prev,
        markers: mergedMarkers,
      });
    }
  }
  return Array.from(byId.values());
}

export function auditProtectedFeatures(
  beforeFiles: StudioFileMap,
  afterFiles: StudioFileMap,
  protectedFeatures: ProtectedFeature[]
): FeatureAuditResult {
  const locked = protectedFeatures.filter((f) => f.locked && f.markers.length > 0);
  if (locked.length === 0) {
    return { ok: true, checkedCount: 0, missingFeatures: [] };
  }

  const beforeText = combineProjectText(beforeFiles).toLowerCase();
  const afterText = combineProjectText(afterFiles).toLowerCase();

  const missingFeatures: FeatureAuditResult['missingFeatures'] = [];

  for (const feature of locked) {
    // Only enforce markers that actually existed before the edit (avoid false positives on manual rules)
    const activeBeforeMarkers = feature.markers.filter((m) => beforeText.includes(m.toLowerCase()));
    if (activeBeforeMarkers.length === 0) continue;

    // For auto-detected multi-marker groups, require at least one key marker if it's a broad rule;
    // for UI control IDs (single marker) or sensitivity/workshop rules, require the exact marker(s).
    const surviving = activeBeforeMarkers.filter((m) => afterText.includes(m.toLowerCase()));
    const isStrictControl =
      feature.id.startsWith('feat_btn_') ||
      feature.id.startsWith('feat_range_') ||
      feature.id === 'feat_camera_sensitivity' ||
      feature.id === 'feat_workshop_assets' ||
      !feature.autoDetected;

    if (isStrictControl) {
      if (surviving.length < Math.min(activeBeforeMarkers.length, 1)) {
        missingFeatures.push({
          feature,
          missingMarkers: activeBeforeMarkers.filter((m) => !afterText.includes(m.toLowerCase())),
        });
      } else if (
        feature.id.startsWith('feat_btn_') ||
        feature.id.startsWith('feat_range_')
      ) {
        // Also ensure HTML/JS reference didn't disappear using word-boundary check
        const missingExact = activeBeforeMarkers.filter((m) => {
          const rx = new RegExp(`(?<![a-z0-9_-])${escapeRegExp(m.toLowerCase())}(?![a-z0-9_-])`, 'i');
          return !rx.test(afterText);
        });
        if (missingExact.length > 0) {
          missingFeatures.push({ feature, missingMarkers: missingExact });
        }
      }
    } else if (surviving.length === 0) {
      missingFeatures.push({ feature, missingMarkers: activeBeforeMarkers });
    }
  }

  return {
    ok: missingFeatures.length === 0,
    checkedCount: locked.length,
    missingFeatures,
  };
}

export function buildProtectedFeaturesPromptBlock(features: ProtectedFeature[]): string {
  const locked = features.filter((f) => f.locked);
  if (locked.length === 0) return '';
  const lines = locked.map(
    (f) =>
      `- [PROTEGIDA] ${f.label} (${f.category})${f.markers.length > 0 ? ` — preservar identificadores: ${f.markers.slice(0, 5).join(', ')}` : ''}`
  );
  return [
    'CONTRATO DE FUNÇÕES PROTEGIDAS (PROIBIDO APAGAR, SOBRESCREVER OU DESATIVAR):',
    ...lines,
    '- Cada nova funcionalidade deve SER ADICIONADA de forma cumulativa sobre o código existente.',
    '- É estritamente PROIBIDO remover controlos deslizantes, botões, listeners, variáveis de sensibilidade ou módulos anteriores.',
  ].join('\n');
}
