import {
  createDefaultWorkshopAssets,
  normalizeWorkshopAssets,
  type AudioAmbiencePreset,
  type WorkshopAssetsConfig,
  type WorkshopCharacterConfig,
  type WorkshopEnvironmentConfig,
  type WorkshopObstacleConfig,
  type WorkshopVehicleConfig,
  type WorkshopVoiceId,
} from './workshopAssets';

export const GLOBAL_WORKSHOP_STORAGE_KEY = 'morph_workshop_global_pack_v3';
export const USER_WORKSHOP_UPLOADS_KEY = 'morph_workshop_user_uploads_v1';

export type WorkshopUploadRole = 'character_photo' | 'skybox' | 'texture';

export interface WorkshopUploadItem {
  id: string;
  name: string;
  role: WorkshopUploadRole;
  dataUrl: string;
  createdAt: number;
}

export interface WorkshopCharacterPreset {
  id: string;
  label: string;
  subtitle: string;
  badge: string;
  thumbnailUrl?: string;
  swatch: string;
  config: Partial<WorkshopCharacterConfig>;
}

export interface WorkshopVehiclePreset {
  id: string;
  label: string;
  subtitle: string;
  swatch: string;
  config: Partial<WorkshopVehicleConfig>;
}

export interface WorkshopScenarioPreset {
  id: string;
  label: string;
  subtitle: string;
  thumbnailUrl: string;
  config: Partial<WorkshopEnvironmentConfig>;
}

export interface WorkshopObstaclePreset {
  id: string;
  label: string;
  subtitle: string;
  swatch: string;
  config: Partial<WorkshopObstacleConfig>;
}

export interface AAAGuideStep {
  step: string;
  title: string;
  engineTech: string;
  summary: string;
  inStudio: string;
}

export interface WorkshopAmbiencePreset {
  id: AudioAmbiencePreset;
  label: string;
  subtitle: string;
  accent: string;
}

export interface WorkshopVoicePreset {
  id: WorkshopVoiceId;
  label: string;
  tone: string;
  defaultStyle: string;
}

export const WORKSHOP_AMBIENCE_PRESETS: WorkshopAmbiencePreset[] = [
  {
    id: 'mountain_breeze',
    label: 'Brisa da Serra',
    subtitle: 'Vento suave nas montanhas ao pôr do sol',
    accent: '#d97706',
  },
  {
    id: 'city_night',
    label: 'Cidade à Noite',
    subtitle: 'Zumbido urbano e trânsito distante',
    accent: '#38bdf8',
  },
  {
    id: 'ocean_wave',
    label: 'Ondas da Costa',
    subtitle: 'Mar contínuo e brisa tropical aberta',
    accent: '#0ea5e9',
  },
  {
    id: 'action_pulse',
    label: 'Pulso de Ação',
    subtitle: 'Grave rítmico estilo lobby battle royale',
    accent: '#ef4444',
  },
  {
    id: 'silent',
    label: 'Silêncio',
    subtitle: 'Apenas efeitos de passos e salto (se ativos)',
    accent: '#64748b',
  },
];

export const WORKSHOP_VOICE_PRESETS: WorkshopVoicePreset[] = [
  {
    id: 'Fenrir',
    label: 'Fenrir',
    tone: 'Masculina intensa',
    defaultStyle: 'Energético e confiante, estilo herói de ação',
  },
  {
    id: 'Charon',
    label: 'Charon',
    tone: 'Masculina grave',
    defaultStyle: 'Voz firme e cinematográfica, ritmo calmo',
  },
  {
    id: 'Puck',
    label: 'Puck',
    tone: 'Jovem ágil',
    defaultStyle: 'Alegre, rápido e empolgado para corrida',
  },
  {
    id: 'Kore',
    label: 'Kore',
    tone: 'Feminina firme',
    defaultStyle: 'Determinada e clara, estilo operadora tática',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr',
    tone: 'Feminina leve',
    defaultStyle: 'Natural, fluida e próxima',
  },
];

export const WORKSHOP_VOICE_LINE_SUGGESTIONS: string[] = [
  'Vamos dominar esta estrada!',
  'Atenção à curva, acelera sem medo!',
  'Equipa pronta, rumo ao topo da serra.',
  'Ninguém nos alcança nesta corrida!',
];

export const WORKSHOP_CHARACTER_PRESETS: WorkshopCharacterPreset[] = [
  {
    id: 'tactical_hero',
    label: 'Herói Tático da Serra',
    subtitle: 'Colete jeans, óculos escuros e tranças',
    badge: 'Foto IA',
    thumbnailUrl: '/assets/workshop/char_tactical_hero.jpg',
    swatch: '#254a73',
    config: {
      name: 'Herói Tático da Serra',
      renderMode: 'photo25d',
      photoUrl: '/assets/workshop/char_tactical_hero.jpg',
      cutoutMode: 'auto',
      skinColor: '#6f462f',
      hairColor: '#161210',
      shirtColor: '#f1f5f9',
      vestColor: '#254a73',
      pantsColor: '#1e3a5f',
      shoeColor: '#f8fafc',
      accessoryVest: true,
      accessorySunglasses: true,
      accessoryBraids: true,
      accessoryWatch: true,
      accessoryBackpack: false,
      accessoryCap: false,
      animation: 'run',
    },
  },
  {
    id: 'user_photo_serra',
    label: 'Corredor da Serra',
    subtitle: 'A tua foto real de referência',
    badge: 'Sua Foto',
    thumbnailUrl: '/assets/aistudio/IMG-20261203-WA0056_d8481b9a.jpg',
    swatch: '#1e3a5f',
    config: {
      name: 'Corredor da Serra',
      renderMode: 'photo25d',
      photoUrl: '/assets/aistudio/IMG-20261203-WA0056_d8481b9a.jpg',
      cutoutMode: 'soft',
      skinColor: '#66402c',
      hairColor: '#141110',
      shirtColor: '#f8fafc',
      vestColor: '#1e3a5f',
      pantsColor: '#1a2f4b',
      shoeColor: '#f8fafc',
      accessoryVest: true,
      accessorySunglasses: true,
      accessoryBraids: true,
      accessoryWatch: true,
      accessoryBackpack: false,
      accessoryCap: false,
      animation: 'run',
    },
  },
  {
    id: 'urban_runner',
    label: 'Atleta Urbano',
    subtitle: 'Jaqueta tática escura e joggers',
    badge: 'Foto IA',
    thumbnailUrl: '/assets/workshop/char_urban_runner.jpg',
    swatch: '#334155',
    config: {
      name: 'Atleta Urbano',
      renderMode: 'photo25d',
      photoUrl: '/assets/workshop/char_urban_runner.jpg',
      cutoutMode: 'auto',
      skinColor: '#8d5d40',
      hairColor: '#1c1816',
      shirtColor: '#f8fafc',
      vestColor: '#1f2937',
      pantsColor: '#374151',
      shoeColor: '#e2e8f0',
      accessoryVest: true,
      accessorySunglasses: false,
      accessoryBraids: false,
      accessoryWatch: true,
      accessoryBackpack: true,
      accessoryCap: false,
      animation: 'run',
    },
  },
  {
    id: 'street_female',
    label: 'Operadora Urbana',
    subtitle: 'Bomber verde oliva e cargo tático',
    badge: 'Foto IA',
    thumbnailUrl: '/assets/workshop/char_street_female.jpg',
    swatch: '#4d5d45',
    config: {
      name: 'Operadora Urbana',
      renderMode: 'photo25d',
      photoUrl: '/assets/workshop/char_street_female.jpg',
      cutoutMode: 'auto',
      skinColor: '#a87454',
      hairColor: '#231712',
      shirtColor: '#111827',
      vestColor: '#4d5d45',
      pantsColor: '#363b35',
      shoeColor: '#f8fafc',
      accessoryVest: true,
      accessorySunglasses: false,
      accessoryBraids: false,
      accessoryWatch: true,
      accessoryBackpack: true,
      accessoryCap: false,
      animation: 'run',
    },
  },
  {
    id: 'pbr_street_denim',
    label: 'Streetwear 3D PBR',
    subtitle: 'Modelo 3D articulado com colete e tranças',
    badge: '3D PBR',
    swatch: '#1d4ed8',
    config: {
      name: 'Streetwear 3D PBR',
      renderMode: 'pbr3d',
      photoUrl: undefined,
      skinColor: '#6f462f',
      hairColor: '#161210',
      shirtColor: '#f8fafc',
      vestColor: '#1e40af',
      pantsColor: '#1e293b',
      shoeColor: '#f8fafc',
      accessoryVest: true,
      accessorySunglasses: true,
      accessoryBraids: true,
      accessoryWatch: true,
      accessoryBackpack: false,
      accessoryCap: false,
      clothRoughness: 0.8,
      animation: 'run',
    },
  },
  {
    id: 'pbr_spec_ops',
    label: 'Agente Noturno 3D',
    subtitle: 'Mochila tática, boné e visual sombrio',
    badge: '3D PBR',
    swatch: '#0f172a',
    config: {
      name: 'Agente Noturno 3D',
      renderMode: 'pbr3d',
      photoUrl: undefined,
      skinColor: '#c08c68',
      hairColor: '#1c1917',
      shirtColor: '#1e293b',
      vestColor: '#0f172a',
      pantsColor: '#111827',
      shoeColor: '#ef4444',
      accessoryVest: true,
      accessorySunglasses: true,
      accessoryBraids: false,
      accessoryWatch: true,
      accessoryBackpack: true,
      accessoryCap: true,
      clothRoughness: 0.65,
      animation: 'run',
    },
  },
];

export const WORKSHOP_VEHICLE_PRESETS: WorkshopVehiclePreset[] = [
  {
    id: 'gt_coupe',
    label: 'Coupé GT Metálico',
    subtitle: 'Aerofólio traseiro, clearcoat e faróis LED',
    swatch: '#b91c1c',
    config: {
      name: 'Coupé GT Metálico',
      bodyStyle: 'sport',
      bodyColor: '#b91c1c',
      accentColor: '#e2e8f0',
      wheelScale: 1.06,
      paintMetalness: 0.86,
      paintRoughness: 0.16,
      headlightsOn: true,
      headlightColor: '#fef08a',
    },
  },
  {
    id: 'interceptor_dark',
    label: 'Interceptor Noturno',
    subtitle: 'Aço grafite fosco com luzes azul gelo',
    swatch: '#1e293b',
    config: {
      name: 'Interceptor Noturno',
      bodyStyle: 'sport',
      bodyColor: '#1e293b',
      accentColor: '#f59e0b',
      wheelScale: 1.1,
      paintMetalness: 0.78,
      paintRoughness: 0.32,
      headlightsOn: true,
      headlightColor: '#93c5fd',
    },
  },
  {
    id: 'tactical_suv',
    label: 'SUV Tático 4x4',
    subtitle: 'Rack de tejadilho e suspensão elevada',
    swatch: '#3f6212',
    config: {
      name: 'SUV Tático 4x4',
      bodyStyle: 'suv',
      bodyColor: '#3f6212',
      accentColor: '#18181b',
      wheelScale: 1.24,
      paintMetalness: 0.42,
      paintRoughness: 0.48,
      headlightsOn: true,
      headlightColor: '#fde68a',
    },
  },
  {
    id: 'street_sedan',
    label: 'Sedan Urbano Prata',
    subtitle: 'Clássico realista para tráfego de cidade',
    swatch: '#94a3b8',
    config: {
      name: 'Sedan Urbano Prata',
      bodyStyle: 'sedan',
      bodyColor: '#94a3b8',
      accentColor: '#0f172a',
      wheelScale: 1.0,
      paintMetalness: 0.88,
      paintRoughness: 0.22,
      headlightsOn: true,
      headlightColor: '#fef9c3',
    },
  },
];

export const WORKSHOP_SCENARIO_PRESETS: WorkshopScenarioPreset[] = [
  {
    id: 'mountain_sunset',
    label: 'Serra ao Pôr do Sol',
    subtitle: 'Estrada de montanha com luz dourada',
    thumbnailUrl: '/assets/workshop/sky_mountain_sunset.jpg',
    config: {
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
  },
  {
    id: 'night_city',
    label: 'Avenida Noturna',
    subtitle: 'Arranha-céus iluminados e reflexos',
    thumbnailUrl: '/assets/workshop/sky_night_city.jpg',
    config: {
      skyPreset: 'night',
      roadStyle: 'city',
      skyImageUrl: '/assets/workshop/sky_night_city.jpg',
      fogColor: '#0e1729',
      fogDensity: 0.0082,
      keyLightColor: '#a8c7ff',
      keyLightIntensity: 1.65,
      hemiIntensity: 0.65,
      rimLightIntensity: 2.25,
    },
  },
  {
    id: 'coastal_day',
    label: 'Costa Tropical',
    subtitle: 'Sol forte, mar azul e falésias verdes',
    thumbnailUrl: '/assets/workshop/sky_coastal_day.jpg',
    config: {
      skyPreset: 'day',
      roadStyle: 'coastal',
      skyImageUrl: '/assets/workshop/sky_coastal_day.jpg',
      fogColor: '#bfdcf5',
      fogDensity: 0.0044,
      keyLightColor: '#fff5e1',
      keyLightIntensity: 2.95,
      hemiIntensity: 1.35,
      rimLightIntensity: 1.05,
    },
  },
  {
    id: 'highway_dusk',
    label: 'Autoestrada Crepúsculo',
    subtitle: 'Contraste cinematográfico azul e âmbar',
    thumbnailUrl: '/assets/workshop/sky_night_city.jpg',
    config: {
      skyPreset: 'dusk',
      roadStyle: 'highway',
      skyImageUrl: '/assets/workshop/sky_night_city.jpg',
      fogColor: '#3a3457',
      fogDensity: 0.0068,
      keyLightColor: '#b7c7ff',
      keyLightIntensity: 2.1,
      hemiIntensity: 0.82,
      rimLightIntensity: 1.9,
    },
  },
];

export const WORKSHOP_OBSTACLE_PRESETS: WorkshopObstaclePreset[] = [
  {
    id: 'jersey_barrier',
    label: 'Barreira Jersey',
    subtitle: 'Betão desgastado com faixas e sinalizador',
    swatch: '#d97706',
    config: {
      name: 'Barreira Jersey Urbana',
      style: 'barrier',
      primaryColor: '#d97706',
      stripeColor: '#f8fafc',
      scale: 1.0,
      weathering: 0.45,
      emissiveOn: true,
    },
  },
  {
    id: 'supply_crate',
    label: 'Caixa Tática',
    subtitle: 'Loot crate reforçada estilo battle royale',
    swatch: '#65a30d',
    config: {
      name: 'Caixa Tática',
      style: 'crate',
      primaryColor: '#4d7c0f',
      stripeColor: '#facc15',
      scale: 1.05,
      weathering: 0.52,
      emissiveOn: false,
    },
  },
  {
    id: 'street_lamp',
    label: 'Poste Urbano LED',
    subtitle: 'Iluminação noturna com cone de luz suave',
    swatch: '#475569',
    config: {
      name: 'Poste Urbano LED',
      style: 'lamppost',
      primaryColor: '#334155',
      stripeColor: '#fef08a',
      scale: 1.0,
      weathering: 0.3,
      emissiveOn: true,
    },
  },
  {
    id: 'mountain_pine',
    label: 'Árvore de Serra',
    subtitle: 'Pinheiro realista para margens de estrada',
    swatch: '#166534',
    config: {
      name: 'Pinheiro de Serra',
      style: 'tree',
      primaryColor: '#1f5a32',
      stripeColor: '#2f7a44',
      scale: 1.12,
      weathering: 0.35,
      emissiveOn: false,
    },
  },
  {
    id: 'traffic_cone',
    label: 'Cone de Trânsito',
    subtitle: 'Alta visibilidade com faixa refletora',
    swatch: '#ea580c',
    config: {
      name: 'Cone de Trânsito',
      style: 'cone',
      primaryColor: '#ea580c',
      stripeColor: '#f8fafc',
      scale: 1.0,
      weathering: 0.3,
      emissiveOn: true,
    },
  },
  {
    id: 'steel_bollard',
    label: 'Balizador de Aço',
    subtitle: 'Cilindro de proteção com anel luminoso',
    swatch: '#334155',
    config: {
      name: 'Balizador de Aço',
      style: 'bollard',
      primaryColor: '#334155',
      stripeColor: '#38bdf8',
      scale: 1.0,
      weathering: 0.25,
      emissiveOn: true,
    },
  },
];

export const AAA_PIPELINE_GUIDE_STEPS: AAAGuideStep[] = [
  {
    step: '01',
    title: 'Modelação e Malha (Mesh)',
    engineTech: 'Blender / Maya → FBX ou GLB',
    summary:
      'Unity e Unreal nunca usam cubos simples para o herói final. Artistas esculpem milhares de triângulos com anatomia real, dobras na roupa e proporções naturais.',
    inStudio:
      'Na Oficina 3D podes combinar personagens 3D articulados (com colete, tranças, óculos e ténis) ou usar uma foto realista em modo Foto IA 2.5D recortada dentro do cenário.',
  },
  {
    step: '02',
    title: 'Materiais PBR e Texturas',
    engineTech: 'Albedo + Normal/Bump + Roughness + Metalness',
    summary:
      'Em vez de uma cor lisa, cada superfície combina várias camadas de textura: grão do asfalto, desgaste do betão, trama do jeans e verniz metálico da pintura do carro.',
    inStudio:
      'O motor gera mapas PBR procedurais (asfalto com rastos e fissuras, tecido denim, betão riscado) e deixa-te ajustar Rugosidade, Metalicidade e Desgaste em tempo real.',
  },
  {
    step: '03',
    title: 'Esqueleto e Animação (Rigging)',
    engineTech: 'Bones + Blend Trees + Motion Capture',
    summary:
      'O boneco é ligado a ossos virtuais (quadril, joelhos, ombros, cotovelos) que se dobram suavemente durante corrida, salto, queda e respiração.',
    inStudio:
      'Cada personagem da Oficina inclui ciclo animado Parado, Caminhar, Correr e Saltar ligado ao ritmo da estrada e ao salto com Espaço/toque.',
  },
  {
    step: '04',
    title: 'Céu, Luz e Tone Mapping',
    engineTech: 'HDRI Skybox + 3-Point Lighting + ACES Filmic',
    summary:
      'O realismo salta quando a luz quente do sol bate de frente, uma luz de recorte ilumina as costas e o horizonte mostra montanhas ou prédios reais com neblina atmosférica.',
    inStudio:
      'A Oficina aplica ACESFilmicToneMapping, RoomEnvironment, luz principal + recorte (rim light) e fundos panorâmicos reais de serra, noite urbana e costa.',
  },
  {
    step: '05',
    title: 'Prefabs Reutilizáveis e Proteção',
    engineTech: 'Unity Prefabs / Unreal Blueprints',
    summary:
      'Os profissionais editam personagem, carro e cenário numa biblioteca independente e depois aplicam essas peças em qualquer cena ou jogo sem reescrever tudo do zero.',
    inStudio:
      'Escolhe o jogo alvo no topo da Oficina e clica em Aplicar ao Jogo — o pacote fica guardado em src/game/workshopAssets.js e protegido por Versões automáticas.',
  },
];

export function loadGlobalWorkshopPack(): WorkshopAssetsConfig {
  try {
    if (typeof localStorage === 'undefined') return createDefaultWorkshopAssets();
    const raw = localStorage.getItem(GLOBAL_WORKSHOP_STORAGE_KEY);
    if (!raw) return createDefaultWorkshopAssets();
    return normalizeWorkshopAssets(JSON.parse(raw));
  } catch {
    return createDefaultWorkshopAssets();
  }
}

export function saveGlobalWorkshopPack(config: WorkshopAssetsConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GLOBAL_WORKSHOP_STORAGE_KEY, JSON.stringify(normalizeWorkshopAssets(config)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadUserWorkshopUploads(): WorkshopUploadItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(USER_WORKSHOP_UPLOADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is WorkshopUploadItem =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.dataUrl === 'string' &&
        ['character_photo', 'skybox', 'texture'].includes(item.role)
    );
  } catch {
    return [];
  }
}

export function saveUserWorkshopUploads(items: WorkshopUploadItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Keep up to 12 most recent uploads to stay well within localStorage quota
    localStorage.setItem(USER_WORKSHOP_UPLOADS_KEY, JSON.stringify(items.slice(0, 12)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
