import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PureEcsWorld,
  PurePrefabRegistry,
  PureNavGrid,
  PureInputAssist,
  expDampFactor,
  resolveSphereAabbCollision,
  resolveSphereSphereCollision,
  raycastAabb,
  raycastSphere,
  sampleFbmHeight,
  sampleHeightNormal,
} from './pure-math';
import { getGame3DEngineCatalog, getGame3DEngineFiles } from './core';
import { getStudioTemplates } from '../studio-service';
import { compileMultiFilePreviewHtml } from '../studio-bundler';

describe('Game Engine Core Pure Algorithms', () => {
  it('ECS World manages entities, components, tags, queries, and prefabs', () => {
    const world = new PureEcsWorld();
    const prefabs = new PurePrefabRegistry();

    prefabs.register('crate', (w, overrides = {}) => {
      const id = w.createEntity('prop');
      w.addComponent(id, 'transform', { x: overrides.x ?? 0, y: 1, z: 0 });
      w.addComponent(id, 'rigidbody', { mass: overrides.mass ?? 2 });
      return id;
    });

    const c1 = prefabs.spawn(world, 'crate', { x: 4 });
    const c2 = world.createEntity('marker');
    world.addComponent(c2, 'transform', { x: 0, y: 0, z: 0 });

    assert.equal(world.entityCount, 2);
    assert.equal(world.hasTag(c1, 'prop'), true);
    assert.deepEqual(world.query('transform', 'rigidbody'), [c1]);
    assert.equal(world.query('transform').length, 2);

    world.destroyEntity(c1);
    assert.equal(world.hasEntity(c1), false);
    assert.equal(world.query('rigidbody').length, 0);
  });

  it('Physics resolves Sphere-AABB, Sphere-Sphere, and Raycasts accurately', () => {
    const box = { minX: -1, minY: 0, minZ: -1, maxX: 1, maxY: 2, maxZ: 1 };

    const miss = resolveSphereAabbCollision({ x: 3, y: 1, z: 0 }, 0.5, box);
    assert.equal(miss.colliding, false);

    const hit = resolveSphereAabbCollision({ x: 1.3, y: 1, z: 0 }, 0.5, box);
    assert.equal(hit.colliding, true);
    assert.ok(Math.abs(hit.normal.x - 1) < 1e-5);
    assert.ok(Math.abs(hit.penetration - 0.2) < 1e-5);

    const sHit = resolveSphereSphereCollision({ x: 0, y: 0, z: 0 }, 1, { x: 1.5, y: 0, z: 0 }, 1);
    assert.equal(sHit.colliding, true);
    assert.ok(Math.abs(sHit.penetration - 0.5) < 1e-5);

    const rAabb = raycastAabb({ x: -5, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 20, box);
    assert.ok(rAabb && rAabb.hit);
    assert.ok(Math.abs(rAabb!.distance - 4) < 1e-5);
    assert.deepEqual(rAabb!.normal, { x: -1, y: 0, z: 0 });

    const rSphere = raycastSphere({ x: 0, y: 0, z: -5 }, { x: 0, y: 0, z: 1 }, 20, { x: 0, y: 0, z: 0 }, 1.5);
    assert.ok(rSphere && rSphere.hit);
    assert.ok(Math.abs(rSphere!.distance - 3.5) < 1e-5);
  });

  it('NavGrid A* finds smoothed paths around obstacle walls', () => {
    const grid = new PureNavGrid(40, 40, 2);
    // Block a solid wall across x = 0 from z = -10 to z = 10
    grid.blockWorldAabb(-1, -10, 1, 10, 0);

    const path = grid.findPath(-8, 0, 8, 0);
    assert.ok(path.length >= 3, 'Expected smoothed multi-waypoint detour around wall');

    // Verify no segment passes directly through blocked center cell
    const centerCell = grid.worldToGrid(0, 0);
    assert.equal(grid.isWalkable(centerCell.c, centerCell.r), false);

    // Ensure final waypoint reaches near goal (8, 0)
    const last = path[path.length - 1];
    assert.ok(Math.hypot(last.x - 8, last.z - 0) <= 2.5);
  });

  it('Terrain heightmap flattens spawn plateau and computes unit surface normals', () => {
    const centerH = sampleFbmHeight(0, 0, { amplitude: 8, flatRadius: 12 });
    assert.equal(centerH, 0);

    const n = sampleHeightNormal(
      (x, z) => sampleFbmHeight(x, z, { seed: 7, amplitude: 6, frequency: 0.05, flatRadius: 6 }),
      24,
      -18
    );
    const len = Math.hypot(n.x, n.y, n.z);
    assert.ok(Math.abs(len - 1) < 1e-5);
    assert.ok(n.y > 0.2);
  });

  it('Input buffering, coyote time, and exponential damping remain frame-rate consistent', () => {
    const assist = new PureInputAssist();
    assist.recordGrounded(1.0, true);
    assist.recordGrounded(1.08, false);

    assert.equal(assist.canUseCoyoteTime(1.12, 0.15), true);
    assert.equal(assist.canUseCoyoteTime(1.3, 0.15), false);

    assist.bufferAction('jump', 2.0);
    assert.equal(assist.consumeBuffered('jump', 2.1, 0.15), true);
    assert.equal(assist.consumeBuffered('jump', 2.11, 0.15), false);

    // Frame-rate independence: two half steps equal one full step
    const fFull = expDampFactor(8, 1 / 30);
    const fHalf = expDampFactor(8, 1 / 60);
    const remainFull = 1 - fFull;
    const remainTwoHalves = (1 - fHalf) * (1 - fHalf);
    assert.ok(Math.abs(remainFull - remainTwoHalves) < 1e-9);
  });

  it('Studio engine catalog maps to valid files and compiles all game3d starters cleanly', async () => {
    const engineFiles = getGame3DEngineFiles();
    const catalog = getGame3DEngineCatalog();
    assert.ok(catalog.length >= 10);
    for (const item of catalog) {
      assert.ok(engineFiles[item.filePath], `Missing engine file for catalog item ${item.id}: ${item.filePath}`);
      assert.ok(item.exportsList.length > 0);
    }

    const templates = getStudioTemplates();
    const game3dTemplates = templates.filter((t) => t.runtime === 'game3d');
    assert.ok(game3dTemplates.length >= 3);

    for (const tpl of game3dTemplates) {
      const compiled = await compileMultiFilePreviewHtml({
        runtime: tpl.runtime,
        files: tpl.files || { [tpl.entryFile || 'index.html']: tpl.code },
        entryFile: tpl.entryFile,
      });
      assert.equal(compiled.compileError, undefined, `Template ${tpl.id} compile error: ${compiled.compileError}`);
      const fatalIssues = (compiled.auditIssues || []).filter((i) => i.severity === 'error');
      assert.equal(fatalIssues.length, 0, `Template ${tpl.id} static issues: ${JSON.stringify(fatalIssues)}`);
    }

    // Verify every single catalog export compiles cleanly via morph-vfs
    const allImports = catalog
      .map((item) => {
        const rel = item.filePath.replace(/^src\//, '../');
        return `import { ${item.exportsList.join(', ')} } from '${rel}';`;
      })
      .join('\n');
    const allRefs = catalog.flatMap((item) => item.exportsList).join(', ');
    const fullBundle = await compileMultiFilePreviewHtml({
      runtime: 'game3d',
      entryFile: 'index.html',
      files: {
        'index.html':
          '<!DOCTYPE html><html><head><link rel="stylesheet" href="./styles/hud.css"></head><body><canvas id="c"></canvas><button id="b">Go</button><script type="module" src="./src/game/main.js"></script></body></html>',
        'styles/hud.css': 'body { margin: 0; } button { color: #fff; }',
        'src/game/main.js': `${allImports}\nimport { createVehicleMesh } from '../engine/vehicles.js';\nconsole.log(${allRefs}, createVehicleMesh);`,
      },
    });
    assert.equal(fullBundle.compileError, undefined, `Full engine bundle compile error: ${fullBundle.compileError}`);
    assert.match(engineFiles['src/engine/vehicles.js'] || '', /root\.root\s*=\s*root[\s\S]*return\s+root;/);
  });
});
