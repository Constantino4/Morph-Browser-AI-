export type StudioSfxId =
  | 'click'
  | 'success'
  | 'coin'
  | 'jump'
  | 'laser'
  | 'explosion'
  | 'hit'
  | 'powerup'
  | 'notification'
  | 'chime';

export interface StudioSfxPreset {
  id: StudioSfxId;
  name: string;
  category: 'ui' | 'jogo' | 'alerta';
  description: string;
}

export interface StudioVisualAssetPreset {
  id: string;
  name: string;
  category: 'moda' | 'arcade' | 'ui';
  description: string;
  svg: string;
}

export const PLAYABLE_SFX_PRESETS: StudioSfxPreset[] = [
  { id: 'click', name: 'Clique UI', category: 'ui', description: 'Botões, menus e filtros instantâneos' },
  { id: 'success', name: 'Sucesso', category: 'ui', description: 'Compra concluída ou ação confirmada' },
  { id: 'notification', name: 'Notificação', category: 'alerta', description: 'Aviso suave e discreto' },
  { id: 'chime', name: 'Acorde Limpo', category: 'ui', description: 'Transição ou desbloqueio elegante' },
  { id: 'coin', name: 'Moeda / Ponto', category: 'jogo', description: 'Coletável dourado 2D ou 3D' },
  { id: 'jump', name: 'Salto', category: 'jogo', description: 'Salto ágil com variação de pitch' },
  { id: 'laser', name: 'Disparo Laser', category: 'jogo', description: 'Disparo sci-fi ou nave orbital' },
  { id: 'hit', name: 'Impacto', category: 'jogo', description: 'Colisão ou dano físico rápido' },
  { id: 'powerup', name: 'Power-Up', category: 'jogo', description: 'Subida de nível ou bónus especial' },
  { id: 'explosion', name: 'Explosão', category: 'jogo', description: 'Explosão filtrada para arcade' },
];

export interface StudioLanguagePreset {
  id: string;
  name: string;
  badge: string;
  runtime: 'cpp' | 'c' | 'typescript' | 'javascript' | 'game3d' | 'python' | 'bash';
  runnableHere: boolean;
  usedFor: string;
  roleInGames: string;
  templateId?: string;
  starterTitle: string;
  starterCode: string;
  starterFiles?: Record<string, string>;
}

export const LANGUAGE_TOOLKIT_PRESETS: StudioLanguagePreset[] = [
  {
    id: 'lang_cpp',
    name: 'C++17 (GCC / G++)',
    badge: 'Nativo O2',
    runtime: 'cpp',
    runnableHere: true,
    usedFor: 'Processamento de alto desempenho, algoritmos numéricos, estruturas de dados e utilitários nativos.',
    roleInGames: 'Compilado no servidor com g++ -std=c++17 -O2.',
    starterTitle: 'Cálculo Vetorial em C++17',
    starterCode: `#include <iostream>
#include <cmath>
#include <iomanip>

struct Vec3 {
    double x, y, z;
    Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3 operator*(double s) const { return {x * s, y * s, z * s}; }
};

int main() {
    Vec3 pos{0.0, 4.0, 0.0};
    Vec3 vel{6.5, 9.0, 2.0};
    const double g = -9.81, dt = 0.05;

    std::cout << "=== Simulacao Vetorial C++17 ===" << std::endl;
    for (int step = 0; step < 30 && pos.y >= 0.0; ++step) {
        vel.y += g * dt;
        pos = pos + vel * dt;
        if (pos.y < 0.0) pos.y = 0.0;
        std::cout << std::fixed << std::setprecision(2)
                  << "t=" << step * dt << "s | pos=(" << pos.x << ", " << pos.y << ", " << pos.z << ")\\n";
    }
    return 0;
}
`,
  },
  {
    id: 'lang_c',
    name: 'C (GCC Standard)',
    badge: 'Baixo Nível',
    runtime: 'c',
    runnableHere: true,
    usedFor: 'Alocação de memória direta, kernels de motor, redes UDP rápidas e bibliotecas nativas.',
    roleInGames: 'Compilado no servidor com gcc -O2.',
    starterTitle: 'Pool de Memória Zero-GC em C',
    starterCode: `#include <stdio.h>
#include <stdint.h>

typedef struct { float x, y; uint8_t active; } Particle;

int main(void) {
    Particle pool[4] = {
        {0.0f, 1.0f, 1},
        {2.5f, 3.0f, 1},
        {-1.0f, 0.5f, 1},
        {0.0f, 0.0f, 0}
    };
    printf("=== Ring-Buffer de Particulas em C ===\\n");
    for (int i = 0; i < 4; i++) {
        if (pool[i].active) {
            pool[i].y -= 0.45f;
            printf("Slot %d -> (%.2f, %.2f)\\n", i, pool[i].x, pool[i].y);
        }
    }
    return 0;
}
`,
  },
  {
    id: 'lang_ts',
    name: 'TypeScript (ES Modules)',
    badge: 'Tipagem Forte',
    runtime: 'typescript',
    runnableHere: true,
    usedFor: 'Arquitetura ECS, A* pathfinding, regras de negócio, validadores e interfaces de ferramentas.',
    roleInGames: 'Executado em tempo real via tsx no servidor.',
    templateId: 'tpl_ts_ecs',
    starterTitle: 'Arquitetura ECS em TypeScript',
    starterCode: `interface ComponentVel { vx: number; vy: number; }
const entities = new Map<number, { x: number; y: number; vel: ComponentVel }>();
entities.set(1, { x: 0, y: 0, vel: { vx: 3.5, vy: 1.2 } });
entities.set(2, { x: 8, y: -2, vel: { vx: -1.5, vy: 2.0 } });

for (let tick = 1; tick <= 3; tick++) {
  console.log(\`--- Tick \${tick} ---\`);
  for (const [id, e] of entities) {
    e.x += e.vel.vx * 0.5;
    e.y += e.vel.vy * 0.5;
    console.log(\`Entidade #\${id}: (\${e.x.toFixed(2)}, \${e.y.toFixed(2)})\`);
  }
}
`,
  },
  {
    id: 'lang_js',
    name: 'JavaScript / Node.js',
    badge: 'Web & Motor',
    runtime: 'javascript',
    runnableHere: true,
    usedFor: 'Apps web modernas, APIs REST, automação, Web Audio, WebSockets e interfaces interativas.',
    roleInGames: 'Executado em Node.js no servidor e nativamente no Preview Web.',
    starterTitle: 'EventBus & FSM em JavaScript',
    starterCode: `class EventBus {
  constructor() { this.map = new Map(); }
  on(evt, fn) { const list = this.map.get(evt) || []; list.push(fn); this.map.set(evt, list); }
  emit(evt, data) { for (const fn of this.map.get(evt) || []) fn(data); }
}

const bus = new EventBus();
bus.on('physics:hit', (e) => console.log('Colisao detetada em:', e.point, 'impulso:', e.impulse));
bus.emit('physics:hit', { point: [1.4, 0.0, -2.1], impulse: 18.5 });
`,
  },
  {
    id: 'lang_py',
    name: 'Python 3.11',
    badge: 'Ferramentas & IA',
    runtime: 'python',
    runnableHere: true,
    usedFor: 'Balanceamento numérico, pipelines Blender/assets, análise de telemetria e prototipagem IA.',
    roleInGames: 'Executado em Python 3 real no servidor.',
    templateId: 'tpl_python_real',
    starterTitle: 'Balanceamento & Análise em Python',
    starterCode: `import math

for lvl in range(1, 7):
    xp_needed = round(100 * (lvl ** 1.45))
    hp_scale = round(100 + 28 * math.log1p(lvl))
    print(f"Nivel {lvl:02d} -> XP: {xp_needed:5d} | Integridade Base: {hp_scale}")
`,
  },
  {
    id: 'lang_bash',
    name: 'Bash Shell',
    badge: 'Pipeline',
    runtime: 'bash',
    runnableHere: true,
    usedFor: 'Automação de builds, compressão de texturas, testes automáticos e empacotamento.',
    roleInGames: 'Executado diretamente no shell Linux do contentor.',
    starterTitle: 'Script de Pipeline Bash',
    starterCode: `#!/usr/bin/env bash
set -euo pipefail
echo "=== Pipeline do Estudio ==="
echo "Data: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "Node: $(node -v) | Python: $(python3 --version)"
`,
  },
];

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function previewStudioSfx(id: StudioSfxId): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const t = ctx.currentTime;

  const tone = (
    type: OscillatorType,
    fStart: number,
    fEnd: number,
    dur: number,
    vol = 0.16,
    delay = 0
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, t + delay);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, fEnd), t + delay + dur);
    gain.gain.setValueAtTime(0.001, t + delay);
    gain.gain.linearRampToValueAtTime(vol, t + delay + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + delay + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t + delay);
    osc.stop(t + delay + dur + 0.02);
  };

  switch (id) {
    case 'click':
      tone('triangle', 680, 310, 0.055, 0.14);
      break;
    case 'success':
      tone('sine', 523.25, 523.25, 0.11, 0.14, 0);
      tone('sine', 659.25, 659.25, 0.11, 0.14, 0.08);
      tone('triangle', 783.99, 783.99, 0.22, 0.16, 0.16);
      break;
    case 'notification':
      tone('sine', 880, 660, 0.14, 0.12);
      tone('sine', 1174.66, 1174.66, 0.18, 0.1, 0.09);
      break;
    case 'chime':
      tone('sine', 587.33, 587.33, 0.24, 0.12, 0);
      tone('sine', 880, 880, 0.28, 0.1, 0.06);
      break;
    case 'coin':
      tone('square', 987.77, 987.77, 0.07, 0.1, 0);
      tone('square', 1318.51, 1318.51, 0.22, 0.11, 0.07);
      break;
    case 'jump':
      tone('sine', 240, 620, 0.16, 0.16);
      break;
    case 'laser':
      tone('sawtooth', 940, 170, 0.15, 0.12);
      break;
    case 'hit':
      tone('square', 170, 52, 0.11, 0.18);
      break;
    case 'powerup':
      [392, 493.88, 587.33, 783.99].forEach((freq, idx) => {
        tone('triangle', freq, freq * 1.03, 0.1, 0.13, idx * 0.055);
      });
      break;
    case 'explosion': {
      const length = Math.floor(ctx.sampleRate * 0.34);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 1.8);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, t);
      filter.frequency.exponentialRampToValueAtTime(95, t + 0.32);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.26, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(t);
      break;
    }
  }
}

export const MORPH_AUDIO_RUNTIME_SCRIPT = `<script id="morph-audio-engine">
(function(){
  if (window.MorphAudio) return;
  var ctx = null;
  function getCtx() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!ctx) ctx = new Ctx();
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch(e){} }
    return ctx;
  }
  function tone(type, f1, f2, dur, vol, delay) {
    var c = getCtx(); if (!c) return;
    var t = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(24, f2), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol || 0.14, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  window.MorphAudio = {
    unlock: function(){ getCtx(); },
    play: function(name){
      var c = getCtx(); if (!c) return;
      if (name === 'click') return tone('triangle', 680, 310, 0.055, 0.14);
      if (name === 'success') { tone('sine', 523.25, 523.25, 0.11, 0.14, 0); tone('sine', 659.25, 659.25, 0.11, 0.14, 0.08); return tone('triangle', 783.99, 783.99, 0.22, 0.16, 0.16); }
      if (name === 'notification') { tone('sine', 880, 660, 0.14, 0.12, 0); return tone('sine', 1174.66, 1174.66, 0.18, 0.1, 0.09); }
      if (name === 'chime') { tone('sine', 587.33, 587.33, 0.24, 0.12, 0); return tone('sine', 880, 880, 0.28, 0.1, 0.06); }
      if (name === 'coin') { tone('square', 987.77, 987.77, 0.07, 0.1, 0); return tone('square', 1318.51, 1318.51, 0.22, 0.11, 0.07); }
      if (name === 'jump') return tone('sine', 240, 620, 0.16, 0.16);
      if (name === 'laser') return tone('sawtooth', 940, 170, 0.15, 0.12);
      if (name === 'hit') return tone('square', 170, 52, 0.11, 0.18);
      if (name === 'powerup') { [392, 493.88, 587.33, 783.99].forEach(function(f, i){ tone('triangle', f, f * 1.03, 0.1, 0.13, i * 0.055); }); return; }
      if (name === 'explosion') {
        var len = Math.floor(c.sampleRate * 0.34), buf = c.createBuffer(1, len, c.sampleRate), ch = buf.getChannelData(0);
        for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
        var src = c.createBufferSource(); src.buffer = buf;
        var flt = c.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.setValueAtTime(920, c.currentTime); flt.frequency.exponentialRampToValueAtTime(95, c.currentTime + 0.32);
        var gn = c.createGain(); gn.gain.setValueAtTime(0.25, c.currentTime); gn.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.34);
        src.connect(flt); flt.connect(gn); gn.connect(c.destination); src.start();
      }
    }
  };
})();
</script>`;

export function injectMorphAudioIntoCode(code: string): { code: string; alreadyPresent: boolean } {
  if (code.includes('id="morph-audio-engine"') || code.includes('window.MorphAudio')) {
    return { code, alreadyPresent: true };
  }
  if (/<\/head>/i.test(code)) {
    return {
      code: code.replace(/<\/head>/i, `${MORPH_AUDIO_RUNTIME_SCRIPT}\n</head>`),
      alreadyPresent: false,
    };
  }
  if (/<body[^>]*>/i.test(code)) {
    return {
      code: code.replace(/<body([^>]*)>/i, `<body$1>\n${MORPH_AUDIO_RUNTIME_SCRIPT}`),
      alreadyPresent: false,
    };
  }
  return {
    code: `${MORPH_AUDIO_RUNTIME_SCRIPT}\n${code}`,
    alreadyPresent: false,
  };
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const VISUAL_ASSET_PACKS: StudioVisualAssetPreset[] = [
  {
    id: 'fashion_jacket',
    name: 'Casaco Editorial Urbano',
    category: 'moda',
    description: 'Ilustração vetorial de peça de vestuário para catálogos e lojas',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#e2e8f0"/></linearGradient><linearGradient id="coat" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs><rect width="240" height="240" rx="20" fill="url(#bg)"/><path d="M84 44 L106 54 L134 54 L156 44 L188 78 L174 148 L156 144 L158 196 L82 196 L84 144 L66 148 L52 78 Z" fill="url(#coat)" stroke="#334155" stroke-width="2.5"/><path d="M106 54 L120 96 L134 54" fill="none" stroke="#94a3b8" stroke-width="2.5"/><line x1="120" y1="96" x2="120" y2="196" stroke="#475569" stroke-width="2"/><circle cx="112" cy="118" r="3" fill="#cbd5e1"/><circle cx="112" cy="144" r="3" fill="#cbd5e1"/></svg>`,
  },
  {
    id: 'fashion_sneaker',
    name: 'Ténis Minimalista Studio',
    category: 'moda',
    description: 'Calçado desportivo para cards de produto',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff7ed"/><stop offset="100%" stop-color="#ffedd5"/></linearGradient></defs><rect width="240" height="240" rx="20" fill="url(#sbg)"/><path d="M44 152 Q64 96 104 92 L126 116 Q160 120 194 136 Q204 144 198 162 L44 162 Z" fill="#18181b"/><path d="M42 160 L200 160 L196 174 L46 174 Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/><path d="M98 104 L124 128 M112 100 L136 122" stroke="#f97316" stroke-width="4" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'arcade_ship',
    name: 'Nave Espacial Vector',
    category: 'arcade',
    description: 'Sprite HD pronto para jogos Canvas 2D e interfaces sci-fi',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><defs><linearGradient id="space" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#090d16"/><stop offset="100%" stop-color="#172554"/></linearGradient><linearGradient id="hull" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#60a5fa"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient></defs><rect width="240" height="240" rx="20" fill="url(#space)"/><polygon points="120,34 158,136 120,120 82,136" fill="url(#hull)" stroke="#93c5fd" stroke-width="2.5"/><polygon points="120,62 134,108 120,102 106,108" fill="#bae6fd"/><polygon points="82,136 52,166 94,152" fill="#2563eb"/><polygon points="158,136 188,166 146,152" fill="#2563eb"/><ellipse cx="120" cy="144" rx="14" ry="22" fill="#38bdf8" opacity="0.8"/></svg>`,
  },
  {
    id: 'arcade_gem',
    name: 'Cristal / Coletável Neon',
    category: 'arcade',
    description: 'Ícone brilhante para energia, pontos ou loot',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" rx="20" fill="#0b1120"/><polygon points="120,32 178,88 152,196 88,196 62,88" fill="#10b981" stroke="#6ee7b7" stroke-width="3"/><polygon points="120,32 152,88 120,196 88,88" fill="#34d399" opacity="0.72"/><polygon points="120,32 120,196 152,88" fill="#a7f3d0" opacity="0.45"/></svg>`,
  },
  {
    id: 'ui_mesh_hero',
    name: 'Banner Gradiente Editorial',
    category: 'ui',
    description: 'Fundo geométrico nítido para heróis de landing page',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="mbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="55%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#064e3b"/></linearGradient></defs><rect width="320" height="180" rx="16" fill="url(#mbg)"/><circle cx="245" cy="52" r="56" fill="#3b82f6" opacity="0.28"/><circle cx="78" cy="136" r="64" fill="#10b981" opacity="0.22"/><path d="M0 128 Q90 92 175 124 T320 104 L320 180 L0 180 Z" fill="#ffffff" opacity="0.06"/></svg>`,
  },
  {
    id: 'ui_badge_verified',
    name: 'Selo Qualidade Premium',
    category: 'ui',
    description: 'Emblema vetorial para lojas, dashboards e conquistas',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" rx="20" fill="#111827"/><circle cx="120" cy="120" r="68" fill="#065f46" stroke="#34d399" stroke-width="5"/><circle cx="120" cy="120" r="52" fill="none" stroke="#a7f3d0" stroke-width="2" stroke-dasharray="6 5"/><path d="M94 122 L112 140 L148 100" fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
];
