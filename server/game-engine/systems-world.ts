// Pure Modular Game Engine World & Character Subsystems (Terrain Engine, A* AI & FSM, Animation & IK, Input & Camera Rig)

export const ENGINE_TERRAIN_JS = `import * as THREE from 'three';

function hash2D(ix, iz, seed) {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x, z, seed = 42) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export class TerrainEngine {
  constructor(opts = {}) {
    this.size = opts.size ?? 180;
    this.segments = opts.segments ?? 96;
    this.seed = opts.seed ?? 42;
    this.amplitude = opts.amplitude ?? 6.5;
    this.frequency = opts.frequency ?? 0.028;
    this.octaves = opts.octaves ?? 4;
    this.flatRadius = opts.flatRadius ?? 14;
    this.lowColor = new THREE.Color(opts.lowColor ?? 0xd4b483);
    this.midColor = new THREE.Color(opts.midColor ?? 0x4b7f3e);
    this.highColor = new THREE.Color(opts.highColor ?? 0x64748b);
    this.mesh = null;
  }

  getGroundHeight(x, z) {
    let sum = 0;
    let amp = 1;
    let freq = this.frequency;
    let norm = 0;
    for (let i = 0; i < this.octaves; i++) {
      sum += (valueNoise2D(x * freq, z * freq, this.seed + i * 19) * 2 - 1) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.04;
    }
    let h = (sum / Math.max(norm, 1e-6)) * this.amplitude;
    if (this.flatRadius > 0) {
      const dist = Math.hypot(x, z);
      const blend = Math.max(0, Math.min(1, (dist - this.flatRadius * 0.5) / this.flatRadius));
      const smooth = blend * blend * (3 - 2 * blend);
      h *= smooth;
    }
    return Math.abs(h) < 1e-9 ? 0 : h;
  }

  getGroundNormal(x, z, eps = 0.4) {
    const hL = this.getGroundHeight(x - eps, z);
    const hR = this.getGroundHeight(x + eps, z);
    const hD = this.getGroundHeight(x, z - eps);
    const hU = this.getGroundHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  }

  buildMesh(scene, { texture = null, wireframe = false } = {}) {
    const geo = new THREE.PlaneGeometry(this.size, this.size, this.segments, this.segments);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmpC = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getGroundHeight(x, z);
      pos.setY(i, y);

      // Multi-biome height splat vertex coloring
      if (y < -0.6) {
        tmpC.copy(this.lowColor);
      } else if (y > this.amplitude * 0.48) {
        const t = Math.min(1, (y - this.amplitude * 0.48) / (this.amplitude * 0.45));
        tmpC.copy(this.midColor).lerp(this.highColor, t);
      } else {
        tmpC.copy(this.midColor);
      }
      colors[i * 3] = tmpC.r;
      colors[i * 3 + 1] = tmpC.g;
      colors[i * 3 + 2] = tmpC.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: texture || null,
      roughness: 0.9,
      metalness: 0.04,
      wireframe,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    return this.mesh;
  }
}
`;

export const ENGINE_AI_JS = `import * as THREE from 'three';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class NavGrid {
  constructor(worldWidth = 120, worldDepth = 120, cellSize = 2.5) {
    this.cellSize = Math.max(0.5, cellSize);
    this.cols = Math.max(4, Math.ceil(worldWidth / this.cellSize));
    this.rows = Math.max(4, Math.ceil(worldDepth / this.cellSize));
    this.originX = -(this.cols * this.cellSize) / 2;
    this.originZ = -(this.rows * this.cellSize) / 2;
    this.blocked = new Uint8Array(this.cols * this.rows);
  }

  worldToGrid(wx, wz) {
    return {
      c: clamp(Math.floor((wx - this.originX) / this.cellSize), 0, this.cols - 1),
      r: clamp(Math.floor((wz - this.originZ) / this.cellSize), 0, this.rows - 1),
    };
  }

  gridToWorld(c, r) {
    return {
      x: this.originX + (c + 0.5) * this.cellSize,
      z: this.originZ + (r + 0.5) * this.cellSize,
    };
  }

  isWalkable(c, r) {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    return this.blocked[r * this.cols + c] === 0;
  }

  blockAabb(minX, minZ, maxX, maxZ, padding = 0.5) {
    const p0 = this.worldToGrid(minX - padding, minZ - padding);
    const p1 = this.worldToGrid(maxX + padding, maxZ + padding);
    for (let r = p0.r; r <= p1.r; r++) {
      for (let c = p0.c; c <= p1.c; c++) {
        this.blocked[r * this.cols + c] = 1;
      }
    }
  }

  bakeFromPhysics(physicsWorld, padding = 0.6) {
    this.blocked.fill(0);
    for (const sc of physicsWorld?.staticColliders || []) {
      if (sc.isTrigger || sc.tag === 'floor') continue;
      const box = sc.getWorldAabb();
      if (box.maxY < 0.25) continue;
      this.blockAabb(box.minX, box.minZ, box.maxX, box.maxZ, padding);
    }
  }

  hasLineOfSight(c0, r0, c1, r1) {
    const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 2;
    if (steps === 0) return this.isWalkable(c0, r0);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const c = Math.round(c0 + (c1 - c0) * t);
      const r = Math.round(r0 + (r1 - r0) * t);
      if (!this.isWalkable(c, r)) return false;
    }
    return true;
  }

  findPath(startX, startZ, goalX, goalZ) {
    const start = this.worldToGrid(startX, startZ);
    const goal = this.worldToGrid(goalX, goalZ);

    const nearest = (c0, r0) => {
      if (this.isWalkable(c0, r0)) return { c: c0, r: r0 };
      for (let rad = 1; rad <= 6; rad++) {
        for (let dr = -rad; dr <= rad; dr++) {
          for (let dc = -rad; dc <= rad; dc++) {
            if (this.isWalkable(c0 + dc, r0 + dr)) return { c: c0 + dc, r: r0 + dr };
          }
        }
      }
      return null;
    };

    const sCell = nearest(start.c, start.r);
    const gCell = nearest(goal.c, goal.r);
    if (!sCell || !gCell) return [];

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const parent = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);
    const open = [];

    const sIdx = sCell.r * this.cols + sCell.c;
    const gIdx = gCell.r * this.cols + gCell.c;
    gScore[sIdx] = 0;
    fScore[sIdx] = Math.hypot(gCell.c - sCell.c, gCell.r - sCell.r);
    open.push(sIdx);
    inOpen[sIdx] = 1;

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
    ];

    let found = false;
    while (open.length > 0) {
      let bestPos = 0;
      let cur = open[0];
      let bestF = fScore[cur];
      for (let i = 1; i < open.length; i++) {
        const idx = open[i];
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          cur = idx;
          bestPos = i;
        }
      }
      open.splice(bestPos, 1);
      inOpen[cur] = 0;
      if (cur === gIdx) { found = true; break; }
      closed[cur] = 1;

      const cc = cur % this.cols;
      const cr = (cur - cc) / this.cols;
      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.isWalkable(nc, nr)) continue;
        if (dc !== 0 && dr !== 0 && (!this.isWalkable(cc + dc, cr) || !this.isWalkable(cc, cr + dr))) continue;
        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;
        const tg = gScore[cur] + cost;
        if (tg < gScore[nIdx]) {
          parent[nIdx] = cur;
          gScore[nIdx] = tg;
          fScore[nIdx] = tg + Math.hypot(gCell.c - nc, gCell.r - nr);
          if (!inOpen[nIdx]) { open.push(nIdx); inOpen[nIdx] = 1; }
        }
      }
    }

    if (!found) return [];
    const chain = [];
    let cur = gIdx;
    while (cur !== -1) {
      const c = cur % this.cols;
      const r = (cur - c) / this.cols;
      chain.push({ c, r });
      if (cur === sIdx) break;
      cur = parent[cur];
    }
    chain.reverse();

    if (chain.length <= 2) return chain.map((p) => this.gridToWorld(p.c, p.r));
    const smooth = [chain[0]];
    let anchor = 0;
    while (anchor < chain.length - 1) {
      let far = anchor + 1;
      for (let probe = chain.length - 1; probe > anchor + 1; probe--) {
        if (this.hasLineOfSight(chain[anchor].c, chain[anchor].r, chain[probe].c, chain[probe].r)) {
          far = probe;
          break;
        }
      }
      smooth.push(chain[far]);
      anchor = far;
    }
    return smooth.map((p) => this.gridToWorld(p.c, p.r));
  }
}

export class AttackTokenPool {
  constructor(maxTokens = 2) {
    this.maxTokens = maxTokens;
    this.holders = new Set();
  }
  acquire(agentId) {
    if (this.holders.has(agentId)) return true;
    if (this.holders.size >= this.maxTokens) return false;
    this.holders.add(agentId);
    return true;
  }
  release(agentId) {
    this.holders.delete(agentId);
  }
}

export class BehaviorAgent {
  constructor(opts = {}) {
    this.id = opts.id || 'agent_' + Math.random().toString(36).slice(2, 8);
    this.state = opts.initialState || 'patrol'; // 'idle' | 'patrol' | 'seek' | 'kite' | 'flank' | 'flee'
    this.position = opts.position ? opts.position.clone() : new THREE.Vector3();
    this.yaw = 0;
    this.speed = opts.speed ?? 4.6;
    this.sightRange = opts.sightRange ?? 32;
    this.preferredRange = opts.preferredRange ?? 8;
    this.waypoints = Array.isArray(opts.waypoints) ? opts.waypoints : [];
    this.wpIdx = 0;
    this.currentPath = [];
    this.repathTimer = 0;
    this.strafeSign = Math.random() > 0.5 ? 1 : -1;
  }

  update(dt, { targetPos = null, navGrid = null, physics = null, heightFn = () => 0 } = {}) {
    if (!Number.isFinite(dt) || dt < 0) dt = 1 / 60;
    this.repathTimer -= dt;
    let moveDir = new THREE.Vector3();
    const dist = targetPos ? this.position.distanceTo(targetPos) : Infinity;

    let hasLos = Boolean(targetPos && dist <= this.sightRange);
    if (hasLos && physics) {
      const rayOrigin = this.position.clone().add(new THREE.Vector3(0, 1.2, 0));
      const rayDir = targetPos.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(rayOrigin);
      const hit = physics.raycast(rayOrigin, rayDir, dist - 0.5);
      if (hit && !hit.body) hasLos = false;
    }

    if (targetPos && dist <= this.sightRange) {
      if (dist > this.preferredRange * 1.25) {
        this.state = 'seek';
      } else if (dist < this.preferredRange * 0.55) {
        this.state = 'kite';
      } else {
        this.state = 'flank';
      }
    } else if (this.waypoints.length > 0) {
      this.state = 'patrol';
    } else {
      this.state = 'idle';
    }

    if (this.state === 'seek' && targetPos) {
      if (navGrid && !hasLos && this.repathTimer <= 0) {
        this.currentPath = navGrid.findPath(this.position.x, this.position.z, targetPos.x, targetPos.z);
        this.repathTimer = 0.55;
      }
      if (this.currentPath.length > 0 && !hasLos) {
        const nextWp = this.currentPath[0];
        moveDir.set(nextWp.x - this.position.x, 0, nextWp.z - this.position.z);
        if (moveDir.length() < 1.2) this.currentPath.shift();
      } else {
        moveDir.set(targetPos.x - this.position.x, 0, targetPos.z - this.position.z);
      }
    } else if (this.state === 'kite' && targetPos) {
      moveDir.set(this.position.x - targetPos.x, 0, this.position.z - targetPos.z);
    } else if (this.state === 'flank' && targetPos) {
      const dx = targetPos.x - this.position.x;
      const dz = targetPos.z - this.position.z;
      moveDir.set(-dz * this.strafeSign, 0, dx * this.strafeSign);
    } else if (this.state === 'patrol' && this.waypoints.length > 0) {
      const wp = this.waypoints[this.wpIdx % this.waypoints.length];
      moveDir.set(wp.x - this.position.x, 0, wp.z - this.position.z);
      if (moveDir.length() < 1.5) this.wpIdx = (this.wpIdx + 1) % this.waypoints.length;
    }

    let speedScale = 0;
    if (moveDir.lengthSq() > 1e-4) {
      moveDir.normalize();
      speedScale = this.state === 'seek' ? 1 : 0.72;
      this.position.x += moveDir.x * this.speed * speedScale * dt;
      this.position.z += moveDir.z * this.speed * speedScale * dt;
      const desiredYaw =
        targetPos && (this.state === 'flank' || this.state === 'kite')
          ? Math.atan2(targetPos.x - this.position.x, targetPos.z - this.position.z)
          : Math.atan2(moveDir.x, moveDir.z);
      this.yaw = desiredYaw;
    }

    this.position.y = heightFn(this.position.x, this.position.z);
    return {
      state: this.state,
      hasLos,
      moving: speedScale > 0,
      speed: this.speed * speedScale,
    };
  }
}
`;

export const ENGINE_ANIMATION_JS = `import * as THREE from 'three';
export { loadGLBModel, createAnimatedCharacter, createCompanionPet } from './assets.js';

export class AnimationStateMachine {
  constructor(mixer, actions = {}, initialState = 'idle') {
    this.mixer = mixer;
    this.actions = actions;
    this.currentState = initialState;
    if (actions[initialState]) {
      actions[initialState].reset().play();
    }
  }

  transitionTo(nextState, fadeSec = 0.18, timeScale = 1) {
    if (!this.actions || !this.actions[nextState]) {
      this.currentState = nextState;
      return;
    }
    const nextAction = this.actions[nextState];
    nextAction.timeScale = timeScale;
    if (this.currentState === nextState) return;
    const prevAction = this.actions[this.currentState];
    nextAction.reset().fadeIn(fadeSec).play();
    if (prevAction) prevAction.fadeOut(fadeSec);
    this.currentState = nextState;
  }

  update(dt, moveSpeed = 0) {
    if (!this.mixer) return;
    const gaitState = moveSpeed > 6.2 ? 'run' : moveSpeed > 0.3 ? 'walk' : 'idle';
    const scale = moveSpeed > 0.3 ? Math.max(0.7, Math.min(1.55, moveSpeed / 5.5)) : 1;
    this.transitionTo(gaitState, 0.18, scale);
    this.mixer.update(dt);
  }
}

export function solveTwoBoneIK(upperBone, lowerBone, rootPos, targetPos, upperLen = 0.45, lowerLen = 0.45) {
  if (!upperBone || !lowerBone) return;
  const dir = new THREE.Vector3().subVectors(targetPos, rootPos);
  const dist = Math.max(0.05, Math.min(upperLen + lowerLen - 0.01, dir.length()));
  const cosAngle = (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist);
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));
  const bendAngle = Math.acos(clampedCos);
  upperBone.rotation.x = -bendAngle * 0.5;
  lowerBone.rotation.x = bendAngle;
}

export function triggerRagdollPose(wrapper, impulseDir = new THREE.Vector3(0, 0, 1)) {
  if (!wrapper) return;
  wrapper.rotation.x = -Math.PI * 0.46;
  wrapper.rotation.z = (impulseDir.x || 0.2) * 0.35;
  wrapper.position.y += 0.18;
}
`;

export const ENGINE_INPUT_JS = `import * as THREE from 'three';

export class InputManager {
  constructor(domElement = window) {
    this.domElement = domElement;
    this.held = new Set();
    this.justPressedSet = new Set();
    this.bufferedAt = new Map();
    this.lastGroundedAt = -Infinity;
    this.mouseDelta = { x: 0, y: 0 };
    this.pointerLocked = false;
    this.joyVec = { x: 0, y: 0 };

    this._onKeyDown = (e) => {
      const code = e.code;
      if (!this.held.has(code)) {
        this.justPressedSet.add(code);
        this.bufferedAt.set(code, performance.now() / 1000);
      }
      this.held.add(code);
    };
    this._onKeyUp = (e) => {
      this.held.delete(e.code);
    };
    this._onBlur = () => {
      this.held.clear();
      this.justPressedSet.clear();
      this.joyVec.x = 0;
      this.joyVec.y = 0;
    };
    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
    };
    this._onMouseMove = (e) => {
      if (this.pointerLocked) {
        this.mouseDelta.x += e.movementX || 0;
        this.mouseDelta.y += e.movementY || 0;
      }
    };

    this._customListeners = [];
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    window.addEventListener('mousemove', this._onMouseMove);
  }

  on(eventName, fn) {
    if (typeof fn !== 'function') return () => {};
    const target = eventName === 'pointerlockchange' ? document : window;
    target.addEventListener(eventName, fn);
    this._customListeners.push({ target, eventName, fn });
    return () => {
      target.removeEventListener(eventName, fn);
    };
  }

  isHeld(code) {
    return this.held.has(code);
  }

  justPressed(code) {
    return this.justPressedSet.has(code);
  }

  consumeBuffered(code, windowSec = 0.16) {
    const t = this.bufferedAt.get(code);
    if (t === undefined) return false;
    const now = performance.now() / 1000;
    this.bufferedAt.delete(code);
    return now - t <= windowSec;
  }

  recordGrounded(isGrounded) {
    if (isGrounded) this.lastGroundedAt = performance.now() / 1000;
  }

  canUseCoyoteTime(windowSec = 0.14) {
    return performance.now() / 1000 - this.lastGroundedAt <= windowSec;
  }

  getMoveAxes() {
    let x = this.joyVec.x;
    let y = this.joyVec.y;
    if (this.isHeld('KeyA') || this.isHeld('ArrowLeft')) x -= 1;
    if (this.isHeld('KeyD') || this.isHeld('ArrowRight')) x += 1;
    if (this.isHeld('KeyW') || this.isHeld('ArrowUp')) y += 1;
    if (this.isHeld('KeyS') || this.isHeld('ArrowDown')) y -= 1;

    // Poll Gamepad API if connected
    try {
      const pads = navigator.getGamepads?.() || [];
      const pad = pads[0];
      if (pad && pad.axes && pad.axes.length >= 2) {
        const gx = Math.abs(pad.axes[0]) > 0.16 ? pad.axes[0] : 0;
        const gy = Math.abs(pad.axes[1]) > 0.16 ? -pad.axes[1] : 0;
        x += gx;
        y += gy;
      }
    } catch {}

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  consumeMouseDelta() {
    const out = { x: this.mouseDelta.x, y: this.mouseDelta.y };
    this.mouseDelta.x = 0;
    this.mouseDelta.y = 0;
    return out;
  }

  endFrame() {
    this.justPressedSet.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    window.removeEventListener('mousemove', this._onMouseMove);
    for (const item of this._customListeners) {
      item.target.removeEventListener(item.eventName, item.fn);
    }
    this._customListeners = [];
  }
}

export class CameraRig {
  constructor(camera, opts = {}) {
    this.camera = camera;
    this.mode = opts.mode || 'third_person'; // 'first_person' | 'third_person' | 'chase' | 'orbital'
    this.yaw = opts.yaw ?? Math.PI;
    this.pitch = opts.pitch ?? 0.22;
    this.distance = opts.distance ?? 4.6;
    this.shoulderOffset = opts.shoulderOffset ?? 0.65;
    this.targetFov = opts.fov ?? 58;
    this.trauma = 0;
    this._hasSnapped = false;
    this._currentPos = camera.position.clone();
    this._lookPos = new THREE.Vector3();
  }

  addTrauma(amount = 0.35) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt, targetPos, { physics = null, speedRatio = 0 } = {}) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 1 / 60;
    const damp = 1 - Math.exp(-12 * safeDt);
    const desiredFov = this.targetFov + Math.min(12, speedRatio * 10);
    this.camera.fov += (desiredFov - this.camera.fov) * (1 - Math.exp(-8 * safeDt));
    this.camera.updateProjectionMatrix();

    let desiredPos = new THREE.Vector3();
    let desiredLook = new THREE.Vector3();

    if (this.mode === 'first_person') {
      desiredPos.set(targetPos.x, targetPos.y + 1.65, targetPos.z);
      desiredLook.set(
        targetPos.x + Math.sin(this.yaw) * 14,
        targetPos.y + 1.65 - Math.sin(this.pitch) * 10,
        targetPos.z + Math.cos(this.yaw) * 14
      );
    } else if (this.mode === 'chase') {
      desiredPos.set(
        targetPos.x - Math.sin(this.yaw) * (this.distance + 2.6),
        targetPos.y + 2.7,
        targetPos.z - Math.cos(this.yaw) * (this.distance + 2.6)
      );
      desiredLook.set(
        targetPos.x + Math.sin(this.yaw) * 10,
        targetPos.y + 1.1,
        targetPos.z + Math.cos(this.yaw) * 10
      );
    } else if (this.mode === 'orbital') {
      desiredPos.set(
        targetPos.x + Math.sin(this.yaw) * Math.cos(this.pitch) * this.distance,
        targetPos.y + 1.2 + Math.sin(this.pitch) * this.distance,
        targetPos.z + Math.cos(this.yaw) * Math.cos(this.pitch) * this.distance
      );
      desiredLook.set(targetPos.x, targetPos.y + 1.0, targetPos.z);
    } else {
      const horiz = Math.cos(this.pitch) * this.distance;
      desiredPos.set(
        targetPos.x - Math.sin(this.yaw) * horiz - Math.cos(this.yaw) * this.shoulderOffset,
        targetPos.y + 1.68 + Math.sin(this.pitch) * this.distance,
        targetPos.z - Math.cos(this.yaw) * horiz + Math.sin(this.yaw) * this.shoulderOffset
      );
      desiredLook.set(
        targetPos.x + Math.sin(this.yaw) * 12,
        targetPos.y + 1.38 - Math.sin(this.pitch) * 4,
        targetPos.z + Math.cos(this.yaw) * 12
      );
    }

    // Raycast camera pull-in so walls do not clip view
    if (physics && this.mode !== 'first_person') {
      const pivot = new THREE.Vector3(targetPos.x, targetPos.y + 1.45, targetPos.z);
      const toCam = desiredPos.clone().sub(pivot);
      const camDist = toCam.length();
      if (camDist > 0.4) {
        const hit = physics.raycast(pivot, toCam.normalize(), camDist);
        if (hit && hit.distance > 0.5 && hit.distance < camDist) {
          desiredPos.copy(pivot).addScaledVector(toCam, hit.distance - 0.25);
        }
      }
    }

    if (!this._hasSnapped) {
      this._currentPos.copy(desiredPos);
      this._lookPos.copy(desiredLook);
      this._hasSnapped = true;
    } else {
      this._currentPos.lerp(desiredPos, damp);
      this._lookPos.lerp(desiredLook, damp);
    }

    // Trauma-squared screen shake
    const shakeMag = this.trauma * this.trauma * 0.42;
    this.trauma = Math.max(0, this.trauma - safeDt * 1.8);
    this.camera.position.set(
      this._currentPos.x + (Math.random() - 0.5) * shakeMag,
      this._currentPos.y + (Math.random() - 0.5) * shakeMag,
      this._currentPos.z + (Math.random() - 0.5) * shakeMag
    );
    this.camera.lookAt(this._lookPos);
  }
}
`;
