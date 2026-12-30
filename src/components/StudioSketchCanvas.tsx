import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Box,
  Circle,
  Cone as ConeIcon,
  Copy,
  Cylinder,
  Disc,
  Download,
  Eraser,
  Layers,
  LayoutTemplate,
  Magnet,
  Minus,
  MousePointer2,
  PaintBucket,
  Pencil,
  Pill,
  Plus,
  Pyramid as PyramidIcon,
  Redo2,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  Type as TypeIcon,
  Undo2,
  X,
} from 'lucide-react';

export type SketchTool2D =
  | 'move'
  | 'pen'
  | 'line'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'arrow'
  | 'text'
  | 'eraser';

export type Sketch2DElement =
  | {
      id: string;
      type: 'pen';
      points: Array<{ x: number; y: number }>;
      color: string;
      width: number;
    }
  | {
      id: string;
      type: 'line' | 'arrow';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      width: number;
    }
  | {
      id: string;
      type: 'rect' | 'triangle';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      width: number;
      filled?: boolean;
    }
  | {
      id: string;
      type: 'circle';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      color: string;
      width: number;
      filled?: boolean;
    }
  | {
      id: string;
      type: 'text';
      x: number;
      y: number;
      text: string;
      color: string;
      width: number;
    };

export type Sketch3DKind =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'platform'
  | 'torus'
  | 'wedge'
  | 'pyramid'
  | 'capsule';

export type Sketch3DFinish = 'matte' | 'metal' | 'glow';

export interface Sketch3DBlock {
  id: string;
  kind: Sketch3DKind;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  color: string;
  finish?: Sketch3DFinish;
}

export interface ExportedStudioSketch {
  mode: '2d' | '3d';
  imageBase64: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  elementsSummary: string;
  hasContent: boolean;
}

export interface StudioSketchHandle {
  exportSketch: () => Promise<ExportedStudioSketch | null>;
}

interface StudioSketchCanvasProps {
  mode: '2d' | '3d';
  onModeChange: (mode: '2d' | '3d') => void;
  elements2D: Sketch2DElement[];
  onElements2DChange: (next: Sketch2DElement[]) => void;
  blocks3D: Sketch3DBlock[];
  onBlocks3DChange: (next: Sketch3DBlock[]) => void;
  isGenerating?: boolean;
  onConvertSketch?: () => void;
}

const SWATCH_COLORS = [
  { hex: '#F8FAFC', label: 'Branco' },
  { hex: '#38BDF8', label: 'Azul' },
  { hex: '#34D399', label: 'Esmeralda' },
  { hex: '#FBBF24', label: 'Âmbar' },
  { hex: '#F43F5E', label: 'Coral' },
  { hex: '#A78BFA', label: 'Violeta' },
];

const STROKE_WIDTHS = [
  { value: 2.5, label: 'Fino' },
  { value: 5, label: 'Médio' },
  { value: 9, label: 'Grosso' },
];

const KIND_3D_LABELS: Record<Sketch3DKind, string> = {
  box: 'Cubo',
  sphere: 'Esfera',
  cylinder: 'Cilindro',
  cone: 'Cone',
  platform: 'Base',
  torus: 'Anel',
  wedge: 'Rampa',
  pyramid: 'Pirâmide',
  capsule: 'Cápsula',
};

const FINISH_LABELS: Record<Sketch3DFinish, string> = {
  matte: 'Fosco',
  metal: 'Metal',
  glow: 'Brilho',
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function clampNorm(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function snapNorm(v: number, enabled: boolean): number {
  if (!enabled) return clampNorm(v);
  return clampNorm(Math.round(v * 24) / 24);
}

function getElementBounds2D(el: Sketch2DElement): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (el.type === 'pen') {
    const xs = el.points.map((p) => p.x);
    const ys = el.points.map((p) => p.y);
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    return {
      minX: Math.min(el.x1, el.x2),
      minY: Math.min(el.y1, el.y2),
      maxX: Math.max(el.x1, el.x2),
      maxY: Math.max(el.y1, el.y2),
    };
  }
  if (el.type === 'rect' || el.type === 'triangle') {
    return {
      minX: Math.min(el.x, el.x + el.w),
      minY: Math.min(el.y, el.y + el.h),
      maxX: Math.max(el.x, el.x + el.w),
      maxY: Math.max(el.y, el.y + el.h),
    };
  }
  if (el.type === 'circle') {
    return {
      minX: el.cx - Math.abs(el.rx),
      minY: el.cy - Math.abs(el.ry),
      maxX: el.cx + Math.abs(el.rx),
      maxY: el.cy + Math.abs(el.ry),
    };
  }
  if (el.type === 'text') {
    const approxW = Math.min(0.45, Math.max(0.08, el.text.length * 0.015));
    return {
      minX: el.x,
      minY: el.y,
      maxX: el.x + approxW,
      maxY: el.y + 0.055,
    };
  }
  return { minX: 0, minY: 0, maxX: 0.1, maxY: 0.1 };
}

function translateElement2D(el: Sketch2DElement, dx: number, dy: number): Sketch2DElement {
  if (el.type === 'pen') {
    return {
      ...el,
      points: el.points.map((pt) => ({
        x: clampNorm(pt.x + dx),
        y: clampNorm(pt.y + dy),
      })),
    };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    return {
      ...el,
      x1: clampNorm(el.x1 + dx),
      y1: clampNorm(el.y1 + dy),
      x2: clampNorm(el.x2 + dx),
      y2: clampNorm(el.y2 + dy),
    };
  }
  if (el.type === 'rect' || el.type === 'triangle') {
    return {
      ...el,
      x: clampNorm(el.x + dx),
      y: clampNorm(el.y + dy),
    };
  }
  if (el.type === 'circle') {
    return {
      ...el,
      cx: clampNorm(el.cx + dx),
      cy: clampNorm(el.cy + dy),
    };
  }
  if (el.type === 'text') {
    return {
      ...el,
      x: clampNorm(el.x + dx),
      y: clampNorm(el.y + dy),
    };
  }
  return el;
}

function drawElement2D(
  ctx: CanvasRenderingContext2D,
  el: Sketch2DElement,
  width: number,
  height: number,
  scaleFactor = 1
) {
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineWidth = Math.max(1.5, el.width * scaleFactor);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.type === 'pen') {
    if (el.points.length === 1) {
      ctx.beginPath();
      ctx.arc(el.points[0].x * width, el.points[0].y * height, ctx.lineWidth * 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (el.points.length > 1) {
      ctx.beginPath();
      ctx.moveTo(el.points[0].x * width, el.points[0].y * height);
      for (let i = 1; i < el.points.length - 1; i++) {
        const mx = ((el.points[i].x + el.points[i + 1].x) * 0.5) * width;
        const my = ((el.points[i].y + el.points[i + 1].y) * 0.5) * height;
        ctx.quadraticCurveTo(el.points[i].x * width, el.points[i].y * height, mx, my);
      }
      const last = el.points[el.points.length - 1];
      ctx.lineTo(last.x * width, last.y * height);
      ctx.stroke();
    }
  } else if (el.type === 'line' || el.type === 'arrow') {
    const x1 = el.x1 * width;
    const y1 = el.y1 * height;
    const x2 = el.x2 * width;
    const y2 = el.y2 * height;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (el.type === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(12, ctx.lineWidth * 3.2);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
  } else if (el.type === 'rect') {
    ctx.beginPath();
    ctx.rect(el.x * width, el.y * height, el.w * width, el.h * height);
    if (el.filled) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.restore();
    }
    ctx.stroke();
  } else if (el.type === 'triangle') {
    const x1 = (el.x + el.w / 2) * width;
    const y1 = el.y * height;
    const x2 = (el.x + el.w) * width;
    const y2 = (el.y + el.h) * height;
    const x3 = el.x * width;
    const y3 = (el.y + el.h) * height;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    if (el.filled) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.restore();
    }
    ctx.stroke();
  } else if (el.type === 'circle') {
    ctx.beginPath();
    ctx.ellipse(
      el.cx * width,
      el.cy * height,
      Math.max(2, Math.abs(el.rx) * width),
      Math.max(2, Math.abs(el.ry) * height),
      0,
      0,
      Math.PI * 2
    );
    if (el.filled) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fill();
      ctx.restore();
    }
    ctx.stroke();
  } else if (el.type === 'text') {
    const fontSize = Math.round((15 + el.width * 1.4) * scaleFactor);
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(el.text, el.x * width, el.y * height);
  }
  ctx.restore();
}

function drawDraftingBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  showSnapLines = false
) {
  ctx.fillStyle = '#0c111c';
  ctx.fillRect(0, 0, width, height);

  if (showSnapLines) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
    ctx.lineWidth = 1;
    const cols = 24;
    ctx.beginPath();
    for (let c = 1; c < cols; c++) {
      const gx = (c / cols) * width;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
    }
    for (let r = 1; r < cols; r++) {
      const gy = (r / cols) * height;
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
    }
    ctx.stroke();
  } else {
    const step = 28;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    for (let gx = step; gx < width; gx += step) {
      for (let gy = step; gy < height; gy += step) {
        ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
      }
    }
  }
}

function summarize2DElements(elements: Sketch2DElement[]): string {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return elements
    .slice(0, 60)
    .map((el, i) => {
      if (el.type === 'rect') {
        return `${i + 1}. Retângulo${el.filled ? ' [preenchido]' : ''} (${el.color}) pos=(${pct(el.x)}, ${pct(el.y)}) tam=(${pct(Math.abs(el.w))}×${pct(Math.abs(el.h))})`;
      }
      if (el.type === 'triangle') {
        return `${i + 1}. Triângulo${el.filled ? ' [preenchido]' : ''} (${el.color}) pos=(${pct(el.x)}, ${pct(el.y)}) tam=(${pct(Math.abs(el.w))}×${pct(Math.abs(el.h))})`;
      }
      if (el.type === 'circle') {
        return `${i + 1}. Círculo/Elipse${el.filled ? ' [preenchido]' : ''} (${el.color}) centro=(${pct(el.cx)}, ${pct(el.cy)}) raios=(${pct(el.rx)}, ${pct(el.ry)})`;
      }
      if (el.type === 'text') {
        return `${i + 1}. Rótulo "${el.text}" (${el.color}) pos=(${pct(el.x)}, ${pct(el.y)})`;
      }
      if (el.type === 'pen') {
        const xs = el.points.map((p) => p.x);
        const ys = el.points.map((p) => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        return `${i + 1}. Traço livre (${el.color}) caixa=(${pct(minX)}..${pct(maxX)}, ${pct(minY)}..${pct(maxY)})`;
      }
      if (el.type === 'line' || el.type === 'arrow') {
        return `${i + 1}. ${el.type === 'arrow' ? 'Seta' : 'Linha'} (${el.color}) de (${pct(el.x1)}, ${pct(el.y1)}) até (${pct(el.x2)}, ${pct(el.y2)})`;
      }
      return `${i + 1}. Elemento`;
    })
    .join('\n');
}

function pointNearElement(
  px: number,
  py: number,
  el: Sketch2DElement,
  tol = 0.032,
  allowInterior = false
): boolean {
  if (el.type === 'pen') {
    return el.points.some((pt) => Math.hypot(pt.x - px, pt.y - py) <= tol);
  }
  if (el.type === 'rect') {
    const x1 = Math.min(el.x, el.x + el.w);
    const x2 = Math.max(el.x, el.x + el.w);
    const y1 = Math.min(el.y, el.y + el.h);
    const y2 = Math.max(el.y, el.y + el.h);
    if ((allowInterior || el.filled) && px >= x1 - tol && px <= x2 + tol && py >= y1 - tol && py <= y2 + tol) {
      return true;
    }
    const nearLeft = Math.abs(px - x1) <= tol && py >= y1 - tol && py <= y2 + tol;
    const nearRight = Math.abs(px - x2) <= tol && py >= y1 - tol && py <= y2 + tol;
    const nearTop = Math.abs(py - y1) <= tol && px >= x1 - tol && px <= x2 + tol;
    const nearBottom = Math.abs(py - y2) <= tol && px >= x1 - tol && px <= x2 + tol;
    return nearLeft || nearRight || nearTop || nearBottom;
  }
  if (el.type === 'triangle') {
    const x1 = Math.min(el.x, el.x + el.w);
    const x2 = Math.max(el.x, el.x + el.w);
    const y1 = Math.min(el.y, el.y + el.h);
    const y2 = Math.max(el.y, el.y + el.h);
    return px >= x1 - tol && px <= x2 + tol && py >= y1 - tol && py <= y2 + tol;
  }
  if (el.type === 'circle') {
    const rx = Math.max(0.015, Math.abs(el.rx));
    const ry = Math.max(0.015, Math.abs(el.ry));
    const norm = Math.hypot((px - el.cx) / rx, (py - el.cy) / ry);
    if (allowInterior || el.filled) return norm <= 1.15;
    return Math.abs(norm - 1) <= 0.28 || norm <= 0.35;
  }
  if (el.type === 'line' || el.type === 'arrow') {
    const dx = el.x2 - el.x1;
    const dy = el.y2 - el.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - el.x1, py - el.y1) <= tol;
    const t = Math.max(0, Math.min(1, ((px - el.x1) * dx + (py - el.y1) * dy) / lenSq));
    return Math.hypot(px - (el.x1 + t * dx), py - (el.y1 + t * dy)) <= tol;
  }
  if (el.type === 'text') {
    return px >= el.x - tol && px <= el.x + 0.22 && py >= el.y - tol && py <= el.y + 0.07;
  }
  return false;
}

function getBaseHeightForKind(kind: Sketch3DKind): number {
  if (kind === 'torus') return 0.24;
  return 1;
}

function createGeometryForKind(kind: Sketch3DKind): THREE.BufferGeometry {
  switch (kind) {
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 24, 18);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.45, 0.45, 1, 24);
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, 24);
    case 'pyramid': {
      const geo = new THREE.ConeGeometry(0.68, 1, 4);
      geo.rotateY(Math.PI / 4);
      return geo;
    }
    case 'torus': {
      const geo = new THREE.TorusGeometry(0.38, 0.12, 16, 28);
      geo.rotateX(Math.PI / 2);
      return geo;
    }
    case 'capsule':
      return new THREE.CapsuleGeometry(0.28, 0.44, 8, 16);
    case 'wedge': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.5, -0.5);
      shape.lineTo(0.5, -0.5);
      shape.lineTo(-0.5, 0.5);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
      geo.translate(0, 0, -0.5);
      geo.computeVertexNormals();
      return geo;
    }
    case 'platform':
    case 'box':
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function build2DPreset(presetId: 'store' | 'game2d' | 'dashboard'): Sketch2DElement[] {
  if (presetId === 'store') {
    return [
      { id: makeId('r'), type: 'rect', x: 0.06, y: 0.06, w: 0.88, h: 0.11, color: '#38BDF8', width: 3, filled: true },
      { id: makeId('t'), type: 'text', x: 0.1, y: 0.09, text: 'LOJA NOVA', color: '#F8FAFC', width: 5 },
      { id: makeId('r'), type: 'rect', x: 0.06, y: 0.21, w: 0.88, h: 0.27, color: '#A78BFA', width: 3, filled: true },
      { id: makeId('t'), type: 'text', x: 0.12, y: 0.31, text: 'Coleção Destaque', color: '#F8FAFC', width: 6 },
      { id: makeId('r'), type: 'rect', x: 0.06, y: 0.54, w: 0.27, h: 0.38, color: '#34D399', width: 3 },
      { id: makeId('r'), type: 'rect', x: 0.365, y: 0.54, w: 0.27, h: 0.38, color: '#34D399', width: 3 },
      { id: makeId('r'), type: 'rect', x: 0.67, y: 0.54, w: 0.27, h: 0.38, color: '#34D399', width: 3 },
      { id: makeId('t'), type: 'text', x: 0.11, y: 0.72, text: 'Produto 1', color: '#F8FAFC', width: 3 },
      { id: makeId('t'), type: 'text', x: 0.42, y: 0.72, text: 'Produto 2', color: '#F8FAFC', width: 3 },
      { id: makeId('t'), type: 'text', x: 0.73, y: 0.72, text: 'Carrinho', color: '#FBBF24', width: 3 },
    ];
  }
  if (presetId === 'game2d') {
    return [
      { id: makeId('t'), type: 'text', x: 0.06, y: 0.06, text: 'PONTOS: 0   VIDAS: 3', color: '#FBBF24', width: 4 },
      { id: makeId('r'), type: 'rect', x: 0.04, y: 0.82, w: 0.92, h: 0.12, color: '#34D399', width: 4, filled: true },
      { id: makeId('r'), type: 'rect', x: 0.28, y: 0.6, w: 0.22, h: 0.06, color: '#38BDF8', width: 3, filled: true },
      { id: makeId('r'), type: 'rect', x: 0.6, y: 0.44, w: 0.24, h: 0.06, color: '#38BDF8', width: 3, filled: true },
      { id: makeId('c'), type: 'circle', cx: 0.14, cy: 0.75, rx: 0.035, ry: 0.055, color: '#F8FAFC', width: 4, filled: true },
      { id: makeId('t'), type: 'text', x: 0.1, y: 0.64, text: 'Jogador', color: '#F8FAFC', width: 3 },
      { id: makeId('tr'), type: 'triangle', x: 0.46, y: 0.73, w: 0.06, h: 0.09, color: '#F43F5E', width: 3, filled: true },
      { id: makeId('c'), type: 'circle', cx: 0.72, cy: 0.34, rx: 0.025, ry: 0.04, color: '#FBBF24', width: 3, filled: true },
      { id: makeId('a'), type: 'arrow', x1: 0.19, y1: 0.72, x2: 0.28, y2: 0.63, color: '#A78BFA', width: 3 },
    ];
  }
  return [
    { id: makeId('r'), type: 'rect', x: 0.05, y: 0.07, w: 0.2, h: 0.86, color: '#38BDF8', width: 3, filled: true },
    { id: makeId('t'), type: 'text', x: 0.08, y: 0.14, text: 'Menu', color: '#F8FAFC', width: 4 },
    { id: makeId('r'), type: 'rect', x: 0.29, y: 0.07, w: 0.21, h: 0.2, color: '#34D399', width: 3, filled: true },
    { id: makeId('r'), type: 'rect', x: 0.52, y: 0.07, w: 0.21, h: 0.2, color: '#FBBF24', width: 3, filled: true },
    { id: makeId('r'), type: 'rect', x: 0.75, y: 0.07, w: 0.2, h: 0.2, color: '#A78BFA', width: 3, filled: true },
    { id: makeId('r'), type: 'rect', x: 0.29, y: 0.32, w: 0.66, h: 0.61, color: '#F8FAFC', width: 3 },
    { id: makeId('t'), type: 'text', x: 0.33, y: 0.38, text: 'Gráfico Principal', color: '#38BDF8', width: 4 },
  ];
}

function build3DPreset(presetId: 'parkour' | 'castle' | 'arena'): Sketch3DBlock[] {
  if (presetId === 'parkour') {
    return [
      { id: makeId('b'), kind: 'platform', x: 0, y: 0, z: 3, sx: 4, sy: 0.35, sz: 3, rotY: 0, color: '#38BDF8', finish: 'matte' },
      { id: makeId('b'), kind: 'wedge', x: 0, y: 0.35, z: 0.8, sx: 1.8, sy: 0.9, sz: 1.8, rotY: Math.PI / 2, color: '#FBBF24', finish: 'matte' },
      { id: makeId('b'), kind: 'platform', x: 0, y: 1.1, z: -1.5, sx: 2.8, sy: 0.35, sz: 2.8, rotY: 0, color: '#34D399', finish: 'matte' },
      { id: makeId('b'), kind: 'torus', x: 0, y: 2.2, z: -1.5, sx: 1.8, sy: 1.8, sz: 1.8, rotY: 0, color: '#F43F5E', finish: 'glow' },
      { id: makeId('b'), kind: 'capsule', x: 0, y: 0.35, z: 3, sx: 0.8, sy: 1.1, sz: 0.8, rotY: 0, color: '#F8FAFC', finish: 'metal' },
    ];
  }
  if (presetId === 'castle') {
    return [
      { id: makeId('b'), kind: 'platform', x: 0, y: 0, z: 0, sx: 5.5, sy: 0.35, sz: 5.5, rotY: 0, color: '#34D399', finish: 'matte' },
      { id: makeId('b'), kind: 'box', x: 0, y: 0.35, z: 0, sx: 2.2, sy: 2.2, sz: 2.2, rotY: 0, color: '#F8FAFC', finish: 'matte' },
      { id: makeId('b'), kind: 'pyramid', x: 0, y: 2.55, z: 0, sx: 2.4, sy: 1.3, sz: 2.4, rotY: 0, color: '#F43F5E', finish: 'matte' },
      { id: makeId('b'), kind: 'cylinder', x: -2, y: 0.35, z: -2, sx: 1, sy: 2.6, sz: 1, rotY: 0, color: '#F8FAFC', finish: 'matte' },
      { id: makeId('b'), kind: 'cone', x: -2, y: 2.95, z: -2, sx: 1.2, sy: 1.1, sz: 1.2, rotY: 0, color: '#38BDF8', finish: 'matte' },
      { id: makeId('b'), kind: 'cylinder', x: 2, y: 0.35, z: -2, sx: 1, sy: 2.6, sz: 1, rotY: 0, color: '#F8FAFC', finish: 'matte' },
      { id: makeId('b'), kind: 'cone', x: 2, y: 2.95, z: -2, sx: 1.2, sy: 1.1, sz: 1.2, rotY: 0, color: '#38BDF8', finish: 'matte' },
    ];
  }
  return [
    { id: makeId('b'), kind: 'platform', x: 0, y: 0, z: 0, sx: 6, sy: 0.3, sz: 6, rotY: 0, color: '#A78BFA', finish: 'metal' },
    { id: makeId('b'), kind: 'torus', x: 0, y: 0.3, z: 0, sx: 5.2, sy: 1.2, sz: 5.2, rotY: 0, color: '#38BDF8', finish: 'glow' },
    { id: makeId('b'), kind: 'sphere', x: 0, y: 0.9, z: 0, sx: 1.2, sy: 1.2, sz: 1.2, rotY: 0, color: '#FBBF24', finish: 'glow' },
    { id: makeId('b'), kind: 'box', x: -2, y: 0.3, z: 1.5, sx: 0.8, sy: 1.1, sz: 0.8, rotY: 0.4, color: '#F43F5E', finish: 'metal' },
    { id: makeId('b'), kind: 'box', x: 2, y: 0.3, z: -1.5, sx: 0.8, sy: 1.1, sz: 0.8, rotY: 0.4, color: '#34D399', finish: 'metal' },
  ];
}

export const StudioSketchCanvas = forwardRef<StudioSketchHandle, StudioSketchCanvasProps>(
  (
    {
      mode,
      onModeChange,
      elements2D,
      onElements2DChange,
      blocks3D,
      onBlocks3DChange,
      isGenerating = false,
      onConvertSketch,
    },
    ref
  ) => {
    // 2D local interaction state
    const [tool2D, setTool2D] = useState<SketchTool2D>('pen');
    const [activeColor, setActiveColor] = useState<string>('#38BDF8');
    const [strokeWidth, setStrokeWidth] = useState<number>(5);
    const [fillShapes2D, setFillShapes2D] = useState<boolean>(false);
    const [snap2D, setSnap2D] = useState<boolean>(false);
    const [selected2DId, setSelected2DId] = useState<string | null>(null);
    const [undo2D, setUndo2D] = useState<Sketch2DElement[][]>([]);
    const [redo2D, setRedo2D] = useState<Sketch2DElement[][]>([]);
    const [draftElement, setDraftElement] = useState<Sketch2DElement | null>(null);
    const [pendingTextAnchor, setPendingTextAnchor] = useState<{ x: number; y: number } | null>(null);
    const [pendingTextValue, setPendingTextValue] = useState('');
    const [showPresetsMenu, setShowPresetsMenu] = useState(false);

    // 3D local interaction state
    const [selected3DId, setSelected3DId] = useState<string | null>(null);
    const [redo3D, setRedo3D] = useState<Sketch3DBlock[][]>([]);
    const [undo3D, setUndo3D] = useState<Sketch3DBlock[][]>([]);
    const [webglUnavailable, setWebglUnavailable] = useState(false);

    // Canvas / WebGL refs
    const canvas2DRef = useRef<HTMLCanvasElement | null>(null);
    const container2DRef = useRef<HTMLDivElement | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const dragStartNormRef = useRef<{ x: number; y: number } | null>(null);
    const dragLastNormRef = useRef<{ x: number; y: number } | null>(null);
    const dragGestureSnapshotRef = useRef<Sketch2DElement[] | null>(null);
    const dragGestureChangedRef = useRef<boolean>(false);
    const draftElementRef = useRef<Sketch2DElement | null>(null);
    draftElementRef.current = draftElement;

    const threeMountRef = useRef<HTMLDivElement | null>(null);
    const threeApiRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      requestRender: () => void;
      meshMap: Map<string, THREE.Mesh>;
      outlineMesh: THREE.LineSegments | null;
    } | null>(null);

    const blocks3DRef = useRef<Sketch3DBlock[]>(blocks3D);
    blocks3DRef.current = blocks3D;

    const hasContent = mode === '2d' ? elements2D.length > 0 : blocks3D.length > 0;

    // -------------------------------------------------------------------------
    // 2D History Mutation Helper (supports undo for draw, erase, move, clear)
    // -------------------------------------------------------------------------
    const commit2DChange = useCallback(
      (next: Sketch2DElement[]) => {
        setUndo2D((prev) => [...prev.slice(-29), elements2D]);
        setRedo2D([]);
        onElements2DChange(next);
      },
      [elements2D, onElements2DChange]
    );

    const selected2DElement = useMemo(
      () => elements2D.find((el) => el.id === selected2DId) || null,
      [elements2D, selected2DId]
    );

    // -------------------------------------------------------------------------
    // Render 2D Canvas cleanly on HiDPI displays
    // -------------------------------------------------------------------------
    const paint2DCanvas = useCallback(() => {
      const canvas = canvas2DRef.current;
      const container = container2DRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      const cssW = Math.max(240, Math.floor(rect.width));
      const cssH = Math.max(200, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      drawDraftingBackground(ctx, cssW, cssH, snap2D);

      for (const el of elements2D) {
        drawElement2D(ctx, el, cssW, cssH, 1);
      }
      if (draftElement) {
        drawElement2D(ctx, draftElement, cssW, cssH, 1);
      }

      // Interactive selection highlight (never included in exported PNG)
      if (selected2DElement) {
        const b = getElementBounds2D(selected2DElement);
        const pad = 6;
        const rx = b.minX * cssW - pad;
        const ry = b.minY * cssH - pad;
        const rw = Math.max(18, (b.maxX - b.minX) * cssW + pad * 2);
        const rh = Math.max(18, (b.maxY - b.minY) * cssH + pad * 2);
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }

      ctx.restore();
    }, [draftElement, elements2D, selected2DElement, snap2D]);

    useEffect(() => {
      if (mode !== '2d') return;
      paint2DCanvas();
      const container = container2DRef.current;
      if (!container || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => paint2DCanvas());
      ro.observe(container);
      return () => ro.disconnect();
    }, [mode, paint2DCanvas]);

    // -------------------------------------------------------------------------
    // 2D Pointer Handlers (Mouse + Touch + Stylus via Pointer Events)
    // -------------------------------------------------------------------------
    const getNormalizedCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const rawX = clampNorm((e.clientX - rect.left) / Math.max(1, rect.width));
      const rawY = clampNorm((e.clientY - rect.top) / Math.max(1, rect.height));
      return {
        rawX,
        rawY,
        x: snapNorm(rawX, snap2D && tool2D !== 'pen' && tool2D !== 'eraser'),
        y: snapNorm(rawY, snap2D && tool2D !== 'pen' && tool2D !== 'eraser'),
      };
    };

    const handle2DPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (pendingTextAnchor) return;
      setShowPresetsMenu(false);

      const { rawX, rawY, x, y } = getNormalizedCoords(e);

      if (tool2D === 'text') {
        setPendingTextAnchor({ x, y });
        setPendingTextValue('');
        return;
      }

      if (tool2D === 'move') {
        // Hit-test topmost element first
        let hit: Sketch2DElement | null = null;
        for (let i = elements2D.length - 1; i >= 0; i--) {
          if (pointNearElement(rawX, rawY, elements2D[i], 0.036, true)) {
            hit = elements2D[i];
            break;
          }
        }
        setSelected2DId(hit ? hit.id : null);
        if (!hit) return;

        activePointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragLastNormRef.current = { x: rawX, y: rawY };
        dragGestureSnapshotRef.current = elements2D;
        dragGestureChangedRef.current = false;
        return;
      }

      if (tool2D === 'eraser') {
        activePointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragGestureSnapshotRef.current = elements2D;
        const filtered = elements2D.filter((el) => !pointNearElement(rawX, rawY, el, 0.032, true));
        if (filtered.length !== elements2D.length) {
          dragGestureChangedRef.current = true;
          onElements2DChange(filtered);
        } else {
          dragGestureChangedRef.current = false;
        }
        return;
      }

      setSelected2DId(null);
      activePointerIdRef.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartNormRef.current = { x, y };

      if (tool2D === 'pen') {
        setDraftElement({
          id: makeId('pen'),
          type: 'pen',
          points: [{ x: rawX, y: rawY }],
          color: activeColor,
          width: strokeWidth,
        });
      } else if (tool2D === 'line' || tool2D === 'arrow') {
        setDraftElement({
          id: makeId(tool2D),
          type: tool2D,
          x1: x,
          y1: y,
          x2: x,
          y2: y,
          color: activeColor,
          width: strokeWidth,
        });
      } else if (tool2D === 'rect' || tool2D === 'triangle') {
        setDraftElement({
          id: makeId(tool2D),
          type: tool2D,
          x,
          y,
          w: 0,
          h: 0,
          color: activeColor,
          width: strokeWidth,
          filled: fillShapes2D,
        });
      } else if (tool2D === 'circle') {
        setDraftElement({
          id: makeId('circle'),
          type: 'circle',
          cx: x,
          cy: y,
          rx: 0,
          ry: 0,
          color: activeColor,
          width: strokeWidth,
          filled: fillShapes2D,
        });
      }
    };

    const handle2DPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      const { rawX, rawY, x, y } = getNormalizedCoords(e);

      if (tool2D === 'move') {
        const last = dragLastNormRef.current;
        if (!last || !selected2DId) return;
        const dx = rawX - last.x;
        const dy = rawY - last.y;
        if (Math.hypot(dx, dy) < 0.001) return;
        dragLastNormRef.current = { x: rawX, y: rawY };
        dragGestureChangedRef.current = true;
        onElements2DChange(
          elements2D.map((el) => (el.id === selected2DId ? translateElement2D(el, dx, dy) : el))
        );
        return;
      }

      if (tool2D === 'eraser') {
        const filtered = elements2D.filter((el) => !pointNearElement(rawX, rawY, el, 0.032, true));
        if (filtered.length !== elements2D.length) {
          dragGestureChangedRef.current = true;
          onElements2DChange(filtered);
        }
        return;
      }

      const start = dragStartNormRef.current;
      const current = draftElementRef.current;
      if (!start || !current) return;

      if (current.type === 'pen') {
        const last = current.points[current.points.length - 1];
        if (last && Math.hypot(rawX - last.x, rawY - last.y) < 0.004) return;
        setDraftElement({ ...current, points: [...current.points, { x: rawX, y: rawY }] });
      } else if (current.type === 'line' || current.type === 'arrow') {
        setDraftElement({ ...current, x2: x, y2: y });
      } else if (current.type === 'rect' || current.type === 'triangle') {
        setDraftElement({
          ...current,
          x: Math.min(start.x, x),
          y: Math.min(start.y, y),
          w: Math.abs(x - start.x),
          h: Math.abs(y - start.y),
        });
      } else if (current.type === 'circle') {
        setDraftElement({
          ...current,
          cx: (start.x + x) / 2,
          cy: (start.y + y) / 2,
          rx: Math.abs(x - start.x) / 2,
          ry: Math.abs(y - start.y) / 2,
        });
      }
    };

    const commit2DDraft = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      activePointerIdRef.current = null;
      dragStartNormRef.current = null;
      dragLastNormRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}

      if (tool2D === 'move' || tool2D === 'eraser') {
        const snapshot = dragGestureSnapshotRef.current;
        const changed = dragGestureChangedRef.current;
        dragGestureSnapshotRef.current = null;
        dragGestureChangedRef.current = false;
        if (changed && snapshot) {
          setUndo2D((prev) => [...prev.slice(-29), snapshot]);
          setRedo2D([]);
        }
        return;
      }

      const current = draftElementRef.current;
      setDraftElement(null);
      if (!current) return;

      const isTinyShape =
        ((current.type === 'rect' || current.type === 'triangle') && current.w < 0.01 && current.h < 0.01) ||
        (current.type === 'circle' && current.rx < 0.008 && current.ry < 0.008) ||
        ((current.type === 'line' || current.type === 'arrow') &&
          Math.hypot(current.x2 - current.x1, current.y2 - current.y1) < 0.01);

      if (isTinyShape) return;

      commit2DChange([...elements2D, current]);
    };

    const handleCommitPendingText = () => {
      const clean = pendingTextValue.trim();
      if (pendingTextAnchor && clean) {
        commit2DChange([
          ...elements2D,
          {
            id: makeId('text'),
            type: 'text',
            x: pendingTextAnchor.x,
            y: pendingTextAnchor.y,
            text: clean.slice(0, 60),
            color: activeColor,
            width: strokeWidth,
          },
        ]);
      }
      setPendingTextAnchor(null);
      setPendingTextValue('');
    };

    // -------------------------------------------------------------------------
    // 3D Scene Initialization & Lifecycle (Three.js)
    // -------------------------------------------------------------------------
    useEffect(() => {
      if (mode !== '3d') return;
      const mount = threeMountRef.current;
      if (!mount) return;

      setWebglUnavailable(false);

      const isSoftwareGl = (() => {
        try {
          const probe = document.createElement('canvas');
          const gl = probe.getContext('webgl2') || probe.getContext('webgl');
          if (!gl) return true;
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
          const gpu = String(gl.getParameter(param) || '');
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return true;
        }
      })();

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
      } catch {
        setWebglUnavailable(true);
        return;
      }

      const initW = Math.max(240, mount.clientWidth);
      const initH = Math.max(220, mount.clientHeight);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(initW, initH);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.touchAction = 'none';

      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b101b);
      scene.fog = new THREE.FogExp2(0x0b101b, 0.032);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(48, initW / initH, 0.1, 140);
      camera.position.set(5.5, 4.8, 7.2);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
      controls.minDistance = 2.5;
      controls.maxDistance = 28;
      controls.target.set(0, 0.6, 0);
      controls.update();

      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.8);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.0);
      keyLight.position.set(6, 10, 6);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.left = -8;
        keyLight.shadow.camera.right = 8;
        keyLight.shadow.camera.top = 8;
        keyLight.shadow.camera.bottom = -8;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.75);
      rimLight.position.set(-7, 5, -6);
      scene.add(rimLight);

      const floorGeo = new THREE.PlaneGeometry(36, 36);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.88,
        metalness: 0.08,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.015;
      floor.receiveShadow = !isSoftwareGl;
      scene.add(floor);

      const grid = new THREE.GridHelper(16, 16, 0x38bdf8, 0x1e293b);
      (grid.material as THREE.Material).opacity = 0.45;
      (grid.material as THREE.Material).transparent = true;
      scene.add(grid);

      const meshMap = new Map<string, THREE.Mesh>();

      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          controls.update();
          renderer.render(scene, camera);
          const done = () => {
            renderBusy = false;
            if (renderDirty && !disposed) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      controls.addEventListener('change', requestRender);

      const raycaster = new THREE.Raycaster();
      const pointerDownPos = { x: 0, y: 0 };
      const ndc = new THREE.Vector2();

      const onPointerDown = (ev: PointerEvent) => {
        setShowPresetsMenu(false);
        pointerDownPos.x = ev.clientX;
        pointerDownPos.y = ev.clientY;
      };

      const onPointerUp = (ev: PointerEvent) => {
        if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 6) return;
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        raycaster.setFromCamera(ndc, camera);
        const candidates = Array.from(meshMap.values());
        const hits = raycaster.intersectObjects(candidates, false);
        if (hits.length > 0) {
          const hitId = String(hits[0].object.userData?.blockId || '');
          setSelected3DId(hitId || null);
        } else {
          setSelected3DId(null);
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const onContextLost = (ev: Event) => {
        ev.preventDefault();
        setWebglUnavailable(true);
      };
      const onContextRestored = () => {
        setWebglUnavailable(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      const ro = new ResizeObserver(() => {
        if (disposed) return;
        const w = Math.max(240, mount.clientWidth);
        const h = Math.max(220, mount.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      });
      ro.observe(mount);

      threeApiRef.current = {
        renderer,
        scene,
        camera,
        controls,
        requestRender,
        meshMap,
        outlineMesh: null,
      };

      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        ro.disconnect();
        controls.removeEventListener('change', requestRender);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

        if (threeApiRef.current?.outlineMesh) {
          threeApiRef.current.outlineMesh.geometry.dispose();
          (threeApiRef.current.outlineMesh.material as THREE.Material).dispose();
        }
        for (const mesh of meshMap.values()) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        floorGeo.dispose();
        floorMat.dispose();
        grid.geometry.dispose();
        (grid.material as THREE.Material).dispose();
        envTex.dispose();
        controls.dispose();
        renderer.dispose();
        threeApiRef.current = null;
      };
    }, [mode]);

    // Synchronize 3D blocks + material finish + selection highlight into Three.js scene
    useEffect(() => {
      if (mode !== '3d') return;
      const api = threeApiRef.current;
      if (!api) return;

      const { scene, meshMap, requestRender } = api;
      const activeIds = new Set(blocks3D.map((b) => b.id));

      for (const [id, mesh] of meshMap.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
          meshMap.delete(id);
        }
      }

      if (api.outlineMesh) {
        scene.remove(api.outlineMesh);
        api.outlineMesh.geometry.dispose();
        (api.outlineMesh.material as THREE.Material).dispose();
        api.outlineMesh = null;
      }

      for (const b of blocks3D) {
        let mesh = meshMap.get(b.id);
        if (!mesh || mesh.userData.kind !== b.kind) {
          if (mesh) {
            scene.remove(mesh);
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
          }
          const geo = createGeometryForKind(b.kind);
          const mat = new THREE.MeshStandardMaterial({
            color: b.color,
            roughness: 0.62,
            metalness: 0.12,
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData = { blockId: b.id, kind: b.kind };
          scene.add(mesh);
          meshMap.set(b.id, mesh);
        }

        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.set(b.color);
        const finish: Sketch3DFinish = b.finish || 'matte';
        if (finish === 'metal') {
          mat.roughness = 0.22;
          mat.metalness = 0.85;
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        } else if (finish === 'glow') {
          mat.roughness = 0.3;
          mat.metalness = 0.1;
          mat.emissive.set(b.color);
          mat.emissiveIntensity = 0.65;
        } else {
          mat.roughness = 0.62;
          mat.metalness = 0.12;
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }

        mesh.scale.set(b.sx, b.sy, b.sz);
        mesh.rotation.set(0, b.rotY, 0);
        const h = getBaseHeightForKind(b.kind) * b.sy;
        mesh.position.set(b.x, b.y + h / 2, b.z);

        if (b.id === selected3DId) {
          const edges = new THREE.EdgesGeometry(mesh.geometry);
          const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff });
          const outline = new THREE.LineSegments(edges, lineMat);
          outline.position.copy(mesh.position);
          outline.rotation.copy(mesh.rotation);
          outline.scale.set(b.sx * 1.03, b.sy * 1.03, b.sz * 1.03);
          scene.add(outline);
          api.outlineMesh = outline;
        }
      }

      requestRender();
    }, [blocks3D, mode, selected3DId]);

    // -------------------------------------------------------------------------
    // 3D Mutation & Camera Helpers
    // -------------------------------------------------------------------------
    const commit3DChange = useCallback(
      (next: Sketch3DBlock[]) => {
        setUndo3D((prev) => [...prev.slice(-24), blocks3D]);
        setRedo3D([]);
        onBlocks3DChange(next);
      },
      [blocks3D, onBlocks3DChange]
    );

    const handleAdd3DBlock = (kind: Sketch3DKind) => {
      const idx = blocks3D.length;
      const ringAngle = idx * 1.1;
      const radius = idx === 0 ? 0 : Math.min(3.5, 1.3 + Math.floor(idx / 4) * 1.1);
      const snap = (v: number) => Math.round(v * 2) / 2;

      const isPlatform = kind === 'platform';
      const newBlock: Sketch3DBlock = {
        id: makeId('b3d'),
        kind,
        x: isPlatform && idx === 0 ? 0 : snap(Math.cos(ringAngle) * radius),
        y: 0,
        z: isPlatform && idx === 0 ? 0 : snap(Math.sin(ringAngle) * radius),
        sx: isPlatform ? 3.2 : 1,
        sy: isPlatform ? 0.35 : 1,
        sz: isPlatform ? 3.2 : 1,
        rotY: 0,
        color: activeColor,
        finish: 'matte',
      };
      commit3DChange([...blocks3D, newBlock]);
      setSelected3DId(newBlock.id);
    };

    const set3DCameraView = (preset: 'iso' | 'top' | 'front') => {
      const api = threeApiRef.current;
      if (!api) return;
      api.controls.target.set(0, 0.6, 0);
      if (preset === 'top') {
        api.camera.position.set(0.01, 10.5, 0.01);
      } else if (preset === 'front') {
        api.camera.position.set(0, 2.6, 9.2);
      } else {
        api.camera.position.set(5.5, 4.8, 7.2);
      }
      api.controls.update();
      api.requestRender();
    };

    const selected3DBlock = useMemo(
      () => blocks3D.find((b) => b.id === selected3DId) || null,
      [blocks3D, selected3DId]
    );

    const updateSelected3D = (updater: (b: Sketch3DBlock) => Sketch3DBlock) => {
      if (!selected3DId) return;
      commit3DChange(blocks3D.map((b) => (b.id === selected3DId ? updater(b) : b)));
    };

    // -------------------------------------------------------------------------
    // Undo / Redo / Clear / Download PNG
    // -------------------------------------------------------------------------
    const handleUndo = () => {
      if (mode === '2d') {
        if (undo2D.length === 0) return;
        const prev = undo2D[undo2D.length - 1];
        setRedo2D((r) => [...r, elements2D]);
        setUndo2D((u) => u.slice(0, -1));
        setSelected2DId(null);
        onElements2DChange(prev);
      } else {
        if (undo3D.length === 0) return;
        const prev = undo3D[undo3D.length - 1];
        setRedo3D((r) => [...r, blocks3D]);
        setUndo3D((u) => u.slice(0, -1));
        setSelected3DId(null);
        onBlocks3DChange(prev);
      }
    };

    const handleRedo = () => {
      if (mode === '2d') {
        if (redo2D.length === 0) return;
        const next = redo2D[redo2D.length - 1];
        setUndo2D((u) => [...u, elements2D]);
        setRedo2D((r) => r.slice(0, -1));
        onElements2DChange(next);
      } else {
        if (redo3D.length === 0) return;
        const next = redo3D[redo3D.length - 1];
        setUndo3D((u) => [...u, blocks3D]);
        setRedo3D((r) => r.slice(0, -1));
        onBlocks3DChange(next);
      }
    };

    const handleClear = () => {
      if (mode === '2d') {
        if (elements2D.length === 0) return;
        commit2DChange([]);
        setSelected2DId(null);
      } else {
        if (blocks3D.length === 0) return;
        commit3DChange([]);
        setSelected3DId(null);
      }
    };

    const handleDownloadPng = async () => {
      let dataUrl = '';
      if (mode === '2d') {
        if (elements2D.length === 0) return;
        const srcCanvas = canvas2DRef.current;
        const ratio =
          srcCanvas && srcCanvas.clientWidth > 0 && srcCanvas.clientHeight > 0
            ? srcCanvas.clientHeight / srcCanvas.clientWidth
            : 0.62;
        const outW = 1200;
        const outH = Math.max(540, Math.min(1200, Math.round(outW * ratio)));
        const offscreen = document.createElement('canvas');
        offscreen.width = outW;
        offscreen.height = outH;
        const ctx = offscreen.getContext('2d');
        if (!ctx) return;
        drawDraftingBackground(ctx, outW, outH, snap2D);
        const scaleFactor = outW / Math.max(360, srcCanvas?.clientWidth || 720);
        for (const el of elements2D) {
          drawElement2D(ctx, el, outW, outH, scaleFactor);
        }
        dataUrl = offscreen.toDataURL('image/png');
      } else {
        const api = threeApiRef.current;
        if (!api || blocks3D.length === 0) return;
        if (api.outlineMesh) api.outlineMesh.visible = false;
        api.renderer.render(api.scene, api.camera);
        dataUrl = api.renderer.domElement.toDataURL('image/png');
        if (api.outlineMesh) {
          api.outlineMesh.visible = true;
          api.renderer.render(api.scene, api.camera);
        }
      }
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `esboco-${mode}-${Date.now()}.png`;
      a.click();
    };

    // -------------------------------------------------------------------------
    // Imperative Export Handle for Gemini Multimodal Agent
    // -------------------------------------------------------------------------
    useImperativeHandle(
      ref,
      () => ({
        exportSketch: async (): Promise<ExportedStudioSketch | null> => {
          if (mode === '2d') {
            if (elements2D.length === 0) return null;
            const srcCanvas = canvas2DRef.current;
            const ratio =
              srcCanvas && srcCanvas.clientWidth > 0 && srcCanvas.clientHeight > 0
                ? srcCanvas.clientHeight / srcCanvas.clientWidth
                : 0.62;
            const outW = 960;
            const outH = Math.max(420, Math.min(960, Math.round(outW * ratio)));
            const offscreen = document.createElement('canvas');
            offscreen.width = outW;
            offscreen.height = outH;
            const ctx = offscreen.getContext('2d');
            if (!ctx) return null;

            drawDraftingBackground(ctx, outW, outH, false);
            const scaleFactor = outW / Math.max(360, srcCanvas?.clientWidth || 720);
            for (const el of elements2D) {
              drawElement2D(ctx, el, outW, outH, scaleFactor);
            }
            const dataUrl = offscreen.toDataURL('image/png');
            const imageBase64 = dataUrl.replace(/^data:image\/png;base64,/, '');
            return {
              mode: '2d',
              imageBase64,
              elementsSummary: summarize2DElements(elements2D),
              hasContent: true,
            };
          }

          if (blocks3DRef.current.length === 0) return null;
          const api = threeApiRef.current;
          let imageBase64 = '';
          if (api) {
            if (api.outlineMesh) api.outlineMesh.visible = false;
            api.renderer.render(api.scene, api.camera);
            const dataUrl = api.renderer.domElement.toDataURL('image/png');
            imageBase64 = dataUrl.replace(/^data:image\/png;base64,/, '');
            if (api.outlineMesh) {
              api.outlineMesh.visible = true;
              api.renderer.render(api.scene, api.camera);
            }
          } else {
            const fallback = document.createElement('canvas');
            fallback.width = 800;
            fallback.height = 520;
            const ctx = fallback.getContext('2d');
            if (ctx) {
              drawDraftingBackground(ctx, 800, 520);
              for (const b of blocks3DRef.current) {
                const sx = 400 + (b.x - b.z) * 28;
                const sy = 280 + (b.x + b.z) * 14 - b.y * 28;
                ctx.fillStyle = b.color;
                ctx.fillRect(sx - 18 * b.sx, sy - 18 * b.sy, 36 * b.sx, 36 * b.sy);
              }
              imageBase64 = fallback.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
            }
          }

          if (!imageBase64) return null;
          const summaryJson = JSON.stringify(
            blocks3DRef.current.map((b) => ({
              kind: b.kind,
              finish: b.finish || 'matte',
              pos: [Number(b.x.toFixed(2)), Number(b.y.toFixed(2)), Number(b.z.toFixed(2))],
              scale: [Number(b.sx.toFixed(2)), Number(b.sy.toFixed(2)), Number(b.sz.toFixed(2))],
              rotYDeg: Math.round((b.rotY * 180) / Math.PI),
              color: b.color,
            }))
          );

          return {
            mode: '3d',
            imageBase64,
            elementsSummary: summaryJson,
            hasContent: true,
          };
        },
      }),
      [elements2D, mode]
    );

    const canUndo = mode === '2d' ? undo2D.length > 0 : undo3D.length > 0;
    const canRedo = mode === '2d' ? redo2D.length > 0 : redo3D.length > 0;

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-[#0b101b] text-slate-100 select-none">
        {/* Compact Sketch Toolbar */}
        <div className="px-3 py-2 border-b border-white/10 bg-[#111622] flex items-center justify-between gap-2 overflow-x-auto shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1.5 rounded-md bg-blue-600/20 text-blue-300 border border-blue-500/30 text-[12px] font-medium whitespace-nowrap">
              Esboço 2D
            </span>

            {mode === '2d' ? (
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'move', icon: MousePointer2, label: 'Selecionar e mover' },
                    { id: 'pen', icon: Pencil, label: 'Traço livre' },
                    { id: 'line', icon: Minus, label: 'Linha' },
                    { id: 'rect', icon: Square, label: 'Retângulo' },
                    { id: 'circle', icon: Circle, label: 'Círculo' },
                    { id: 'triangle', icon: Triangle, label: 'Triângulo' },
                    { id: 'arrow', icon: ArrowUpRight, label: 'Seta' },
                    { id: 'text', icon: TypeIcon, label: 'Texto' },
                    { id: 'eraser', icon: Eraser, label: 'Borracha' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tool2D === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTool2D(item.id);
                        if (item.id !== 'move') setSelected2DId(null);
                      }}
                      title={item.label}
                      aria-label={item.label}
                      className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}

                <div className="h-5 w-px bg-white/10 mx-1 shrink-0" />

                {/* Fill & Grid Snap Toggles */}
                <button
                  type="button"
                  onClick={() => {
                    const nextFill = !fillShapes2D;
                    setFillShapes2D(nextFill);
                    if (
                      selected2DElement &&
                      (selected2DElement.type === 'rect' ||
                        selected2DElement.type === 'circle' ||
                        selected2DElement.type === 'triangle')
                    ) {
                      commit2DChange(
                        elements2D.map((el) =>
                          el.id === selected2DElement.id &&
                          (el.type === 'rect' || el.type === 'circle' || el.type === 'triangle')
                            ? { ...el, filled: nextFill }
                            : el
                        )
                      );
                    }
                  }}
                  title={fillShapes2D ? 'Formas preenchidas (ativo)' : 'Formas só contorno'}
                  aria-label="Alternar preenchimento de formas"
                  className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    fillShapes2D ? 'bg-sky-500/25 text-sky-300' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <PaintBucket className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setSnap2D((v) => !v)}
                  title={snap2D ? 'Alinhar à grelha (ativo)' : 'Alinhar à grelha'}
                  aria-label="Alinhar à grelha"
                  className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    snap2D ? 'bg-sky-500/25 text-sky-300' : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <Magnet className="w-4 h-4" />
                </button>

                <div className="h-5 w-px bg-white/10 mx-1 shrink-0" />

                {/* Stroke Widths */}
                <div className="flex items-center gap-1 shrink-0">
                  {STROKE_WIDTHS.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      onClick={() => setStrokeWidth(sw.value)}
                      title={`Espessura: ${sw.label}`}
                      aria-label={`Espessura ${sw.label}`}
                      className={`min-h-[40px] min-w-[36px] rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        strokeWidth === sw.value ? 'bg-white/15' : 'hover:bg-white/10'
                      }`}
                    >
                      <span
                        className="rounded-full bg-slate-200 block"
                        style={{
                          width: Math.max(4, sw.value + 2),
                          height: Math.max(4, sw.value + 2),
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    { kind: 'box', icon: Box, label: 'Cubo' },
                    { kind: 'sphere', icon: Circle, label: 'Esfera' },
                    { kind: 'cylinder', icon: Cylinder, label: 'Cilindro' },
                    { kind: 'cone', icon: ConeIcon, label: 'Cone' },
                    { kind: 'pyramid', icon: PyramidIcon, label: 'Pirâmide' },
                    { kind: 'wedge', icon: Triangle, label: 'Rampa' },
                    { kind: 'torus', icon: Disc, label: 'Anel' },
                    { kind: 'capsule', icon: Pill, label: 'Cápsula' },
                    { kind: 'platform', icon: Layers, label: 'Base' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => handleAdd3DBlock(item.kind)}
                      title={`Adicionar ${item.label}`}
                      aria-label={`Adicionar ${item.label}`}
                      className="min-h-[40px] px-2.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[12px] font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Icon className="w-3.5 h-3.5 text-sky-400" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="h-5 w-px bg-white/10 mx-1 shrink-0" />

            {/* Shared Color Swatches + Custom Color Picker */}
            <div className="flex items-center gap-1.5 shrink-0">
              {SWATCH_COLORS.map((swatch) => {
                const isSelected = activeColor.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => {
                      setActiveColor(swatch.hex);
                      if (mode === '3d' && selected3DId) {
                        updateSelected3D((b) => ({ ...b, color: swatch.hex }));
                      } else if (mode === '2d' && selected2DId) {
                        commit2DChange(
                          elements2D.map((el) =>
                            el.id === selected2DId ? { ...el, color: swatch.hex } : el
                          )
                        );
                      }
                    }}
                    aria-label={`Cor ${swatch.label}`}
                    title={swatch.label}
                    className={`min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center transition-transform cursor-pointer shrink-0 ${
                      isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-[#111622] scale-105' : 'hover:scale-105'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full border border-black/25"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  </button>
                );
              })}

              <label
                title="Cor personalizada"
                aria-label="Cor personalizada"
                className="min-h-[34px] min-w-[34px] rounded-full border border-white/20 flex items-center justify-center cursor-pointer overflow-hidden shrink-0 hover:scale-105 transition-transform"
                style={{ backgroundColor: activeColor }}
              >
                <input
                  type="color"
                  value={activeColor}
                  onChange={(e) => {
                    const hex = e.target.value;
                    setActiveColor(hex);
                    if (mode === '3d' && selected3DId) {
                      updateSelected3D((b) => ({ ...b, color: hex }));
                    } else if (mode === '2d' && selected2DId) {
                      commit2DChange(
                        elements2D.map((el) =>
                          el.id === selected2DId ? { ...el, color: hex } : el
                        )
                      );
                    }
                  }}
                  className="opacity-0 w-full h-full cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Right Actions: Presets / Undo / Redo / Download / Clear / Convert */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowPresetsMenu((v) => !v)}
              title="Modelos de base"
              aria-label="Modelos de base"
              className={`min-h-[40px] px-2.5 rounded-lg inline-flex items-center gap-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                showPresetsMenu
                  ? 'bg-white/15 text-white'
                  : 'hover:bg-white/10 text-slate-300'
              }`}
            >
              <LayoutTemplate className="w-4 h-4 text-sky-400" />
              <span className="hidden sm:inline">Modelos</span>
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Desfazer"
              aria-label="Desfazer"
              className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-white/10 disabled:opacity-35 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Refazer"
              aria-label="Refazer"
              className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-white/10 disabled:opacity-35 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPng()}
              disabled={!hasContent}
              title="Guardar imagem PNG"
              aria-label="Guardar imagem PNG"
              className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-white/10 disabled:opacity-35 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={!hasContent}
              title="Limpar tela"
              aria-label="Limpar tela"
              className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-rose-500/20 disabled:opacity-35 text-slate-300 hover:text-rose-300 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            {onConvertSketch && (
              <button
                type="button"
                onClick={onConvertSketch}
                disabled={!hasContent || isGenerating}
                className="min-h-[40px] px-3 ml-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Converter</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Stage */}
        <div className="relative flex-1 min-h-0 overflow-hidden bg-[#0c111c]">
          {/* Starter Presets Popover (Solid background, never clipped by toolbar overflow) */}
          {showPresetsMenu && (
            <div className="absolute top-3 right-3 z-30 w-64 p-2 rounded-xl bg-[#111827] border border-white/15 shadow-2xl flex flex-col gap-1">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {mode === '2d' ? 'Esboços Base 2D' : 'Estruturas Base 3D'}
              </div>
              {mode === '2d' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      commit2DChange(build2DPreset('store'));
                      setSelected2DId(null);
                      setShowPresetsMenu(false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg text-left text-[13px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Loja / App Web
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commit2DChange(build2DPreset('game2d'));
                      setSelected2DId(null);
                      setShowPresetsMenu(false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg text-left text-[13px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Jogo Plataforma 2D
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commit2DChange(build2DPreset('dashboard'));
                      setSelected2DId(null);
                      setShowPresetsMenu(false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg text-left text-[13px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Painel Dashboard
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      commit3DChange(build3DPreset('parkour'));
                      setSelected3DId(null);
                      setShowPresetsMenu(false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg text-left text-[13px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Pista / Parkour 3D
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commit3DChange(build3DPreset('castle'));
                      setSelected3DId(null);
                      setShowPresetsMenu(false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg text-left text-[13px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Torre / Castelo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commit3DChange(build3DPreset('arena'));
                      setSelected3DId(null);
                      setShowPresetsMenu(false);
                    }}
                    className="min-h-[38px] px-2.5 rounded-lg text-left text-[13px] text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    Arena Futurista
                  </button>
                </>
              )}
            </div>
          )}

          {mode === '2d' ? (
            <div ref={container2DRef} className="relative w-full h-full">
              <canvas
                ref={canvas2DRef}
                onPointerDown={handle2DPointerDown}
                onPointerMove={handle2DPointerMove}
                onPointerUp={commit2DDraft}
                onPointerCancel={commit2DDraft}
                className={`w-full h-full block touch-none ${
                  tool2D === 'move' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
                }`}
              />

              {elements2D.length === 0 && !draftElement && !pendingTextAnchor && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <p className="text-[13.5px] text-slate-400 text-center max-w-sm">
                    Desenha um ecrã, interface ou fluxo web, ou escolhe um modelo acima e envia para gerar código executável na hora.
                  </p>
                </div>
              )}

              {/* Selected 2D Element Quick Actions Dock */}
              {selected2DElement && (
                <div className="absolute bottom-3 left-3 right-3 flex justify-center pointer-events-none z-10">
                  <div className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-[#111827] border border-white/15 shadow-2xl">
                    <span className="text-[12px] font-medium text-sky-400 px-1">
                      Elemento selecionado
                    </span>
                    <div className="h-4 w-px bg-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        const cloned = translateElement2D(
                          { ...selected2DElement, id: makeId(selected2DElement.type) },
                          0.03,
                          0.03
                        );
                        commit2DChange([...elements2D, cloned]);
                        setSelected2DId(cloned.id);
                      }}
                      title="Duplicar elemento"
                      aria-label="Duplicar elemento"
                      className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        commit2DChange(elements2D.filter((el) => el.id !== selected2DElement.id));
                        setSelected2DId(null);
                      }}
                      title="Apagar elemento"
                      aria-label="Apagar elemento"
                      className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Text Label Input (No window.prompt) */}
              {pendingTextAnchor && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCommitPendingText();
                  }}
                  style={{
                    left: `${Math.min(72, Math.max(4, pendingTextAnchor.x * 100))}%`,
                    top: `${Math.min(78, Math.max(4, pendingTextAnchor.y * 100))}%`,
                  }}
                  className="absolute z-20 flex items-center gap-1.5 p-1.5 rounded-xl bg-[#131926] border border-blue-500/50 shadow-xl"
                >
                  <input
                    type="text"
                    autoFocus
                    value={pendingTextValue}
                    onChange={(e) => setPendingTextValue(e.target.value)}
                    placeholder="Escreve o rótulo..."
                    className="w-40 px-2.5 py-1.5 rounded-lg bg-[#0b101b] text-[13px] text-white outline-none border border-white/10"
                  />
                  <button
                    type="submit"
                    className="min-h-[34px] px-2.5 rounded-lg bg-blue-600 text-white text-[12px] font-medium cursor-pointer"
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingTextAnchor(null);
                      setPendingTextValue('');
                    }}
                    className="min-h-[34px] min-w-[34px] rounded-lg text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                    aria-label="Cancelar texto"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="relative w-full h-full">
              {webglUnavailable ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3">
                  <p className="text-[14px] text-slate-300 max-w-md">
                    A aceleração 3D WebGL não está disponível neste dispositivo. Usa o Esboço 2D ou adiciona blocos que serão convertidos normalmente.
                  </p>
                  <div className="text-[12.5px] text-slate-400 tabular-nums">
                    {blocks3D.length} objeto(s) na cena 3D
                  </div>
                </div>
              ) : (
                <div ref={threeMountRef} className="w-full h-full" />
              )}

              {/* Solid 3D Camera Angle Presets (zero backdrop-blur over WebGL) */}
              {!webglUnavailable && (
                <div className="absolute top-3 left-3 z-10 flex items-center gap-1 p-1 rounded-xl bg-[#111827] border border-white/15 shadow-lg">
                  {(
                    [
                      { id: 'iso', label: 'Iso' },
                      { id: 'top', label: 'Topo' },
                      { id: 'front', label: 'Frente' },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => set3DCameraView(cam.id)}
                      className="min-h-[32px] px-2.5 rounded-lg text-[11.5px] font-medium text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              )}

              {blocks3D.length === 0 && !webglUnavailable && (
                <div className="pointer-events-none absolute top-14 left-4 right-4 flex justify-center">
                  <div className="px-3.5 py-2 rounded-xl bg-[#111622] border border-white/10 text-[12.5px] text-slate-300 text-center">
                    Toca nas formas acima ou escolhe um modelo para montar a estrutura 3D.
                  </div>
                </div>
              )}

              {/* Bottom Selected 3D Object Inspector Dock (Solid surface, zero backdrop-blur over WebGL) */}
              {selected3DBlock && (
                <div className="absolute bottom-3 left-3 right-3 flex justify-center pointer-events-none z-10">
                  <div className="pointer-events-auto max-w-full overflow-x-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#111827] border border-white/15 shadow-2xl">
                    <span className="text-[11.5px] font-medium text-sky-400 px-1.5 whitespace-nowrap">
                      {KIND_3D_LABELS[selected3DBlock.kind] || 'Bloco'}
                    </span>

                    <div className="h-5 w-px bg-white/10 shrink-0" />

                    {/* X / Z nudge */}
                    <button
                      type="button"
                      onClick={() => updateSelected3D((b) => ({ ...b, x: Number((b.x - 0.5).toFixed(2)) }))}
                      aria-label="Mover esquerda"
                      title="Mover esquerda (-X)"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected3D((b) => ({ ...b, x: Number((b.x + 0.5).toFixed(2)) }))}
                      aria-label="Mover direita"
                      title="Mover direita (+X)"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected3D((b) => ({ ...b, z: Number((b.z - 0.5).toFixed(2)) }))}
                      aria-label="Mover fundo"
                      title="Mover para trás (-Z)"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected3D((b) => ({ ...b, z: Number((b.z + 0.5).toFixed(2)) }))}
                      aria-label="Mover frente"
                      title="Mover para frente (+Z)"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>

                    <div className="h-5 w-px bg-white/10 shrink-0" />

                    {/* Elevation Y & Floor Snap */}
                    <button
                      type="button"
                      onClick={() => updateSelected3D((b) => ({ ...b, y: Number((b.y + 0.5).toFixed(2)) }))}
                      title="Subir (+Y)"
                      className="min-h-[38px] px-2 rounded-lg hover:bg-white/10 text-[12px] font-medium text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      +Y
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({ ...b, y: Math.max(0, Number((b.y - 0.5).toFixed(2))) }))
                      }
                      title="Descer (-Y)"
                      className="min-h-[38px] px-2 rounded-lg hover:bg-white/10 text-[12px] font-medium text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      -Y
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelected3D((b) => ({ ...b, y: 0 }))}
                      title="Assentar no chão (Y=0)"
                      className="min-h-[38px] px-2 rounded-lg hover:bg-white/10 text-[11.5px] font-medium text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Chão
                    </button>

                    <div className="h-5 w-px bg-white/10 shrink-0" />

                    {/* Per-axis Width/Height/Depth + Uniform Scale */}
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({
                          ...b,
                          sx: Math.min(8, Number((b.sx + 0.4).toFixed(2))),
                        }))
                      }
                      title="Aumentar largura (X)"
                      className="min-h-[38px] px-2 rounded-lg hover:bg-white/10 text-[11.5px] font-medium text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      +L
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({
                          ...b,
                          sy: Math.min(8, Number((b.sy + 0.4).toFixed(2))),
                        }))
                      }
                      title="Aumentar altura (Y)"
                      className="min-h-[38px] px-2 rounded-lg hover:bg-white/10 text-[11.5px] font-medium text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      +A
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({
                          ...b,
                          sz: Math.min(8, Number((b.sz + 0.4).toFixed(2))),
                        }))
                      }
                      title="Aumentar profundidade (Z)"
                      className="min-h-[38px] px-2 rounded-lg hover:bg-white/10 text-[11.5px] font-medium text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      +P
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({
                          ...b,
                          sx: Math.min(6, Number((b.sx * 1.2).toFixed(2))),
                          sy: Math.min(6, Number((b.sy * 1.2).toFixed(2))),
                          sz: Math.min(6, Number((b.sz * 1.2).toFixed(2))),
                        }))
                      }
                      title="Aumentar escala uniforme"
                      aria-label="Aumentar tamanho"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({
                          ...b,
                          sx: Math.max(0.3, Number((b.sx * 0.82).toFixed(2))),
                          sy: Math.max(0.2, Number((b.sy * 0.82).toFixed(2))),
                          sz: Math.max(0.3, Number((b.sz * 0.82).toFixed(2))),
                        }))
                      }
                      title="Reduzir escala uniforme"
                      aria-label="Reduzir tamanho"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    {/* Rotate */}
                    <button
                      type="button"
                      onClick={() =>
                        updateSelected3D((b) => ({ ...b, rotY: b.rotY + Math.PI / 4 }))
                      }
                      title="Rodar 45°"
                      aria-label="Rodar objeto"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>

                    {/* Material Finish Cycle */}
                    <button
                      type="button"
                      onClick={() => {
                        const order: Sketch3DFinish[] = ['matte', 'metal', 'glow'];
                        const cur = selected3DBlock.finish || 'matte';
                        const next = order[(order.indexOf(cur) + 1) % order.length];
                        updateSelected3D((b) => ({ ...b, finish: next }));
                      }}
                      title="Alternar acabamento (Fosco / Metal / Brilho)"
                      className="min-h-[38px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11.5px] font-medium text-sky-300 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {FINISH_LABELS[selected3DBlock.finish || 'matte']}
                    </button>

                    {/* Duplicate & Delete */}
                    <button
                      type="button"
                      onClick={() => {
                        const clone: Sketch3DBlock = {
                          ...selected3DBlock,
                          id: makeId('b3d'),
                          x: Number((selected3DBlock.x + 1.2).toFixed(2)),
                        };
                        commit3DChange([...blocks3D, clone]);
                        setSelected3DId(clone.id);
                      }}
                      title="Duplicar"
                      aria-label="Duplicar objeto"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        commit3DChange(blocks3D.filter((b) => b.id !== selected3DBlock.id));
                        setSelected3DId(null);
                      }}
                      title="Apagar objeto"
                      aria-label="Apagar objeto"
                      className="min-h-[38px] min-w-[38px] rounded-lg hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

StudioSketchCanvas.displayName = 'StudioSketchCanvas';
