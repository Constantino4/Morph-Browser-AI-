// Core Three.js AAA Renderer, Procedural PBR Textures, Web Audio SFX & Real Skeletal GLB Asset Loader

export const ENGINE_RENDERER_JS = `import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export function detectSoftwareGl() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function createAAARenderer(canvas, initialQuality = 'ultra') {
  const isSoftwareGl = detectSoftwareGl();
  let quality = isSoftwareGl ? 'low' : (initialQuality === 'low' || initialQuality === 'medium' ? initialQuality : 'ultra');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    stencil: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(58, 1, 0.15, 650);

  // Balanced 3-point lighting rig (max 1 shadow caster for smooth FPS on mobile/PC)
  const hemiLight = new THREE.HemisphereLight(0x9ecaff, 0x262938, 0.85);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
  keyLight.position.set(28, 46, 26);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 160;
  const d = 52;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.95);
  rimLight.position.set(-24, 18, -28);
  scene.add(rimLight);

  // Post-processing composer (for Ultra / Medium GPU presets)
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth || 1280, window.innerHeight || 720),
    0.42,
    0.52,
    0.84
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const fxaaPass = new ShaderPass(FXAAShader);
  composer.addPass(fxaaPass);

  let width = 1280;
  let height = 720;

  function applyQuality(nextQuality) {
    if (isSoftwareGl) {
      quality = 'low';
    } else if (nextQuality === 'low' || nextQuality === 'medium' || nextQuality === 'ultra') {
      quality = nextQuality;
    }

    const dpr = window.devicePixelRatio || 1;
    if (quality === 'low') {
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = false;
      keyLight.castShadow = false;
      bloomPass.enabled = false;
      fxaaPass.enabled = false;
    } else if (quality === 'medium') {
      renderer.setPixelRatio(Math.min(dpr, 1.35));
      renderer.shadowMap.enabled = true;
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      bloomPass.enabled = false;
      fxaaPass.enabled = true;
    } else {
      renderer.setPixelRatio(Math.min(dpr, 2));
      renderer.shadowMap.enabled = true;
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      bloomPass.enabled = true;
      fxaaPass.enabled = true;
    }
    resize(width, height);
    return quality;
  }

  function resize(w, h) {
    width = Math.max(64, Math.round(w));
    height = Math.max(64, Math.round(h));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    const pr = renderer.getPixelRatio();
    composer.setSize(width, height);
    composer.setPixelRatio(pr);
    bloomPass.resolution.set(width, height);
    if (fxaaPass.material?.uniforms?.resolution) {
      fxaaPass.material.uniforms.resolution.value.set(1 / (width * pr), 1 / (height * pr));
    }
  }

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') {
      return window.setTimeout(() => cb(performance.now()), 80);
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        window.setTimeout(() => cb(performance.now()), 80);
      }
    };
    return window.setTimeout(poll, 5);
  }

  function renderFrame() {
    if (!isSoftwareGl && (quality === 'ultra' || quality === 'medium')) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  const vignetteShader = {
    uniforms: {
      tDiffuse: { value: null },
      uVignette: { value: 0.28 },
      uChromatic: { value: 0.0014 },
    },
    vertexShader: \`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    \`,
    fragmentShader: \`
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uChromatic;
      varying vec2 vUv;
      void main() {
        vec2 dir = vUv - vec2(0.5);
        float dist = length(dir);
        vec2 offset = dir * uChromatic;
        float r = texture2D(tDiffuse, vUv + offset).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, vUv - offset).b;
        vec3 col = vec3(r, g, b);
        float vig = smoothstep(0.88, 0.22, dist * (0.95 + uVignette));
        col *= mix(1.0, vig, uVignette);
        gl_FragColor = vec4(col, 1.0);
      }
    \`,
  };
  const gradePass = new ShaderPass(vignetteShader);
  gradePass.enabled = false;
  composer.addPass(gradePass);

  applyQuality(quality);

  return {
    renderer,
    scene,
    camera,
    hemiLight,
    keyLight,
    rimLight,
    bloomPass,
    gradePass,
    composer,
    isSoftwareGl,
    getQuality: () => quality,
    setQuality: applyQuality,
    resize,
    renderFrame,
    afterDraw,
  };
}

export function createInstancedBatch(geometry, material, transforms = []) {
  const count = Math.max(1, transforms.length);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  transforms.forEach((tr, idx) => {
    dummy.position.set(tr.x || 0, tr.y || 0, tr.z || 0);
    dummy.rotation.set(tr.rx || 0, tr.ry || 0, tr.rz || 0);
    const sx = tr.sx ?? tr.scale ?? 1;
    const sy = tr.sy ?? tr.scale ?? 1;
    const sz = tr.sz ?? tr.scale ?? 1;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export function createLODGroup(levels = []) {
  const lod = new THREE.LOD();
  levels.forEach((lvl) => {
    if (lvl?.object) lod.addLevel(lvl.object, lvl.distance ?? 0);
  });
  return lod;
}

export function createAtmosphericSkyDome(scene, preset = 'day_village') {
  const presets = {
    day_village: {
      topColor: 0x1d70d6,
      midColor: 0x67b6f5,
      horizonColor: 0xdff1ff,
      sunColor: 0xfff5d6,
      fogColor: 0xbde0fc,
      fogDensity: 0.0042,
      sunDir: new THREE.Vector3(0.45, 0.62, -0.58).normalize(),
    },
    arena_night: {
      topColor: 0x0a071a,
      midColor: 0x26123d,
      horizonColor: 0x6e2438,
      sunColor: 0xffb347,
      fogColor: 0x22102c,
      fogDensity: 0.0085,
      sunDir: new THREE.Vector3(0.2, 0.35, -0.85).normalize(),
    },
    island_battle: {
      topColor: 0x1a68c4,
      midColor: 0x5aaef2,
      horizonColor: 0xd3ecff,
      sunColor: 0xffe8b3,
      fogColor: 0xbadcf7,
      fogDensity: 0.0045,
      sunDir: new THREE.Vector3(0.55, 0.58, 0.45).normalize(),
    },
    gta_sunset: {
      topColor: 0x1c2b5c,
      midColor: 0x80426d,
      horizonColor: 0xf48f5c,
      sunColor: 0xffd088,
      fogColor: 0x8d576d,
      fogDensity: 0.0048,
      sunDir: new THREE.Vector3(-0.6, 0.28, -0.65).normalize(),
    },
    sunset_city: {
      topColor: 0x1b2b5e,
      midColor: 0x8d4b72,
      horizonColor: 0xf59e6c,
      sunColor: 0xffd48f,
      fogColor: 0x8f5d74,
      fogDensity: 0.0045,
      sunDir: new THREE.Vector3(-0.52, 0.26, -0.78).normalize(),
    },
    urban_day: {
      topColor: 0x1d6fd4,
      midColor: 0x6cb8f5,
      horizonColor: 0xdfeffc,
      sunColor: 0xfff3d4,
      fogColor: 0xc2e1fb,
      fogDensity: 0.004,
      sunDir: new THREE.Vector3(0.42, 0.62, -0.65).normalize(),
    },
  };

  const cfg = presets[preset] || presets.day_village;
  scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
  scene.background = new THREE.Color(cfg.horizonColor);

  const skyGeo = new THREE.SphereGeometry(320, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(cfg.topColor) },
      uMidColor: { value: new THREE.Color(cfg.midColor) },
      uHorizonColor: { value: new THREE.Color(cfg.horizonColor) },
      uSunColor: { value: new THREE.Color(cfg.sunColor) },
      uSunDir: { value: cfg.sunDir.clone() },
      uTime: { value: 0 },
    },
    vertexShader: \`
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    \`,
    fragmentShader: \`
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      varying vec3 vWorldDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
        col = mix(col, uTopColor, smoothstep(0.28, 0.9, h));
        if (dir.y < 0.0) {
          col = mix(uHorizonColor, vec3(0.11, 0.13, 0.18), smoothstep(0.0, -0.12, dir.y));
        }
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 24.0) * 0.45 * smoothstep(-0.08, 0.12, dir.y);
        col += uSunColor * smoothstep(0.996, 0.9992, sunAmt) * 1.4 * smoothstep(-0.02, 0.08, dir.y);
        if (dir.y > 0.04) {
          vec2 cuv = dir.xz / (dir.y + 0.18) * 1.3 + vec2(uTime * 0.012, uTime * 0.005);
          float c = noise(cuv) * 0.65 + noise(cuv * 2.3) * 0.35;
          float cloudMask = smoothstep(0.54, 0.82, c) * smoothstep(0.04, 0.28, dir.y);
          col = mix(col, mix(uHorizonColor, vec3(1.0), 0.72), cloudMask * 0.48);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    \`,
  });

  const dome = new THREE.Mesh(skyGeo, skyMat);
  dome.frustumCulled = false;
  scene.add(dome);
  return { dome, skyMat, cfg };
}
`;

export const ENGINE_TEXTURES_JS = `import * as THREE from 'three';

function finalizeTex(canvas, renderer, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (renderer?.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createTerrainTexture(renderer, theme = 'island') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const pal =
    theme === 'village'
      ? { base: '#507c3c', hi: '#6ba14d', lo: '#3a5d2c', speck: 'rgba(202,216,120,0.18)' }
      : theme === 'desert'
        ? { base: '#b98f5a', hi: '#cfa46d', lo: '#966d3e', speck: 'rgba(245,222,179,0.22)' }
        : { base: '#436f38', hi: '#588c48', lo: '#2d4f25', speck: 'rgba(134,179,98,0.22)' };

  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * 512;
    const y = (Math.cos(i * 78.233) * 23421.631 % 1 + 1) % 1 * 512;
    const r = 1 + (i % 5);
    ctx.fillStyle = i % 3 === 0 ? pal.hi : i % 3 === 1 ? pal.lo : pal.speck;
    ctx.fillRect(x, y, r, r * 1.4);
  }
  return finalizeTex(c, renderer, 24, 24);
}

export function createStonePlatformTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // Weathered sandstone pavers
  ctx.fillStyle = '#a7957d';
  ctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 3600; i++) {
    const x = ((i * 73) % 1024);
    const y = ((i * 139) % 1024);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,244,225,0.08)' : 'rgba(55,44,32,0.1)';
    ctx.fillRect(x, y, 6 + (i % 14), 4 + (i % 10));
  }

  // Radial tile cracks & rings
  ctx.strokeStyle = 'rgba(42,33,24,0.55)';
  ctx.lineWidth = 4;
  for (const rad of [170, 310, 440, 495]) {
    ctx.beginPath();
    ctx.arc(512, 512, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(512 + Math.cos(ang) * 170, 512 + Math.sin(ang) * 170);
    ctx.lineTo(512 + Math.cos(ang) * 495, 512 + Math.sin(ang) * 495);
    ctx.stroke();
  }

  // Red clan emblem spiral painted cleanly on the center stone (like Foto 2)
  ctx.save();
  ctx.translate(512, 512);
  ctx.strokeStyle = 'rgba(204, 48, 42, 0.85)';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let t = 0; t <= Math.PI * 4.2; t += 0.1) {
    const r = 16 + t * 14.5;
    const px = Math.cos(t) * r;
    const py = Math.sin(t) * r;
    if (t === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(190, 82);
  ctx.lineTo(290, 26);
  ctx.lineTo(212, -56);
  ctx.stroke();
  ctx.restore();

  return finalizeTex(c, renderer, 1, 1);
}

export function createCyberArenaFloorTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#2a162d');
  grad.addColorStop(0.5, '#3d1c2e');
  grad.addColorStop(1, '#1d1427');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle brushed reflection panels + warm gold & cyan trim lines
  ctx.strokeStyle = 'rgba(255, 180, 72, 0.28)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, x); ctx.lineTo(512, x); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244, 114, 182, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(512, 512);
  ctx.moveTo(512, 0); ctx.lineTo(0, 512);
  ctx.stroke();

  return finalizeTex(c, renderer, 8, 8);
}

export function createAsphaltRoadTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const roadGrad = ctx.createLinearGradient(0, 0, 1024, 0);
  roadGrad.addColorStop(0, '#1d2129');
  roadGrad.addColorStop(0.15, '#262a34');
  roadGrad.addColorStop(0.5, '#2b303c');
  roadGrad.addColorStop(0.85, '#262a34');
  roadGrad.addColorStop(1, '#1d2129');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle worn tire track sheen in lanes
  ctx.fillStyle = 'rgba(10, 12, 18, 0.22)';
  for (const tx of [140, 220, 450, 560, 770, 860]) {
    ctx.fillRect(tx, 0, 34, 1024);
  }

  // Fine asphalt mineral aggregate
  for (let i = 0; i < 18000; i++) {
    const x = (i * 197 + (i % 7) * 13) % 1024;
    const y = (i * 389 + (i % 11) * 17) % 1024;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.055)' : i % 3 === 1 ? 'rgba(0,0,0,0.12)' : 'rgba(148,163,184,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Edge solid gutter lines
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.fillRect(26, 0, 10, 1024);
  ctx.fillRect(988, 0, 10, 1024);

  // Double amber center line
  ctx.fillStyle = '#eab308';
  ctx.fillRect(498, 0, 9, 1024);
  ctx.fillRect(517, 0, 9, 1024);

  // Crisp dashed white lane dividers (3-lane runner grid)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
  for (let y = 24; y < 1024; y += 128) {
    ctx.fillRect(334, y, 10, 64);
    ctx.fillRect(680, y, 10, 64);
  }
  return finalizeTex(c, renderer, 1, 14);
}

export function createSidewalkTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7b8494';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6400; i++) {
    const x = (i * 131) % 512;
    const y = (i * 257) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.09)';
    ctx.fillRect(x, y, 3, 3);
  }
  // Concrete paving slab joints
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
  ctx.lineWidth = 4;
  for (let g = 0; g <= 512; g += 128) {
    ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(512, g); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  for (let g = 4; g < 512; g += 128) {
    ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 512); ctx.stroke();
  }
  return finalizeTex(c, renderer, 2, 24);
}

export function createFacadeTexture(renderer, palette = 'modern') {
  const c = document.createElement('canvas');
  c.width = palette === 'asian_village' ? 512 : 1024;
  c.height = palette === 'asian_village' ? 512 : 1024;
  const ctx = c.getContext('2d');
  if (palette === 'asian_village') {
    ctx.fillStyle = '#e7dcc8';
    ctx.fillRect(0, 0, 512, 512);
    // Red timber framing
    ctx.fillStyle = '#9b2c25';
    ctx.fillRect(0, 0, 32, 512);
    ctx.fillRect(480, 0, 32, 512);
    ctx.fillRect(0, 0, 512, 34);
    ctx.fillRect(0, 240, 512, 28);
    // Shoji lattice windows
    for (const wx of [64, 288]) {
      for (const wy of [64, 304]) {
        ctx.fillStyle = '#4e342e';
        ctx.fillRect(wx - 8, wy - 8, 176, 152);
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(wx, wy, 160, 136);
        ctx.fillStyle = '#5c4033';
        for (let gx = 40; gx < 160; gx += 40) ctx.fillRect(wx + gx, wy, 5, 136);
        for (let gy = 44; gy < 136; gy += 44) ctx.fillRect(wx, wy + gy, 160, 5);
      }
    }
    return finalizeTex(c, renderer, 1, 1);
  }

  // Sharp architectural urban curtain-wall glass & stone facade
  ctx.fillStyle = '#1b2434';
  ctx.fillRect(0, 0, 1024, 1024);

  const cols = 10;
  const rows = 14;
  const cw = 1024 / cols;
  const rh = 1024 / rows;

  for (let r = 0; r < rows; r++) {
    // Architectural floor spandrel band
    ctx.fillStyle = r % 2 === 0 ? '#273247' : '#202b3d';
    ctx.fillRect(0, r * rh, 1024, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, r * rh + 14, 1024, 2);

    for (let col = 0; col < cols; col++) {
      const x = col * cw + 7;
      const y = r * rh + 18;
      const w = cw - 14;
      const h = rh - 22;
      const seed = (r * 17 + col * 31) % 11;
      const isLit = seed === 2 || seed === 5 || seed === 9;
      const isWarm = (r + col) % 2 === 0;

      // Dark aluminum window frame
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x - 2, y - 2, w + 4, h + 4);

      if (isLit) {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, isWarm ? '#fef3c7' : '#bae6fd');
        g.addColorStop(0.55, isWarm ? '#fcd34d' : '#38bdf8');
        g.addColorStop(1, isWarm ? '#92400e' : '#1e3a8a');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        // Subtle venetian blind silhouette
        ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
        ctx.fillRect(x, y, w, h * 0.24);
      } else {
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, '#334e70');
        g.addColorStop(0.5, '#1e2f4a');
        g.addColorStop(1, '#101a2d');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        // Sky reflection diagonal sheen
        ctx.fillStyle = 'rgba(186, 230, 253, 0.08)';
        ctx.fillRect(x + 4, y + 3, w * 0.38, h - 6);
      }
      // Center vertical mullion
      ctx.fillStyle = '#111827';
      ctx.fillRect(x + w * 0.5 - 1, y, 2, h);
    }
  }
  return finalizeTex(c, renderer, 2, 3);
}

export function createRoofTileTexture(renderer, color = '#1e7898') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, 256, 4);
    for (let x = 0; x < 256; x += 28) {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x, y + 4, 2, 20);
    }
  }
  return finalizeTex(c, renderer, 3, 2);
}

export function createYellowCamoTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 256);
  const shapes = ['#18181b', '#ca8a04', '#fef08a', '#27272a'];
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = shapes[i % shapes.length];
    ctx.beginPath();
    const x = (i * 53) % 256;
    const y = (i * 89) % 256;
    ctx.ellipse(x, y, 16 + (i % 18), 8 + (i % 12), i * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTex(c, renderer, 2, 1);
}

export function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createTerrainBumpTexture(renderer, scale = 8) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = (i * 61) % 256;
    const y = (i * 113) % 256;
    const v = 90 + (i % 90);
    ctx.fillStyle = \`rgb(\${v},\${v},\${v})\`;
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(scale, scale);
  tex.needsUpdate = true;
  return tex;
}

export function createRoughnessNoiseTexture(baseMin = 110, baseMax = 220) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const v = baseMin + ((x * 13 + y * 29) % Math.max(1, baseMax - baseMin));
      ctx.fillStyle = \`rgb(\${v},\${v},\${v})\`;
      ctx.fillRect(x, y, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
`;

export const ENGINE_AUDIO_JS = `// Zero-404 Procedural Web Audio Game SFX & Engine Synthesizer
export class MorphAudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastStepAt = 0;
  }

  _ensure() {
    if (this.muted) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!this.ctx) {
      try { this.ctx = new Ctx(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this._ensure();
  }

  setMuted(next) {
    this.muted = Boolean(next);
    return this.muted;
  }

  _tone(type, f1, f2, dur, vol = 0.14, delay = 0) {
    const c = this._ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(24, f1), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(24, f2), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _noise(dur, lowpassHz, vol) {
    const c = this._ensure();
    if (!c) return;
    const len = Math.max(128, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const flt = c.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(lowpassHz, c.currentTime);
    const gn = c.createGain();
    gn.gain.setValueAtTime(vol, c.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    src.connect(flt);
    flt.connect(gn);
    gn.connect(c.destination);
    src.start();
  }

  playUiClick() {
    this._tone('triangle', 740, 420, 0.055, 0.12);
  }

  playShoot(weaponId = 'assault_rifle') {
    if (weaponId === 'sniper_yellow') {
      this._noise(0.24, 1650, 0.28);
      this._tone('sawtooth', 190, 48, 0.22, 0.2);
    } else if (weaponId === 'shotgun') {
      this._noise(0.2, 1200, 0.26);
      this._tone('square', 140, 42, 0.16, 0.18);
    } else if (weaponId === 'katana') {
      this._noise(0.11, 3200, 0.14);
      this._tone('sine', 520, 180, 0.11, 0.12);
    } else {
      this._noise(0.09, 2100, 0.19);
      this._tone('triangle', 260, 75, 0.08, 0.14);
    }
  }

  playReload() {
    this._tone('square', 460, 620, 0.05, 0.1, 0);
    this._tone('triangle', 720, 880, 0.07, 0.12, 0.18);
  }

  playHit() {
    this._tone('sine', 1240, 860, 0.055, 0.14);
  }

  playKill() {
    this._tone('triangle', 523, 784, 0.11, 0.15, 0);
    this._tone('triangle', 784, 1046, 0.18, 0.16, 0.09);
  }

  playJump() {
    this._tone('sine', 210, 490, 0.14, 0.12);
  }

  playPickup() {
    this._tone('sine', 587, 880, 0.08, 0.12, 0);
    this._tone('sine', 880, 1175, 0.14, 0.13, 0.07);
  }

  playFootstep(isSprint = false) {
    const now = performance.now();
    const interval = isSprint ? 260 : 380;
    if (now - this.lastStepAt < interval) return;
    this.lastStepAt = now;
    this._noise(0.045, 420, 0.05);
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this._tone('triangle', f, f * 1.01, 0.2, 0.14, idx * 0.08);
    });
  }

  playSpatialPing(sourcePos, camera, freq = 660, dur = 0.22) {
    const c = this._ensure();
    if (!c) return;
    const lp = camera?.position;
    if (lp && Number.isFinite(lp.x) && Number.isFinite(lp.y) && Number.isFinite(lp.z) && c.listener) {
      if (c.listener.positionX) {
        c.listener.positionX.value = lp.x;
        c.listener.positionY.value = lp.y;
        c.listener.positionZ.value = lp.z;
      } else if (typeof c.listener.setPosition === 'function') {
        c.listener.setPosition(lp.x, lp.y, lp.z);
      }
    }
    const sx = Number.isFinite(sourcePos?.x) ? sourcePos.x : 0;
    const sy = Number.isFinite(sourcePos?.y) ? sourcePos.y : 0;
    const sz = Number.isFinite(sourcePos?.z) ? sourcePos.z : 0;
    const panner = c.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3;
    panner.maxDistance = 85;
    panner.rolloffFactor = 1.1;
    if (panner.positionX) {
      panner.positionX.value = sx;
      panner.positionY.value = sy;
      panner.positionZ.value = sz;
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(sx, sy, sz);
    }

    const osc = c.createOscillator();
    const gain = c.createGain();
    const t = c.currentTime;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.62), t + dur);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
}

export class SpatialAudioEngine extends MorphAudioSynth {
  syncListener(camera) {
    const c = this.ctx;
    if (!c || c.state !== 'running' || !camera) return;
    const p = camera.position;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return;
    if (c.listener.positionX) {
      c.listener.positionX.value = p.x;
      c.listener.positionY.value = p.y;
      c.listener.positionZ.value = p.z;
    } else if (typeof c.listener.setPosition === 'function') {
      c.listener.setPosition(p.x, p.y, p.z);
    }
  }
}
`;

export const ENGINE_ASSETS_JS = `import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createYellowCamoTexture, createContactShadowTexture } from './textures.js';

const gltfLoader = new GLTFLoader();
const modelCache = new Map();
let contactShadowTex = null;

export function getAssetBaseUrl() {
  if (typeof window !== 'undefined' && window.__MORPH_ASSET_BASE__) {
    return String(window.__MORPH_ASSET_BASE__).replace(/\\/+$/, '');
  }
  return '';
}

let parentBridgeSupportPromise = null;

function checkParentGlbBridge() {
  if (parentBridgeSupportPromise) return parentBridgeSupportPromise;
  if (typeof window === 'undefined' || !window.parent || window.parent === window) {
    parentBridgeSupportPromise = Promise.resolve(false);
    return parentBridgeSupportPromise;
  }
  parentBridgeSupportPromise = new Promise((resolve) => {
    let settled = false;
    const onMsg = (ev) => {
      if (ev.data && ev.data.type === 'morph-glb-pong') {
        settled = true;
        window.removeEventListener('message', onMsg);
        resolve(true);
      }
    };
    window.addEventListener('message', onMsg);
    try {
      window.parent.postMessage({ type: 'morph-glb-ping' }, '*');
    } catch {
      window.removeEventListener('message', onMsg);
      resolve(false);
      return;
    }
    window.setTimeout(() => {
      if (!settled) {
        window.removeEventListener('message', onMsg);
        resolve(false);
      }
    }, 450);
  });
  return parentBridgeSupportPromise;
}

function requestGlbFromParent(modelFile) {
  return new Promise((resolve) => {
    let settled = false;
    const onMsg = (ev) => {
      if (ev.data && ev.data.type === 'morph-glb-data' && ev.data.fileName === modelFile) {
        settled = true;
        window.removeEventListener('message', onMsg);
        resolve(ev.data.buffer || null);
      }
    };
    window.addEventListener('message', onMsg);
    try {
      window.parent.postMessage({ type: 'morph-request-glb', fileName: modelFile }, '*');
    } catch {
      window.removeEventListener('message', onMsg);
      resolve(null);
      return;
    }
    window.setTimeout(() => {
      if (!settled) {
        window.removeEventListener('message', onMsg);
        resolve(null);
      }
    }, 9000);
  });
}

export async function preloadGlbModel(modelFile) {
  if (modelCache.has(modelFile)) {
    return modelCache.get(modelFile);
  }
  const base = getAssetBaseUrl();
  const candidates = base
    ? [\`\${base}/studio-models/\${modelFile}\`, \`/studio-models/\${modelFile}\`]
    : [\`/studio-models/\${modelFile}\`];

  const promise = (async () => {
    const hasBridge = await checkParentGlbBridge();
    if (hasBridge) {
      const buf = await requestGlbFromParent(modelFile);
      if (buf) {
        try {
          const gltf = await new Promise((resolve, reject) => {
            gltfLoader.parse(buf, '', resolve, reject);
          });
          return gltf;
        } catch {
          // Fall through to HTTP candidates
        }
      }
    }

    for (const url of candidates) {
      try {
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), 9000);
        const resp = await fetch(url, { signal: controller.signal, mode: 'cors' });
        window.clearTimeout(tid);
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        const gltf = await new Promise((resolve, reject) => {
          gltfLoader.parse(buf, '', resolve, reject);
        });
        return gltf;
      } catch {
        // Try next candidate URL
      }
    }
    return null;
  })();

  modelCache.set(modelFile, promise);
  return promise;
}

export const loadGLBModel = preloadGlbModel;

export function createWeaponMesh(weaponId = 'sniper_yellow', renderer = null) {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1c1f26, metalness: 0.85, roughness: 0.28 });
  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.9, roughness: 0.22 });
  const yellowCamo = new THREE.MeshStandardMaterial({
    map: createYellowCamoTexture(renderer),
    metalness: 0.35,
    roughness: 0.38,
  });
  const redAccent = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.6,
    metalness: 0.4,
    roughness: 0.3,
  });

  if (weaponId === 'katana') {
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.24, 12), darkMetal);
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.018, 12), new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.2 }));
    guard.position.y = 0.125;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.92, 0.042),
      new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.12, clearcoat: 1 })
    );
    blade.position.y = 0.59;
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 1.02, 0);
    group.add(hilt, guard, blade, muzzle);
    group.userData.muzzle = muzzle;
    return group;
  }

  const isSniper = weaponId === 'sniper_yellow';
  const bodyColorMat = isSniper
    ? yellowCamo
    : weaponId === 'shotgun'
      ? new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.55, metalness: 0.2 })
      : darkMetal;

  // Sculpted rifle receiver + stock + barrel + optical scope
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, isSniper ? 0.52 : 0.42), bodyColorMat);
  receiver.position.set(0, 0.02, 0.05);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.12, 0.28), bodyColorMat);
  stock.position.set(0, -0.01, -0.26);
  stock.rotation.x = 0.08;

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.065), darkMetal);
  grip.position.set(0, -0.08, -0.06);
  grip.rotation.x = -0.32;

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.16, 0.08), gunMetal);
  mag.position.set(0, -0.1, 0.1);
  mag.rotation.x = 0.18;

  const barrelLen = isSniper ? 0.62 : weaponId === 'shotgun' ? 0.44 : 0.34;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, barrelLen, 12), gunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.045, 0.26 + barrelLen * 0.5);

  const suppressor = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 12), darkMetal);
  suppressor.rotation.x = Math.PI / 2;
  suppressor.position.set(0, 0.045, 0.31 + barrelLen);

  group.add(receiver, stock, grip, mag, barrel, suppressor);

  if (isSniper || weaponId === 'assault_rifle') {
    const scopeTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.022, isSniper ? 0.32 : 0.16, 14),
      isSniper ? yellowCamo : darkMetal
    );
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.115, 0.08);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.021, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7, roughness: 0.1, metalness: 0.9 })
    );
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.115, isSniper ? 0.24 : 0.16);
    group.add(scopeTube, lens);

    if (isSniper) {
      // Tactical bipod under barrel like Foto 2
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 8), darkMetal);
      legL.position.set(-0.06, -0.06, 0.42);
      legL.rotation.z = 0.35;
      const legR = legL.clone();
      legR.position.x = 0.06;
      legR.rotation.z = -0.35;
      group.add(legL, legR);
    }
  } else {
    const holo = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.07), redAccent);
    holo.position.set(0, 0.1, 0.08);
    group.add(holo);
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.045, 0.39 + barrelLen);
  group.add(muzzle);

  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
    }
  });
  group.userData.muzzle = muzzle;
  return group;
}

function buildOrganicProceduralHero({ primaryColor = 0xdc2626, secondaryColor = 0x1e293b, skinColor = 0xf1c29d }) {
  // High-subdivision Lathe & Capsule organic fallback ONLY when offline GLB fetch fails
  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62, metalness: 0.05 });
  const jacketMat = new THREE.MeshPhysicalMaterial({ color: primaryColor, roughness: 0.42, metalness: 0.12, clearcoat: 0.25 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: secondaryColor, roughness: 0.72, metalness: 0.08 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.2 });

  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.36, 12, 20), jacketMat);
  torso.scale.set(1.18, 1.0, 0.74);
  torso.position.y = 0.27;
  hips.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 20), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.y = 0.68;
  hips.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.153, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.set(0, 0.7, -0.01);
  hair.rotation.x = -0.18;
  hips.add(hair);

  const rightHandPivot = new THREE.Group();
  rightHandPivot.position.set(-0.26, 0.45, 0.02);
  const rArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.42, 8, 12), skinMat);
  rArm.position.y = -0.21;
  rightHandPivot.add(rArm);
  const handSocket = new THREE.Object3D();
  handSocket.position.set(0, -0.43, 0.06);
  rightHandPivot.add(handSocket);
  hips.add(rightHandPivot);

  const leftHandPivot = new THREE.Group();
  leftHandPivot.position.set(0.26, 0.45, 0.02);
  const lArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.42, 8, 12), skinMat);
  lArm.position.y = -0.21;
  leftHandPivot.add(lArm);
  hips.add(leftHandPivot);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(0.1, -0.04, 0);
  const lLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.62, 8, 14), pantsMat);
  lLeg.position.y = -0.38;
  leftLegPivot.add(lLeg);
  hips.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(-0.1, -0.04, 0);
  const rLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.62, 8, 14), pantsMat);
  rLeg.position.y = -0.38;
  rightLegPivot.add(rLeg);
  hips.add(rightLegPivot);

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    root,
    isProceduralFallback: true,
    rightHandBone: handSocket,
    hips,
    rightArm: rightHandPivot,
    leftArm: leftHandPivot,
    leftLeg: leftLegPivot,
    rightLeg: rightLegPivot,
  };
}

export async function createAnimatedCharacter({
  model = 'xbot',
  tintColor = null,
  weaponId = 'none',
  renderer = null,
} = {}) {
  const fileMap = {
    soldier: 'Soldier.glb',
    xbot: 'Xbot.glb',
    robot: 'RobotExpressive.glb',
  };
  const modelFile = fileMap[model] || 'Soldier.glb';
  const gltf = await preloadGlbModel(modelFile);

  const wrapper = new THREE.Group();
  if (!contactShadowTex) contactShadowTex = createContactShadowTexture();
  const shadowDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.35),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false, opacity: 0.55 })
  );
  shadowDecal.rotation.x = -Math.PI / 2;
  shadowDecal.position.y = 0.02;
  wrapper.add(shadowDecal);

  let mixer = null;
  let actions = {};
  let currentActionName = '';
  let rightHandBone = null;
  let rigObj = null;
  let fallbackParts = null;

  if (gltf && gltf.scene) {
    rigObj = SkeletonUtils.clone(gltf.scene);

    // GLB Soldier faces -Z in its default local pose; rotate PI so forward matches +Z (Xbot/Robot already face +Z)
    if (modelFile === 'Soldier.glb') {
      rigObj.rotation.y = Math.PI;
    }

    const clips = gltf.animations || [];
    if (clips.length > 0) {
      mixer = new THREE.AnimationMixer(rigObj);
      const findClip = (names) =>
        clips.find((c) => names.some((k) => c.name.toLowerCase() === k.toLowerCase())) ||
        clips.find((c) => names.some((k) => c.name.toLowerCase().includes(k.toLowerCase())));

      const idleClip = findClip(['idle', 'survey']) || clips[0];
      const walkClip = findClip(['walk', 'walking']) || idleClip;
      const runClip = findClip(['run', 'running']) || walkClip;

      actions = {
        idle: mixer.clipAction(idleClip),
        walk: mixer.clipAction(walkClip),
        run: mixer.clipAction(runClip),
      };
      Object.values(actions).forEach((a) => {
        a.enabled = true;
        a.setEffectiveWeight(0);
        a.play();
      });
      actions.idle.setEffectiveWeight(1);
      currentActionName = 'idle';
      mixer.update(0.02);
    }

    // Calibrated real-world meter scale per GLB rig (avoiding unposed SkinnedMesh Box3 distortion)
    const knownScale =
      modelFile === 'Soldier.glb'
        ? 1.02
        : modelFile === 'Xbot.glb'
          ? 1.02
          : modelFile === 'RobotExpressive.glb'
            ? 0.48
            : 1.0;
    rigObj.scale.setScalar(knownScale);
    rigObj.position.set(0, 0, 0);
    rigObj.updateMatrixWorld(true);

    rigObj.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        node.frustumCulled = false;
        if (node.material) {
          node.material = node.material.clone();
          node.material.envMapIntensity = 0.9;
          if (tintColor && node.material.color) {
            node.material.color.lerp(new THREE.Color(tintColor), modelFile === 'Xbot.glb' ? 0.65 : 0.35);
          }
        }
      }
      if (node.isBone || node.type === 'Bone' || node.name) {
        const n = node.name || '';
        if (/^mixamorig:?RightHand$/i.test(n) || /^RightHand$/i.test(n) || /^HandR$/i.test(n)) {
          rightHandBone = node;
        }
      }
    });

    wrapper.add(rigObj);
  } else {
    fallbackParts = buildOrganicProceduralHero({ primaryColor: tintColor || 0xdc2626 });
    rightHandBone = fallbackParts.rightHandBone;
    wrapper.add(fallbackParts.root);
  }

  // Attach initial 3D weapon directly onto skeletal RightHand bone with exact inverse bone scale
  let weaponHolder = new THREE.Group();
  let activeWeaponMesh = null;
  if (rightHandBone) {
    rightHandBone.add(weaponHolder);
    const boneWorldScale = new THREE.Vector3();
    rightHandBone.getWorldScale(boneWorldScale);
    const comp = boneWorldScale.x > 0.0001 ? 1 / boneWorldScale.x : 1;
    weaponHolder.scale.setScalar(comp * 0.92);
    if (modelFile === 'Soldier.glb' || modelFile === 'Xbot.glb') {
      weaponHolder.position.set(0.02 * comp, 0.08 * comp, 0.04 * comp);
      weaponHolder.rotation.set(Math.PI * 0.52, -Math.PI * 0.06, Math.PI * 0.48);
    } else if (modelFile === 'RobotExpressive.glb') {
      weaponHolder.position.set(0, 0.02 * comp, 0.05 * comp);
      weaponHolder.rotation.set(Math.PI * 0.5, 0, 0);
    }
  } else {
    weaponHolder.position.set(-0.26, 1.15, 0.34);
    wrapper.add(weaponHolder);
  }

  function equipWeapon(nextWeaponId) {
    if (activeWeaponMesh) {
      weaponHolder.remove(activeWeaponMesh);
    }
    if (!nextWeaponId || nextWeaponId === 'none') {
      activeWeaponMesh = null;
      return;
    }
    activeWeaponMesh = createWeaponMesh(nextWeaponId, renderer);
    weaponHolder.add(activeWeaponMesh);
  }
  equipWeapon(weaponId);

  function setAnimState(state, dt = 0.016) {
    if (mixer && actions.idle) {
      const targetKey = state === 'run' ? 'run' : state === 'walk' ? 'walk' : 'idle';
      if (targetKey !== currentActionName) {
        const from = actions[currentActionName];
        const to = actions[targetKey];
        if (from && to && from !== to) {
          to.reset().setEffectiveWeight(1).play();
          from.crossFadeTo(to, 0.18, false);
        }
        currentActionName = targetKey;
      }
      mixer.update(dt);
    } else if (fallbackParts) {
      const t = performance.now() * 0.006;
      const spd = state === 'run' ? 1.85 : state === 'walk' ? 1.1 : 0.25;
      const amp = state === 'idle' ? 0.06 : state === 'run' ? 0.78 : 0.42;
      const hasWeapon = Boolean(activeWeaponMesh);
      fallbackParts.leftLeg.rotation.x = Math.sin(t * spd) * amp;
      fallbackParts.rightLeg.rotation.x = -Math.sin(t * spd) * amp;
      fallbackParts.leftArm.rotation.x = -Math.sin(t * spd) * amp * 0.8;
      fallbackParts.rightArm.rotation.x = hasWeapon
        ? (state === 'idle' ? -0.35 : Math.sin(t * spd) * amp * 0.45 - 0.35)
        : Math.sin(t * spd) * amp * 0.8;
    }
  }

  function getMuzzleWorldPosition(out = new THREE.Vector3()) {
    if (activeWeaponMesh?.userData?.muzzle) {
      activeWeaponMesh.userData.muzzle.getWorldPosition(out);
    } else {
      wrapper.getWorldPosition(out);
      out.y += 1.35;
    }
    return out;
  }

  return {
    wrapper,
    rigObj,
    mixer,
    setAnimState,
    equipWeapon,
    getMuzzleWorldPosition,
  };
}

export async function createCompanionPet({ variant = 'ember_spirit' } = {}) {
  const group = new THREE.Group();

  if (variant === 'fox') {
    const gltf = await preloadGlbModel('Fox.glb');
    if (gltf && gltf.scene) {
      const fox = SkeletonUtils.clone(gltf.scene);
      fox.scale.setScalar(0.0052);
      fox.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material) {
            o.material = o.material.clone();
            o.material.emissive = new THREE.Color(0xff6b1a);
            o.material.emissiveIntensity = 0.22;
          }
        }
      });
      group.add(fox);
      const mixer = new THREE.AnimationMixer(fox);
      const clips = gltf.animations || [];
      const surveyClip = clips.find((c) => /survey/i.test(c.name)) || clips[0];
      const runClip = clips.find((c) => /run|walk/i.test(c.name)) || surveyClip;
      const idleAct = mixer.clipAction(surveyClip);
      const runAct = mixer.clipAction(runClip);
      idleAct.play();
      let active = 'idle';
      return {
        group,
        update(dt, t, isMoving) {
          const want = isMoving ? 'run' : 'idle';
          if (want !== active && idleAct !== runAct) {
            if (want === 'run') {
              runAct.reset().play();
              idleAct.crossFadeTo(runAct, 0.2, false);
            } else {
              idleAct.reset().play();
              runAct.crossFadeTo(idleAct, 0.2, false);
            }
            active = want;
          }
          mixer.update(dt);
        },
      };
    }
  }

  // Stylized floating Fire Spirit / Ember Orb Pet inspired by Foto 1 & Foto 2
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff981a,
    emissive: 0xff5a00,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.1,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 18), coreMat);
  body.scale.set(1.06, 0.92, 0.96);
  group.add(body);

  const flameCrown = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.26, 12),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
  );
  flameCrown.position.y = 0.22;
  group.add(flameCrown);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  const irisL = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.3 }));
  irisL.position.set(-0.085, 0.02, 0.21);
  const irisR = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.3 }));
  irisR.position.set(0.085, 0.02, 0.21);
  const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
  pupilL.position.set(-0.085, 0.02, 0.245);
  const pupilR = pupilL.clone();
  pupilR.position.x = 0.085;
  group.add(irisL, irisR, pupilL, pupilR);

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 18, 14),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  group.add(aura);

  return {
    group,
    update(_dt, t) {
      body.position.y = 0.55 + Math.sin(t * 3.1) * 0.1;
      flameCrown.position.y = 0.77 + Math.sin(t * 3.1) * 0.1;
      flameCrown.scale.y = 0.85 + Math.sin(t * 9) * 0.22;
      irisL.position.y = 0.57 + Math.sin(t * 3.1) * 0.1;
      irisR.position.y = irisL.position.y;
      pupilL.position.y = irisL.position.y;
      pupilR.position.y = irisL.position.y;
      aura.position.y = body.position.y;
      aura.scale.setScalar(0.95 + Math.sin(t * 5) * 0.08);
    },
  };
}
`;
