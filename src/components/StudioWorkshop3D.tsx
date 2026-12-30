import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Car,
  Check,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Mountain,
  Play,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Square,
  Upload,
  User,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import type { CodeProject } from '../types/agent';
import {
  SKY_PRESETS,
  normalizeWorkshopAssets,
  resolveWorkshopAssetUrl,
  type AudioAmbiencePreset,
  type CharacterAnimationId,
  type EnvironmentRoadStyle,
  type EnvironmentSkyPreset,
  type ObstacleStyle,
  type VehicleBodyStyle,
  type WorkshopAssetsConfig,
  type WorkshopCategory,
  type WorkshopVoiceId,
} from '../utils/workshopAssets';
import {
  WORKSHOP_AMBIENCE_PRESETS,
  WORKSHOP_VOICE_LINE_SUGGESTIONS,
  WORKSHOP_VOICE_PRESETS,
} from '../utils/workshopCatalog';

export interface WorkshopApplyPayload {
  customPrompt?: string;
  referenceImageDataUrl?: string;
  referenceImageName?: string;
}

export interface StudioWorkshop3DProps {
  initialConfig: WorkshopAssetsConfig;
  projects: CodeProject[];
  activeProjectId?: string;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onConfigChange: (cfg: WorkshopAssetsConfig) => void;
  onApplyToGame: (cfg: WorkshopAssetsConfig, targetProjectId: string, meta?: WorkshopApplyPayload) => void;
}

type ForgeTab = 'ai' | 'tune' | 'audio';
type CameraPresetId = 'front' | 'side' | 'back' | 'chase';

function workshopContentKey(cfg: WorkshopAssetsConfig): string {
  const { updatedAt: _omit, ...rest } = cfg;
  return JSON.stringify(rest);
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makePreviewCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repX = 1,
  repY = 1,
  srgb = true
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  return tex;
}

function createPreviewFabricMaps(hex: string, strength = 0.16) {
  const map = makePreviewCanvasTex(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? `rgba(255,255,255,${strength * 0.45})` : `rgba(0,0,0,${strength * 0.5})`;
        ctx.fillRect(0, y, w, 2);
      }
      for (let x = 0; x < w; x += 4) {
        ctx.fillStyle = x % 8 === 0 ? `rgba(255,255,255,${strength * 0.25})` : `rgba(0,0,0,${strength * 0.35})`;
        ctx.fillRect(x, 0, 2, h);
      }
    },
    2,
    2,
    true
  );
  const bumpMap = makePreviewCanvasTex(
    64,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? '#a8a8a8' : '#585858';
        ctx.fillRect(0, y, w, 2);
      }
    },
    3,
    3,
    false
  );
  return { map, bumpMap };
}

function createPreviewHazardMap(primary: string, stripe: string, weathering = 0.45) {
  return makePreviewCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#737880';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 10, w, h * 0.46);
    ctx.clip();
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripe;
    for (let x = -h; x < w + h; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 22, 0);
      ctx.lineTo(x - 16, h);
      ctx.lineTo(x - 38, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    const count = Math.floor(600 + weathering * 1400);
    for (let i = 0; i < count; i++) {
      const px = (i * 89) % w;
      const py = (i * 193) % h;
      ctx.fillStyle = i % 2 === 0 ? `rgba(18,20,24,${0.08 + weathering * 0.14})` : 'rgba(255,255,255,0.06)';
      ctx.fillRect(px, py, 2, 2);
    }
  });
}

function buildContactShadow(radius = 0.56) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.38)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 1 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 1.45), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  return { mesh, mat, tex };
}

/**
 * Articulated hierarchical 3D character rig matching src/utils/workshopAssets.ts:
 * pelvis -> spine -> chest -> neck -> head
 * shoulder -> elbow -> wrist/hand
 * hip -> knee -> ankle/foot
 */
function buildArticulatedCharacterRig(cfg: WorkshopAssetsConfig['character']) {
  const root = new THREE.Group();
  root.name = 'workshop_articulated_character';

  const shadow = buildContactShadow(0.54);
  root.add(shadow.mesh);

  const rig = new THREE.Group();
  root.add(rig);

  const shirtMaps = createPreviewFabricMaps(cfg.shirtColor, 0.12);
  const pantsMaps = createPreviewFabricMaps(cfg.pantsColor, 0.22);
  const vestMaps = createPreviewFabricMaps(cfg.vestColor || '#254a73', 0.26);

  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinColor, roughness: 0.56, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor, roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({
    map: shirtMaps.map,
    bumpMap: shirtMaps.bumpMap,
    bumpScale: 0.014,
    roughness: cfg.clothRoughness || 0.74,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    map: vestMaps.map,
    bumpMap: vestMaps.bumpMap,
    bumpScale: 0.022,
    roughness: Math.min(0.95, (cfg.clothRoughness || 0.74) + 0.08),
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: pantsMaps.map,
    bumpMap: pantsMaps.bumpMap,
    bumpScale: 0.02,
    roughness: 0.82,
  });
  const shoeMat = new THREE.MeshStandardMaterial({ color: cfg.shoeColor, roughness: 0.36, metalness: 0.06 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.42, metalness: 0.3 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.22, metalness: 0.88 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.08, metalness: 0.92 });

  const baseHipY = 0.92;
  const pelvis = new THREE.Group();
  pelvis.name = 'bone_pelvis';
  pelvis.position.y = baseHipY;
  rig.add(pelvis);

  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.16, 8, 14), pantsMat);
  hips.rotation.z = Math.PI / 2;
  hips.scale.set(1.0, 1.0, 0.86);
  hips.position.y = 0.03;
  hips.castShadow = true;
  pelvis.add(hips);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.162, 0.046, 18), darkTrimMat);
  belt.scale.set(1.18, 1, 0.78);
  belt.position.y = 0.115;
  pelvis.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.052, 0.024), metalMat);
  buckle.position.set(0, 0.115, 0.128);
  pelvis.add(buckle);

  const spine = new THREE.Group();
  spine.name = 'bone_spine';
  spine.position.y = 0.12;
  pelvis.add(spine);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.145, 0.24, 18), shirtMat);
  waist.scale.set(1.18, 1, 0.76);
  waist.position.y = 0.12;
  waist.castShadow = true;
  spine.add(waist);

  const chestPivot = new THREE.Group();
  chestPivot.name = 'bone_chest';
  chestPivot.position.y = 0.24;
  spine.add(chestPivot);

  const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.165, 0.28, 18), shirtMat);
  chestMesh.scale.set(1.18, 1, 0.74);
  chestMesh.position.y = 0.14;
  chestMesh.castShadow = true;
  chestPivot.add(chestMesh);

  const collarRing = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.28, 8, 14), shirtMat);
  collarRing.rotation.z = Math.PI / 2;
  collarRing.scale.set(0.95, 1, 0.88);
  collarRing.position.y = 0.28;
  collarRing.castShadow = true;
  chestPivot.add(collarRing);

  if (cfg.accessoryVest) {
    const vestLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.198, 0.165, 0.44, 18, 1, false, Math.PI * 0.24, Math.PI * 1.52),
      vestMat
    );
    vestLower.scale.set(1.18, 1, 0.77);
    vestLower.position.y = 0.06;
    vestLower.castShadow = true;
    chestPivot.add(vestLower);
    for (const side of [-1, 1]) {
      const frontFlap = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.42, 0.042), vestMat);
      frontFlap.position.set(side * 0.118, 0.065, 0.106);
      frontFlap.rotation.y = side * -0.18;
      frontFlap.castShadow = true;
      chestPivot.add(frontFlap);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.075, 0.018), vestMat);
      pocket.position.set(side * 0.122, 0.145, 0.13);
      chestPivot.add(pocket);
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10), metalMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(side * 0.062, 0.09, 0.132);
      chestPivot.add(btn);
    }
    const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.022, 8, 16, Math.PI * 1.35), vestMat);
    collarTrim.rotation.set(Math.PI / 2, 0, Math.PI * 0.82);
    collarTrim.position.set(0, 0.298, -0.008);
    chestPivot.add(collarTrim);
  }

  if (cfg.accessoryBackpack) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.16), darkTrimMat);
    pack.position.set(0, 0.09, -0.2);
    pack.castShadow = true;
    chestPivot.add(pack);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.04), vestMat);
    flap.position.set(0, 0.18, -0.285);
    chestPivot.add(flap);
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.24), darkTrimMat);
      strap.position.set(side * 0.13, 0.16, -0.02);
      chestPivot.add(strap);
    }
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, 0.11, 14), skinMat);
  neck.position.y = 0.35;
  chestPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'bone_head';
  headPivot.position.y = 0.4;
  chestPivot.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.148, 22, 18), skinMat);
  cranium.scale.set(0.92, 1.05, 0.96);
  cranium.position.y = 0.145;
  cranium.castShadow = true;
  headPivot.add(cranium);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), skinMat);
  jaw.scale.set(0.92, 0.82, 0.92);
  jaw.position.set(0, 0.075, 0.042);
  headPivot.add(jaw);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), skinMat);
    ear.scale.set(0.45, 1.0, 0.72);
    ear.position.set(side * 0.136, 0.138, 0.0);
    headPivot.add(ear);
  }

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.048, 8), skinMat);
  nose.rotation.x = Math.PI * 0.46;
  nose.position.set(0, 0.128, 0.146);
  headPivot.add(nose);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.156, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
  hairCap.position.set(0, 0.165, -0.014);
  hairCap.castShadow = true;
  headPivot.add(hairCap);

  if (cfg.accessoryBraids) {
    for (let i = -3; i <= 3; i++) {
      const sideX = i * 0.042;
      const zOff = i === 0 ? -0.132 : -0.088 - (3 - Math.abs(i)) * 0.018;
      const braid = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.21, 4, 6), hairMat);
      braid.position.set(sideX, 0.085, zOff);
      braid.rotation.z = sideX * 0.35;
      braid.castShadow = true;
      headPivot.add(braid);
    }
    for (const side of [-1, 1]) {
      const sideBraid = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.19, 4, 6), hairMat);
      sideBraid.position.set(side * 0.136, 0.09, -0.018);
      sideBraid.rotation.z = -side * 0.1;
      headPivot.add(sideBraid);
    }
  } else {
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), hairMat);
    hairBack.scale.set(0.95, 0.72, 0.65);
    hairBack.position.set(0, 0.135, -0.075);
    headPivot.add(hairBack);
  }

  if (cfg.accessoryCap) {
    const capMat = new THREE.MeshStandardMaterial({ color: cfg.vestColor || '#1e293b', roughness: 0.6 });
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
    crown.position.set(0, 0.175, -0.005);
    headPivot.add(crown);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.14), capMat);
    visor.position.set(0, 0.198, 0.148);
    visor.rotation.x = 0.08;
    headPivot.add(visor);
  }

  if (cfg.accessorySunglasses) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.016, 0.028), darkTrimMat);
    frame.position.set(0, 0.165, 0.138);
    headPivot.add(frame);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.044, 0.018), lensMat);
      lens.position.set(side * 0.052, 0.148, 0.145);
      headPivot.add(lens);
      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.14), darkTrimMat);
      temple.position.set(side * 0.112, 0.16, 0.076);
      headPivot.add(temple);
    }
  } else {
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), scleraMat);
      sclera.position.set(side * 0.05, 0.148, 0.135);
      headPivot.add(sclera);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), eyeMat);
      pupil.position.set(side * 0.05, 0.148, 0.151);
      headPivot.add(pupil);
    }
  }

  const makeArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'bone_shoulder_l' : 'bone_shoulder_r';
    shoulder.position.set(side * 0.242, 0.262, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), shirtMat);
    deltoid.scale.set(1.0, 1.04, 0.96);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.145, 16), shirtMat);
    sleeve.position.y = -0.055;
    sleeve.castShadow = true;
    shoulder.add(sleeve);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.17, 10, 14), cfg.accessoryVest ? skinMat : shirtMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'bone_elbow_l' : 'bone_elbow_r';
    elbow.position.y = -0.26;
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.19, 10, 14), skinMat);
    forearm.position.y = -0.115;
    forearm.castShadow = true;
    elbow.add(forearm);

    if (cfg.accessoryWatch && side === -1) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.032, 14), darkTrimMat);
      strap.position.y = -0.195;
      elbow.add(strap);
      const dial = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.044, 0.016), metalMat);
      dial.position.set(0, -0.195, 0.05);
      elbow.add(dial);
    }

    const wrist = new THREE.Group();
    wrist.name = side < 0 ? 'bone_wrist_l' : 'bone_wrist_r';
    wrist.position.y = -0.245;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), skinMat);
    palm.scale.set(0.75, 1.15, 1.0);
    palm.position.y = -0.015;
    wrist.add(palm);

    elbow.add(wrist);
    shoulder.add(elbow);
    chestPivot.add(shoulder);
    return { shoulder, elbow, wrist };
  };

  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'bone_hip_l' : 'bone_hip_r';
    hip.position.set(side * 0.112, 0.0, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.27, 8, 12), pantsMat);
    thigh.position.y = -0.215;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'bone_knee_l' : 'bone_knee_r';
    knee.position.y = -0.43;

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.061, 0.27, 8, 12), pantsMat);
    shin.position.y = -0.2;
    shin.castShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.name = side < 0 ? 'bone_ankle_l' : 'bone_ankle_r';
    ankle.position.set(0, -0.415, 0.0);

    const upperShoe = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.074, 0.245), shoeMat);
    upperShoe.position.set(0, -0.01, 0.048);
    upperShoe.castShadow = true;
    ankle.add(upperShoe);
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), shoeMat);
    toeCap.scale.set(1, 0.56, 1.05);
    toeCap.position.set(0, -0.016, 0.165);
    ankle.add(toeCap);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.142, 0.036, 0.28), soleMat);
    sole.position.set(0, -0.056, 0.058);
    ankle.add(sole);

    knee.add(ankle);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, ankle };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  root.scale.setScalar(cfg.scale || 1);
  let phase = 0;

  return {
    root,
    dispose() {
      shirtMaps.map.dispose();
      shirtMaps.bumpMap.dispose();
      pantsMaps.map.dispose();
      pantsMaps.bumpMap.dispose();
      vestMaps.map.dispose();
      vestMaps.bumpMap.dispose();
      shadow.tex.dispose();
      shadow.mat.dispose();
    },
    update(dt: number, mode: CharacterAnimationId, speedMult: number) {
      const spd = (speedMult || 1) * (mode === 'run' ? 10.2 : mode === 'walk' ? 5.6 : mode === 'jump' ? 4.2 : 2.1);
      phase += dt * spd;

      if (mode === 'idle') {
        const b = Math.sin(phase);
        pelvis.position.y = baseHipY + b * 0.012;
        pelvis.rotation.set(0, Math.sin(phase * 0.45) * 0.04, Math.sin(phase * 0.4) * 0.018);
        spine.rotation.set(0.02 + b * 0.015, -Math.sin(phase * 0.45) * 0.04, 0);
        chestPivot.rotation.set(b * 0.02, 0, 0);
        headPivot.rotation.set(-0.02, Math.sin(phase * 0.35) * 0.11, 0);
        leftArm.shoulder.rotation.set(0.04 + b * 0.03, 0, -0.1);
        rightArm.shoulder.rotation.set(-0.04 - b * 0.03, 0, 0.1);
        leftArm.elbow.rotation.x = -0.22 - b * 0.04;
        rightArm.elbow.rotation.x = -0.22 - b * 0.04;
        leftLeg.hip.rotation.x = -0.03;
        rightLeg.hip.rotation.x = 0.03;
        leftLeg.knee.rotation.x = 0.04;
        rightLeg.knee.rotation.x = 0.04;
        leftLeg.ankle.rotation.x = -0.01;
        rightLeg.ankle.rotation.x = -0.01;
        shadow.mesh.scale.setScalar(1.0);
        shadow.mat.opacity = 1.0;
      } else if (mode === 'jump') {
        const arc = Math.abs(Math.sin(phase * 0.55));
        pelvis.position.y = baseHipY + arc * 0.78;
        pelvis.rotation.set(0.16, 0, 0);
        spine.rotation.set(0.1, 0, 0);
        chestPivot.rotation.set(0.06, 0, 0);
        headPivot.rotation.set(-0.18, 0, 0);
        leftArm.shoulder.rotation.set(-1.35 * arc - 0.2, 0, -0.28);
        rightArm.shoulder.rotation.set(-1.05 * arc - 0.1, 0, 0.28);
        leftArm.elbow.rotation.x = -0.65;
        rightArm.elbow.rotation.x = -0.6;
        leftLeg.hip.rotation.x = -0.78 * arc - 0.15;
        rightLeg.hip.rotation.x = 0.42 * arc;
        leftLeg.knee.rotation.x = 1.15 * arc + 0.15;
        rightLeg.knee.rotation.x = 0.55 * arc;
        leftLeg.ankle.rotation.x = 0.35;
        rightLeg.ankle.rotation.x = 0.25;
        shadow.mesh.scale.setScalar(Math.max(0.5, 1.0 - arc * 0.42));
        shadow.mat.opacity = Math.max(0.28, 1.0 - arc * 0.62);
      } else {
        const isRun = mode === 'run';
        const amp = isRun ? 0.82 : 0.46;
        const bob = isRun ? 0.082 : 0.036;
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        pelvis.position.y = baseHipY + Math.abs(s) * bob - (isRun ? 0.03 : 0.0);
        pelvis.rotation.set(isRun ? 0.08 : 0.02, -s * (isRun ? 0.12 : 0.06), c * (isRun ? 0.05 : 0.03));
        spine.rotation.set(isRun ? 0.14 : 0.04, s * (isRun ? 0.22 : 0.11), -c * (isRun ? 0.04 : 0.02));
        chestPivot.rotation.set(0.04, s * (isRun ? 0.12 : 0.06), 0);
        headPivot.rotation.set(isRun ? -0.18 : -0.05, -s * (isRun ? 0.18 : 0.08), 0);
        leftLeg.hip.rotation.x = s * amp;
        rightLeg.hip.rotation.x = -s * amp;
        leftLeg.knee.rotation.x = Math.max(0, -s) * (isRun ? 1.18 : 0.56) + (isRun ? 0.12 : 0.04);
        rightLeg.knee.rotation.x = Math.max(0, s) * (isRun ? 1.18 : 0.56) + (isRun ? 0.12 : 0.04);
        leftLeg.ankle.rotation.x = -s * (isRun ? 0.35 : 0.18);
        rightLeg.ankle.rotation.x = s * (isRun ? 0.35 : 0.18);
        leftArm.shoulder.rotation.set(-s * amp * (isRun ? 1.05 : 0.78), 0, isRun ? -0.14 : -0.08);
        rightArm.shoulder.rotation.set(s * amp * (isRun ? 1.05 : 0.78), 0, isRun ? 0.14 : 0.08);
        leftArm.elbow.rotation.x = isRun ? -1.35 + Math.max(0, s) * 0.35 : -0.36;
        rightArm.elbow.rotation.x = isRun ? -1.35 + Math.max(0, -s) * 0.35 : -0.36;
        shadow.mesh.scale.setScalar(1.0 - Math.abs(s) * (isRun ? 0.12 : 0.04));
        shadow.mat.opacity = 1.0;
      }
    },
  };
}

function buildPreviewVehicle(cfg: WorkshopAssetsConfig['vehicle']) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: cfg.bodyColor,
    roughness: cfg.paintRoughness,
    metalness: cfg.paintMetalness,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: cfg.accentColor, roughness: 0.28, metalness: 0.65 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0c192c, roughness: 0.05, metalness: 0.92, clearcoat: 1.0 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.2, metalness: 0.92 });
  const headMat = new THREE.MeshStandardMaterial({
    color: cfg.headlightColor,
    emissive: cfg.headlightsOn ? cfg.headlightColor : 0x000000,
    emissiveIntensity: cfg.headlightsOn ? 2.4 : 0,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: cfg.headlightsOn ? 0xdc2626 : 0x000000,
    emissiveIntensity: cfg.headlightsOn ? 1.8 : 0,
  });

  const dims =
    cfg.bodyStyle === 'suv'
      ? { len: 4.35, wid: 1.96, h: 0.76, cabH: 0.72, cabLen: 2.55, cabZ: -0.25 }
      : cfg.bodyStyle === 'sport'
        ? { len: 4.35, wid: 2.0, h: 0.5, cabH: 0.44, cabLen: 1.72, cabZ: -0.18 }
        : { len: 4.18, wid: 1.86, h: 0.6, cabH: 0.54, cabLen: 2.05, cabZ: -0.12 };

  const baseY = 0.36 * cfg.wheelScale + dims.h * 0.5;
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(dims.wid + 0.05, 0.15, dims.len + 0.08), darkMat);
  skirt.position.y = baseY - dims.h * 0.44;
  skirt.castShadow = true;
  root.add(skirt);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(dims.wid, dims.h, dims.len), bodyMat);
  chassis.position.y = baseY;
  chassis.castShadow = true;
  root.add(chassis);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.94, 0.09, dims.len * 0.36), bodyMat);
  hood.position.set(0, baseY + dims.h * 0.5, dims.len * 0.28);
  hood.rotation.x = 0.06;
  root.add(hood);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.85, dims.cabH, dims.cabLen), glassMat);
  cabin.position.set(0, baseY + dims.h * 0.5 + dims.cabH * 0.44, dims.cabZ);
  cabin.castShadow = true;
  root.add(cabin);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.82, dims.cabH * 0.95, 0.08), glassMat);
  windshield.position.set(0, cabin.position.y, dims.cabZ + dims.cabLen * 0.56);
  windshield.rotation.x = -0.58;
  root.add(windshield);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.82, 0.075, dims.cabLen * 0.9), accentMat);
  roof.position.set(0, cabin.position.y + dims.cabH * 0.5, dims.cabZ);
  root.add(roof);

  if (cfg.bodyStyle === 'sport') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(dims.wid * 0.92, 0.06, 0.32), accentMat);
    wing.position.set(0, baseY + dims.h * 0.88, -dims.len * 0.44);
    root.add(wing);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.14), darkMat);
      strut.position.set(side * (dims.wid * 0.32), baseY + dims.h * 0.68, -dims.len * 0.43);
      root.add(strut);
    }
  } else if (cfg.bodyStyle === 'suv') {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, dims.cabLen * 0.78), darkMat);
      rail.position.set(side * (dims.wid * 0.35), roof.position.y + 0.07, dims.cabZ);
      root.add(rail);
    }
  }

  const wheelRadius = 0.36 * cfg.wheelScale;
  const wheelGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.29, 22);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.58, wheelRadius * 0.58, 0.31, 14);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.22, wheelRadius * 0.22, 0.33, 10);
  hubGeo.rotateZ(Math.PI / 2);

  for (const [wx, wy, wz] of [
    [-dims.wid * 0.49, wheelRadius, dims.len * 0.31],
    [dims.wid * 0.49, wheelRadius, dims.len * 0.31],
    [-dims.wid * 0.49, wheelRadius, -dims.len * 0.31],
    [dims.wid * 0.49, wheelRadius, -dims.len * 0.31],
  ]) {
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    root.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, wy, wz);
    root.add(rim);
    const hub = new THREE.Mesh(hubGeo, darkMat);
    hub.position.set(wx, wy, wz);
    root.add(hub);
  }

  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.08), headMat);
    lamp.position.set(side * (dims.wid * 0.34), baseY + 0.06, dims.len * 0.505);
    root.add(lamp);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.08), tailMat);
    tail.position.set(side * (dims.wid * 0.32), baseY + 0.08, -dims.len * 0.505);
    root.add(tail);
    if (cfg.headlightsOn) {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(0.95, 3.8, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: cfg.headlightColor,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(side * (dims.wid * 0.34), baseY - 0.1, dims.len * 0.5 + 1.9);
      root.add(beam);
    }
  }

  const shadow = buildContactShadow(1.65);
  shadow.mesh.scale.set(1.05, 2.0, 1);
  root.add(shadow.mesh);
  root.scale.setScalar(0.76);
  return {
    root,
    dispose() {
      shadow.tex.dispose();
      shadow.mat.dispose();
    },
  };
}

function buildPreviewObstacle(cfg: WorkshopAssetsConfig['obstacle']) {
  const root = new THREE.Group();
  const primaryMat = new THREE.MeshStandardMaterial({
    color: cfg.primaryColor,
    roughness: 0.55 + cfg.weathering * 0.25,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: cfg.stripeColor,
    emissive: cfg.emissiveOn ? cfg.stripeColor : 0x000000,
    emissiveIntensity: cfg.emissiveOn ? 0.45 : 0,
    roughness: 0.36,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.34, metalness: 0.78 });
  const extraTextures: THREE.Texture[] = [];

  if (cfg.style === 'lamppost') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.5, 14), metalMat);
    base.position.y = 0.25;
    root.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.095, 3.5, 14), primaryMat);
    pole.position.y = 1.95;
    pole.castShadow = true;
    root.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.085, 0.085), metalMat);
    arm.position.set(0.45, 3.6, 0);
    root.add(arm);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.12, 0.24),
      new THREE.MeshStandardMaterial({
        color: cfg.stripeColor,
        emissive: cfg.emissiveOn ? cfg.stripeColor : 0x000000,
        emissiveIntensity: cfg.emissiveOn ? 2.4 : 0,
      })
    );
    head.position.set(0.84, 3.52, 0);
    root.add(head);
    root.scale.setScalar(0.68 * cfg.scale);
  } else if (cfg.style === 'cone') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.1, 0.74), metalMat);
    base.position.y = 0.05;
    root.add(base);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.92, 18), primaryMat);
    body.position.y = 0.55;
    body.castShadow = true;
    root.add(body);
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.16, 18), stripeMat);
    s1.position.y = 0.68;
    root.add(s1);
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.228, 0.12, 18), stripeMat);
    s2.position.y = 0.38;
    root.add(s2);
    root.scale.setScalar(1.15 * cfg.scale);
  } else if (cfg.style === 'bollard') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.12, 16), metalMat);
    base.position.y = 0.06;
    root.add(base);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.15, 18), primaryMat);
    body.position.y = 0.62;
    body.castShadow = true;
    root.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 10), metalMat);
    cap.position.y = 1.19;
    root.add(cap);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.16, 18), stripeMat);
    band.position.y = 0.95;
    root.add(band);
    root.scale.setScalar(1.1 * cfg.scale);
  } else if (cfg.style === 'crate') {
    const tex = createPreviewHazardMap(cfg.primaryColor, cfg.stripeColor, cfg.weathering);
    extraTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.25 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.96, 1.15), mat);
    box.position.y = 0.48;
    box.castShadow = true;
    root.add(box);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 1.22), metalMat);
    rim.position.y = 0.95;
    root.add(rim);
    root.scale.setScalar(cfg.scale);
  } else if (cfg.style === 'tree') {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: cfg.primaryColor, roughness: 0.85 });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: cfg.stripeColor, roughness: 0.8 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.27, 2.0, 10), barkMat);
    trunk.position.y = 1.0;
    trunk.castShadow = true;
    root.add(trunk);
    for (const t of [
      { y: 2.1, r: 1.35, h: 1.5, m: leafMat },
      { y: 3.0, r: 1.05, h: 1.35, m: leafLightMat },
      { y: 3.8, r: 0.72, h: 1.15, m: leafMat },
    ]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 12), t.m);
      cone.position.y = t.y;
      cone.castShadow = true;
      root.add(cone);
    }
    root.scale.setScalar(0.62 * cfg.scale);
  } else {
    const map = createPreviewHazardMap(cfg.primaryColor, cfg.stripeColor, cfg.weathering);
    extraTextures.push(map);
    const jerseyMat = new THREE.MeshStandardMaterial({ map, roughness: 0.74 });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.28, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 })
    );
    base.position.y = 0.14;
    base.castShadow = true;
    root.add(base);
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.68, 0.34), jerseyMat);
    board.position.y = 0.6;
    board.castShadow = true;
    root.add(board);
    for (const bx of [-0.92, 0.92]) {
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: cfg.emissiveOn ? 0xf59e0b : 0x000000,
          emissiveIntensity: cfg.emissiveOn ? 2.2 : 0,
        })
      );
      beacon.position.set(bx, 1.01, 0);
      root.add(beacon);
    }
    root.scale.setScalar(cfg.scale);
  }

  const shadow = buildContactShadow(cfg.style === 'barrier' ? 1.15 : 0.7);
  root.add(shadow.mesh);
  return {
    root,
    dispose() {
      extraTextures.forEach((t) => t.dispose());
      shadow.tex.dispose();
      shadow.mat.dispose();
    },
  };
}

export const StudioWorkshop3D: React.FC<StudioWorkshop3DProps> = ({
  initialConfig,
  projects,
  activeProjectId,
  apiFetch,
  onConfigChange,
  onApplyToGame,
}) => {
  const [config, setConfig] = useState<WorkshopAssetsConfig>(() => normalizeWorkshopAssets(initialConfig));
  const [stageMode, setStageMode] = useState<WorkshopCategory>('character');
  const [activeTab, setActiveTab] = useState<ForgeTab>('ai');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('front');
  const [targetGameId, setTargetGameId] = useState<string>(() => {
    const active3d = projects.find((p) => p.id === activeProjectId && p.runtime === 'game3d' && !p.id.startsWith('tpl_'));
    if (active3d) return active3d.id;
    const first3d = projects.find((p) => p.runtime === 'game3d' && !p.id.startsWith('tpl_'));
    return first3d ? first3d.id : '__new__';
  });

  // Pure AI Forge state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState<string | null>(null);
  const [referenceImageName, setReferenceImageName] = useState<string | null>(null);
  const [undoConfig, setUndoConfig] = useState<WorkshopAssetsConfig | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Voice dictation
  const [voiceCmdListening, setVoiceCmdListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Audio & AI Voice
  const [ambiencePlaying, setAmbiencePlaying] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ambienceStopRef = useRef<(() => void) | null>(null);
  const voiceElRef = useRef<HTMLAudioElement | null>(null);

  const [webglLost, setWebglLost] = useState(false);

  const lastSyncedKeyRef = useRef<string>(workshopContentKey(normalizeWorkshopAssets(initialConfig)));
  const configRef = useRef(config);
  configRef.current = config;
  const stageModeRef = useRef<WorkshopCategory>(stageMode);
  stageModeRef.current = stageMode;

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const orbitRef = useRef({ yaw: 0.24, pitch: 0.08, dist: 4.9 });

  const commitConfig = useCallback(
    (updater: (prev: WorkshopAssetsConfig) => WorkshopAssetsConfig) => {
      const next = normalizeWorkshopAssets(updater(configRef.current));
      // Always keep live articulated 3D rig enabled in the AI Forge
      next.character.renderMode = 'pbr3d';
      configRef.current = next;
      lastSyncedKeyRef.current = workshopContentKey(next);
      setConfig(next);
      onConfigChange(next);
    },
    [onConfigChange]
  );

  useEffect(() => {
    const normalized = normalizeWorkshopAssets(initialConfig);
    normalized.character.renderMode = 'pbr3d';
    const key = workshopContentKey(normalized);
    if (key !== lastSyncedKeyRef.current) {
      lastSyncedKeyRef.current = key;
      setConfig(normalized);
    }
  }, [initialConfig]);

  const gameProjects = useMemo(
    () => projects.filter((p) => !p.id.startsWith('tpl_')),
    [projects]
  );

  useEffect(() => {
    if (targetGameId === '__new__') return;
    if (!gameProjects.some((p) => p.id === targetGameId)) {
      const next3d = gameProjects.find((p) => p.runtime === 'game3d');
      setTargetGameId(next3d ? next3d.id : '__new__');
    }
  }, [gameProjects, targetGameId]);

  // Balanced full-body framing presets for desktop and mobile
  useEffect(() => {
    if (stageMode === 'vehicle') {
      orbitRef.current =
        cameraPreset === 'side'
          ? { yaw: 1.55, pitch: 0.14, dist: 6.4 }
          : cameraPreset === 'back'
            ? { yaw: 3.1, pitch: 0.18, dist: 6.2 }
            : cameraPreset === 'chase'
              ? { yaw: 2.55, pitch: 0.3, dist: 6.8 }
              : { yaw: 0.58, pitch: 0.18, dist: 6.2 };
    } else if (stageMode === 'environment') {
      orbitRef.current =
        cameraPreset === 'side'
          ? { yaw: 1.15, pitch: 0.14, dist: 7.6 }
          : cameraPreset === 'back'
            ? { yaw: 3.05, pitch: 0.14, dist: 7.6 }
            : cameraPreset === 'chase'
              ? { yaw: 0, pitch: 0.22, dist: 7.4 }
              : { yaw: 0.22, pitch: 0.12, dist: 6.6 };
    } else if (stageMode === 'obstacle') {
      orbitRef.current =
        cameraPreset === 'side'
          ? { yaw: 1.5, pitch: 0.16, dist: 4.9 }
          : cameraPreset === 'back'
            ? { yaw: 3.14, pitch: 0.16, dist: 4.9 }
            : cameraPreset === 'chase'
              ? { yaw: 2.6, pitch: 0.28, dist: 5.2 }
              : { yaw: 0.36, pitch: 0.14, dist: 4.9 };
    } else {
      orbitRef.current =
        cameraPreset === 'side'
          ? { yaw: 1.52, pitch: 0.08, dist: 4.9 }
          : cameraPreset === 'back'
            ? { yaw: 3.14, pitch: 0.08, dist: 4.9 }
            : cameraPreset === 'chase'
              ? { yaw: 2.7, pitch: 0.22, dist: 5.3 }
              : { yaw: 0.24, pitch: 0.08, dist: 4.9 };
    }
  }, [cameraPreset, stageMode]);

  const sceneHandlesRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    stageGroup: THREE.Group;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    backdropMesh: THREE.Mesh;
    charHandle?: { update: (dt: number, m: CharacterAnimationId, s: number) => void; dispose: () => void };
    assetDispose?: () => void;
    activeSkyUrl?: string;
    rebuildAsset: () => void;
    syncEnv: () => void;
  } | null>(null);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.1,
      140
    );

    const hemiLight = new THREE.HemisphereLight(0xfff1dc, 0x263238, 1.08);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffcf96, 3.0);
    keyLight.position.set(7, 11, 8);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffb067, 1.65);
    rimLight.position.set(-7, 5, -9);
    scene.add(rimLight);

    // PBR asphalt stage disk
    const roadTex = makePreviewCanvasTex(
      512,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#141820';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 14000; i++) {
          const px = (i * 197 + (i % 13) * 41) % w;
          const py = (i * 353 + (i % 17) * 23) % h;
          const b = i % 3 === 0 ? 38 : i % 3 === 1 ? 26 : 16;
          ctx.fillStyle = `rgb(${b},${b + 1},${b + 4})`;
          ctx.fillRect(px, py, 1.5, 1.5);
        }
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(w * 0.24, 0, w * 0.14, h);
        ctx.fillRect(w * 0.62, 0, w * 0.14, h);
      },
      2,
      2
    );

    const groundDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.2, 0.24, 48),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9, metalness: 0.04 })
    );
    groundDisc.position.y = -0.12;
    groundDisc.receiveShadow = true;
    scene.add(groundDisc);

    const centerLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.12, 15.5),
      new THREE.MeshBasicMaterial({ color: 0xd9a13b, transparent: true, opacity: 0.34 })
    );
    centerLine.rotation.x = -Math.PI / 2;
    centerLine.position.y = 0.008;
    scene.add(centerLine);

    const backdropMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 22),
      new THREE.MeshBasicMaterial({ color: 0x1a2232, side: THREE.DoubleSide })
    );
    backdropMesh.position.set(0, 2.0, -18);
    scene.add(backdropMesh);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const handles = {
      scene,
      renderer,
      camera,
      stageGroup,
      keyLight,
      hemiLight,
      rimLight,
      backdropMesh,
      charHandle: undefined as { update: (dt: number, m: CharacterAnimationId, s: number) => void; dispose: () => void } | undefined,
      assetDispose: undefined as (() => void) | undefined,
      activeSkyUrl: undefined as string | undefined,
      syncEnv() {
        const cfg = configRef.current.environment;
        const preset = SKY_PRESETS[cfg.skyPreset];
        scene.background = new THREE.Color(cfg.fogColor || preset.skyHorizon);
        scene.fog = new THREE.FogExp2(cfg.fogColor || preset.fogColor, cfg.fogDensity * 1.15);
        keyLight.color.set(cfg.keyLightColor);
        keyLight.intensity = cfg.keyLightIntensity * 0.74;
        hemiLight.intensity = cfg.hemiIntensity * 0.52;
        rimLight.intensity = cfg.rimLightIntensity * 0.72;
        (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.5;

        const targetSkyUrl = cfg.skyImageUrl ? resolveWorkshopAssetUrl(cfg.skyImageUrl) : undefined;
        if (targetSkyUrl && targetSkyUrl !== handles.activeSkyUrl) {
          handles.activeSkyUrl = targetSkyUrl;
          const loader = new THREE.TextureLoader();
          loader.setCrossOrigin('anonymous');
          loader.load(targetSkyUrl, (tex) => {
            if (handles.activeSkyUrl !== targetSkyUrl) {
              tex.dispose();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            const mat = backdropMesh.material as THREE.MeshBasicMaterial;
            mat.map?.dispose();
            mat.map = tex;
            mat.color.set(0xffffff);
            mat.needsUpdate = true;
          });
        }
      },
      rebuildAsset() {
        handles.charHandle?.dispose();
        handles.charHandle = undefined;
        handles.assetDispose?.();
        handles.assetDispose = undefined;
        while (stageGroup.children.length > 0) {
          stageGroup.remove(stageGroup.children[0]);
        }
        const cfg = configRef.current;
        const mode = stageModeRef.current;
        if (mode === 'vehicle') {
          const built = buildPreviewVehicle(cfg.vehicle);
          stageGroup.add(built.root);
          handles.assetDispose = built.dispose;
        } else if (mode === 'obstacle') {
          const built = buildPreviewObstacle(cfg.obstacle);
          stageGroup.add(built.root);
          handles.assetDispose = built.dispose;
        } else if (mode === 'environment') {
          const ch = buildArticulatedCharacterRig(cfg.character);
          ch.root.position.set(-1.35, 0, 0.8);
          stageGroup.add(ch.root);
          handles.charHandle = ch;
          const vh = buildPreviewVehicle(cfg.vehicle);
          vh.root.position.set(1.55, 0, -0.75);
          vh.root.rotation.y = -0.45;
          stageGroup.add(vh.root);
          const ob = buildPreviewObstacle(cfg.obstacle);
          ob.root.position.set(-0.2, 0, -2.5);
          stageGroup.add(ob.root);
          handles.assetDispose = () => {
            vh.dispose();
            ob.dispose();
          };
        } else {
          const ch = buildArticulatedCharacterRig(cfg.character);
          stageGroup.add(ch.root);
          handles.charHandle = ch;
        }
        handles.syncEnv();
      },
    };
    sceneHandlesRef.current = handles;
    handles.rebuildAsset();

    // Pointer orbit & wheel zoom
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      orbitRef.current.yaw -= dx * 0.0085;
      orbitRef.current.pitch = Math.max(-0.08, Math.min(0.85, orbitRef.current.pitch + dy * 0.0065));
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitRef.current.dist = Math.max(2.6, Math.min(11.5, orbitRef.current.dist + e.deltaY * 0.004));
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let lastTime = performance.now();

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (handles.charHandle) {
        handles.charHandle.update(
          dt,
          configRef.current.character.animation,
          configRef.current.character.speedMultiplier
        );
      }

      const { yaw, pitch, dist } = orbitRef.current;
      const mode = stageModeRef.current;
      const safeAspect = Math.max(0.45, camera.aspect);
      // Responsive distance scaling guarantees full head-to-boots framing on narrow phones and wide desktops
      const aspectBoost =
        mode === 'vehicle'
          ? Math.max(1, 1.32 / safeAspect)
          : mode === 'environment'
            ? Math.max(1, 1.38 / safeAspect)
            : Math.max(1, 0.96 / safeAspect);
      const effDist = dist * aspectBoost;
      const lookY = mode === 'vehicle' ? 0.78 : mode === 'obstacle' ? 0.85 : mode === 'environment' ? 0.95 : 0.92;

      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * effDist,
        lookY + Math.sin(pitch) * effDist,
        Math.cos(yaw) * Math.cos(pitch) * effDist
      );
      camera.lookAt(0, lookY, 0);

      backdropMesh.position.set(-Math.sin(yaw) * 18, 2.0, -Math.cos(yaw) * 18);
      backdropMesh.lookAt(camera.position.x, 2.0, camera.position.z);

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        timerId = setTimeout(() => {
          rafId = requestAnimationFrame(tick);
        }, 42);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      handles.charHandle?.dispose();
      handles.assetDispose?.();
      roadTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      sceneHandlesRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneHandlesRef.current?.rebuildAsset();
  }, [config, stageMode]);

  const runGeminiWorkshop = useCallback(
    async (action: 'analyze_photo' | 'suggest_pack' | 'refine', imageOverride?: string, promptOverride?: string) => {
      setAiLoading(true);
      setAiError(null);
      setAiStatus(
        action === 'analyze_photo'
          ? 'A analisar a imagem e a converter em personagem 3D com ossos...'
          : action === 'refine'
            ? 'A aplicar apenas o detalhe pedido...'
            : 'A criar personagem e cena 3D com IA...'
      );
      try {
        const selectedTarget = gameProjects.find((p) => p.id === targetGameId);
        const currentCfg = configRef.current;
        const activeImg = imageOverride ?? referenceImageDataUrl;
        const finalPrompt = (promptOverride ?? aiPrompt).trim();
        const bodyPayload: Record<string, unknown> = {
          action,
          prompt: finalPrompt,
          currentConfig: currentCfg,
          targetGameTitle: selectedTarget?.title,
        };
        if (action === 'analyze_photo' && activeImg) {
          bodyPayload.imageDataUrl = activeImg;
        }
        const res = await apiFetch('/api/studio/workshop/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Não foi possível consultar a IA agora.');
        }
        const merged = normalizeWorkshopAssets(data.mergedConfig);
        merged.character.renderMode = 'pbr3d';
        merged.character.photoUrl = undefined;
        setUndoConfig(currentCfg);
        commitConfig(() => merged);
        setAiStatus(String(data.explanation || data.suggestedTitle || 'Pronto!'));
      } catch (err: any) {
        setAiError(err?.message || 'Erro ao comunicar com a IA.');
        setAiStatus(null);
      } finally {
        setAiLoading(false);
      }
    },
    [aiPrompt, apiFetch, commitConfig, gameProjects, referenceImageDataUrl, targetGameId]
  );

  // Uploading a photo automatically triggers Gemini Vision to convert it into our articulated 3D bone rig
  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 4_000_000) {
      setAiError('Imagem demasiado grande (máximo 4 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 32) || 'Referência';
      setReferenceImageDataUrl(dataUrl);
      setReferenceImageName(name);
      setStageMode('character');
      setActiveTab('ai');
      void runGeminiWorkshop('analyze_photo', dataUrl, aiPrompt);
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceCommand = useCallback(() => {
    if (voiceCmdListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceCmdListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setAiError('O teu navegador não suporta ditado direto. Escreve o pedido no campo acima.');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'pt-PT';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let latestText = '';
      recognitionRef.current = rec;
      setVoiceCmdListening(true);
      setAiError(null);
      setAiStatus('A ouvir o teu comando de voz...');
      rec.onresult = (event: any) => {
        const result = event.results?.[event.results.length - 1];
        if (!result?.[0]?.transcript) return;
        latestText = String(result[0].transcript).trim();
        setAiPrompt(latestText);
      };
      rec.onerror = () => {
        setVoiceCmdListening(false);
        setAiStatus(null);
      };
      rec.onend = () => {
        setVoiceCmdListening(false);
        if (latestText.length > 2) {
          void runGeminiWorkshop('refine', undefined, latestText);
        } else {
          setAiStatus(null);
        }
      };
      rec.start();
    } catch {
      setVoiceCmdListening(false);
      setAiStatus(null);
    }
  }, [runGeminiWorkshop, voiceCmdListening]);

  // Audio helpers
  const stopAmbiencePreview = useCallback(() => {
    try {
      ambienceStopRef.current?.();
    } catch {
      // ignore
    }
    ambienceStopRef.current = null;
    setAmbiencePlaying(false);
  }, []);

  const startAmbiencePreview = useCallback(
    (preset: AudioAmbiencePreset, volume: number) => {
      stopAmbiencePreview();
      if (preset === 'silent') return;
      try {
        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx: AudioContext = audioCtxRef.current || new AudioCtx();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') void ctx.resume();
        const master = ctx.createGain();
        master.gain.value = Math.max(0.05, Math.min(1, volume)) * 0.4;
        master.connect(ctx.destination);
        const cleanups: Array<() => void> = [];

        if (preset === 'action_pulse') {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.value = 55;
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 180;
          gain.gain.value = 0.28;
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(master);
          osc.start();
          const iv = setInterval(() => {
            const now = ctx.currentTime;
            gain.gain.cancelScheduledValues(now);
            gain.gain.setValueAtTime(0.36, now);
            gain.gain.exponentialRampToValueAtTime(0.14, now + 0.35);
          }, 520);
          cleanups.push(() => {
            clearInterval(iv);
            osc.stop();
          });
        } else {
          const bufferSize = ctx.sampleRate * 2;
          const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
          const out = noiseBuf.getChannelData(0);
          let last = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            last = (last + 0.02 * white) / 1.02;
            out[i] = last * 2.8;
          }
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = preset === 'city_night' ? 'lowpass' : 'bandpass';
          filter.frequency.value = preset === 'ocean_wave' ? 320 : preset === 'city_night' ? 220 : 540;
          filter.Q.value = preset === 'ocean_wave' ? 0.65 : 0.9;
          const lfo = ctx.createOscillator();
          const lfoGain = ctx.createGain();
          lfo.frequency.value = preset === 'ocean_wave' ? 0.18 : 0.1;
          lfoGain.gain.value = preset === 'ocean_wave' ? 180 : 120;
          lfo.connect(lfoGain);
          lfoGain.connect(filter.frequency);
          src.connect(filter);
          filter.connect(master);
          src.start();
          lfo.start();
          cleanups.push(() => {
            src.stop();
            lfo.stop();
          });
        }

        ambienceStopRef.current = () => {
          cleanups.forEach((fn) => fn());
          master.disconnect();
        };
        setAmbiencePlaying(true);
      } catch {
        setAmbiencePlaying(false);
      }
    },
    [stopAmbiencePreview]
  );

  useEffect(() => {
    return () => {
      stopAmbiencePreview();
      try {
        voiceElRef.current?.pause();
      } catch {
        // ignore
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, [stopAmbiencePreview]);

  const playVoiceDataUrl = useCallback((dataUrl?: string) => {
    const target = dataUrl || configRef.current.audio.voiceAudioDataUrl;
    if (!target) {
      setActiveTab('audio');
      setVoiceError('Gera primeiro uma fala com IA no separador Áudio.');
      return;
    }
    try {
      if (voiceElRef.current) {
        voiceElRef.current.pause();
        voiceElRef.current = null;
      }
      const el = new Audio(target);
      el.volume = Math.max(0.1, Math.min(1, configRef.current.audio.volume));
      voiceElRef.current = el;
      setVoicePlaying(true);
      setVoiceError(null);
      el.onended = () => setVoicePlaying(false);
      el.onerror = () => {
        setVoicePlaying(false);
        setVoiceError('Não foi possível reproduzir este áudio.');
      };
      void el.play().catch(() => {
        setVoicePlaying(false);
        setVoiceError('Clica novamente para permitir a reprodução de áudio.');
      });
    } catch {
      setVoicePlaying(false);
    }
  }, []);

  const handleGenerateVoiceLine = async () => {
    const text = config.audio.voiceLineText.trim();
    if (!text) {
      setVoiceError('Escreve uma frase curta para a personagem falar.');
      return;
    }
    setVoiceLoading(true);
    setVoiceError(null);
    try {
      const res = await apiFetch('/api/studio/workshop/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voice: config.audio.voiceName,
          style: config.audio.voiceStyle,
          language: 'pt-PT',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.audioDataUrl) {
        throw new Error(data?.error || 'Não foi possível gerar a voz agora.');
      }
      commitConfig((prev) => ({
        ...prev,
        audio: {
          ...prev.audio,
          voiceAudioDataUrl: String(data.audioDataUrl),
          voiceName: (data.voice || prev.audio.voiceName) as WorkshopVoiceId,
          voiceLineText: String(data.text || prev.audio.voiceLineText),
        },
      }));
      playVoiceDataUrl(String(data.audioDataUrl));
    } catch (err: any) {
      setVoiceError(err?.message || 'Erro ao gerar voz com IA.');
    } finally {
      setVoiceLoading(false);
    }
  };

  const handleUndoLastAi = () => {
    if (!undoConfig) return;
    commitConfig(() => undoConfig);
    setUndoConfig(null);
    setAiStatus('Alteração desfeita.');
  };

  const handleApplyClick = () => {
    onApplyToGame(config, targetGameId, {
      customPrompt: aiPrompt.trim() || undefined,
      referenceImageDataUrl: referenceImageDataUrl || undefined,
      referenceImageName: referenceImageName || undefined,
    });
  };

  const renderColorRow = (label: string, value: string, onChange: (hex: string) => void) => (
    <label className="flex items-center justify-between gap-2 text-[12px] text-slate-300">
      <span>{label}</span>
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-[10px] text-slate-500">{value}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-6 w-8 rounded cursor-pointer border border-white/15 bg-transparent"
        />
      </span>
    </label>
  );

  const renderSlider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (n: number) => void,
    suffix = ''
  ) => (
    <label className="block space-y-1 text-[12px] text-slate-300">
      <div className="flex items-center justify-between">
        <span>{label}</span>
        <span className="font-mono text-[10px] text-slate-400">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-amber-400"
      />
    </label>
  );

  const renderToggle = (label: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-center justify-between text-[12px] text-slate-300 cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-amber-400 rounded"
      />
    </label>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#070a10] text-slate-200 overflow-hidden">
      {/* Compact Forge Top Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-white/10 bg-[#0c111b] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <select
            aria-label="Jogo alvo para programar com IA"
            value={targetGameId}
            onChange={(e) => setTargetGameId(e.target.value)}
            className="min-w-0 flex-1 sm:max-w-[230px] bg-white/[0.06] border border-white/15 rounded-lg px-2 py-1.5 text-[12px] text-white outline-none focus:border-amber-400"
          >
            <option value="__new__" className="bg-[#0d121d]">
              + Criar novo jogo 3D com IA
            </option>
            {gameProjects.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#0d121d]">
                {p.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleVoiceCommand}
            aria-label="Ditar alterações por voz"
            title="Ditar por voz"
            className={`p-1.5 rounded-lg border text-[12px] flex items-center gap-1 transition-colors cursor-pointer ${
              voiceCmdListening
                ? 'bg-red-500/20 border-red-400/50 text-red-200'
                : 'bg-white/[0.05] border-white/15 text-slate-300 hover:text-white'
            }`}
          >
            {voiceCmdListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleApplyClick}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[12px] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Programar no Jogo (IA)</span>
          </button>
        </div>
      </div>

      {/* Main Split: Articulated 3D Stage + Focused 3-Tab AI Forge Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Live Articulated 3D Viewport */}
        <div className="relative h-[44vh] min-h-[290px] sm:h-[48vh] lg:h-auto lg:flex-1 bg-[#0b1019] overflow-hidden shrink-0 lg:shrink">
          <div ref={canvasHostRef} className="w-full h-full touch-none" />

          {webglLost && (
            <div className="absolute inset-0 bg-[#0b1019]/95 flex items-center justify-center p-4 text-center">
              <div className="space-y-2 max-w-xs">
                <ShieldAlert className="w-7 h-7 text-amber-400 mx-auto" />
                <p className="text-[13px] text-white font-medium">Contexto WebGL interrompido</p>
                <p className="text-[11px] text-slate-400">Recarrega a vista ou fecha outros separadores pesados.</p>
              </div>
            </div>
          )}

          {/* Stage Mode Switcher (top-left, compact, no backdrop-filter over WebGL) */}
          <div className="absolute top-2 left-2 flex items-center gap-1 p-1 rounded-lg bg-[#090d16]/90 border border-white/10">
            {(
              [
                { id: 'character', label: 'Personagem', icon: User },
                { id: 'vehicle', label: 'Veículo', icon: Car },
                { id: 'obstacle', label: 'Objeto', icon: ShieldAlert },
                { id: 'environment', label: 'Cenário', icon: Mountain },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setStageMode(id)}
                className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 transition-colors cursor-pointer ${
                  stageMode === id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {/* Camera Angles (top-right, desktop) */}
          <div className="hidden sm:flex absolute top-2 right-2 items-center gap-1 p-1 rounded-lg bg-[#090d16]/90 border border-white/10">
            {(
              [
                { id: 'front', label: 'Frente' },
                { id: 'side', label: 'Lado' },
                { id: 'back', label: 'Costas' },
                { id: 'chase', label: '3ª Pessoa' },
              ] as const
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setCameraPreset(id)}
                className={`px-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                  cameraPreset === id
                    ? 'bg-white/15 text-white font-medium'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Bottom Animation & Voice Preview Bar (compact, solid translucent bg) */}
          {(stageMode === 'character' || stageMode === 'environment') && (
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1 p-1 rounded-xl bg-[#090d16]/92 border border-white/15">
              {(
                [
                  { id: 'idle', label: 'Parado' },
                  { id: 'walk', label: 'Andar' },
                  { id: 'run', label: 'Correr' },
                  { id: 'jump', label: 'Saltar' },
                ] as const
              ).map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() =>
                    commitConfig((prev) => ({
                      ...prev,
                      character: { ...prev.character, animation: id },
                    }))
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    config.character.animation === id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
              <span className="w-px h-4 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={() => playVoiceDataUrl()}
                className="px-2 py-1 rounded-lg text-[11px] text-slate-200 hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{voicePlaying ? 'A falar' : 'Fala'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Focused 3-Tab AI Forge Panel */}
        <div className="flex-1 lg:flex-none lg:w-[360px] flex flex-col min-h-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0b101a]">
          <div className="shrink-0 grid grid-cols-3 border-b border-white/10 bg-[#0d1320]">
            {(
              [
                { id: 'ai', label: 'Criar IA', icon: Sparkles },
                { id: 'tune', label: 'Ajustes', icon: Sliders },
                { id: 'audio', label: 'Áudio', icon: Volume2 },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`py-2.5 text-[12px] font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  activeTab === id
                    ? 'border-amber-400 text-amber-300 bg-white/[0.03]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {activeTab === 'ai' && (
              <>
                <div className="space-y-1">
                  <h3 className="text-[13px] font-semibold text-white">Forja 3D com IA</h3>
                  <p className="text-[11.5px] text-slate-400 leading-snug">
                    Envia uma foto ou descreve a cena — a IA gera o modelo 3D articulado e programa código real ao clicar em{' '}
                    <span className="text-amber-300 font-medium">Programar no Jogo (IA)</span>.
                  </p>
                </div>

                {/* Reference Photo -> Auto Gemini Vision to Articulated 3D Rig */}
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-white flex items-center gap-1.5">
                      <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                      Foto / Referência
                    </span>
                    {referenceImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setReferenceImageDataUrl(null);
                          setReferenceImageName(null);
                        }}
                        className="text-[11px] text-slate-400 hover:text-white flex items-center gap-0.5 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> Remover
                      </button>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadFile}
                    className="hidden"
                  />

                  {referenceImageDataUrl ? (
                    <div className="flex items-center gap-2.5">
                      <img
                        src={referenceImageDataUrl}
                        alt={referenceImageName || 'Referência'}
                        className="w-16 h-16 rounded-lg object-cover border border-white/15 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-[11.5px] text-slate-200 truncate">{referenceImageName}</p>
                        <button
                          type="button"
                          disabled={aiLoading}
                          onClick={() => void runGeminiWorkshop('analyze_photo', referenceImageDataUrl, aiPrompt)}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white font-medium flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3 text-amber-400" />
                          Reanalisar imagem
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-3 rounded-lg border border-dashed border-white/20 hover:border-amber-400/60 bg-white/[0.02] hover:bg-amber-500/[0.05] text-[12px] text-slate-300 hover:text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-amber-400" />
                      <span>Enviar foto para converter em 3D com ossos</span>
                    </button>
                  )}
                </div>

                {/* Prompt Box */}
                <div className="space-y-2">
                  <label className="block text-[12px] font-medium text-white">
                    O que queres criar ou alterar?
                  </label>
                  <textarea
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    rows={3}
                    placeholder="Ex.: Soldado urbano com colete azul, ténis brancos, tranças, mochila tática, estrada de montanha ao pôr do sol e SUV preto metálico..."
                    className="w-full rounded-xl bg-white/[0.04] border border-white/15 px-3 py-2 text-[12px] text-white placeholder:text-slate-500 outline-none focus:border-amber-400 resize-none"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void runGeminiWorkshop('suggest_pack')}
                      className="py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[12px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>Criar com IA</span>
                    </button>

                    <button
                      type="button"
                      disabled={aiLoading || !aiPrompt.trim()}
                      onClick={() => void runGeminiWorkshop('refine')}
                      className="py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium text-[12px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Ajustar detalhe</span>
                    </button>
                  </div>
                </div>

                {/* Status / Error / Undo */}
                {aiError && (
                  <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-400/30 text-[11.5px] text-red-200">
                    {aiError}
                  </div>
                )}

                {aiStatus && !aiError && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-[11.5px] text-emerald-100 flex items-start gap-2">
                    {aiLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 mt-0.5 text-emerald-300" />
                    ) : (
                      <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-300" />
                    )}
                    <span className="leading-relaxed">{aiStatus}</span>
                  </div>
                )}

                {undoConfig && (
                  <button
                    type="button"
                    onClick={handleUndoLastAi}
                    className="w-full py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 border border-white/10 text-[11.5px] text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Desfazer última alteração IA
                  </button>
                )}

                {/* Active rig summary */}
                <div className="pt-2 border-t border-white/10 space-y-1 text-[11px] text-slate-400">
                  <div className="flex justify-between">
                    <span>Personagem ativa:</span>
                    <span className="text-slate-200 font-medium truncate max-w-[180px]">{config.character.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Esqueleto 3D:</span>
                    <span className="text-emerald-300 font-medium">Articulado (16 ossos)</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Veículo / Objeto:</span>
                    <span className="text-slate-200 truncate max-w-[180px]">
                      {config.vehicle.bodyStyle.toUpperCase()} · {config.obstacle.style}
                    </span>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'tune' && (
              <div className="space-y-3.5">
                {stageMode === 'vehicle' ? (
                  <>
                    <h4 className="text-[12.5px] font-semibold text-white">Veículo 3D</h4>
                    <select
                      value={config.vehicle.bodyStyle}
                      onChange={(e) =>
                        commitConfig((prev) => ({
                          ...prev,
                          vehicle: { ...prev.vehicle, bodyStyle: e.target.value as VehicleBodyStyle },
                        }))
                      }
                      className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                    >
                      <option value="sport" className="bg-[#0d121d]">Coupé Sport</option>
                      <option value="suv" className="bg-[#0d121d]">SUV Tático</option>
                      <option value="sedan" className="bg-[#0d121d]">Sedan Urbano</option>
                    </select>
                    {renderColorRow('Carroceria', config.vehicle.bodyColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, vehicle: { ...prev.vehicle, bodyColor: hex } }))
                    )}
                    {renderColorRow('Detalhe / Teto', config.vehicle.accentColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, vehicle: { ...prev.vehicle, accentColor: hex } }))
                    )}
                    {renderColorRow('Faróis', config.vehicle.headlightColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, vehicle: { ...prev.vehicle, headlightColor: hex } }))
                    )}
                    {renderSlider('Tamanho das rodas', config.vehicle.wheelScale, 0.75, 1.35, 0.02, (v) =>
                      commitConfig((prev) => ({ ...prev, vehicle: { ...prev.vehicle, wheelScale: v } }))
                    )}
                    {renderSlider('Metalicidade', config.vehicle.paintMetalness, 0, 1, 0.05, (v) =>
                      commitConfig((prev) => ({ ...prev, vehicle: { ...prev.vehicle, paintMetalness: v } }))
                    )}
                    {renderToggle('Faróis ligados', config.vehicle.headlightsOn, (v) =>
                      commitConfig((prev) => ({ ...prev, vehicle: { ...prev.vehicle, headlightsOn: v } }))
                    )}
                  </>
                ) : stageMode === 'obstacle' ? (
                  <>
                    <h4 className="text-[12.5px] font-semibold text-white">Objeto / Obstáculo</h4>
                    <select
                      value={config.obstacle.style}
                      onChange={(e) =>
                        commitConfig((prev) => ({
                          ...prev,
                          obstacle: { ...prev.obstacle, style: e.target.value as ObstacleStyle },
                        }))
                      }
                      className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                    >
                      <option value="barrier" className="bg-[#0d121d]">Barreira Jersey</option>
                      <option value="lamppost" className="bg-[#0d121d]">Poste de Luz</option>
                      <option value="cone" className="bg-[#0d121d]">Cone de Estrada</option>
                      <option value="bollard" className="bg-[#0d121d]">Balizador</option>
                      <option value="crate" className="bg-[#0d121d]">Caixa Tática</option>
                      <option value="tree" className="bg-[#0d121d]">Pinheiro</option>
                    </select>
                    {renderColorRow('Cor principal', config.obstacle.primaryColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, obstacle: { ...prev.obstacle, primaryColor: hex } }))
                    )}
                    {renderColorRow('Faixa / Luz', config.obstacle.stripeColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, obstacle: { ...prev.obstacle, stripeColor: hex } }))
                    )}
                    {renderSlider('Escala', config.obstacle.scale, 0.7, 1.5, 0.05, (v) =>
                      commitConfig((prev) => ({ ...prev, obstacle: { ...prev.obstacle, scale: v } }))
                    )}
                    {renderSlider('Desgaste', config.obstacle.weathering, 0, 1, 0.05, (v) =>
                      commitConfig((prev) => ({ ...prev, obstacle: { ...prev.obstacle, weathering: v } }))
                    )}
                    {renderToggle('Luz emissiva', config.obstacle.emissiveOn, (v) =>
                      commitConfig((prev) => ({ ...prev, obstacle: { ...prev.obstacle, emissiveOn: v } }))
                    )}
                  </>
                ) : stageMode === 'environment' ? (
                  <>
                    <h4 className="text-[12.5px] font-semibold text-white">Ambiente & Iluminação</h4>
                    <select
                      value={config.environment.skyPreset}
                      onChange={(e) => {
                        const skyPreset = e.target.value as EnvironmentSkyPreset;
                        const preset = SKY_PRESETS[skyPreset];
                        commitConfig((prev) => ({
                          ...prev,
                          environment: {
                            ...prev.environment,
                            skyPreset,
                            roadStyle: preset.defaultRoadStyle,
                            skyImageUrl: preset.defaultSkyImage,
                            fogColor: preset.fogColor,
                            fogDensity: preset.fogDensity,
                            keyLightColor: preset.keyLightColor,
                            keyLightIntensity: preset.keyLightIntensity,
                            hemiIntensity: preset.hemiIntensity,
                            rimLightIntensity: preset.rimLightIntensity,
                          },
                        }));
                      }}
                      className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                    >
                      <option value="sunset" className="bg-[#0d121d]">Pôr do Sol</option>
                      <option value="day" className="bg-[#0d121d]">Dia Limpo</option>
                      <option value="dusk" className="bg-[#0d121d]">Crepúsculo</option>
                      <option value="night" className="bg-[#0d121d]">Noite Urbana</option>
                    </select>
                    <select
                      value={config.environment.roadStyle}
                      onChange={(e) =>
                        commitConfig((prev) => ({
                          ...prev,
                          environment: { ...prev.environment, roadStyle: e.target.value as EnvironmentRoadStyle },
                        }))
                      }
                      className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                    >
                      <option value="mountain" className="bg-[#0d121d]">Estrada de Montanha</option>
                      <option value="city" className="bg-[#0d121d]">Avenida Urbana</option>
                      <option value="coastal" className="bg-[#0d121d]">Estrada Costeira</option>
                      <option value="highway" className="bg-[#0d121d]">Autoestrada</option>
                    </select>
                    {renderColorRow('Cor da neblina', config.environment.fogColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, environment: { ...prev.environment, fogColor: hex } }))
                    )}
                    {renderSlider('Densidade da neblina', config.environment.fogDensity, 0, 0.03, 0.001, (v) =>
                      commitConfig((prev) => ({ ...prev, environment: { ...prev.environment, fogDensity: v } }))
                    )}
                    {renderSlider('Luz principal', config.environment.keyLightIntensity, 0.5, 4.5, 0.1, (v) =>
                      commitConfig((prev) => ({ ...prev, environment: { ...prev.environment, keyLightIntensity: v } }))
                    )}
                  </>
                ) : (
                  <>
                    <h4 className="text-[12.5px] font-semibold text-white">Personagem Articulada</h4>
                    <input
                      type="text"
                      value={config.character.name}
                      onChange={(e) =>
                        commitConfig((prev) => ({
                          ...prev,
                          character: { ...prev.character, name: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                      placeholder="Nome da personagem"
                    />
                    {renderColorRow('Pele', config.character.skinColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, skinColor: hex } }))
                    )}
                    {renderColorRow('Cabelo', config.character.hairColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, hairColor: hex } }))
                    )}
                    {renderColorRow('Camiseta', config.character.shirtColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, shirtColor: hex } }))
                    )}
                    {renderColorRow('Colete / Jaqueta', config.character.vestColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, vestColor: hex } }))
                    )}
                    {renderColorRow('Calça', config.character.pantsColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, pantsColor: hex } }))
                    )}
                    {renderColorRow('Ténis', config.character.shoeColor, (hex) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, shoeColor: hex } }))
                    )}
                    {renderSlider('Altura / Escala', config.character.scale, 0.75, 1.35, 0.02, (v) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, scale: v } }))
                    )}
                    {renderSlider('Velocidade', config.character.speedMultiplier, 0.6, 1.6, 0.05, (v) =>
                      commitConfig((prev) => ({ ...prev, character: { ...prev.character, speedMultiplier: v } })),
                      'x'
                    )}
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      {renderToggle('Colete tático', config.character.accessoryVest, (v) =>
                        commitConfig((prev) => ({ ...prev, character: { ...prev.character, accessoryVest: v } }))
                      )}
                      {renderToggle('Óculos escuros', config.character.accessorySunglasses, (v) =>
                        commitConfig((prev) => ({ ...prev, character: { ...prev.character, accessorySunglasses: v } }))
                      )}
                      {renderToggle('Tranças', config.character.accessoryBraids, (v) =>
                        commitConfig((prev) => ({ ...prev, character: { ...prev.character, accessoryBraids: v } }))
                      )}
                      {renderToggle('Relógio', config.character.accessoryWatch, (v) =>
                        commitConfig((prev) => ({ ...prev, character: { ...prev.character, accessoryWatch: v } }))
                      )}
                      {renderToggle('Mochila', config.character.accessoryBackpack, (v) =>
                        commitConfig((prev) => ({ ...prev, character: { ...prev.character, accessoryBackpack: v } }))
                      )}
                      {renderToggle('Boné', config.character.accessoryCap, (v) =>
                        commitConfig((prev) => ({ ...prev, character: { ...prev.character, accessoryCap: v } }))
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'audio' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[12.5px] font-semibold text-white">Ambiente Sonoro</h4>
                    <button
                      type="button"
                      onClick={() =>
                        ambiencePlaying
                          ? stopAmbiencePreview()
                          : startAmbiencePreview(config.audio.ambiencePreset, config.audio.volume)
                      }
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white flex items-center gap-1 cursor-pointer"
                    >
                      {ambiencePlaying ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      {ambiencePlaying ? 'Parar' : 'Ouvir'}
                    </button>
                  </div>
                  <select
                    value={config.audio.ambiencePreset}
                    onChange={(e) => {
                      const next = e.target.value as AudioAmbiencePreset;
                      commitConfig((prev) => ({ ...prev, audio: { ...prev.audio, ambiencePreset: next } }));
                      if (ambiencePlaying) startAmbiencePreview(next, config.audio.volume);
                    }}
                    className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                  >
                    {WORKSHOP_AMBIENCE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#0d121d]">
                        {p.label}
                      </option>
                    ))}
                  </select>
                  {renderSlider('Volume', config.audio.volume, 0.1, 1, 0.05, (v) =>
                    commitConfig((prev) => ({ ...prev, audio: { ...prev.audio, volume: v } }))
                  )}
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <h4 className="text-[12.5px] font-semibold text-white">Voz da Personagem (IA)</h4>
                  <select
                    value={config.audio.voiceName}
                    onChange={(e) =>
                      commitConfig((prev) => ({
                        ...prev,
                        audio: { ...prev.audio, voiceName: e.target.value as WorkshopVoiceId },
                      }))
                    }
                    className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                  >
                    {WORKSHOP_VOICE_PRESETS.map((v) => (
                      <option key={v.id} value={v.id} className="bg-[#0d121d]">
                        {v.label} — {v.tone}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={config.audio.voiceLineText}
                    onChange={(e) =>
                      commitConfig((prev) => ({
                        ...prev,
                        audio: { ...prev.audio, voiceLineText: e.target.value },
                      }))
                    }
                    placeholder="Frase que a personagem diz..."
                    className="w-full rounded-lg bg-white/[0.06] border border-white/15 px-2.5 py-1.5 text-[12px] text-white"
                  />
                  <div className="flex flex-wrap gap-1">
                    {WORKSHOP_VOICE_LINE_SUGGESTIONS.slice(0, 3).map((line) => (
                      <button
                        key={line}
                        type="button"
                        onClick={() =>
                          commitConfig((prev) => ({
                            ...prev,
                            audio: { ...prev.audio, voiceLineText: line },
                          }))
                        }
                        className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/10 text-[10.5px] text-slate-300 cursor-pointer"
                      >
                        {line}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={voiceLoading}
                      onClick={() => void handleGenerateVoiceLine()}
                      className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[12px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {voiceLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                      <span>Gerar Voz IA</span>
                    </button>
                    {config.audio.voiceAudioDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          voicePlaying
                            ? (voiceElRef.current?.pause(), setVoicePlaying(false))
                            : playVoiceDataUrl()
                        }
                        className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-white text-[12px] cursor-pointer"
                      >
                        {voicePlaying ? <VolumeX className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                  {voiceError && (
                    <p className="text-[11px] text-red-300">{voiceError}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
