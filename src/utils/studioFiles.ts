import type { CodeProject, StudioFileMap, StudioRuntime } from '../types/agent';

export function getDefaultEntryFileForRuntime(runtime: StudioRuntime): string {
  switch (runtime) {
    case 'python':
      return 'main.py';
    case 'javascript':
      return 'main.mjs';
    case 'typescript':
      return 'main.ts';
    case 'c':
      return 'main.c';
    case 'cpp':
      return 'main.cpp';
    case 'bash':
      return 'main.sh';
    case 'game3d':
    case 'game2d':
    case 'web':
    default:
      return 'index.html';
  }
}

export function normalizeStudioFilePath(rawPath: string): string {
  const cleaned = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/');
  if (!cleaned) return '';
  const segments = cleaned
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..');
  if (segments.length === 0) return '';
  return segments.join('/').slice(0, 180);
}

export function normalizeStudioFileMap(
  rawFiles: Record<string, string> | undefined | null,
  fallbackCode?: string,
  runtime: StudioRuntime = 'web',
  preferredEntry?: string
): { entryFile: string; files: StudioFileMap } {
  const normalized: StudioFileMap = {};
  if (rawFiles && typeof rawFiles === 'object') {
    for (const [key, val] of Object.entries(rawFiles)) {
      if (typeof val !== 'string') continue;
      const safePath = normalizeStudioFilePath(key);
      if (!safePath) continue;
      normalized[safePath] = val;
    }
  }

  let entryFile = normalizeStudioFilePath(preferredEntry || '') || getDefaultEntryFileForRuntime(runtime);

  if (Object.keys(normalized).length === 0) {
    normalized[entryFile] = String(fallbackCode || '');
  } else if (!(entryFile in normalized)) {
    if ('index.html' in normalized) {
      entryFile = 'index.html';
    } else {
      const firstKey = Object.keys(normalized)[0];
      if (firstKey) entryFile = firstKey;
    }
  }

  return { entryFile, files: normalized };
}

export function resolveProjectFiles(project: CodeProject | null | undefined): {
  entryFile: string;
  files: StudioFileMap;
} {
  if (!project) {
    return { entryFile: 'index.html', files: {} };
  }
  return normalizeStudioFileMap(project.files, project.code, project.runtime, project.entryFile);
}

export function getSortedStudioFilePaths(files: StudioFileMap, entryFile?: string): string[] {
  const keys = Object.keys(files);
  return keys.sort((a, b) => {
    if (entryFile && a === entryFile) return -1;
    if (entryFile && b === entryFile) return 1;
    const aDepth = a.split('/').length;
    const bDepth = b.split('/').length;
    if (aDepth !== bDepth) return aDepth - bDepth;
    return a.localeCompare(b);
  });
}

export function serializeFileDocId(filePath: string): string {
  const norm = normalizeStudioFilePath(filePath) || 'file';
  let hash = 2166136261;
  for (let i = 0; i < norm.length; i++) {
    hash ^= norm.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = norm
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return `f_${(hash >>> 0).toString(36)}_${slug}`;
}

export interface StudioFileTreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  children?: StudioFileTreeNode[];
}

export function buildStudioFileTree(files: StudioFileMap, entryFile?: string): StudioFileTreeNode[] {
  const root: StudioFileTreeNode[] = [];
  const sortedPaths = getSortedStudioFilePaths(files, entryFile);

  for (const fullPath of sortedPaths) {
    const parts = fullPath.split('/');
    let currentLevel = root;
    let accum = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accum = accum ? `${accum}/${part}` : part;
      const isLeaf = i === parts.length - 1;

      let existing = currentLevel.find((n) => n.name === part && n.type === (isLeaf ? 'file' : 'folder'));
      if (!existing) {
        existing = {
          name: part,
          path: accum,
          type: isLeaf ? 'file' : 'folder',
          ...(isLeaf ? {} : { children: [] }),
        };
        currentLevel.push(existing);
      }
      if (!isLeaf && existing.children) {
        currentLevel = existing.children;
      }
    }
  }

  const sortTree = (nodes: StudioFileTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      if (entryFile && a.path === entryFile) return -1;
      if (entryFile && b.path === entryFile) return 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children) sortTree(n.children);
    }
  };
  sortTree(root);
  return root;
}
