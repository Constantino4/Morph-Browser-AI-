// Pure deterministic game-engine algorithms shared & verified via node:test

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface AabbBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface RaycastHit {
  hit: boolean;
  distance: number;
  point: Vec3Like;
  normal: Vec3Like;
}

export function expDampFactor(smoothing: number, dt: number): number {
  if (dt <= 0) return 0;
  if (smoothing <= 0) return 1;
  return 1 - Math.exp(-smoothing * dt);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

// --- ECS & Prefab Registry ---

export class PureEcsWorld {
  private nextId = 1;
  private entities = new Set<number>();
  private stores = new Map<string, Map<number, any>>();
  private tags = new Map<number, Set<string>>();

  createEntity(tag?: string): number {
    const id = this.nextId++;
    this.entities.add(id);
    if (tag) this.addTag(id, tag);
    return id;
  }

  destroyEntity(id: number): boolean {
    if (!this.entities.has(id)) return false;
    this.entities.delete(id);
    this.tags.delete(id);
    for (const store of this.stores.values()) {
      store.delete(id);
    }
    return true;
  }

  hasEntity(id: number): boolean {
    return this.entities.has(id);
  }

  addComponent<T>(id: number, name: string, data: T): T {
    if (!this.entities.has(id)) {
      throw new Error(`Entity ${id} does not exist`);
    }
    let store = this.stores.get(name);
    if (!store) {
      store = new Map();
      this.stores.set(name, store);
    }
    store.set(id, data);
    return data;
  }

  getComponent<T = any>(id: number, name: string): T | undefined {
    return this.stores.get(name)?.get(id);
  }

  removeComponent(id: number, name: string): boolean {
    return Boolean(this.stores.get(name)?.delete(id));
  }

  addTag(id: number, tag: string): void {
    let set = this.tags.get(id);
    if (!set) {
      set = new Set();
      this.tags.set(id, set);
    }
    set.add(tag);
  }

  hasTag(id: number, tag: string): boolean {
    return Boolean(this.tags.get(id)?.has(tag));
  }

  query(...componentNames: string[]): number[] {
    if (componentNames.length === 0) return Array.from(this.entities);
    const firstStore = this.stores.get(componentNames[0]);
    if (!firstStore) return [];
    const results: number[] = [];
    for (const id of firstStore.keys()) {
      let ok = true;
      for (let i = 1; i < componentNames.length; i++) {
        if (!this.stores.get(componentNames[i])?.has(id)) {
          ok = false;
          break;
        }
      }
      if (ok) results.push(id);
    }
    return results;
  }

  get entityCount(): number {
    return this.entities.size;
  }
}

export class PurePrefabRegistry {
  private prefabs = new Map<string, (world: PureEcsWorld, overrides?: Record<string, any>) => number>();

  register(name: string, factory: (world: PureEcsWorld, overrides?: Record<string, any>) => number): void {
    this.prefabs.set(name, factory);
  }

  spawn(world: PureEcsWorld, name: string, overrides: Record<string, any> = {}): number {
    const factory = this.prefabs.get(name);
    if (!factory) {
      throw new Error(`Unknown prefab "${name}"`);
    }
    return factory(world, overrides);
  }

  has(name: string): boolean {
    return this.prefabs.has(name);
  }
}

// --- Physics Collisions & Raycasting ---

export function resolveSphereAabbCollision(
  center: Vec3Like,
  radius: number,
  box: AabbBox
): { colliding: boolean; normal: Vec3Like; penetration: number; push: Vec3Like } {
  const closestX = clamp(center.x, box.minX, box.maxX);
  const closestY = clamp(center.y, box.minY, box.maxY);
  const closestZ = clamp(center.z, box.minZ, box.maxZ);

  const dx = center.x - closestX;
  const dy = center.y - closestY;
  const dz = center.z - closestZ;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (distSq >= radius * radius) {
    return {
      colliding: false,
      normal: { x: 0, y: 0, z: 0 },
      penetration: 0,
      push: { x: 0, y: 0, z: 0 },
    };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 1e-6) {
    const nx = dx / dist;
    const ny = dy / dist;
    const nz = dz / dist;
    const penetration = radius - dist;
    return {
      colliding: true,
      normal: { x: nx, y: ny, z: nz },
      penetration,
      push: { x: nx * penetration, y: ny * penetration, z: nz * penetration },
    };
  }

  // Sphere center is inside AABB: find nearest face exit
  const penMinX = center.x - box.minX;
  const penMaxX = box.maxX - center.x;
  const penMinY = center.y - box.minY;
  const penMaxY = box.maxY - center.y;
  const penMinZ = center.z - box.minZ;
  const penMaxZ = box.maxZ - center.z;

  const minFace = Math.min(penMinX, penMaxX, penMinY, penMaxY, penMinZ, penMaxZ);
  let nx = 0,
    ny = 0,
    nz = 0;
  if (minFace === penMinX) nx = -1;
  else if (minFace === penMaxX) nx = 1;
  else if (minFace === penMinY) ny = -1;
  else if (minFace === penMaxY) ny = 1;
  else if (minFace === penMinZ) nz = -1;
  else nz = 1;

  const penetration = radius + minFace;
  return {
    colliding: true,
    normal: { x: nx, y: ny, z: nz },
    penetration,
    push: { x: nx * penetration, y: ny * penetration, z: nz * penetration },
  };
}

export function resolveSphereSphereCollision(
  a: Vec3Like,
  radA: number,
  b: Vec3Like,
  radB: number
): { colliding: boolean; normal: Vec3Like; penetration: number } {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  const sumR = radA + radB;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= sumR * sumR) {
    return { colliding: false, normal: { x: 0, y: 0, z: 0 }, penetration: 0 };
  }
  const dist = Math.sqrt(distSq);
  if (dist < 1e-6) {
    return { colliding: true, normal: { x: 0, y: 1, z: 0 }, penetration: sumR };
  }
  return {
    colliding: true,
    normal: { x: dx / dist, y: dy / dist, z: dz / dist },
    penetration: sumR - dist,
  };
}

export function raycastAabb(
  origin: Vec3Like,
  dir: Vec3Like,
  maxDist: number,
  box: AabbBox
): RaycastHit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-8) return null;
  const dx = dir.x / len;
  const dy = dir.y / len;
  const dz = dir.z / len;

  let tMin = 0;
  let tMax = maxDist;
  let hitNormal: Vec3Like = { x: 0, y: 0, z: 0 };

  const axes: Array<[number, number, number, number, Vec3Like, Vec3Like]> = [
    [origin.x, dx, box.minX, box.maxX, { x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }],
    [origin.y, dy, box.minY, box.maxY, { x: 0, y: -1, z: 0 }, { x: 0, y: 1, z: 0 }],
    [origin.z, dz, box.minZ, box.maxZ, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: 1 }],
  ];

  for (const [o, d, bMin, bMax, nNeg, nPos] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < bMin || o > bMax) return null;
      continue;
    }
    const invD = 1 / d;
    let t1 = (bMin - o) * invD;
    let t2 = (bMax - o) * invD;
    let nEnter = nNeg;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      nEnter = nPos;
    }
    if (t1 > tMin) {
      tMin = t1;
      hitNormal = nEnter;
    }
    if (t2 < tMax) {
      tMax = t2;
    }
    if (tMin > tMax) return null;
  }

  if (tMin < 0 || tMin > maxDist) return null;
  return {
    hit: true,
    distance: tMin,
    point: {
      x: origin.x + dx * tMin,
      y: origin.y + dy * tMin,
      z: origin.z + dz * tMin,
    },
    normal: hitNormal,
  };
}

export function raycastSphere(
  origin: Vec3Like,
  dir: Vec3Like,
  maxDist: number,
  center: Vec3Like,
  radius: number
): RaycastHit | null {
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-8) return null;
  const dx = dir.x / len;
  const dy = dir.y / len;
  const dz = dir.z / len;

  const ocx = origin.x - center.x;
  const ocy = origin.y - center.y;
  const ocz = origin.z - center.z;
  const b = ocx * dx + ocy * dy + ocz * dz;
  const c = ocx * ocx + ocy * ocy + ocz * ocz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  let t = -b - sqrtD;
  if (t < 0) t = -b + sqrtD;
  if (t < 0 || t > maxDist) return null;

  const px = origin.x + dx * t;
  const py = origin.y + dy * t;
  const pz = origin.z + dz * t;
  const nLen = Math.hypot(px - center.x, py - center.y, pz - center.z) || 1;
  return {
    hit: true,
    distance: t,
    point: { x: px, y: py, z: pz },
    normal: {
      x: (px - center.x) / nLen,
      y: (py - center.y) / nLen,
      z: (pz - center.z) / nLen,
    },
  };
}

// --- NavGrid A* Pathfinding + Line-of-Sight Smoothing ---

export class PureNavGrid {
  public readonly cols: number;
  public readonly rows: number;
  public readonly cellSize: number;
  public readonly originX: number;
  public readonly originZ: number;
  public readonly blocked: Uint8Array;

  constructor(worldWidth: number, worldDepth: number, cellSize = 2) {
    this.cellSize = Math.max(0.5, cellSize);
    this.cols = Math.max(4, Math.ceil(worldWidth / this.cellSize));
    this.rows = Math.max(4, Math.ceil(worldDepth / this.cellSize));
    this.originX = -(this.cols * this.cellSize) / 2;
    this.originZ = -(this.rows * this.cellSize) / 2;
    this.blocked = new Uint8Array(this.cols * this.rows);
  }

  worldToGrid(wx: number, wz: number): { c: number; r: number } {
    const c = clamp(Math.floor((wx - this.originX) / this.cellSize), 0, this.cols - 1);
    const r = clamp(Math.floor((wz - this.originZ) / this.cellSize), 0, this.rows - 1);
    return { c, r };
  }

  gridToWorld(c: number, r: number): { x: number; z: number } {
    return {
      x: this.originX + (c + 0.5) * this.cellSize,
      z: this.originZ + (r + 0.5) * this.cellSize,
    };
  }

  isWalkable(c: number, r: number): boolean {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    return this.blocked[r * this.cols + c] === 0;
  }

  setBlocked(c: number, r: number, value = true): void {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return;
    this.blocked[r * this.cols + c] = value ? 1 : 0;
  }

  blockWorldAabb(minX: number, minZ: number, maxX: number, maxZ: number, padding = 0.4): void {
    const pMin = this.worldToGrid(minX - padding, minZ - padding);
    const pMax = this.worldToGrid(maxX + padding, maxZ + padding);
    for (let r = pMin.r; r <= pMax.r; r++) {
      for (let c = pMin.c; c <= pMax.c; c++) {
        this.setBlocked(c, r, true);
      }
    }
  }

  hasGridLineOfSight(c0: number, r0: number, c1: number, r1: number): boolean {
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

  findPath(startX: number, startZ: number, goalX: number, goalZ: number): Array<{ x: number; z: number }> {
    const start = this.worldToGrid(startX, startZ);
    const goal = this.worldToGrid(goalX, goalZ);

    const findNearestWalkable = (c0: number, r0: number) => {
      if (this.isWalkable(c0, r0)) return { c: c0, r: r0 };
      for (let rad = 1; rad <= 6; rad++) {
        for (let dr = -rad; dr <= rad; dr++) {
          for (let dc = -rad; dc <= rad; dc++) {
            if (this.isWalkable(c0 + dc, r0 + dr)) {
              return { c: c0 + dc, r: r0 + dr };
            }
          }
        }
      }
      return null;
    };

    const sCell = findNearestWalkable(start.c, start.r);
    const gCell = findNearestWalkable(goal.c, goal.r);
    if (!sCell || !gCell) return [];

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const parent = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);
    const open: number[] = [];

    const startIdx = sCell.r * this.cols + sCell.c;
    const goalIdx = gCell.r * this.cols + gCell.c;
    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(gCell.c - sCell.c, gCell.r - sCell.r);
    open.push(startIdx);
    inOpen[startIdx] = 1;

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.4142],
      [-1, 1, 1.4142],
      [1, -1, 1.4142],
      [-1, -1, 1.4142],
    ];

    let found = false;
    while (open.length > 0) {
      let bestPos = 0;
      let current = open[0];
      let bestF = fScore[current];
      for (let i = 1; i < open.length; i++) {
        const idx = open[i];
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          current = idx;
          bestPos = i;
        }
      }
      open.splice(bestPos, 1);
      inOpen[current] = 0;

      if (current === goalIdx) {
        found = true;
        break;
      }
      closed[current] = 1;

      const cc = current % this.cols;
      const cr = (current - cc) / this.cols;

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.isWalkable(nc, nr)) continue;
        // Prevent corner clipping on diagonal steps
        if (dc !== 0 && dr !== 0) {
          if (!this.isWalkable(cc + dc, cr) || !this.isWalkable(cc, cr + dr)) continue;
        }
        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;
        const tentativeG = gScore[current] + cost;
        if (tentativeG < gScore[nIdx]) {
          parent[nIdx] = current;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + Math.hypot(gCell.c - nc, gCell.r - nr);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    if (!found) return [];

    const gridChain: Array<{ c: number; r: number }> = [];
    let cur = goalIdx;
    while (cur !== -1) {
      const c = cur % this.cols;
      const r = (cur - c) / this.cols;
      gridChain.push({ c, r });
      if (cur === startIdx) break;
      cur = parent[cur];
    }
    gridChain.reverse();

    // Line-of-sight smoothing
    if (gridChain.length <= 2) {
      return gridChain.map((pt) => this.gridToWorld(pt.c, pt.r));
    }
    const smoothed: Array<{ c: number; r: number }> = [gridChain[0]];
    let anchor = 0;
    while (anchor < gridChain.length - 1) {
      let furthest = anchor + 1;
      for (let probe = gridChain.length - 1; probe > anchor + 1; probe--) {
        if (
          this.hasGridLineOfSight(
            gridChain[anchor].c,
            gridChain[anchor].r,
            gridChain[probe].c,
            gridChain[probe].r
          )
        ) {
          furthest = probe;
          break;
        }
      }
      smoothed.push(gridChain[furthest]);
      anchor = furthest;
    }

    return smoothed.map((pt) => this.gridToWorld(pt.c, pt.r));
  }
}

// --- Terrain Procedural Noise & Normals ---

function hash2D(ix: number, iz: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, z: number, seed = 42): number {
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

export function sampleFbmHeight(
  x: number,
  z: number,
  options: { seed?: number; amplitude?: number; frequency?: number; octaves?: number; flatRadius?: number } = {}
): number {
  const seed = options.seed ?? 42;
  const amplitude = options.amplitude ?? 6.5;
  const frequency = options.frequency ?? 0.032;
  const octaves = options.octaves ?? 4;
  const flatRadius = options.flatRadius ?? 10;

  let sum = 0;
  let amp = 1;
  let freq = frequency;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise2D(x * freq, z * freq, seed + i * 19) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }

  let h = (sum / Math.max(norm, 1e-6)) * amplitude;
  if (flatRadius > 0) {
    const dist = Math.hypot(x, z);
    const blend = clamp((dist - flatRadius * 0.5) / flatRadius, 0, 1);
    const smoothBlend = blend * blend * (3 - 2 * blend);
    h *= smoothBlend;
  }
  return Math.abs(h) < 1e-9 ? 0 : h;
}

export function sampleHeightNormal(
  heightFn: (x: number, z: number) => number,
  x: number,
  z: number,
  eps = 0.35
): Vec3Like {
  const hL = heightFn(x - eps, z);
  const hR = heightFn(x + eps, z);
  const hD = heightFn(x, z - eps);
  const hU = heightFn(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

// --- Input Buffering & Coyote Time ---

export class PureInputAssist {
  private bufferedAt = new Map<string, number>();
  private lastGroundedAt = -Infinity;

  recordGrounded(timeSec: number, isGrounded: boolean): void {
    if (isGrounded) {
      this.lastGroundedAt = timeSec;
    }
  }

  canUseCoyoteTime(timeSec: number, coyoteWindowSec = 0.14): boolean {
    return timeSec - this.lastGroundedAt <= coyoteWindowSec;
  }

  bufferAction(action: string, timeSec: number): void {
    this.bufferedAt.set(action, timeSec);
  }

  consumeBuffered(action: string, timeSec: number, bufferWindowSec = 0.16): boolean {
    const t = this.bufferedAt.get(action);
    if (t === undefined) return false;
    if (timeSec - t <= bufferWindowSec) {
      this.bufferedAt.delete(action);
      return true;
    }
    this.bufferedAt.delete(action);
    return false;
  }
}
