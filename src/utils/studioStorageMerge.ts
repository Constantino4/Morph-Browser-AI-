export const STUDIO_STORAGE_MAX_BYTES = 262144; // 256 KB per project
export const STUDIO_STORAGE_MAX_KEYS = 200;
export const STUDIO_STORAGE_INTERNAL_KEYS = new Set([
  '__morph_storage_probe__',
  '__morph_pub_vid__',
]);

export type StudioStorageSnapshot = Record<string, string>;

export function isValidStudioProjectId(rawId: unknown): boolean {
  if (typeof rawId !== 'string') return false;
  const clean = rawId.trim();
  if (clean.length < 2 || clean.length > 120) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(clean);
}

export function sanitizeStorageSnapshot(
  raw: unknown,
  maxBytes: number = STUDIO_STORAGE_MAX_BYTES
): StudioStorageSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: StudioStorageSnapshot = {};
  let count = 0;

  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= STUDIO_STORAGE_MAX_KEYS) break;
    if (typeof k !== 'string' || !k || k.length > 160) continue;
    if (STUDIO_STORAGE_INTERNAL_KEYS.has(k)) continue;
    if (typeof v !== 'string') continue;
    out[k] = v;
    count++;
  }

  try {
    const encoded = JSON.stringify(out);
    if (encoded.length > maxBytes) return null;
  } catch {
    return null;
  }

  return out;
}

export interface MergeStoredStateOptions {
  /** Only allow an empty incoming snapshot or key deletions when the user explicitly called localStorage.clear() */
  explicitClear?: boolean;
  /** Keys explicitly removed via localStorage.removeItem(k) */
  removedKeys?: string[];
  maxBytes?: number;
}

/**
 * Safely merges an incoming iframe storage snapshot into the previously saved project state.
 *
 * Prevents a newly edited or freshly booted preview iframe from wiping out existing backend records
 * if it emits an empty `{}` snapshot or only touches a subset of keys.
 */
export function mergeStoredStateSafely(
  previous: StudioStorageSnapshot | null | undefined,
  incoming: StudioStorageSnapshot | null | undefined,
  options: MergeStoredStateOptions = {}
): StudioStorageSnapshot {
  const maxBytes = options.maxBytes ?? STUDIO_STORAGE_MAX_BYTES;
  const prevClean = sanitizeStorageSnapshot(previous ?? {}, maxBytes) || {};
  const nextClean = sanitizeStorageSnapshot(incoming ?? {}, maxBytes);

  if (options.explicitClear) {
    return nextClean || {};
  }

  if (!nextClean) {
    return { ...prevClean };
  }

  const incomingKeys = Object.keys(nextClean);
  const prevKeys = Object.keys(prevClean);

  // Never let an accidental empty boot snapshot erase previously stored data
  if (incomingKeys.length === 0 && prevKeys.length > 0 && !(options.removedKeys && options.removedKeys.length > 0)) {
    return { ...prevClean };
  }

  const merged: StudioStorageSnapshot = { ...prevClean };

  if (Array.isArray(options.removedKeys)) {
    for (const rk of options.removedKeys) {
      if (typeof rk === 'string' && rk in merged) {
        delete merged[rk];
      }
    }
  }

  for (const [k, v] of Object.entries(nextClean)) {
    merged[k] = v;
  }

  try {
    if (JSON.stringify(merged).length > maxBytes) {
      // If merging exceeded cap, prefer the valid incoming snapshot so recent writes stay active
      return nextClean;
    }
  } catch {
    return prevClean;
  }

  return merged;
}

/**
 * Merges server-saved snapshot with host browser localStorage snapshot.
 * Local keys take precedence because they reflect the user's most recent interaction in this tab,
 * while server-only keys fill back in after clearing browser cache or switching devices.
 */
export function hydrateStorageFromServer(
  serverSnapshot: StudioStorageSnapshot | null | undefined,
  localSnapshot: StudioStorageSnapshot | null | undefined,
  maxBytes: number = STUDIO_STORAGE_MAX_BYTES
): StudioStorageSnapshot {
  const srv = sanitizeStorageSnapshot(serverSnapshot ?? {}, maxBytes) || {};
  const loc = sanitizeStorageSnapshot(localSnapshot ?? {}, maxBytes) || {};
  return mergeStoredStateSafely(srv, loc, { maxBytes });
}
