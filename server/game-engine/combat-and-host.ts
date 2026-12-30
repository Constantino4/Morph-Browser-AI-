// Three.js AAA Combat, AI Squad, Loot/Mission Systems, 3D Lobby & Unified Game Host Orchestrator

export const ENGINE_COMBAT_JS = `import * as THREE from 'three';
import { createAnimatedCharacter } from './assets.js';

export const WEAPON_STATS = {
  sniper_yellow: {
    id: 'sniper_yellow',
    label: 'Rifle Precisão Mk2',
    damage: 78,
    fireRate: 0.95,
    magSize: 8,
    reloadSec: 1.5,
    range: 145,
    spread: 0.004,
    zoomFov: 26,
    tracerColor: 0xfacc15,
  },
  assault_rifle: {
    id: 'assault_rifle',
    label: 'SCAR Tática',
    damage: 24,
    fireRate: 0.13,
    magSize: 30,
    reloadSec: 1.25,
    range: 95,
    spread: 0.022,
    zoomFov: 40,
    tracerColor: 0xfb923c,
  },
  shotgun: {
    id: 'shotgun',
    label: 'M1014 Combate',
    damage: 16,
    pellets: 5,
    fireRate: 0.68,
    magSize: 8,
    reloadSec: 1.4,
    range: 34,
    spread: 0.085,
    zoomFov: 48,
    tracerColor: 0xf87171,
  },
  katana: {
    id: 'katana',
    label: 'Katana Lâmina',
    damage: 58,
    fireRate: 0.42,
    magSize: 999,
    reloadSec: 0,
    range: 4.5,
    spread: 0.05,
    zoomFov: 52,
    tracerColor: 0x38bdf8,
    melee: true,
  },
};

export function createCombatFXManager(scene) {
  const tracers = [];
  const sparks = [];
  const tracerMatCache = new Map();

  function spawnTracer(start, end, colorHex = 0xfacc15) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = Math.max(0.4, dir.length());
    dir.normalize();
    let mat = tracerMatCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
      tracerMatCache.set(colorHex, mat);
    }
    const geo = new THREE.CylinderGeometry(0.025, 0.025, Math.min(len, 18), 6);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    const mid = new THREE.Vector3().addVectors(start, dir.clone().multiplyScalar(Math.min(len * 0.5, 9)));
    mesh.position.copy(mid);
    mesh.lookAt(end);
    scene.add(mesh);
    tracers.push({ mesh, life: 0.09 });
  }

  function spawnBurst(pos, colorHex = 0xf97316, count = 8) {
    for (let i = 0; i < count; i++) {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.09, 0.09),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      p.position.copy(pos);
      scene.add(p);
      sparks.push({
        mesh: p,
        vel: new THREE.Vector3((Math.random() - 0.5) * 9, 2 + Math.random() * 5, (Math.random() - 0.5) * 9),
        life: 0.35 + Math.random() * 0.2,
      });
    }
  }

  function update(dt) {
    for (let i = tracers.length - 1; i >= 0; i--) {
      tracers[i].life -= dt;
      if (tracers[i].life <= 0) {
        scene.remove(tracers[i].mesh);
        tracers[i].mesh.geometry.dispose();
        tracers.splice(i, 1);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      s.vel.y -= 18 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.scale.multiplyScalar(0.94);
      if (s.life <= 0) {
        scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        sparks.splice(i, 1);
      }
    }
  }

  function clear() {
    tracers.forEach((t) => scene.remove(t.mesh));
    sparks.forEach((s) => scene.remove(s.mesh));
    tracers.length = 0;
    sparks.length = 0;
  }

  return { spawnTracer, spawnBurst, update, clear };
}

export async function spawnBotSquad({
  scene,
  renderer,
  patrolPoints,
  count = 6,
  genre = 'battle_royale',
  world,
}) {
  const bots = [];
  const models = genre === 'adventure' ? ['robot', 'xbot', 'soldier'] : ['xbot', 'soldier'];
  const tints = [0xef4444, 0xf97316, 0x8b5cf6, 0x0ea5e9];
  const botNames = ['Agente_01', 'Unidade_02', 'Sentinela_03', 'Patrulha_04', 'Vanguard_05', 'Batedor_06', 'Drone_07', 'Guarda_08'];

  for (let i = 0; i < count; i++) {
    const pt = patrolPoints[i % patrolPoints.length] || { x: (i - 3) * 14, y: 0, z: -24 };
    const char = await createAnimatedCharacter({
      model: models[i % models.length],
      tintColor: tints[i % tints.length],
      weaponId: i % 3 === 0 ? 'sniper_yellow' : 'assault_rifle',
      renderer,
    });
    char.wrapper.position.set(pt.x, world.getGroundHeight(pt.x, pt.z), pt.z);

    // Floating Overhead HP Bar
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.11),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    barBg.position.set(0, 2.18, 0);
    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.075),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    barFill.position.set(0, 2.18, 0.01);
    char.wrapper.add(barBg, barFill);

    scene.add(char.wrapper);
    bots.push({
      id: \`bot_\${i}\`,
      name: botNames[i % botNames.length],
      char,
      barBg,
      barFill,
      hp: 100,
      maxHp: 100,
      alive: true,
      speed: genre === 'adventure' ? 4.4 : 4.8,
      shootCooldown: 1.2 + Math.random() * 1.4,
      strafeDir: i % 2 === 0 ? 1 : -1,
      patrolTarget: new THREE.Vector3(pt.x + (Math.random() - 0.5) * 18, 0, pt.z + (Math.random() - 0.5) * 18),
    });
  }
  return bots;
}

export function createLootAndMissions(scene, lootSpawns = [], genre = 'battle_royale') {
  const items = [];
  const colorMap = {
    medkit: 0x10b981,
    armor: 0x38bdf8,
    ammo: 0xf59e0b,
    sniper_crate: 0xfacc15,
  };

  lootSpawns.forEach((sp, idx) => {
    const g = new THREE.Group();
    const isBeacon = genre === 'open_world' || sp.kind === 'sniper_crate';
    const col = colorMap[sp.kind] || 0xf59e0b;

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.52, 0.75),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, roughness: 0.3, metalness: 0.5 })
    );
    crate.position.y = 0.35;
    crate.castShadow = true;
    g.add(crate);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: col })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    g.add(ring);

    if (isBeacon) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.45, 18, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.position.y = 9;
      g.add(beam);
    }

    g.position.set(sp.x, sp.y, sp.z);
    scene.add(g);
    items.push({
      id: \`loot_\${idx}\`,
      kind: genre === 'open_world' ? 'cash_mission' : sp.kind,
      group: g,
      crate,
      active: true,
    });
  });

  return {
    items,
    update(t) {
      items.forEach((it, idx) => {
        if (!it.active) return;
        it.crate.rotation.y = t * 1.4 + idx;
        it.crate.position.y = 0.4 + Math.sin(t * 2.5 + idx) * 0.1;
      });
    },
  };
}
`;

export const ENGINE_GAME_HOST_JS = `import * as THREE from 'three';
import { createAAARenderer } from './renderer.js';
import { MorphAudioSynth } from './audio.js';
import { createAnimatedCharacter, createCompanionPet } from './assets.js';
import { buildArenaLobbyStage, buildMountainVillageLobby, buildPlayableWorld } from './worldBuilder.js';
import { createVehicleMesh } from './vehicles.js';
import { WEAPON_STATS, createCombatFXManager, spawnBotSquad, createLootAndMissions } from './combat.js';

function injectDefaultEngineStyles() {
  if (document.getElementById('morph-aaa-engine-styles')) return;
  const st = document.createElement('style');
  st.id = 'morph-aaa-engine-styles';
  st.textContent = \`
    * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; -webkit-user-select: none; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #070b14; color: #f8fafc; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; touch-action: none; }
    #viewport { position: fixed; inset: 0; width: 100vw; height: 100vh; overflow: hidden; }
    #game-canvas { display: block; width: 100%; height: 100%; outline: none; }
    .hud-glass { background: rgba(9, 13, 24, 0.78); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 12px; color: #f8fafc; }
    #profile-badge { position: fixed; top: 14px; left: 14px; z-index: 30; display: flex; align-items: center; gap: 10px; padding: 8px 14px 8px 10px; }
    .avatar-hex { width: 38px; height: 38px; border-radius: 9px; background: linear-gradient(135deg, #f59e0b, #dc2626); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 15px; color: #0f172a; }
    #lobby-dock { position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); z-index: 35; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; padding: 10px 14px; max-width: 96vw; }
    .lobby-btn { border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.08); color: #f1f5f9; padding: 9px 14px; border-radius: 9px; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: transform .15s, background .15s; }
    .lobby-btn:hover { background: rgba(255,255,255,0.16); }
    .lobby-btn.is-active { background: #0284c7; border-color: #38bdf8; color: #fff; }
    .play-cta { background: linear-gradient(135deg, #f59e0b, #ea580c); border: 0; color: #0f172a; font-weight: 800; font-size: 14px; padding: 11px 26px; border-radius: 10px; cursor: pointer; text-transform: uppercase; letter-spacing: 0.04em; box-shadow: 0 8px 24px rgba(245,158,11,0.35); }
    .play-cta:hover { transform: translateY(-1px); filter: brightness(1.06); }
    #hud-layer { position: fixed; inset: 0; pointer-events: none; z-index: 25; display: none; }
    #hud-top-left { position: absolute; top: 14px; left: 14px; display: flex; align-items: flex-start; gap: 10px; pointer-events: auto; }
    #minimap { width: 118px; height: 118px; border-radius: 12px; border: 2px solid rgba(56,189,248,0.45); background: rgba(7,11,20,0.84); }
    .bars-col { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; min-width: 170px; }
    .bar-track { width: 100%; height: 9px; border-radius: 99px; background: rgba(255,255,255,0.14); overflow: hidden; }
    .bar-fill { height: 100%; transition: width .12s; }
    #hud-top-right { position: absolute; top: 14px; right: 14px; display: flex; align-items: center; gap: 8px; pointer-events: auto; }
    .stat-box { padding: 8px 12px; font-variant-numeric: tabular-nums; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
    #hud-bottom-right { position: absolute; bottom: 16px; right: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: auto; }
    .weapon-card { padding: 10px 14px; display: flex; align-items: center; gap: 12px; font-variant-numeric: tabular-nums; }
    .action-row { display: flex; gap: 8px; }
    .hud-icon-btn { pointer-events: auto; min-width: 44px; min-height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.2); background: rgba(15,23,42,0.85); color: #fff; font-weight: 700; font-size: 12px; cursor: pointer; }
    .hud-icon-btn.fire { background: rgba(220,38,38,0.88); border-color: #f87171; min-width: 62px; min-height: 62px; border-radius: 999px; font-size: 13px; }
    #crosshair { position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%); width: 22px; height: 22px; pointer-events: none; z-index: 26; display: none; }
    #crosshair::before, #crosshair::after { content: ''; position: absolute; background: rgba(255,255,255,0.92); box-shadow: 0 0 4px rgba(0,0,0,0.8); }
    #crosshair::before { left: 10px; top: 2px; width: 2px; height: 18px; }
    #crosshair::after { top: 10px; left: 2px; height: 2px; width: 18px; }
    #scope-overlay { position: fixed; inset: 0; pointer-events: none; z-index: 24; display: none; background: radial-gradient(circle at center, transparent 22%, rgba(0,0,0,0.92) 34%); }
    #killfeed { position: fixed; top: 68px; right: 14px; display: flex; flex-direction: column; gap: 5px; z-index: 26; pointer-events: none; max-width: 260px; }
    .kf-item { padding: 5px 10px; border-radius: 7px; background: rgba(15,23,42,0.82); border-left: 3px solid #f59e0b; font-size: 11.5px; color: #f8fafc; }
    #joystick-zone { position: fixed; bottom: 22px; left: 22px; width: 114px; height: 114px; border-radius: 999px; border: 2px solid rgba(255,255,255,0.22); background: rgba(15,23,42,0.45); pointer-events: auto; touch-action: none; display: none; }
    #joystick-knob { position: absolute; top: 37px; left: 37px; width: 40px; height: 40px; border-radius: 999px; background: rgba(248,250,252,0.85); pointer-events: none; }
    #results-overlay { position: fixed; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center; background: rgba(5,8,16,0.84); padding: 20px; }
    .results-card { width: 100%; max-width: 440px; padding: 28px; text-align: center; display: flex; flex-direction: column; gap: 16px; }
    .hint-line { font-size: 11.5px; color: #94a3b8; }
    body.is-playing #mode-ribbon { display: none !important; }
    @media (hover: none), (max-width: 860px) {
      #minimap { width: 88px; height: 88px; }
      .bars-col { min-width: 132px; padding: 8px 10px; }
      #lobby-dock {
        bottom: 10px;
        width: calc(100vw - 20px);
        max-width: 420px;
        padding: 8px;
        gap: 6px;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .lobby-btn {
        padding: 7px 8px;
        font-size: 11px;
        text-align: center;
      }
      #lobby-dock .play-cta {
        grid-column: span 2;
        padding: 10px 14px;
        font-size: 13px;
      }
    }
  \`;
  document.head.appendChild(st);
}

function buildHudDom(config) {
  injectDefaultEngineStyles();
  let vp = document.getElementById('viewport');
  if (!vp) {
    vp = document.createElement('div');
    vp.id = 'viewport';
    document.body.prepend(vp);
  }
  let canvas = document.getElementById('game-canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'game-canvas';
    vp.appendChild(canvas);
  }

  const rootUi = document.createElement('div');
  rootUi.innerHTML = \`
    <div id="profile-badge" class="hud-glass">
      <div class="avatar-hex">E</div>
      <div>
        <div style="font-size:13px;font-weight:700;letter-spacing:0.02em">\${config.playerName || 'OPERADOR_01'}</div>
        <div style="font-size:11px;color:#94a3b8;font-variant-numeric:tabular-nums">ID: \${config.playerId || '100940987'} · \${config.title || 'Cena 3D'}</div>
      </div>
    </div>

    <div id="lobby-dock" class="hud-glass">
      <button type="button" class="lobby-btn \${config.lobbyTheme !== 'village' ? 'is-active' : ''}" data-lobby="arena">Cenário Arena</button>
      <button type="button" class="lobby-btn \${config.lobbyTheme === 'village' ? 'is-active' : ''}" data-lobby="village">Cenário Vale</button>
      <button type="button" class="lobby-btn" id="btn-cycle-weapon">Ferramenta: Rifle Precisão</button>
      <button type="button" class="lobby-btn" id="btn-cycle-pet">Companheiro: Chama</button>
      <button type="button" class="lobby-btn" id="btn-lobby-quality">Gráficos: ULTRA</button>
      <button type="button" class="play-cta" id="start-btn">Iniciar Simulação</button>
    </div>

    <div id="scope-overlay"></div>
    <div id="crosshair"></div>
    <div id="killfeed"></div>

    <div id="hud-layer">
      <div id="hud-top-left">
        <canvas id="minimap" width="128" height="128"></canvas>
        <div class="hud-glass bars-col">
          <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700">
            <span>VIDA</span><span id="hp-text">100</span>
          </div>
          <div class="bar-track"><div id="hp-fill" class="bar-fill" style="width:100%;background:#10b981"></div></div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:#94a3b8;margin-top:2px">
            <span>ESCUDO</span><span id="armor-text">50</span>
          </div>
          <div class="bar-track"><div id="armor-fill" class="bar-fill" style="width:50%;background:#38bdf8"></div></div>
        </div>
      </div>

      <div id="hud-top-right">
        <div class="hud-glass stat-box">
          <span>Vivos: <strong id="alive-val" style="color:#f59e0b">7</strong></span>
          <span>Abates: <strong id="score-val" style="color:#38bdf8">0</strong></span>
          <span id="zone-stat">Zona: 88m</span>
        </div>
        <button type="button" class="hud-icon-btn" id="btn-hud-quality">Ultra</button>
        <button type="button" class="hud-icon-btn" id="mute-btn">Som</button>
        <button type="button" class="hud-icon-btn" id="btn-back-lobby">Lobby</button>
      </div>

      <div id="joystick-zone"><div id="joystick-knob"></div></div>

      <div id="hud-bottom-right">
        <div id="vehicle-prompt" class="hud-glass" style="display:none;padding:6px 12px;font-size:12px;color:#fde047"></div>
        <div class="hud-glass weapon-card">
          <div>
            <div id="weapon-name" style="font-size:12px;font-weight:700;color:#facc15">Rifle Precisão Mk2</div>
            <div id="ammo-val" style="font-size:18px;font-weight:800">8 / 32</div>
          </div>
          <div class="action-row">
            <button type="button" class="hud-icon-btn" id="btn-swap">Trocar</button>
            <button type="button" class="hud-icon-btn" id="btn-reload">Recarregar (R)</button>
            <button type="button" class="hud-icon-btn" id="btn-heal">Kit (E)</button>
          </div>
        </div>
        <div class="action-row">
          <button type="button" class="hud-icon-btn" id="btn-interact" style="display:none">Entrar Carro (F)</button>
          <button type="button" class="hud-icon-btn" id="btn-scope">Mira</button>
          <button type="button" class="hud-icon-btn" id="btn-jump">Saltar</button>
          <button type="button" class="hud-icon-btn fire" id="btn-fire">AÇÃO</button>
        </div>
        <div class="hint-line">WASD mover · Arrastar ecrã/rato apontar · Shift correr · 1-4 módulos</div>
      </div>
    </div>

    <div id="results-overlay">
      <div class="hud-glass results-card">
        <h2 id="res-title" style="font-size:26px;font-weight:800;color:#f59e0b">MISSÃO CONCLUÍDA</h2>
        <p id="res-sub" style="font-size:14px;color:#cbd5e1"></p>
        <div style="display:flex;justify-content:center;gap:12px">
          <button type="button" class="lobby-btn" id="res-lobby-btn">Voltar ao Cenário</button>
          <button type="button" class="play-cta" id="restart-btn">Reiniciar</button>
        </div>
      </div>
    </div>
  \`;
  document.body.appendChild(rootUi);
  return { canvas };
}

export async function launchMorphAAAGame(userConfig = {}) {
  const config = {
    title: 'Arena Strike 3D',
    genre: 'battle_royale', // 'battle_royale' | 'open_world' | 'adventure'
    lobbyTheme: 'arena',    // 'arena' | 'village'
    heroModel: 'soldier',
    defaultWeapon: 'sniper_yellow',
    petVariant: 'ember_spirit',
    enemyCount: 6,
    quality: 'ultra',
    ...userConfig,
  };

  const { canvas } = buildHudDom(config);
  const engine = createAAARenderer(canvas, config.quality);
  const audio = new MorphAudioSynth();
  const fx = createCombatFXManager(engine.scene);

  const weaponIds = ['sniper_yellow', 'assault_rifle', 'shotgun', 'katana'];
  let weaponIdx = Math.max(0, weaponIds.indexOf(config.defaultWeapon));
  let petVariant = config.petVariant || 'ember_spirit';
  let lobbyTheme = config.lobbyTheme === 'village' ? 'village' : 'arena';
  let gameMode = 'LOBBY'; // 'LOBBY' | 'PLAYING' | 'RESULTS'

  // Spawn Main Hero & Companion Pet
  const hero = await createAnimatedCharacter({
    model: config.heroModel || 'soldier',
    weaponId: weaponIds[weaponIdx],
    renderer: engine.renderer,
  });
  engine.scene.add(hero.wrapper);

  let pet = await createCompanionPet({ variant: petVariant });
  engine.scene.add(pet.group);

  let activeEnv = null;
  let bots = [];
  let vehicles = [];
  let lootSystem = null;
  let activeVehicle = null;

  const state = {
    hp: 100,
    maxHp: 100,
    armor: 50,
    medkits: 2,
    kills: 0,
    cash: 0,
    ammo: {
      sniper_yellow: { mag: 8, reserve: 32 },
      assault_rifle: { mag: 30, reserve: 120 },
      shotgun: { mag: 8, reserve: 32 },
      katana: { mag: 999, reserve: 999 },
    },
    reloadingUntil: 0,
    lastFireAt: 0,
    scoped: false,
    yaw: Math.PI, // Player faces forward away from camera in combat
    pitch: 0.14,
    lobbyOrbitYaw: 0.15,
    velY: 0,
    grounded: true,
  };

  const keys = {};
  let joyVec = { x: 0, y: 0 };
  let isPointerDragging = false;
  let lastPointer = { x: 0, y: 0 };

  function pushKillfeed(msg) {
    const kf = document.getElementById('killfeed');
    if (!kf) return;
    const item = document.createElement('div');
    item.className = 'kf-item';
    item.textContent = msg;
    kf.prepend(item);
    while (kf.children.length > 4) kf.removeChild(kf.lastChild);
    window.setTimeout(() => item.remove(), 4200);
  }

  function updateWeaponHud() {
    const wid = weaponIds[weaponIdx];
    const st = WEAPON_STATS[wid];
    const wName = document.getElementById('weapon-name');
    const aVal = document.getElementById('ammo-val');
    const lobbyW = document.getElementById('btn-cycle-weapon');
    if (wName) wName.textContent = st.label;
    if (lobbyW) lobbyW.textContent = \`Arma: \${st.label}\`;
    if (aVal) {
      const a = state.ammo[wid];
      aVal.textContent = st.melee ? 'CORPO A CORPO' : \`\${a.mag} / \${a.reserve}\`;
    }
  }

  function updateQualityLabels() {
    const q = engine.getQuality().toUpperCase();
    const b1 = document.getElementById('btn-lobby-quality');
    const b2 = document.getElementById('btn-hud-quality');
    if (b1) b1.textContent = \`Gráficos: \${q}\`;
    if (b2) b2.textContent = q;
  }

  async function mountLobby(theme) {
    gameMode = 'LOBBY';
    lobbyTheme = theme;
    activeVehicle = null;
    state.scoped = false;
    document.body.classList.remove('is-playing');
    document.getElementById('scope-overlay').style.display = 'none';
    document.getElementById('crosshair').style.display = 'none';
    document.getElementById('hud-layer').style.display = 'none';
    document.getElementById('results-overlay').style.display = 'none';
    document.getElementById('lobby-dock').style.display = window.innerWidth <= 860 ? 'grid' : 'flex';
    document.getElementById('profile-badge').style.display = 'flex';

    // Clear old scene world & entities
    bots.forEach((b) => engine.scene.remove(b.char.wrapper));
    bots = [];
    vehicles.forEach((v) => engine.scene.remove(v.root));
    vehicles = [];
    if (lootSystem) {
      lootSystem.items.forEach((i) => engine.scene.remove(i.group));
      lootSystem = null;
    }
    fx.clear();
    if (activeEnv) activeEnv.dispose();
    engine.keyLight.position.set(28, 46, 26);
    engine.keyLight.target.position.set(0, 0, 0);

    activeEnv =
      theme === 'village'
        ? buildMountainVillageLobby(engine.scene, engine.renderer)
        : buildArenaLobbyStage(engine.scene, engine.renderer, engine.getQuality());

    hero.wrapper.visible = true;
    hero.wrapper.position.set(0, 0, 0);
    hero.wrapper.rotation.set(0, 0, 0);
    hero.equipWeapon(weaponIds[weaponIdx]);

    pet.group.position.set(-1.35, 0, 0.4);
    pet.group.rotation.set(0, 0.3, 0);

    document.querySelectorAll('[data-lobby]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-lobby') === theme);
    });
    updateWeaponHud();
    updateQualityLabels();

    document.body.dataset.state = 'title';
    // Immediately snap camera to showcase full hero head-to-toe + pet + stage
    const isPortrait = window.innerHeight > window.innerWidth;
    const dist = isPortrait ? 5.15 : 4.25;
    engine.camera.fov = isPortrait ? 52 : 46;
    engine.camera.position.set(Math.sin(state.lobbyOrbitYaw) * dist, 1.42, Math.cos(state.lobbyOrbitYaw) * dist);
    engine.camera.lookAt(0, 0.96, -0.85);
    engine.camera.updateProjectionMatrix();
  }

  async function startMatch() {
    audio.unlock();
    audio.playUiClick();
    gameMode = 'PLAYING';
    document.body.dataset.state = 'playing';
    document.body.classList.add('is-playing');
    state.hp = 100;
    state.armor = 50;
    state.medkits = 2;
    state.kills = 0;
    state.cash = 0;
    state.yaw = Math.PI;
    state.pitch = 0.14;
    state.scoped = false;
    activeVehicle = null;
    state.ammo = {
      sniper_yellow: { mag: 8, reserve: 32 },
      assault_rifle: { mag: 30, reserve: 120 },
      shotgun: { mag: 8, reserve: 32 },
      katana: { mag: 999, reserve: 999 },
    };

    document.getElementById('lobby-dock').style.display = 'none';
    document.getElementById('profile-badge').style.display = 'none';
    document.getElementById('results-overlay').style.display = 'none';
    document.getElementById('hud-layer').style.display = 'block';
    document.getElementById('crosshair').style.display = 'block';
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 860;
    document.getElementById('joystick-zone').style.display = isTouch ? 'block' : 'none';

    if (activeEnv) activeEnv.dispose();
    activeEnv = buildPlayableWorld(engine.scene, engine.renderer, config.genre, config);

    hero.wrapper.visible = true;
    hero.wrapper.position.set(0, activeEnv.getGroundHeight(0, 0), 0);
    hero.equipWeapon(weaponIds[weaponIdx]);

    vehicles = [];
    for (const vs of activeEnv.vehicleSpawns || []) {
      const car = createVehicleMesh({ style: vs.style, color: vs.color });
      car.root.position.set(vs.x, activeEnv.getGroundHeight(vs.x, vs.z), vs.z);
      engine.scene.add(car.root);
      vehicles.push(car);
    }

    lootSystem = createLootAndMissions(engine.scene, activeEnv.lootSpawns, config.genre);
    bots = await spawnBotSquad({
      scene: engine.scene,
      renderer: engine.renderer,
      patrolPoints: activeEnv.patrolPoints,
      count: config.enemyCount || 6,
      genre: config.genre,
      world: activeEnv,
    });

    if (typeof config.onCustomWorldReady === 'function') {
      try { config.onCustomWorldReady(engine.scene, activeEnv, hero); } catch {}
    }

    // Immediately snap third-person camera behind hero so frame 1 is framed cleanly
    const gy0 = hero.wrapper.position.y;
    engine.camera.fov = 58;
    engine.camera.position.set(
      hero.wrapper.position.x - Math.sin(state.yaw) * 4.2 - Math.cos(state.yaw) * 0.68,
      gy0 + 1.88,
      hero.wrapper.position.z - Math.cos(state.yaw) * 4.2 + Math.sin(state.yaw) * 0.68
    );
    engine.camera.lookAt(
      hero.wrapper.position.x + Math.sin(state.yaw) * 14,
      gy0 + 1.45,
      hero.wrapper.position.z + Math.cos(state.yaw) * 14
    );
    engine.camera.updateProjectionMatrix();

    updateWeaponHud();
    pushKillfeed('Simulação ativa! Testa movimento, veículos (F) e interação 3D.');
  }

  function finishMatch(victory, subtitle) {
    gameMode = 'RESULTS';
    document.body.dataset.state = 'gameover';
    state.scoped = false;
    document.getElementById('scope-overlay').style.display = 'none';
    document.getElementById('crosshair').style.display = 'none';
    document.getElementById('results-overlay').style.display = 'flex';
    document.getElementById('res-title').textContent = victory ? 'OBJETIVO CONCLUÍDO' : 'SIMULAÇÃO TERMINADA';
    document.getElementById('res-title').style.color = victory ? '#f59e0b' : '#ef4444';
    document.getElementById('res-sub').textContent = subtitle || \`Alvos: \${state.kills} · Pontos: \${state.kills * 250 + state.cash}\`;
    if (victory) audio.playVictory();
  }

  function performFire() {
    if (gameMode !== 'PLAYING' || activeVehicle) return;
    const now = performance.now() / 1000;
    if (now < state.reloadingUntil) return;
    const wid = weaponIds[weaponIdx];
    const w = WEAPON_STATS[wid];
    if (now - state.lastFireAt < w.fireRate) return;
    const ammoPool = state.ammo[wid];
    if (!w.melee && ammoPool.mag <= 0) {
      triggerReload();
      return;
    }

    state.lastFireAt = now;
    if (!w.melee) ammoPool.mag--;
    audio.playShoot(wid);
    updateWeaponHud();

    const pellets = w.pellets || 1;
    const raycaster = new THREE.Raycaster();
    const muzzle = hero.getMuzzleWorldPosition();

    for (let p = 0; p < pellets; p++) {
      const sx = (Math.random() - 0.5) * w.spread * (state.scoped ? 0.15 : 1);
      const sy = (Math.random() - 0.5) * w.spread * (state.scoped ? 0.15 : 1);
      raycaster.setFromCamera(new THREE.Vector2(sx, sy), engine.camera);
      raycaster.far = w.range;

      // Check bot hit capsules directly cleanly
      let hitBot = null;
      let bestDist = w.range;
      let hitPt = raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, w.range);

      for (const bot of bots) {
        if (!bot.alive) continue;
        const center = bot.char.wrapper.position.clone().add(new THREE.Vector3(0, 1.05, 0));
        const toBot = center.clone().sub(raycaster.ray.origin);
        const proj = toBot.dot(raycaster.ray.direction);
        if (proj <= 0 || proj >= bestDist) continue;
        const closest = raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, proj);
        const perp = closest.distanceTo(center);
        if (perp < 0.72) {
          bestDist = proj;
          hitBot = bot;
          hitPt = closest;
        }
      }

      if (!w.melee) {
        fx.spawnTracer(muzzle, hitPt, w.tracerColor);
      }

      if (hitBot) {
        fx.spawnBurst(hitPt, 0xef4444, 7);
        audio.playHit();
        hitBot.hp -= w.damage;
        if (hitBot.hp <= 0) {
          hitBot.alive = false;
          hitBot.char.wrapper.rotation.x = -Math.PI / 2;
          hitBot.char.wrapper.position.y += 0.22;
          hitBot.barBg.visible = false;
          hitBot.barFill.visible = false;
          state.kills++;
          audio.playKill();
          pushKillfeed(\`Abateste \${hitBot.name} com \${w.label}!\`);
          const aliveCount = bots.filter((b) => b.alive).length + 1;
          if (aliveCount <= 1 && config.genre !== 'open_world') {
            finishMatch(true, \`Sobrevivente #1! Abates totais: \${state.kills}\`);
          }
        } else {
          const pct = Math.max(0.02, hitBot.hp / hitBot.maxHp);
          hitBot.barFill.scale.x = pct;
        }
      } else if (!w.melee) {
        fx.spawnBurst(hitPt, 0xfbbf24, 3);
      }
    }
  }

  function triggerReload() {
    const wid = weaponIds[weaponIdx];
    const w = WEAPON_STATS[wid];
    if (w.melee) return;
    const pool = state.ammo[wid];
    if (pool.mag >= w.magSize || pool.reserve <= 0) return;
    audio.playReload();
    state.reloadingUntil = performance.now() / 1000 + w.reloadSec;
    window.setTimeout(() => {
      const need = w.magSize - pool.mag;
      const take = Math.min(need, pool.reserve);
      pool.mag += take;
      pool.reserve -= take;
      updateWeaponHud();
    }, w.reloadSec * 1000);
  }

  function useMedkit() {
    if (state.medkits <= 0 || state.hp >= 100) return;
    state.medkits--;
    state.hp = Math.min(100, state.hp + 40);
    audio.playPickup();
    pushKillfeed(\`Kit Médico usado (+40 Vida). Restantes: \${state.medkits}\`);
  }

  function toggleVehicleEntry() {
    if (gameMode !== 'PLAYING') return;
    if (activeVehicle) {
      activeVehicle.driver = null;
      hero.wrapper.visible = true;
      hero.wrapper.position.copy(activeVehicle.root.position).add(new THREE.Vector3(2.2, 0.2, 0));
      activeVehicle = null;
      return;
    }
    for (const v of vehicles) {
      if (v.root.position.distanceTo(hero.wrapper.position) < 4.5) {
        activeVehicle = v;
        v.driver = 'player';
        hero.wrapper.visible = false;
        audio.playPickup();
        return;
      }
    }
  }

  // Event Listeners
  document.querySelectorAll('[data-lobby]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playUiClick();
      mountLobby(btn.getAttribute('data-lobby'));
    });
  });
  document.getElementById('btn-cycle-weapon').addEventListener('click', () => {
    audio.playUiClick();
    weaponIdx = (weaponIdx + 1) % weaponIds.length;
    hero.equipWeapon(weaponIds[weaponIdx]);
    updateWeaponHud();
  });
  document.getElementById('btn-cycle-pet').addEventListener('click', async () => {
    audio.playUiClick();
    petVariant = petVariant === 'ember_spirit' ? 'fox' : 'ember_spirit';
    document.getElementById('btn-cycle-pet').textContent = petVariant === 'fox' ? 'Mascote: Raposa GLB' : 'Mascote: Chama';
    engine.scene.remove(pet.group);
    pet = await createCompanionPet({ variant: petVariant });
    pet.group.position.set(-1.35, 0, 0.4);
    engine.scene.add(pet.group);
  });
  const cycleQuality = () => {
    audio.playUiClick();
    const order = ['ultra', 'medium', 'low'];
    const next = order[(order.indexOf(engine.getQuality()) + 1) % order.length];
    engine.setQuality(next);
    updateQualityLabels();
    if (gameMode === 'LOBBY') mountLobby(lobbyTheme);
  };
  document.getElementById('btn-lobby-quality').addEventListener('click', cycleQuality);
  document.getElementById('btn-hud-quality').addEventListener('click', cycleQuality);
  document.getElementById('start-btn').addEventListener('click', startMatch);
  document.getElementById('restart-btn').addEventListener('click', startMatch);
  document.getElementById('btn-back-lobby').addEventListener('click', () => mountLobby(lobbyTheme));
  document.getElementById('res-lobby-btn').addEventListener('click', () => mountLobby(lobbyTheme));
  document.getElementById('mute-btn').addEventListener('click', () => {
    const m = audio.setMuted(!audio.muted);
    document.getElementById('mute-btn').textContent = m ? 'Mudo' : 'Som';
  });
  document.getElementById('btn-fire').addEventListener('click', performFire);
  document.getElementById('btn-reload').addEventListener('click', triggerReload);
  document.getElementById('btn-heal').addEventListener('click', useMedkit);
  document.getElementById('btn-interact').addEventListener('click', toggleVehicleEntry);
  document.getElementById('btn-swap').addEventListener('click', () => {
    weaponIdx = (weaponIdx + 1) % weaponIds.length;
    hero.equipWeapon(weaponIds[weaponIdx]);
    updateWeaponHud();
  });
  document.getElementById('btn-scope').addEventListener('click', () => {
    state.scoped = !state.scoped;
    document.getElementById('scope-overlay').style.display = state.scoped ? 'block' : 'none';
  });
  document.getElementById('btn-jump').addEventListener('click', () => {
    if (state.grounded && !activeVehicle) {
      state.velY = 8.4;
      state.grounded = false;
      audio.playJump();
    }
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === 'r') triggerReload();
    if (k === 'e') useMedkit();
    if (k === 'f') toggleVehicleEntry();
    if (['1', '2', '3', '4'].includes(k)) {
      weaponIdx = Number(k) - 1;
      hero.equipWeapon(weaponIds[weaponIdx]);
      updateWeaponHud();
    }
    if (e.code === 'Space' && gameMode === 'PLAYING' && state.grounded && !activeVehicle) {
      state.velY = 8.4;
      state.grounded = false;
      audio.playJump();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    isPointerDragging = true;
    lastPointer = { x: e.clientX, y: e.clientY };
    if (gameMode === 'PLAYING' && e.button === 2) {
      state.scoped = !state.scoped;
      document.getElementById('scope-overlay').style.display = state.scoped ? 'block' : 'none';
    } else if (gameMode === 'PLAYING' && e.button === 0 && !e.target.closest('button')) {
      performFire();
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointermove', (e) => {
    if (!isPointerDragging) return;
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    if (gameMode === 'LOBBY') {
      state.lobbyOrbitYaw -= dx * 0.008;
    } else if (gameMode === 'PLAYING') {
      state.yaw -= dx * 0.0045;
      state.pitch = THREE.MathUtils.clamp(state.pitch + dy * 0.0038, -0.35, 0.72);
    }
  });
  window.addEventListener('pointerup', () => { isPointerDragging = false; });

  // Mobile Touch Joystick
  const joyZone = document.getElementById('joystick-zone');
  const joyKnob = document.getElementById('joystick-knob');
  joyZone.addEventListener('pointermove', (e) => {
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    const rect = joyZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = THREE.MathUtils.clamp((e.clientX - cx) / 38, -1, 1);
    const dy = THREE.MathUtils.clamp((e.clientY - cy) / 38, -1, 1);
    joyVec = { x: dx, y: dy };
    joyKnob.style.transform = \`translate(\${dx * 28}px, \${dy * 28}px)\`;
  });
  const resetJoy = () => { joyVec = { x: 0, y: 0 }; joyKnob.style.transform = 'translate(0,0)'; };
  joyZone.addEventListener('pointerup', resetJoy);
  joyZone.addEventListener('pointercancel', resetJoy);

  window.addEventListener('resize', () => engine.resize(window.innerWidth, window.innerHeight));
  engine.resize(window.innerWidth, window.innerHeight);

  await mountLobby(lobbyTheme);

  function drawMinimap() {
    const mm = document.getElementById('minimap');
    if (!mm || gameMode !== 'PLAYING') return;
    const ctx = mm.getContext('2d');
    const w = mm.width;
    const h = mm.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090e1a';
    ctx.fillRect(0, 0, w, h);

    const scale = w / 220;
    const cx = w / 2;
    const cy = h / 2;

    if (activeEnv?.getZoneRadius && config.genre === 'battle_royale') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, activeEnv.getZoneRadius() * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (lootSystem) {
      ctx.fillStyle = '#facc15';
      for (const it of lootSystem.items) {
        if (!it.active) continue;
        ctx.fillRect(cx + it.group.position.x * scale - 1.5, cy + it.group.position.z * scale - 1.5, 3, 3);
      }
    }

    ctx.fillStyle = '#ef4444';
    for (const bot of bots) {
      if (!bot.alive) continue;
      ctx.beginPath();
      ctx.arc(cx + bot.char.wrapper.position.x * scale, cy + bot.char.wrapper.position.z * scale, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = activeVehicle ? activeVehicle.root.position.x : hero.wrapper.position.x;
    const pz = activeVehicle ? activeVehicle.root.position.z : hero.wrapper.position.z;
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(cx + px * scale, cy + pz * scale, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  const clock = new THREE.Clock();
  const _camTarget = new THREE.Vector3();
  const _camPos = new THREE.Vector3();

  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    if (activeEnv?.update) activeEnv.update(t, dt);
    fx.update(dt);

    if (gameMode === 'LOBBY') {
      hero.setAnimState('idle', dt);
      pet.update(dt, t, false);
      const isPortrait = window.innerHeight > window.innerWidth;
      const dist = isPortrait ? 5.15 : 4.25;
      const orbitAngle = isPointerDragging ? state.lobbyOrbitYaw : Math.sin(t * 0.25) * 0.24 + state.lobbyOrbitYaw;
      _camPos.set(Math.sin(orbitAngle) * dist, 1.42, Math.cos(orbitAngle) * dist);
      _camTarget.set(0, 0.96, -0.85);
      engine.camera.position.lerp(_camPos, 0.14);
      engine.camera.lookAt(_camTarget);
      engine.camera.fov = THREE.MathUtils.lerp(engine.camera.fov, isPortrait ? 52 : 46, 0.12);
      engine.camera.updateProjectionMatrix();
    } else if (gameMode === 'PLAYING' && activeEnv) {
      const targetFov = state.scoped ? WEAPON_STATS[weaponIds[weaponIdx]].zoomFov : 58;
      engine.camera.fov = THREE.MathUtils.lerp(engine.camera.fov, targetFov, 0.18);
      engine.camera.updateProjectionMatrix();

      // Player Movement vs Driving
      const fwdInput = (keys['w'] || keys['arrowup'] ? 1 : 0) - (keys['s'] || keys['arrowdown'] ? 1 : 0) - joyVec.y;
      const sideInput = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0) + joyVec.x;

      if (activeVehicle) {
        activeVehicle.update(dt, fwdInput, -sideInput, activeEnv);
        const vp = activeVehicle.root.position;
        _camTarget.set(vp.x, vp.y + 1.4, vp.z);
        _camPos.set(
          vp.x - Math.sin(activeVehicle.yaw) * 7.8,
          vp.y + 3.4,
          vp.z - Math.cos(activeVehicle.yaw) * 7.8
        );
        engine.camera.position.lerp(_camPos, 0.14);
        engine.camera.lookAt(_camTarget);
      } else {
        const isSprinting = Boolean(keys['shift']) && fwdInput > 0.2;
        const moveSpeed = isSprinting ? 9.4 : 5.8;
        const moveDir = new THREE.Vector3();
        if (Math.abs(fwdInput) > 0.05 || Math.abs(sideInput) > 0.05) {
          const sinY = Math.sin(state.yaw);
          const cosY = Math.cos(state.yaw);
          moveDir.set(
            sinY * fwdInput - cosY * sideInput,
            0,
            cosY * fwdInput + sinY * sideInput
          ).normalize();
          const nx = hero.wrapper.position.x + moveDir.x * moveSpeed * dt;
          const nz = hero.wrapper.position.z + moveDir.z * moveSpeed * dt;

          let hitWallX = false;
          let hitWallZ = false;
          for (const c of activeEnv.colliders) {
            if (nx > c.minX - 0.55 && nx < c.maxX + 0.55 && hero.wrapper.position.z > c.minZ - 0.55 && hero.wrapper.position.z < c.maxZ + 0.55) hitWallX = true;
            if (hero.wrapper.position.x > c.minX - 0.55 && hero.wrapper.position.x < c.maxX + 0.55 && nz > c.minZ - 0.55 && nz < c.maxZ + 0.55) hitWallZ = true;
          }
          const maxR = (activeEnv.worldRadius || 105) - 2;
          if (!hitWallX && Math.abs(nx) < maxR) hero.wrapper.position.x = nx;
          if (!hitWallZ && Math.abs(nz) < maxR) hero.wrapper.position.z = nz;
          hero.setAnimState(isSprinting ? 'run' : 'walk', dt);
          audio.playFootstep(isSprinting);
        } else {
          hero.setAnimState('idle', dt);
        }

        hero.wrapper.rotation.y = state.yaw;
        const gy = activeEnv.getGroundHeight(hero.wrapper.position.x, hero.wrapper.position.z);
        if (!state.grounded || hero.wrapper.position.y > gy + 0.02) {
          state.velY -= 22 * dt;
          hero.wrapper.position.y += state.velY * dt;
          if (hero.wrapper.position.y <= gy) {
            hero.wrapper.position.y = gy;
            state.velY = 0;
            state.grounded = true;
          }
        } else {
          hero.wrapper.position.y = gy;
        }

        // Companion pet follows hero smoothly
        const petTarget = new THREE.Vector3(
          hero.wrapper.position.x - Math.cos(state.yaw) * 1.15 - Math.sin(state.yaw) * 0.6,
          gy,
          hero.wrapper.position.z + Math.sin(state.yaw) * 1.15 - Math.cos(state.yaw) * 0.6
        );
        pet.group.position.lerp(petTarget, 0.08);
        pet.group.rotation.y = state.yaw;
        pet.update(dt, t, moveDir.lengthSq() > 0.01);

        // Over-the-shoulder AAA Third-Person Camera with slight right offset
        const camDist = state.scoped ? 0.85 : 4.2;
        const shoulderOffset = state.scoped ? 0.25 : 0.68;
        const camX = hero.wrapper.position.x - Math.sin(state.yaw) * camDist - Math.cos(state.yaw) * shoulderOffset;
        const camZ = hero.wrapper.position.z - Math.cos(state.yaw) * camDist + Math.sin(state.yaw) * shoulderOffset;
        const camY = Math.max(gy + 0.6, hero.wrapper.position.y + 1.68 + Math.sin(state.pitch) * 2.2);
        engine.camera.position.lerp(_camPos.set(camX, camY, camZ), 0.28);
        _camTarget.set(
          hero.wrapper.position.x + Math.sin(state.yaw) * 14,
          hero.wrapper.position.y + 1.45 - Math.sin(state.pitch) * 8,
          hero.wrapper.position.z + Math.cos(state.yaw) * 14
        );
        engine.camera.lookAt(_camTarget);
      }

      // Shadow light follows player
      engine.keyLight.position.set(hero.wrapper.position.x + 28, hero.wrapper.position.y + 44, hero.wrapper.position.z + 24);
      engine.keyLight.target.position.copy(hero.wrapper.position);

      // Vehicle proximity prompt
      const nearCar = vehicles.find((v) => v.root.position.distanceTo(hero.wrapper.position) < 4.5);
      const vBtn = document.getElementById('btn-interact');
      if (vBtn) {
        vBtn.style.display = activeVehicle || nearCar ? 'inline-flex' : 'none';
        vBtn.textContent = activeVehicle ? 'Sair Carro (F)' : 'Entrar Carro (F)';
      }

      // Loot pickups
      if (lootSystem) {
        lootSystem.update(t);
        for (const it of lootSystem.items) {
          if (!it.active) continue;
          if (it.group.position.distanceTo(hero.wrapper.position) < 2.2) {
            it.active = false;
            it.group.visible = false;
            audio.playPickup();
            if (it.kind === 'medkit') { state.medkits++; pushKillfeed('Apanhaste Kit Médico (+1)'); }
            else if (it.kind === 'armor') { state.armor = Math.min(100, state.armor + 35); pushKillfeed('Escudo reforçado (+35)'); }
            else if (it.kind === 'ammo') { state.ammo[weaponIds[weaponIdx]].reserve += 24; pushKillfeed('Munição +24'); }
            else { state.cash += 500; pushKillfeed('Caixa Especial recolhida (+500 pts)'); }
            updateWeaponHud();
          }
        }
      }

      // Safe Zone Damage
      if (config.genre === 'battle_royale' && activeEnv.getZoneRadius) {
        const zr = activeEnv.getZoneRadius();
        const zStat = document.getElementById('zone-stat');
        if (zStat) zStat.textContent = \`Zona: \${Math.round(zr)}m\`;
        if (Math.hypot(hero.wrapper.position.x, hero.wrapper.position.z) > zr) {
          state.hp = Math.max(0, state.hp - dt * 4.5);
        }
      }

      // AI Bots Squad Update
      const playerPos = activeVehicle ? activeVehicle.root.position : hero.wrapper.position;
      for (const bot of bots) {
        if (!bot.alive) continue;
        const bp = bot.char.wrapper.position;
        const dist = bp.distanceTo(playerPos);
        const dirToPlayer = playerPos.clone().sub(bp);
        dirToPlayer.y = 0;

        if (dist < 42) {
          const targetYaw = Math.atan2(dirToPlayer.x, dirToPlayer.z);
          bot.char.wrapper.rotation.y = targetYaw;
          if (dist > 14) {
            dirToPlayer.normalize();
            bp.x += dirToPlayer.x * bot.speed * dt;
            bp.z += dirToPlayer.z * bot.speed * dt;
            bot.char.setAnimState('run', dt);
          } else {
            // Strafe around player
            bp.x += Math.cos(targetYaw) * bot.strafeDir * 2.6 * dt;
            bp.z -= Math.sin(targetYaw) * bot.strafeDir * 2.6 * dt;
            bot.char.setAnimState('walk', dt);
          }
          bot.shootCooldown -= dt;
          if (bot.shootCooldown <= 0) {
            bot.shootCooldown = 1.6 + Math.random() * 1.4;
            const muzzleB = bot.char.getMuzzleWorldPosition();
            const missOffset = new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.0 + Math.random() * 0.5, (Math.random() - 0.5) * 1.5);
            const aimPt = playerPos.clone().add(missOffset);
            fx.spawnTracer(muzzleB, aimPt, 0xef4444);
            if (dist < 28 && Math.random() < 0.42 && !activeVehicle) {
              const dmg = 9;
              if (state.armor > 0) {
                const absorb = Math.min(state.armor, dmg * 0.6);
                state.armor -= absorb;
                state.hp = Math.max(0, state.hp - (dmg - absorb));
              } else {
                state.hp = Math.max(0, state.hp - dmg);
              }
            }
          }
        } else {
          // Patrol
          const toPat = bot.patrolTarget.clone().sub(bp);
          toPat.y = 0;
          if (toPat.length() < 2) {
            bot.patrolTarget.set((Math.random() - 0.5) * 90, 0, (Math.random() - 0.5) * 90);
          } else {
            toPat.normalize();
            bot.char.wrapper.rotation.y = Math.atan2(toPat.x, toPat.z);
            bp.x += toPat.x * 3.1 * dt;
            bp.z += toPat.z * 3.1 * dt;
            bot.char.setAnimState('walk', dt);
          }
        }

        bp.y = activeEnv.getGroundHeight(bp.x, bp.z);
        bot.barBg.lookAt(engine.camera.position);
        bot.barFill.lookAt(engine.camera.position);
      }

      // Sync HUD Bars & Death Check
      const hpEl = document.getElementById('hp-fill');
      const hpTxt = document.getElementById('hp-text');
      const arEl = document.getElementById('armor-fill');
      const arTxt = document.getElementById('armor-text');
      const scEl = document.getElementById('score-val');
      const alEl = document.getElementById('alive-val');
      if (hpEl) hpEl.style.width = \`\${Math.max(0, Math.round(state.hp))}%\`;
      if (hpTxt) hpTxt.textContent = String(Math.max(0, Math.round(state.hp)));
      if (arEl) arEl.style.width = \`\${Math.max(0, Math.round(state.armor))}%\`;
      if (arTxt) arTxt.textContent = String(Math.max(0, Math.round(state.armor)));
      if (scEl) scEl.textContent = String(state.kills);
      if (alEl) alEl.textContent = String(bots.filter((b) => b.alive).length + (state.hp > 0 ? 1 : 0));

      drawMinimap();

      if (state.hp <= 0) {
        finishMatch(false, \`Foste abatido em combate. Abates conseguidos: \${state.kills}\`);
      }

      if (typeof config.onCustomTick === 'function') {
        try { config.onCustomTick(dt, t, hero, bots, state); } catch {}
      }
    }

    engine.renderFrame();
    if (engine.isSoftwareGl) engine.afterDraw(tick);
    else requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
  return { engine, hero, mountLobby, startMatch };
}
`;
