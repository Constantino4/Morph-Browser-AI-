import type { CodeProject, CodeProjectVersion } from '../types/agent';

const STUDIO_VERSIONS_STORAGE_KEY = 'morph_studio_versions_v1';
const MAX_VERSIONS_PER_PROJECT = 15;

type VersionMap = Record<string, CodeProjectVersion[]>;

function readVersionMap(): VersionMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STUDIO_VERSIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as VersionMap) : {};
  } catch {
    return {};
  }
}

function writeVersionMap(map: VersionMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDIO_VERSIONS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // If quota exceeded, prune oldest snapshots across projects and retry once
    try {
      const pruned: VersionMap = {};
      for (const [pid, list] of Object.entries(map)) {
        if (Array.isArray(list) && list.length > 0) {
          pruned[pid] = list.slice(0, 6);
        }
      }
      window.localStorage.setItem(STUDIO_VERSIONS_STORAGE_KEY, JSON.stringify(pruned));
    } catch {}
  }
}

export function getProjectVersions(projectId: string): CodeProjectVersion[] {
  if (!projectId) return [];
  const map = readVersionMap();
  const list = map[projectId];
  return Array.isArray(list) ? list : [];
}

export function saveProjectVersion(
  project: CodeProject,
  label: string
): CodeProjectVersion[] {
  if (!project || !project.id || (!project.code.trim() && (!project.files || Object.keys(project.files).length === 0))) {
    return project?.id ? getProjectVersions(project.id) : [];
  }

  const map = readVersionMap();
  const existing = Array.isArray(map[project.id]) ? map[project.id] : [];

  const serializedFiles = project.files ? JSON.stringify(project.files) : '';
  const latest = existing[0];
  const latestSerializedFiles = latest?.files ? JSON.stringify(latest.files) : '';
  if (
    latest &&
    latest.code === project.code &&
    latest.runtime === project.runtime &&
    latestSerializedFiles === serializedFiles
  ) {
    return existing;
  }

  const now = Date.now();
  const entry: CodeProjectVersion = {
    id: `ver_${now}_${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    title: project.title,
    runtime: project.runtime,
    code: project.code,
    ...(project.entryFile ? { entryFile: project.entryFile } : {}),
    ...(project.files && Object.keys(project.files).length > 0 ? { files: { ...project.files } } : {}),
    stdin: project.stdin,
    prompt: project.prompt,
    label: label.trim() || 'Ponto guardado',
    createdAt: now,
  };

  const nextList = [entry, ...existing].slice(0, MAX_VERSIONS_PER_PROJECT);
  map[project.id] = nextList;
  writeVersionMap(map);
  return nextList;
}

export function deleteSingleProjectVersion(
  projectId: string,
  versionId: string
): CodeProjectVersion[] {
  if (!projectId || !versionId) return [];
  const map = readVersionMap();
  const existing = Array.isArray(map[projectId]) ? map[projectId] : [];
  const nextList = existing.filter((v) => v.id !== versionId);
  if (nextList.length > 0) {
    map[projectId] = nextList;
  } else {
    delete map[projectId];
  }
  writeVersionMap(map);
  return nextList;
}

export function deleteProjectVersions(projectId: string): void {
  if (!projectId) return;
  const map = readVersionMap();
  if (projectId in map) {
    delete map[projectId];
    writeVersionMap(map);
  }
}
