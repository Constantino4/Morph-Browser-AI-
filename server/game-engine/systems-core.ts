// Pure Modular Game Engine Core Subsystems (ECS/Prefabs/Save/NetSync, 3D Physics/Vehicle, GLSL Shaders, Zero-GC Particles)

export const ENGINE_ECS_JS = `// Entity-Component-System (ECS), Prefabs, EventBus, SaveSystem & NetSync

export class EventBus {
  constructor() {
    this._listeners = new Map();
  }
  on(event, fn) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(fn);
    return () => this.off(event, fn);
  }
  off(event, fn) {
    this._listeners.get(event)?.delete(fn);
  }
  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try { fn(payload); } catch (err) { console.error('[EventBus]', err); }
    }
  }
}

export class World {
  constructor() {
    this._nextId = 1;
    this.entities = new Set();
    this.stores = new Map();
    this.tags = new Map();
    this.systems = [];
    this.fixedSystems = [];
    this.events = new EventBus();
    this.time = 0;
  }

  get entityCount() {
    return this.entities.size;
  }

  createEntity(tag = null) {
    const id = this._nextId++;
    this.entities.add(id);
    if (tag) this.addTag(id, tag);
    this.events.emit('entity:created', { id, tag });
    return id;
  }

  destroyEntity(id) {
    if (!this.entities.has(id)) return false;
    this.entities.delete(id);
    this.tags.delete(id);
    for (const store of this.stores.values()) {
      const comp = store.get(id);
      if (comp && typeof comp.onDestroy === 'function') {
        try { comp.onDestroy(id); } catch {}
      }
      store.delete(id);
    }
    this.events.emit('entity:destroyed', { id });
    return true;
  }

  addComponent(id, name, data) {
    if (!this.entities.has(id)) throw new Error(\`Entity \${id} does not exist\`);
    let store = this.stores.get(name);
    if (!store) {
      store = new Map();
      this.stores.set(name, store);
    }
    store.set(id, data);
    return data;
  }

  getComponent(id, name) {
    return this.stores.get(name)?.get(id);
  }

  hasComponent(id, name) {
    return Boolean(this.stores.get(name)?.has(id));
  }

  removeComponent(id, name) {
    return Boolean(this.stores.get(name)?.delete(id));
  }

  addTag(id, tag) {
    if (!this.tags.has(id)) this.tags.set(id, new Set());
    this.tags.get(id).add(tag);
  }

  hasTag(id, tag) {
    return Boolean(this.tags.get(id)?.has(tag));
  }

  query(...componentNames) {
    if (componentNames.length === 0) return Array.from(this.entities);
    const first = this.stores.get(componentNames[0]);
    if (!first) return [];
    const out = [];
    for (const id of first.keys()) {
      let match = true;
      for (let i = 1; i < componentNames.length; i++) {
        if (!this.stores.get(componentNames[i])?.has(id)) {
          match = false;
          break;
        }
      }
      if (match) out.push(id);
    }
    return out;
  }

  addSystem(fn, { fixed = false } = {}) {
    if (fixed) this.fixedSystems.push(fn);
    else this.systems.push(fn);
    return this;
  }

  stepFixed(fixedDt) {
    for (const sys of this.fixedSystems) sys(this, fixedDt);
  }

  update(dt) {
    this.time += dt;
    for (const sys of this.systems) sys(this, dt, this.time);
  }
}

export class PrefabRegistry {
  constructor() {
    this._prefabs = new Map();
  }
  register(name, factory) {
    this._prefabs.set(name, factory);
  }
  spawn(world, name, overrides = {}) {
    const fn = this._prefabs.get(name);
    if (!fn) throw new Error(\`Prefab "\${name}" not registered\`);
    return fn(world, overrides);
  }
  list() {
    return Array.from(this._prefabs.keys());
  }
}

export class SaveSystem {
  constructor(namespace = 'morph_engine_save') {
    this.namespace = namespace;
    this._mem = new Map();
  }
  saveSlot(slot, payload) {
    const key = \`\${this.namespace}_\${slot}\`;
    const record = JSON.stringify({ version: 1, savedAt: Date.now(), data: payload });
    this._mem.set(key, record);
    try {
      window.localStorage?.setItem(key, record);
      return true;
    } catch {
      return false;
    }
  }
  loadSlot(slot, fallback = null) {
    const key = \`\${this.namespace}_\${slot}\`;
    try {
      const raw = window.localStorage?.getItem(key) ?? this._mem.get(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed?.data ?? fallback;
    } catch {
      return fallback;
    }
  }
  clearSlot(slot) {
    const key = \`\${this.namespace}_\${slot}\`;
    this._mem.delete(key);
    try { window.localStorage?.removeItem(key); } catch {}
  }
}

export class NetSync {
  constructor(channelName = 'morph_engine_net') {
    this.peerId = 'peer_' + Math.random().toString(36).slice(2, 9);
    this.channelName = channelName;
    this.remoteSnapshots = new Map();
    this.channel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(channelName);
        this.channel.onmessage = (ev) => {
          const msg = ev?.data;
          if (!msg || msg.peerId === this.peerId) return;
          this.remoteSnapshots.set(msg.peerId, {
            ...msg,
            receivedAt: performance.now(),
          });
        };
      }
    } catch {}
  }
  broadcastState(state) {
    if (!this.channel) return;
    try {
      this.channel.postMessage({
        peerId: this.peerId,
        sentAt: performance.now(),
        state,
      });
    } catch {}
  }
  getActivePeers(maxAgeMs = 3000) {
    const now = performance.now();
    const out = [];
    for (const [id, snap] of this.remoteSnapshots.entries()) {
      if (now - snap.receivedAt <= maxAgeMs) out.push(snap);
      else this.remoteSnapshots.delete(id);
    }
    return out;
  }
  dispose() {
    try { this.channel?.close(); } catch {}
  }
}
`;

export const ENGINE_PHYSICS_JS = `import * as THREE from 'three';

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class Collider {
  constructor(opts = {}) {
    this.id = opts.id || 'col_' + Math.random().toString(36).slice(2, 9);
    this.shape = opts.shape || 'box'; // 'box' | 'sphere' | 'capsule'
    this.halfExtents = opts.halfExtents ? opts.halfExtents.clone() : new THREE.Vector3(0.5, 0.5, 0.5);
    this.radius = opts.radius ?? 0.5;
    this.height = opts.height ?? 1.8;
    this.offset = opts.offset ? opts.offset.clone() : new THREE.Vector3(0, 0, 0);
    this.isTrigger = Boolean(opts.isTrigger);
    this.layer = opts.layer ?? 1;
    this.tag = opts.tag || '';
    this.body = null;
  }

  getWorldCenter(target = new THREE.Vector3()) {
    if (this.body) {
      return target.copy(this.body.position).add(this.offset);
    }
    return target.copy(this.offset);
  }

  getWorldAabb() {
    const c = this.getWorldCenter(_tmpV1);
    const hx = this.shape === 'box' ? this.halfExtents.x : this.radius;
    const hy =
      this.shape === 'box'
        ? this.halfExtents.y
        : this.shape === 'capsule'
          ? this.height * 0.5
          : this.radius;
    const hz = this.shape === 'box' ? this.halfExtents.z : this.radius;
    return {
      minX: c.x - hx,
      minY: c.y - hy,
      minZ: c.z - hz,
      maxX: c.x + hx,
      maxY: c.y + hy,
      maxZ: c.z + hz,
    };
  }
}

export class Rigidbody {
  constructor(opts = {}) {
    this.id = opts.id || 'rb_' + Math.random().toString(36).slice(2, 9);
    this.position = opts.position ? opts.position.clone() : new THREE.Vector3();
    this.velocity = opts.velocity ? opts.velocity.clone() : new THREE.Vector3();
    this.acceleration = new THREE.Vector3();
    this.angularVelocity = new THREE.Vector3();
    this.mass = Math.max(0.01, opts.mass ?? 1);
    this.isKinematic = Boolean(opts.isKinematic);
    this.useGravity = opts.useGravity !== false;
    this.restitution = clamp(opts.restitution ?? 0.25, 0, 0.98);
    this.friction = clamp(opts.friction ?? 0.82, 0, 1);
    this.linearDamping = opts.linearDamping ?? 0.08;
    this.grounded = false;
    this.groundNormal = new THREE.Vector3(0, 1, 0);
    this.mesh = opts.mesh || null;
    this.collider = opts.collider || new Collider({ shape: 'sphere', radius: 0.5 });
    this.collider.body = this;
    this.onCollision = typeof opts.onCollision === 'function' ? opts.onCollision : null;
  }

  applyForce(forceVec) {
    if (this.isKinematic) return;
    this.acceleration.addScaledVector(forceVec, 1 / this.mass);
  }

  applyImpulse(impulseVec) {
    if (this.isKinematic) return;
    this.velocity.addScaledVector(impulseVec, 1 / this.mass);
  }

  syncMesh() {
    if (!this.mesh) return;
    this.mesh.position.copy(this.position);
  }
}

export class PhysicsWorld {
  constructor(opts = {}) {
    this.gravity = opts.gravity ?? -22;
    this.fixedStep = opts.fixedStep ?? 1 / 60;
    this.maxSubSteps = opts.maxSubSteps ?? 4;
    this._accumulator = 0;
    this.bodies = [];
    this.staticColliders = [];
    this.heightProvider = typeof opts.heightProvider === 'function' ? opts.heightProvider : () => 0;
    this.normalProvider = typeof opts.normalProvider === 'function' ? opts.normalProvider : null;
  }

  setHeightProvider(fn, normalFn = null) {
    if (typeof fn === 'function') this.heightProvider = fn;
    if (typeof normalFn === 'function') this.normalProvider = normalFn;
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    const idx = this.bodies.indexOf(body);
    if (idx !== -1) this.bodies.splice(idx, 1);
  }

  addStaticBox(center, halfExtents, tag = 'wall') {
    const col = new Collider({
      shape: 'box',
      halfExtents: halfExtents.clone ? halfExtents.clone() : new THREE.Vector3(halfExtents.x, halfExtents.y, halfExtents.z),
      offset: center.clone ? center.clone() : new THREE.Vector3(center.x, center.y, center.z),
      tag,
    });
    this.staticColliders.push(col);
    return col;
  }

  addStaticMeshBounds(object3d, tag = 'prop', padding = 0) {
    const box = new THREE.Box3().setFromObject(object3d);
    if (box.isEmpty()) return null;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    return this.addStaticBox(
      center,
      new THREE.Vector3(size.x * 0.5 + padding, size.y * 0.5 + padding, size.z * 0.5 + padding),
      tag
    );
  }

  clearStatics() {
    this.staticColliders.length = 0;
  }

  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const safeDt = Math.min(dt, 0.05);
    this._accumulator += safeDt;
    let steps = 0;
    while (this._accumulator >= this.fixedStep && steps < this.maxSubSteps) {
      this._integrate(this.fixedStep);
      this._accumulator -= this.fixedStep;
      steps++;
    }
    for (const b of this.bodies) b.syncMesh();
  }

  _integrate(dt) {
    for (const b of this.bodies) {
      if (b.isKinematic) continue;
      if (b.useGravity) b.velocity.y += this.gravity * dt;
      b.velocity.addScaledVector(b.acceleration, dt);
      b.acceleration.set(0, 0, 0);

      const damp = Math.exp(-b.linearDamping * dt);
      b.velocity.multiplyScalar(damp);
      b.position.addScaledVector(b.velocity, dt);

      if (b.mesh && b.angularVelocity.lengthSq() > 1e-6) {
        b.mesh.rotation.x += b.angularVelocity.x * dt;
        b.mesh.rotation.y += b.angularVelocity.y * dt;
        b.mesh.rotation.z += b.angularVelocity.z * dt;
        b.angularVelocity.multiplyScalar(0.96);
      }

      // Terrain Heightmap Collision + Slope Friction
      const col = b.collider;
      const bottomOffset =
        col.shape === 'sphere'
          ? col.radius - col.offset.y
          : col.shape === 'capsule'
            ? col.height * 0.5 - col.offset.y
            : col.halfExtents.y - col.offset.y;

      const groundY = this.heightProvider(b.position.x, b.position.z);
      if (b.position.y - bottomOffset <= groundY) {
        b.position.y = groundY + bottomOffset;
        b.grounded = true;
        if (this.normalProvider) {
          const n = this.normalProvider(b.position.x, b.position.z);
          b.groundNormal.set(n.x, n.y, n.z);
        } else {
          b.groundNormal.set(0, 1, 0);
        }
        if (b.velocity.y < -2.2 && b.restitution > 0.08) {
          b.velocity.y = -b.velocity.y * b.restitution;
        } else if (b.velocity.y < 0) {
          b.velocity.y = 0;
        }
        b.velocity.x *= b.friction;
        b.velocity.z *= b.friction;
      } else {
        b.grounded = false;
      }

      // Static Box Colliders
      for (const sc of this.staticColliders) {
        if (sc.isTrigger) continue;
        this._resolveBodyVsStatic(b, sc);
      }
    }

    // Dynamic Sphere/Sphere pairwise collisions
    for (let i = 0; i < this.bodies.length; i++) {
      for (let j = i + 1; j < this.bodies.length; j++) {
        const a = this.bodies[i];
        const b = this.bodies[j];
        if (a.isKinematic && b.isKinematic) continue;
        this._resolveBodyPair(a, b);
      }
    }
  }

  _resolveBodyVsStatic(body, staticCol) {
    const c = body.collider.getWorldCenter(_tmpV1);
    const radius =
      body.collider.shape === 'box'
        ? Math.max(body.collider.halfExtents.x, body.collider.halfExtents.z)
        : body.collider.radius;
    const box = staticCol.getWorldAabb();

    const cx = clamp(c.x, box.minX, box.maxX);
    const cy = clamp(c.y, box.minY, box.maxY);
    const cz = clamp(c.z, box.minZ, box.maxZ);
    const dx = c.x - cx;
    const dy = c.y - cy;
    const dz = c.z - cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= radius * radius) return;

    const dist = Math.sqrt(distSq);
    let nx = 0, ny = 0, nz = 0, pen = 0;
    if (dist > 1e-6) {
      nx = dx / dist; ny = dy / dist; nz = dz / dist;
      pen = radius - dist;
    } else {
      ny = 1; pen = radius;
    }

    body.position.x += nx * pen;
    body.position.y += ny * pen;
    body.position.z += nz * pen;

    const vn = body.velocity.x * nx + body.velocity.y * ny + body.velocity.z * nz;
    if (vn < 0) {
      const bounce = -(1 + body.restitution) * vn;
      body.velocity.x += nx * bounce;
      body.velocity.y += ny * bounce;
      body.velocity.z += nz * bounce;
    }
    if (ny > 0.65) body.grounded = true;
    body.onCollision?.({ other: staticCol, normal: { x: nx, y: ny, z: nz } });
  }

  _resolveBodyPair(a, b) {
    const ca = a.collider.getWorldCenter(_tmpV1);
    const cb = b.collider.getWorldCenter(_tmpV2);
    const ra = a.collider.shape === 'box' ? a.collider.halfExtents.x : a.collider.radius;
    const rb = b.collider.shape === 'box' ? b.collider.halfExtents.x : b.collider.radius;
    const sumR = ra + rb;
    const dx = cb.x - ca.x;
    const dy = cb.y - ca.y;
    const dz = cb.z - ca.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= sumR * sumR) return;

    const dist = Math.sqrt(distSq) || 0.001;
    const nx = dx / dist;
    const ny = dy / dist;
    const nz = dz / dist;
    const pen = sumR - dist;

    const invMa = a.isKinematic ? 0 : 1 / a.mass;
    const invMb = b.isKinematic ? 0 : 1 / b.mass;
    const invSum = invMa + invMb;
    if (invSum <= 0) return;

    const shareA = invMa / invSum;
    const shareB = invMb / invSum;
    a.position.addScaledVector({ x: nx, y: ny, z: nz }, -pen * shareA);
    b.position.addScaledVector({ x: nx, y: ny, z: nz }, pen * shareB);

    const rvx = b.velocity.x - a.velocity.x;
    const rvy = b.velocity.y - a.velocity.y;
    const rvz = b.velocity.z - a.velocity.z;
    const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;
    if (velAlongNormal > 0) return;

    const e = Math.min(a.restitution, b.restitution);
    const j = (-(1 + e) * velAlongNormal) / invSum;
    a.velocity.x -= j * invMa * nx;
    a.velocity.y -= j * invMa * ny;
    a.velocity.z -= j * invMa * nz;
    b.velocity.x += j * invMb * nx;
    b.velocity.y += j * invMb * ny;
    b.velocity.z += j * invMb * nz;
  }

  raycast(origin, direction, maxDistance = 120) {
    const dir = direction.clone().normalize();
    let best = null;

    const checkBox = (box, collider) => {
      let tMin = 0;
      let tMax = maxDistance;
      const normal = new THREE.Vector3();
      const axes = [
        ['x', box.minX, box.maxX],
        ['y', box.minY, box.maxY],
        ['z', box.minZ, box.maxZ],
      ];
      for (const [axis, bMin, bMax] of axes) {
        const o = origin[axis];
        const d = dir[axis];
        if (Math.abs(d) < 1e-8) {
          if (o < bMin || o > bMax) return;
          continue;
        }
        const inv = 1 / d;
        let t1 = (bMin - o) * inv;
        let t2 = (bMax - o) * inv;
        let sign = -1;
        if (t1 > t2) {
          const tmp = t1; t1 = t2; t2 = tmp; sign = 1;
        }
        if (t1 > tMin) {
          tMin = t1;
          normal.set(axis === 'x' ? sign : 0, axis === 'y' ? sign : 0, axis === 'z' ? sign : 0);
        }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return;
      }
      if (tMin >= 0 && tMin <= maxDistance && (!best || tMin < best.distance)) {
        best = {
          hit: true,
          distance: tMin,
          point: origin.clone().addScaledVector(dir, tMin),
          normal,
          collider,
          body: collider.body || null,
        };
      }
    };

    for (const sc of this.staticColliders) {
      checkBox(sc.getWorldAabb(), sc);
    }

    for (const b of this.bodies) {
      const col = b.collider;
      if (col.shape === 'box') {
        checkBox(col.getWorldAabb(), col);
      } else {
        const center = col.getWorldCenter(_tmpV1);
        const oc = _tmpV2.subVectors(origin, center);
        const hb = oc.dot(dir);
        const c = oc.lengthSq() - col.radius * col.radius;
        const disc = hb * hb - c;
        if (disc < 0) continue;
        let t = -hb - Math.sqrt(disc);
        if (t < 0) t = -hb + Math.sqrt(disc);
        if (t >= 0 && t <= maxDistance && (!best || t < best.distance)) {
          const pt = origin.clone().addScaledVector(dir, t);
          best = {
            hit: true,
            distance: t,
            point: pt,
            normal: pt.clone().sub(center).normalize(),
            collider: col,
            body: b,
          };
        }
      }
    }

    return best;
  }
}

export class VehiclePhysics {
  constructor(opts = {}) {
    this.position = opts.position ? opts.position.clone() : new THREE.Vector3();
    this.yaw = opts.yaw ?? 0;
    this.speed = 0;
    this.steerAngle = 0;
    this.maxSpeed = opts.maxSpeed ?? 34;
    this.accel = opts.accel ?? 24;
    this.brakeDecel = opts.brakeDecel ?? 36;
    this.drag = opts.drag ?? 1.8;
    this.turnRate = opts.turnRate ?? 2.3;
    this.suspensionBounce = 0;
    this.wheelSpin = 0;
    this.pitch = 0;
    this.roll = 0;
  }

  update(dt, controls, heightFn = () => 0, normalFn = null) {
    const throttle = Number(controls?.throttle || 0); // -1..1
    const steer = Number(controls?.steer || 0);       // -1..1
    const handbrake = Boolean(controls?.handbrake);

    if (throttle > 0.05) {
      this.speed += throttle * this.accel * dt;
    } else if (throttle < -0.05) {
      this.speed += throttle * (this.speed > 1 ? this.brakeDecel : this.accel * 0.6) * dt;
    } else {
      this.speed *= Math.exp(-this.drag * dt);
    }
    if (handbrake) this.speed *= Math.exp(-4.5 * dt);
    this.speed = clamp(this.speed, -this.maxSpeed * 0.45, this.maxSpeed);

    const speedFactor = clamp(Math.abs(this.speed) / 6, 0, 1);
    const dirSign = this.speed >= -0.2 ? 1 : -1;
    const targetSteer = steer * 0.55;
    this.steerAngle += (targetSteer - this.steerAngle) * (1 - Math.exp(-10 * dt));
    this.yaw += steer * this.turnRate * speedFactor * dirSign * dt;

    this.position.x += Math.sin(this.yaw) * this.speed * dt;
    this.position.z += Math.cos(this.yaw) * this.speed * dt;
    this.wheelSpin += (this.speed / 0.42) * dt;

    const targetY = heightFn(this.position.x, this.position.z);
    const dy = targetY - this.position.y;
    this.position.y += dy * (1 - Math.exp(-14 * dt));
    this.suspensionBounce = dy * 2.2;

    if (normalFn) {
      const n = normalFn(this.position.x, this.position.z);
      const fwdX = Math.sin(this.yaw);
      const fwdZ = Math.cos(this.yaw);
      const slopeFwd = n.x * fwdX + n.z * fwdZ;
      this.pitch += (-slopeFwd * 0.65 - this.pitch) * (1 - Math.exp(-8 * dt));
      this.roll += (-steer * speedFactor * 0.09 - this.roll) * (1 - Math.exp(-9 * dt));
    }
  }
}
`;

export const ENGINE_SHADERS_JS = `import * as THREE from 'three';

export function createWaterShaderMaterial(opts = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uShallowColor: { value: new THREE.Color(opts.shallowColor ?? 0x0ea5e9) },
      uDeepColor: { value: new THREE.Color(opts.deepColor ?? 0x0c4a6e) },
      uFoamColor: { value: new THREE.Color(opts.foamColor ?? 0xe0f2fe) },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
      uWaveScale: { value: opts.waveScale ?? 0.24 },
      uOpacity: { value: opts.opacity ?? 0.88 },
    },
    vertexShader: \`
      uniform float uTime;
      uniform float uWaveScale;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveH;

      void main() {
        vec3 pos = position;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        float w1 = sin(wp.x * 0.55 + uTime * 2.1) * cos(wp.z * 0.42 + uTime * 1.6);
        float w2 = sin((wp.x + wp.z) * 1.15 - uTime * 2.8) * 0.45;
        float h = (w1 + w2) * uWaveScale;
        pos.y += h;
        vWaveH = h;

        float dx = cos(wp.x * 0.55 + uTime * 2.1) * 0.55 * uWaveScale;
        float dz = -sin(wp.z * 0.42 + uTime * 1.6) * 0.42 * uWaveScale;
        vNormal = normalize(vec3(-dx, 1.0, -dz));

        vec4 worldFinal = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldFinal.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldFinal;
      }
    \`,
    fragmentShader: \`
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveH;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 n = normalize(vNormal);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);

        float crest = smoothstep(0.08, 0.3, vWaveH);
        vec3 base = mix(uDeepColor, uShallowColor, 0.45 + 0.55 * crest);
        base = mix(base, uFoamColor, fresnel * 0.45 + smoothstep(0.18, 0.32, vWaveH) * 0.35);

        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 72.0);
        vec3 col = base + vec3(1.0, 0.96, 0.86) * spec * 0.85;

        gl_FragColor = vec4(col, uOpacity);
      }
    \`,
  });
  return mat;
}

export function createFireLavaShaderMaterial(opts = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: opts.intensity ?? 1.45 },
      uCoreColor: { value: new THREE.Color(opts.coreColor ?? 0xfef08a) },
      uMidColor: { value: new THREE.Color(opts.midColor ?? 0xf97316) },
      uCrustColor: { value: new THREE.Color(opts.crustColor ?? 0x29110d) },
    },
    vertexShader: \`
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    \`,
    fragmentShader: \`
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uMidColor;
      uniform vec3 uCrustColor;
      varying vec2 vUv;
      varying vec3 vPos;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0; float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05; a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 q = vUv * 4.5 + vec2(uTime * 0.25, -uTime * 0.42);
        float n = fbm(q + fbm(q * 1.4 - uTime * 0.3));
        vec3 col = mix(uCrustColor, uMidColor, smoothstep(0.28, 0.62, n));
        col = mix(col, uCoreColor * uIntensity, smoothstep(0.62, 0.9, n));
        gl_FragColor = vec4(col, 1.0);
      }
    \`,
  });
}

export function createForceFieldShaderMaterial(opts = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(opts.color ?? 0x38bdf8) },
      uPulseSpeed: { value: opts.pulseSpeed ?? 2.6 },
    },
    vertexShader: \`
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    \`,
    fragmentShader: \`
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uPulseSpeed;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float rim = pow(1.0 - abs(dot(normalize(vNormal), viewDir)), 2.2);
        float scan = 0.5 + 0.5 * sin(vWorldPos.y * 14.0 - uTime * uPulseSpeed * 3.0);
        float grid = smoothstep(0.9, 0.98, abs(sin(vUv.x * 48.0))) + smoothstep(0.9, 0.98, abs(sin(vUv.y * 48.0)));
        float alpha = clamp(rim * 0.85 + scan * 0.14 + grid * 0.18, 0.08, 0.95);
        gl_FragColor = vec4(uColor * (1.1 + scan * 0.35), alpha);
      }
    \`,
  });
}

export function createDissolveMaterial(opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0x64748b,
    roughness: opts.roughness ?? 0.45,
    metalness: opts.metalness ?? 0.35,
    side: THREE.DoubleSide,
  });
  mat.userData.uDissolve = { value: opts.progress ?? 0.0 };
  mat.userData.uEdgeColor = { value: new THREE.Color(opts.edgeColor ?? 0xf97316) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = mat.userData.uDissolve;
    shader.uniforms.uEdgeColor = mat.userData.uEdgeColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\\nvarying vec3 vDissolvePos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\\nvDissolvePos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        \`#include <common>
        uniform float uDissolve;
        uniform vec3 uEdgeColor;
        varying vec3 vDissolvePos;
        float morphHash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }\`
      )
      .replace(
        '#include <dithering_fragment>',
        \`float dNoise = morphHash(floor(vDissolvePos * 14.0));
        if (dNoise < uDissolve) discard;
        if (dNoise < uDissolve + 0.075 && uDissolve > 0.001) {
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uEdgeColor * 1.8, 0.9);
        }
        #include <dithering_fragment>\`
      );
  };
  return mat;
}

export function createFoliageWindMaterial(opts = {}) {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color ?? 0x2f6e34,
    roughness: opts.roughness ?? 0.85,
  });
  mat.userData.uTime = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = mat.userData.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        \`#include <begin_vertex>
        float sway = sin(uTime * 2.2 + position.x * 1.7 + position.z * 1.3) * max(0.0, position.y) * 0.14;
        transformed.x += sway;
        transformed.z += sway * 0.45;\`
      );
  };
  return mat;
}

export function createToonMaterial(opts = {}) {
  return new THREE.MeshToonMaterial({
    color: opts.color ?? 0x38bdf8,
  });
}

export function createVolumetricBeamMaterial(opts = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(opts.color ?? 0xfacc15) },
      uOpacity: { value: opts.opacity ?? 0.28 },
    },
    vertexShader: \`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    \`,
    fragmentShader: \`
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float vertical = pow(1.0 - vUv.y, 1.5) * smoothstep(0.0, 0.12, vUv.y);
        float radial = sin(vUv.x * 3.14159265);
        gl_FragColor = vec4(uColor, vertical * radial * uOpacity);
      }
    \`,
  });
}
`;

export const ENGINE_PARTICLES_JS = `import * as THREE from 'three';

// Zero-GC Ring-Buffered InstancedMesh Particle Engine
export class ParticleSystem {
  constructor(scene, maxParticles = 500) {
    this.maxParticles = maxParticles;
    this.cursor = 0;

    const geo = new THREE.IcosahedronGeometry(0.14, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this.pool = new Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.pool[i] = {
        active: false,
        life: 0,
        maxLife: 1,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        gravity: -12,
        startScale: 1,
        endScale: 0,
      };
      this._dummy.scale.setScalar(0);
      this._dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this._dummy.matrix);
      this.mesh.setColorAt(i, this._color.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
  }

  spawn({
    x = 0, y = 0, z = 0,
    vx = 0, vy = 2, vz = 0,
    life = 0.6,
    gravity = -12,
    startScale = 1,
    endScale = 0.05,
    color = 0xfbbf24,
  } = {}) {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxParticles;
    const p = this.pool[idx];
    p.active = true;
    p.life = life;
    p.maxLife = Math.max(0.02, life);
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.gravity = gravity;
    p.startScale = startScale;
    p.endScale = endScale;
    this.mesh.setColorAt(idx, this._color.setHex(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  emitBurst(pos, { count = 14, color = 0xf97316, speed = 7, life = 0.45, scale = 1.1 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.65) * speed;
      this.spawn({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.cos(a) * spd,
        vy: 1.5 + Math.random() * speed * 0.7,
        vz: Math.sin(a) * spd,
        life: life * (0.7 + Math.random() * 0.6),
        gravity: -14,
        startScale: scale,
        endScale: 0.02,
        color,
      });
    }
  }

  emitSparks(pos, count = 10, color = 0xfacc15) {
    this.emitBurst(pos, { count, color, speed: 10, life: 0.35, scale: 0.55 });
  }

  emitFire(pos, count = 3) {
    for (let i = 0; i < count; i++) {
      this.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.4,
        y: pos.y,
        z: pos.z + (Math.random() - 0.5) * 0.4,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 2.2 + Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 0.8,
        life: 0.45 + Math.random() * 0.25,
        gravity: 2.5,
        startScale: 1.25,
        endScale: 0.1,
        color: Math.random() > 0.4 ? 0xf97316 : 0xfef08a,
      });
    }
  }

  emitSmoke(pos, count = 2, color = 0x64748b) {
    for (let i = 0; i < count; i++) {
      this.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.5,
        y: pos.y,
        z: pos.z + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 1.4 + Math.random() * 1.1,
        vz: (Math.random() - 0.5) * 0.9,
        life: 0.9 + Math.random() * 0.5,
        gravity: 0.6,
        startScale: 0.9,
        endScale: 2.4,
        color,
      });
    }
  }

  emitDust(pos) {
    this.emitSmoke(pos, 1, 0xbca587);
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._dummy.scale.setScalar(0);
        this._dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = 1 - p.life / p.maxLife;
      const s = p.startScale + (p.endScale - p.startScale) * t;
      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.scale.setScalar(Math.max(0.001, s));
      this._dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this._dummy.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
`;
