// Three.js AAA World Environments (Cyber Arena Lobby, Mountain Village Lobby, Battle Royale Island, GTA City, Adventure Realm) & Drivable Vehicles

export const ENGINE_WORLD_BUILDER_JS = `import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  createTerrainTexture,
  createStonePlatformTexture,
  createCyberArenaFloorTexture,
  createAsphaltRoadTexture,
  createFacadeTexture,
  createRoofTileTexture,
} from './textures.js';
import { createAtmosphericSkyDome } from './renderer.js';

function createBannerTexture(accentHex = '#f59e0b', title = 'ARENA') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#1e1b4b');
  g.addColorStop(0.5, accentHex);
  g.addColorStop(1, '#0f172a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 232, 488);
  // Stylized hero silhouette emblem on stadium banner
  ctx.fillStyle = 'rgba(15,23,42,0.75)';
  ctx.beginPath();
  ctx.arc(128, 175, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(128, 155, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(92, 185, 72, 95);
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fef08a';
  ctx.fillText(title.slice(0, 10), 128, 360);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createVolumetricBeamMesh(color = 0xffa73b, radiusBottom = 4.6, height = 24) {
  const geo = new THREE.CylinderGeometry(0.18, radiusBottom, height, 24, 1, true);
  geo.translate(0, -height * 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: \`
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    \`,
    fragmentShader: \`
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.6);
        float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float alpha = edge * fade * 0.24;
        gl_FragColor = vec4(uColor, alpha);
      }
    \`,
  });
  return new THREE.Mesh(geo, mat);
}

function buildAsianVillageHouse(facadeTex, roofTex, { w = 7, h = 5.5, d = 6, roofColor = 0x1e7898, roundTower = false } = {}) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.72, metalness: 0.05 });
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.08 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, color: roofColor, roughness: 0.48, metalness: 0.12 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85, metalness: 0.04 });

  if (roundTower) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.55, w * 0.62, 0.9, 16), baseMat);
    base.position.y = 0.45;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.5, w * 0.52, h, 16), wallMat);
    body.position.y = 0.9 + h * 0.5;
    const eaves = new THREE.Mesh(new THREE.ConeGeometry(w * 0.8, 2.8, 16), roofMat);
    eaves.position.y = 0.9 + h + 1.2;
    const body2 = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.34, w * 0.36, h * 0.55, 16), wallMat);
    body2.position.y = 0.9 + h + 1.8;
    const topRoof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.58, 3.1, 16), roofMat);
    topRoof.position.y = 0.9 + h + 3.8;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, 1.4, 8), timberMat);
    spire.position.y = 0.9 + h + 5.7;
    g.add(base, body, eaves, body2, topRoof, spire);
  } else {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.8, d + 0.8), baseMat);
    plinth.position.y = 0.4;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = 0.8 + h * 0.5;
    // Lower eaves
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.88, 2.2, 4), roofMat);
    roof1.rotation.y = Math.PI / 4;
    roof1.position.y = 0.8 + h + 0.95;
    // Red timber corner pillars
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, h, 8), timberMat);
        col.position.set(sx * (w * 0.49), 0.8 + h * 0.5, sz * (d * 0.49));
        g.add(col);
      }
    }
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.35, d + 0.4), timberMat);
    trim.position.y = 0.8 + h;
    g.add(plinth, body, roof1, trim);
  }

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

export function buildArenaLobbyStage(scene, renderer, quality = 'ultra') {
  const group = new THREE.Group();
  const sky = createAtmosphericSkyDome(scene, 'arena_night');
  const floorTex = createCyberArenaFloorTexture(renderer);

  // Glossy cyber arena floor (+ Reflector when ultra!)
  const floorGeo = new THREE.CircleGeometry(46, 64);
  if (quality === 'ultra') {
    const mirror = new Reflector(floorGeo, {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x3b233c,
    });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = -0.02;
    group.add(mirror);
  }

  const floorMesh = new THREE.Mesh(
    floorGeo,
    new THREE.MeshPhysicalMaterial({
      map: floorTex,
      roughness: 0.16,
      metalness: 0.65,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: quality === 'ultra',
      opacity: quality === 'ultra' ? 0.72 : 1.0,
    })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Illuminated stage dais & glowing gold/violet crystal monument behind character
  const stageBase = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 9.5, 0.55, 32),
    new THREE.MeshStandardMaterial({ color: 0x2b1736, metalness: 0.7, roughness: 0.25 })
  );
  stageBase.position.set(0, 0.25, -13.5);
  stageBase.receiveShadow = true;
  group.add(stageBase);

  const stageRing = new THREE.Mesh(
    new THREE.TorusGeometry(8.6, 0.12, 12, 48),
    new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xff9f1c, emissiveIntensity: 2.0 })
  );
  stageRing.rotation.x = Math.PI / 2;
  stageRing.position.set(0, 0.56, -13.5);
  group.add(stageRing);

  // Giant glowing back LED screen behind crystal
  const screenBack = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 13),
    new THREE.MeshStandardMaterial({
      color: 0x4c1d95,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    })
  );
  screenBack.position.set(0, 7.2, -19.5);
  group.add(screenBack);

  // Floating Golden Crystal Cluster (like Foto 1!)
  const crystalCluster = new THREE.Group();
  crystalCluster.position.set(0, 6.2, -13.5);
  const goldCrystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xffd166,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.4,
    clearcoat: 1,
  });
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 1.75;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.65 + (i % 3) * 0.25, 0), goldCrystalMat);
    const rad = 1.6 + Math.sin(i * 0.7) * 0.7;
    shard.position.set(Math.cos(ang) * rad, Math.sin(ang * 1.1) * 2.1, Math.sin(ang * 2) * 0.4);
    shard.rotation.set(i * 0.4, i * 0.8, ang);
    shard.scale.set(0.7, 1.5, 0.7);
    crystalCluster.add(shard);
  }
  group.add(crystalCluster);

  // Curved Stadium Stands + Lit Crowd + Hanging Character Banners
  const stadiumWallMat = new THREE.MeshStandardMaterial({ color: 0x2c131d, roughness: 0.65, metalness: 0.3 });
  for (let tier = 0; tier < 2; tier++) {
    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(28 + tier * 5, 25 + tier * 5, 5.5, 32, 1, true, Math.PI * 0.62, Math.PI * 1.76),
      stadiumWallMat
    );
    stand.material.side = THREE.DoubleSide;
    stand.position.y = 3 + tier * 6.5;
    group.add(stand);
  }

  // Crowd lights via InstancedMesh
  const crowdGeo = new THREE.BoxGeometry(0.24, 0.42, 0.24);
  const crowdMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, 260);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < 260; i++) {
    const ang = Math.PI * 0.65 + ((i * 73) % 1000) / 1000 * (Math.PI * 1.7);
    const tier = i % 2;
    const r = 24.5 + tier * 4.5 + (i % 3) * 0.9;
    dummy.position.set(Math.cos(ang) * r, 3.2 + tier * 5.8 + (i % 4) * 0.7, Math.sin(ang) * r);
    dummy.updateMatrix();
    crowdInst.setMatrixAt(i, dummy.matrix);
    col.setHex(i % 5 === 0 ? 0xfef08a : i % 3 === 0 ? 0xfb923c : 0xe2e8f0);
    crowdInst.setColorAt(i, col);
  }
  crowdInst.computeBoundingSphere();
  group.add(crowdInst);

  // Hanging Stadium Banners (like Foto 1)
  const bannerColors = ['#dc2626', '#f59e0b', '#0284c7', '#9333ea'];
  const bannerTitles = ['APEX', 'STRIKE', 'BLAZE', 'NOVA'];
  for (let i = 0; i < 4; i++) {
    const bTex = createBannerTexture(bannerColors[i], bannerTitles[i]);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 6.8),
      new THREE.MeshBasicMaterial({ map: bTex, side: THREE.DoubleSide })
    );
    const ang = Math.PI * 0.8 + i * 0.32;
    banner.position.set(Math.cos(ang) * 21, 10.5, Math.sin(ang) * 21);
    banner.lookAt(0, 9.5, 0);
    group.add(banner);
  }

  // Sweeping Volumetric Light Cones
  const beams = [];
  for (let i = -1; i <= 1; i += 2) {
    const beam = createVolumetricBeamMesh(0xff9f2e, 4.2, 26);
    beam.position.set(i * 15, 19, -12);
    beam.rotation.z = i * 0.42;
    beam.rotation.x = 0.28;
    group.add(beam);
    beams.push(beam);
  }

  // Arena Lighting Accent
  const stageGlow = new THREE.PointLight(0xffa62b, 14, 38, 1.4);
  stageGlow.position.set(0, 6.5, -11);
  group.add(stageGlow);

  scene.add(group);
  return {
    group,
    sky,
    update(t) {
      sky.skyMat.uniforms.uTime.value = t;
      crystalCluster.rotation.y = t * 0.45;
      crystalCluster.position.y = 6.2 + Math.sin(t * 1.8) * 0.28;
      beams.forEach((b, idx) => {
        b.rotation.z = (idx === 0 ? -1 : 1) * (0.38 + Math.sin(t * 0.9 + idx) * 0.1);
      });
    },
    dispose() {
      scene.remove(group);
      scene.remove(sky.dome);
    },
  };
}

export function buildMountainVillageLobby(scene, renderer) {
  const group = new THREE.Group();
  const sky = createAtmosphericSkyDome(scene, 'day_village');

  const stoneTex = createStonePlatformTexture(renderer);
  const terrainTex = createTerrainTexture(renderer, 'village');
  const facadeTex = createFacadeTexture(renderer, 'asian_village');
  const roofTealTex = createRoofTileTexture(renderer, '#1d7e9f');
  const roofRedTex = createRoofTileTexture(renderer, '#b93829');

  // Expansive sunlit valley terrain around platform
  const valley = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 280),
    new THREE.MeshStandardMaterial({ map: terrainTex, roughness: 0.9, metalness: 0.02 })
  );
  valley.rotation.x = -Math.PI / 2;
  valley.position.y = -4.5;
  valley.receiveShadow = true;
  group.add(valley);

  // Foreground Elevated Carved Stone Terrace (matching Foto 2!)
  const terraceRim = new THREE.Mesh(
    new THREE.CylinderGeometry(8.8, 9.6, 5.0, 12),
    new THREE.MeshStandardMaterial({ color: 0x7c7060, roughness: 0.85, metalness: 0.05 })
  );
  terraceRim.position.y = -2.55;
  terraceRim.receiveShadow = true;
  group.add(terraceRim);

  const terraceTop = new THREE.Mesh(
    new THREE.CylinderGeometry(8.4, 8.6, 0.22, 32),
    new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.72, metalness: 0.08 })
  );
  terraceTop.position.y = -0.11;
  terraceTop.receiveShadow = true;
  group.add(terraceTop);

  // Sculpted Mountain Ridge + 4 Monumental Carved Stone Heads silhouettes in Background!
  const cliffMat = new THREE.MeshStandardMaterial({ color: 0xb28770, roughness: 0.88, metalness: 0.04, flatShading: true });
  for (let i = -3; i <= 3; i++) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(22 + Math.abs(i) * 4, 46 - Math.abs(i) * 4, 7), cliffMat);
    peak.position.set(i * 22, 16, -78 - Math.abs(i) * 6);
    peak.rotation.y = i * 0.5;
    peak.receiveShadow = true;
    group.add(peak);
  }
  // Carved Cliff Face Buttresses (4 monumental rocky reliefs)
  const cliffFaceBase = new THREE.Mesh(new THREE.BoxGeometry(58, 22, 12), cliffMat);
  cliffFaceBase.position.set(4, 14, -62);
  group.add(cliffFaceBase);
  for (let m = 0; m < 4; m++) {
    const headBlock = new THREE.Group();
    headBlock.position.set(-14 + m * 10.5, 19.5, -55.5);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(6.8, 7.6, 4.2), cliffMat);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3.2, 4), cliffMat);
    nose.position.set(0, -0.4, 2.3);
    nose.rotation.x = Math.PI * 0.85;
    const crown = new THREE.Mesh(new THREE.ConeGeometry(4.4, 3.8, 6), cliffMat);
    crown.position.set(0, 4.5, 0);
    headBlock.add(brow, nose, crown);
    group.add(headBlock);
  }

  // Asian Village Buildings flanking Left, Center-Back & Right Tower (matching Foto 2!)
  const mainRedHall = buildAsianVillageHouse(facadeTex, roofRedTex, { w: 12, h: 7.5, d: 10, roofColor: 0xc24132 });
  mainRedHall.position.set(4, -4.5, -29);
  group.add(mainRedHall);

  const rightBlueTower = buildAsianVillageHouse(facadeTex, roofTealTex, { w: 8.5, h: 7.2, d: 8.5, roofColor: 0x2084a8, roundTower: true });
  rightBlueTower.position.set(16.5, -4.5, -18);
  group.add(rightBlueTower);

  const leftBlueHouse = buildAsianVillageHouse(facadeTex, roofTealTex, { w: 9, h: 5.5, d: 7, roofColor: 0x288bb0 });
  leftBlueHouse.position.set(-17, -4.5, -22);
  leftBlueHouse.rotation.y = 0.35;
  group.add(leftBlueHouse);

  const midTanHouse = buildAsianVillageHouse(facadeTex, roofTealTex, { w: 7, h: 4.5, d: 6.5, roofColor: 0x659157 });
  midTanHouse.position.set(11, -4.5, -24);
  midTanHouse.rotation.y = -0.25;
  group.add(midTanHouse);

  // Lush Pine / Foliage Trees via InstancedMesh
  const treeFoliageMat = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.78, flatShading: true });
  const foliageGeo = new THREE.DodecahedronGeometry(2.3, 1);
  const treeInst = new THREE.InstancedMesh(foliageGeo, treeFoliageMat, 36);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 36; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (11 + (i * 5.7) % 34);
    const z = -12 - (i * 3.9) % 44;
    dummy.position.set(x, -2.5 + (i % 3) * 0.6, z);
    dummy.scale.setScalar(0.8 + (i % 4) * 0.32);
    dummy.updateMatrix();
    treeInst.setMatrixAt(i, dummy.matrix);
  }
  treeInst.computeBoundingSphere();
  group.add(treeInst);

  // Drifting leaves particles
  const leafCount = 65;
  const leafPos = new Float32Array(leafCount * 3);
  for (let i = 0; i < leafCount; i++) {
    leafPos[i * 3] = (Math.random() - 0.5) * 26;
    leafPos[i * 3 + 1] = Math.random() * 8;
    leafPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
  }
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafPos, 3));
  const leafPts = new THREE.Points(
    leafGeo,
    new THREE.PointsMaterial({ color: 0x84cc16, size: 0.14, transparent: true, opacity: 0.85 })
  );
  group.add(leafPts);

  scene.add(group);
  return {
    group,
    sky,
    update(t) {
      sky.skyMat.uniforms.uTime.value = t;
      const arr = leafGeo.attributes.position.array;
      for (let i = 0; i < leafCount; i++) {
        arr[i * 3] += 0.015;
        arr[i * 3 + 1] -= 0.012;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3] = (Math.random() - 0.5) * 26;
          arr[i * 3 + 1] = 8;
        }
      }
      leafGeo.attributes.position.needsUpdate = true;
    },
    dispose() {
      scene.remove(group);
      scene.remove(sky.dome);
    },
  };
}

export function buildPlayableWorld(scene, renderer, genre = 'battle_royale', config = {}) {
  const group = new THREE.Group();
  const colliders = [];
  const lootSpawns = [];
  const patrolPoints = [];
  const vehicleSpawns = [];

  const isCity = genre === 'open_world' || genre === 'racing';
  const isAdventure = genre === 'adventure';
  const worldRadius = 115;

  const skyPreset = isCity ? 'gta_sunset' : isAdventure ? 'day_village' : 'island_battle';
  const sky = createAtmosphericSkyDome(scene, skyPreset);

  // Height function (real displaced terrain!)
  function getGroundHeight(x, z) {
    if (isCity) return 0;
    const dist = Math.hypot(x, z);
    const centerFlat = THREE.MathUtils.smoothstep(dist, 12, 34);
    const edgeDrop = Math.max(0, (dist - 92) * 0.28);
    const hill =
      Math.sin(x * 0.048) * Math.cos(z * 0.048) * 3.8 +
      Math.sin(x * 0.11 + z * 0.07) * 1.1;
    return hill * centerFlat - edgeDrop;
  }

  // Terrain mesh
  if (isCity) {
    const roadTex = createAsphaltRoadTexture(renderer);
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, metalness: 0.05 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    group.add(ground);

    // Intersecting Multi-Lane Asphalt Avenues
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.72, metalness: 0.1 });
    for (const offset of [-52, 0, 52]) {
      const roadZ = new THREE.Mesh(new THREE.PlaneGeometry(14, 240), roadMat);
      roadZ.rotation.x = -Math.PI / 2;
      roadZ.position.set(offset, 0.02, 0);
      roadZ.receiveShadow = true;
      group.add(roadZ);

      const roadX = new THREE.Mesh(new THREE.PlaneGeometry(14, 240), roadMat);
      roadX.rotation.x = -Math.PI / 2;
      roadX.rotation.z = Math.PI / 2;
      roadX.position.set(0, 0.03, offset);
      roadX.receiveShadow = true;
      group.add(roadX);
    }

    // Modern Skyscrapers & Shops on City Blocks
    const facadeModern = createFacadeTexture(renderer, 'modern');
    const blockCoords = [-26, 26, -78, 78];
    const bColors = [0x1e293b, 0x334155, 0x0f172a, 0x1e3a5f, 0x312e81];
    let idx = 0;
    for (const bx of blockCoords) {
      for (const bz of blockCoords) {
        if (Math.abs(bx) < 15 && Math.abs(bz) < 15) continue;
        idx++;
        const w = 16 + (idx % 3) * 4;
        const d = 16 + ((idx + 1) % 3) * 4;
        const h = 14 + (idx % 5) * 8;
        const bGroup = new THREE.Group();
        const tower = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ map: facadeModern, color: bColors[idx % bColors.length], roughness: 0.35, metalness: 0.45 })
        );
        tower.position.y = h * 0.5;
        tower.castShadow = true;
        tower.receiveShadow = true;
        const parapet = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.6, 0.7, d + 0.6),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.6 })
        );
        parapet.position.y = h + 0.35;
        const neonBand = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.3, 0.28, d + 0.3),
          new THREE.MeshStandardMaterial({
            color: idx % 2 === 0 ? 0x38bdf8 : 0xf59e0b,
            emissive: idx % 2 === 0 ? 0x0284c7 : 0xd97706,
            emissiveIntensity: 1.5,
          })
        );
        neonBand.position.y = h - 0.6;
        bGroup.add(tower, parapet, neonBand);
        bGroup.position.set(bx, 0, bz);
        group.add(bGroup);
        colliders.push({ minX: bx - w * 0.5, maxX: bx + w * 0.5, minZ: bz - d * 0.5, maxZ: bz + d * 0.5, maxY: h });
      }
    }

    vehicleSpawns.push(
      { x: 6, z: 12, style: 'supercar', color: 0xef4444 },
      { x: -6, z: -22, style: 'police', color: 0x1e293b },
      { x: 52, z: 18, style: 'suv', color: 0xf59e0b },
      { x: -52, z: -18, style: 'supercar', color: 0x38bdf8 }
    );
  } else {
    // Displaced Battle Royale Island / Adventure Valley Terrain
    const terrainGeo = new THREE.PlaneGeometry(250, 250, 72, 72);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, getGroundHeight(vx, vz));
    }
    terrainGeo.computeVertexNormals();

    const terrainTex = createTerrainTexture(renderer, isAdventure ? 'village' : 'island');
    const terrainMesh = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshStandardMaterial({ map: terrainTex, roughness: 0.88, metalness: 0.04 })
    );
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    // Surrounding Reflective Ocean Water
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(300, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x0c4a6e,
        roughness: 0.14,
        metalness: 0.25,
        clearcoat: 0.9,
      })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -2.2;
    group.add(ocean);

    // Compound Buildings / Asian Village Houses / Watchtowers + Cover Containers
    const facadeTex = createFacadeTexture(renderer, 'asian_village');
    const roofTeal = createRoofTileTexture(renderer, '#1d7e9f');
    const roofRed = createRoofTileTexture(renderer, '#b93829');
    const containerColors = [0xdc2626, 0x0284c7, 0xd97706, 0x059669];

    const structureSpots = [
      { x: 24, z: -26, kind: 'house', color: 0xc24132 },
      { x: -28, z: -24, kind: 'tower', color: 0x2084a8 },
      { x: 34, z: 24, kind: 'house', color: 0x2084a8 },
      { x: -32, z: 28, kind: 'house', color: 0xc24132 },
      { x: 0, z: -48, kind: 'tower', color: 0x2084a8 },
      { x: 54, z: -12, kind: 'house', color: 0x2084a8 },
      { x: -56, z: 8, kind: 'house', color: 0xc24132 },
      { x: 14, z: 14, kind: 'container', color: containerColors[0] },
      { x: -16, z: -12, kind: 'container', color: containerColors[1] },
      { x: 18, z: -14, kind: 'container', color: containerColors[2] },
      { x: -18, z: 16, kind: 'container', color: containerColors[3] },
      { x: 42, z: -46, kind: 'container', color: containerColors[0] },
      { x: -42, z: 44, kind: 'container', color: containerColors[1] },
    ];

    for (const sp of structureSpots) {
      const gy = getGroundHeight(sp.x, sp.z);
      if (sp.kind === 'container') {
        const cont = new THREE.Mesh(
          new THREE.BoxGeometry(6.2, 2.9, 2.7),
          new THREE.MeshStandardMaterial({ color: sp.color, roughness: 0.48, metalness: 0.45 })
        );
        cont.position.set(sp.x, gy + 1.45, sp.z);
        cont.castShadow = true;
        cont.receiveShadow = true;
        group.add(cont);
        colliders.push({ minX: sp.x - 3.1, maxX: sp.x + 3.1, minZ: sp.z - 1.35, maxZ: sp.z + 1.35, maxY: gy + 3.0 });
      } else {
        const b = buildAsianVillageHouse(facadeTex, sp.kind === 'tower' ? roofTeal : roofRed, {
          w: sp.kind === 'tower' ? 7 : 8.5,
          h: sp.kind === 'tower' ? 7 : 5,
          d: sp.kind === 'tower' ? 7 : 7,
          roofColor: sp.color,
          roundTower: sp.kind === 'tower',
        });
        b.position.set(sp.x, gy, sp.z);
        group.add(b);
        const rad = sp.kind === 'tower' ? 3.8 : 4.4;
        colliders.push({ minX: sp.x - rad, maxX: sp.x + rad, minZ: sp.z - rad, maxZ: sp.z + rad, maxY: gy + 8 });
      }
    }

    // Scenic Sculpted Cliff Range on Horizon North
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xa8826b, roughness: 0.9, flatShading: true });
    for (let i = -3; i <= 3; i++) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(24, 46, 7), cliffMat);
      m.position.set(i * 28, 12, -108);
      group.add(m);
    }

    // Stylized Pine Trees via InstancedMesh (48 trees around map)
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.42, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }),
      48
    );
    const crownInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.1, 4.8, 8),
      new THREE.MeshStandardMaterial({ color: 0x2f6f36, roughness: 0.78, flatShading: true }),
      48
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 48; i++) {
      const ang = (i / 48) * Math.PI * 2 + (i % 3) * 0.15;
      const dist = 20 + ((i * 19) % 62);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = getGroundHeight(tx, tz);
      const s = 0.85 + (i % 4) * 0.18;
      dummy.position.set(tx, ty + 1.5 * s, tz);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, ty + 4.4 * s, tz);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);

      colliders.push({ minX: tx - 0.55, maxX: tx + 0.55, minZ: tz - 0.55, maxZ: tz + 0.55, maxY: ty + 6 });
    }
    trunkInst.computeBoundingSphere();
    crownInst.computeBoundingSphere();
    group.add(trunkInst, crownInst);

    vehicleSpawns.push({ x: 8, z: 10, style: 'buggy', color: 0xfacc15 });
  }

  // Generate Patrol & Loot Spawns
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const r = isCity ? 26 + (i % 3) * 26 : 22 + (i % 3) * 18;
    const px = Math.cos(ang) * r;
    const pz = Math.sin(ang) * r;
    patrolPoints.push({ x: px, y: getGroundHeight(px, pz), z: pz });
    lootSpawns.push({
      x: Math.cos(ang + 0.3) * (r * 0.65),
      y: getGroundHeight(Math.cos(ang + 0.3) * (r * 0.65), Math.sin(ang + 0.3) * (r * 0.65)),
      z: Math.sin(ang + 0.3) * (r * 0.65),
      kind: i % 4 === 0 ? 'medkit' : i % 4 === 1 ? 'armor' : i % 4 === 2 ? 'ammo' : 'sniper_crate',
    });
  }

  // Battle Royale Shrinking Safe Zone Plasma Cylinder
  let zoneMesh = null;
  let zoneRadius = 88;
  if (genre === 'battle_royale') {
    zoneMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 36, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    zoneMesh.position.y = 14;
    zoneMesh.scale.set(zoneRadius, 1, zoneRadius);
    group.add(zoneMesh);
  }

  scene.add(group);
  return {
    group,
    sky,
    colliders,
    lootSpawns,
    patrolPoints,
    vehicleSpawns,
    worldRadius,
    getGroundHeight,
    getZoneRadius: () => zoneRadius,
    update(t, dt) {
      sky.skyMat.uniforms.uTime.value = t;
      if (zoneMesh) {
        zoneRadius = Math.max(20, zoneRadius - dt * 0.55);
        zoneMesh.scale.set(zoneRadius, 1, zoneRadius);
      }
    },
    dispose() {
      scene.remove(group);
      scene.remove(sky.dome);
    },
  };
}
`;

export const ENGINE_VEHICLES_JS = `import * as THREE from 'three';

export function createVehicleMesh({ style = 'supercar', color = 0xef4444 } = {}) {
  const root = new THREE.Group();
  const isPolice = style === 'police';
  const isBuggy = style === 'buggy';
  const isSuv = style === 'suv';

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: isPolice ? 0x111827 : color,
    metalness: 0.85,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5, metalness: 0.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1,
    opacity: 0.82,
    transparent: true,
  });

  // Sculpted side profile extruded cleanly (Zero ugly raw boxes!)
  const shape = new THREE.Shape();
  if (isBuggy) {
    shape.moveTo(-2.1, 0.35);
    shape.lineTo(2.0, 0.35);
    shape.lineTo(2.15, 0.72);
    shape.lineTo(1.2, 0.9);
    shape.lineTo(0.45, 1.48);
    shape.lineTo(-0.95, 1.48);
    shape.lineTo(-1.75, 0.92);
    shape.lineTo(-2.1, 0.7);
    shape.closePath();
  } else if (isSuv) {
    shape.moveTo(-2.35, 0.38);
    shape.lineTo(2.35, 0.38);
    shape.lineTo(2.4, 1.05);
    shape.lineTo(1.15, 1.15);
    shape.lineTo(0.55, 1.75);
    shape.lineTo(-1.85, 1.75);
    shape.lineTo(-2.35, 1.1);
    shape.closePath();
  } else {
    // Sleek Aerodynamic Supercar
    shape.moveTo(-2.35, 0.28);
    shape.lineTo(2.35, 0.28);
    shape.lineTo(2.42, 0.62);
    shape.lineTo(1.25, 0.92);
    shape.lineTo(0.35, 1.32);
    shape.lineTo(-1.05, 1.32);
    shape.lineTo(-1.95, 0.94);
    shape.lineTo(-2.4, 0.78);
    shape.closePath();
  }

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1.85,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 3,
  });
  extrude.center();
  // Rotate so forward points +Z
  const chassis = new THREE.Mesh(extrude, bodyMat);
  chassis.rotation.y = -Math.PI / 2;
  chassis.position.y = isBuggy ? 0.85 : 0.78;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  // Tinted cockpit canopy
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, isSuv ? 0.56 : 0.44, isSuv ? 2.2 : 1.75),
    glassMat
  );
  cabin.position.set(0, isSuv ? 1.44 : 1.16, -0.18);
  root.add(cabin);

  if (isPolice) {
    const whiteDoor = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.48, 1.5), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    whiteDoor.position.set(0, 0.72, 0);
    const sirenRed = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.22), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2 }));
    sirenRed.position.set(-0.24, 1.76, -0.15);
    const sirenBlue = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.22), new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 2 }));
    sirenBlue.position.set(0.24, 1.76, -0.15);
    root.add(whiteDoor, sirenRed, sirenBlue);
  } else if (style === 'supercar') {
    const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.08, 0.34), trimMat);
    spoilerWing.position.set(0, 1.24, -2.18);
    root.add(spoilerWing);
  }

  // Headlights & Taillights
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.8 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.6 });
  for (const sx of [-0.68, 0.68]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.1), headMat);
    hl.position.set(sx, 0.62, 2.38);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.1), tailMat);
    tl.position.set(sx, 0.68, -2.38);
    root.add(hl, tl);
  }

  // 4 Articulated Wheels (Front left/right steer pivots + spin hubs)
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.2, metalness: 0.92 });
  const wheelMeshes = [];
  const frontSteerPivots = [];

  const wheelRadius = isBuggy || isSuv ? 0.44 : 0.38;
  const positions = [
    { x: -0.98, z: 1.48, front: true },
    { x: 0.98, z: 1.48, front: true },
    { x: -0.98, z: -1.48, front: false },
    { x: 0.98, z: -1.48, front: false },
  ];

  for (const wp of positions) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wp.x, wheelRadius, wp.z);
    const wheelHub = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.32, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.62, wheelRadius * 0.62, 0.34, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    wheelHub.add(tire, rim);
    steerPivot.add(wheelHub);
    root.add(steerPivot);
    wheelMeshes.push(wheelHub);
    if (wp.front) frontSteerPivots.push(steerPivot);
  }

  root.root = root;
  root.wheelMeshes = wheelMeshes;
  root.frontSteerPivots = frontSteerPivots;
  root.bodyMat = bodyMat;
  root.speed = 0;
  root.yaw = 0;
  root.driver = null;
  root.update = function update(dt, throttle = 0, steer = 0, world) {
    const accel = throttle > 0 ? 28 : throttle < 0 ? 20 : 0;
    if (throttle !== 0) {
      this.speed += throttle * accel * dt;
    } else {
      this.speed *= Math.exp(-2.8 * dt);
    }
    this.speed = THREE.MathUtils.clamp(this.speed, -14, 34);

    if (Math.abs(this.speed) > 0.25) {
      const turnSign = this.speed >= 0 ? 1 : -1;
      this.yaw += steer * turnSign * 2.1 * dt * Math.min(1, Math.abs(this.speed) / 8);
    }

    const nextX = root.position.x + Math.sin(this.yaw) * this.speed * dt;
    const nextZ = root.position.z + Math.cos(this.yaw) * this.speed * dt;
    let blocked = false;
    if (world?.colliders) {
      for (const c of world.colliders) {
        if (nextX > c.minX - 1.4 && nextX < c.maxX + 1.4 && nextZ > c.minZ - 1.4 && nextZ < c.maxZ + 1.4) {
          blocked = true;
          this.speed *= -0.35;
          break;
        }
      }
    }
    const maxR = (world?.worldRadius || 110) - 4;
    if (!blocked && Math.hypot(nextX, nextZ) < maxR) {
      root.position.x = nextX;
      root.position.z = nextZ;
    }
    const gy = world?.getGroundHeight ? world.getGroundHeight(root.position.x, root.position.z) : 0;
    root.position.y = gy;
    root.rotation.y = this.yaw;

    // Spin & steer visual feedback
    const spinDelta = (this.speed * dt) / wheelRadius;
    for (const w of wheelMeshes) w.rotation.x += spinDelta;
    for (const sp of frontSteerPivots) {
      sp.rotation.y = THREE.MathUtils.lerp(sp.rotation.y, steer * 0.42, 0.25);
    }
  };
  return root;
}
`;
