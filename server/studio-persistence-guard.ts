import type { StudioFileMap } from '../src/types/agent';

const INTERNAL_KEY_SKIP_RE = /^(?:__morph|morph_studio_)/i;
const BACKEND_FILE_RE =
  /(?:^|\/)(?:src\/)?(?:api|backend|services|db|store)\/[^/]+\.(?:js|mjs|ts|jsx|tsx)$|(?:^|\/)(?:localServer|localDb|db|database|storage|store)\.(?:js|mjs|ts)$/i;

export interface BackendPersistenceAuditResult {
  ok: boolean;
  checkedBackendFiles: string[];
  checkedStorageKeys: string[];
  checkedExports: string[];
  missingBackendFiles: string[];
  emptiedBackendFiles: string[];
  missingStorageKeys: string[];
  missingExports: string[];
}

export function findBackendFiles(files: StudioFileMap | undefined | null): string[] {
  if (!files || typeof files !== 'object') return [];
  return Object.keys(files)
    .filter((fPath) => {
      if (/assets\/media\./i.test(fPath)) return false;
      if (/protected-features\.json$/i.test(fPath)) return false;
      return BACKEND_FILE_RE.test(fPath);
    })
    .sort();
}

export function extractStorageKeysFromCode(code: string | undefined | null): string[] {
  if (!code || typeof code !== 'string') return [];
  const keys = new Set<string>();

  // Direct localStorage/sessionStorage literal calls: getItem('k'), setItem("k", ...), removeItem(`k`)
  const directRe = /(?:localStorage|sessionStorage)\s*\.\s*(?:getItem|setItem|removeItem)\s*\(\s*(['"`])([a-zA-Z0-9_.:/-]{2,96})\1/g;
  for (const m of code.matchAll(directRe)) {
    const k = m[2];
    if (k && !INTERNAL_KEY_SKIP_RE.test(k)) {
      keys.add(k);
    }
  }

  // Constant declarations commonly used as storage keys: const STORAGE_KEY = 'crm_v1'
  const constRe =
    /\b(?:const|let|var)\s+([A-Z][A-Z0-9_]*(?:STORAGE|DB|STORE|CACHE|DATA|STATE)_KEY[A-Z0-9_]*|[A-Z][A-Z0-9_]*_KEY|STORAGE_KEY|DB_KEY|KEY_PREFIX)\s*=\s*(['"`])([a-zA-Z0-9_.:/-]{2,96})\2/g;
  for (const m of code.matchAll(constRe)) {
    const k = m[3];
    if (k && !INTERNAL_KEY_SKIP_RE.test(k)) {
      keys.add(k);
    }
  }

  return Array.from(keys).sort();
}

export function extractStorageKeysFromFiles(files: StudioFileMap | undefined | null): string[] {
  if (!files || typeof files !== 'object') return [];
  const keys = new Set<string>();
  for (const [fPath, content] of Object.entries(files)) {
    if (!/\.(?:js|mjs|ts|jsx|tsx|html)$/i.test(fPath)) continue;
    if (/assets\/media\./i.test(fPath)) continue;
    for (const k of extractStorageKeysFromCode(typeof content === 'string' ? content : '')) {
      keys.add(k);
    }
  }
  return Array.from(keys).sort();
}

export function extractBackendExports(code: string | undefined | null): string[] {
  if (!code || typeof code !== 'string') return [];
  const exportsSet = new Set<string>();

  const declRe = /\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/g;
  for (const m of code.matchAll(declRe)) {
    if (m[1]) exportsSet.add(m[1]);
  }

  const listRe = /\bexport\s*\{([^}]+)\}/g;
  for (const m of code.matchAll(listRe)) {
    const body = m[1] || '';
    for (const part of body.split(',')) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const asParts = cleaned.split(/\s+as\s+/i);
      const exportedName = (asParts[1] || asParts[0] || '').trim();
      if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(exportedName)) {
        exportsSet.add(exportedName);
      }
    }
  }

  return Array.from(exportsSet).sort();
}

export function buildBackendPersistenceContractBlock(files: StudioFileMap | undefined | null): string {
  const backendFiles = findBackendFiles(files);
  const storageKeys = extractStorageKeysFromFiles(files);
  if (backendFiles.length === 0 && storageKeys.length === 0) return '';

  const lines: string[] = [
    'CONTRATO DE PERSISTÊNCIA DO BACKEND (INVIOLÁVEL — OS DADOS DO UTILIZADOR TÊM DE SOBREVIVER À EDIÇÃO):',
  ];

  if (backendFiles.length > 0) {
    lines.push(`- Ficheiros de backend protegidos: ${backendFiles.join(', ')}`);
    const exportSummary: string[] = [];
    for (const bf of backendFiles.slice(0, 4)) {
      const exps = extractBackendExports(files?.[bf]);
      if (exps.length > 0) {
        exportSummary.push(`${bf}: [${exps.slice(0, 18).join(', ')}]`);
      }
    }
    if (exportSummary.length > 0) {
      lines.push(`- Funções/exports obrigatórios a preservar: ${exportSummary.join(' | ')}`);
    }
  }

  if (storageKeys.length > 0) {
    lines.push(`- Chaves de armazenamento IMUTÁVEIS (PROIBIDO renomear, apagar ou trocar sufixo _v1 -> _v2): ${storageKeys.slice(0, 20).join(', ')}`);
  }

  lines.push(
    '- Ao adicionar novos campos, usa valores por omissão seguros ao ler registos antigos (ex.: item.novoCampo ?? "") em vez de limpar ou reiniciar a base de dados.',
    '- PROIBIDO substituir registos guardados no localStorage pelos dados de exemplo iniciais quando já existir informação guardada!',
    '- PROIBIDO apagar ou esvaziar ficheiros de backend existentes (ex.: src/api/localServer.js).'
  );

  return lines.join('\n');
}

export function auditBackendPersistenceAfterEdit(
  beforeFiles: StudioFileMap,
  afterFiles: StudioFileMap
): BackendPersistenceAuditResult {
  const checkedBackendFiles = findBackendFiles(beforeFiles);
  const checkedStorageKeys = extractStorageKeysFromFiles(beforeFiles);
  const checkedExportsSet = new Set<string>();

  for (const bf of checkedBackendFiles) {
    for (const exp of extractBackendExports(beforeFiles[bf])) {
      checkedExportsSet.add(`${bf}:${exp}`);
    }
  }

  const missingBackendFiles: string[] = [];
  const emptiedBackendFiles: string[] = [];

  for (const bf of checkedBackendFiles) {
    if (!(bf in afterFiles)) {
      missingBackendFiles.push(bf);
      continue;
    }
    const beforeLen = String(beforeFiles[bf] || '').trim().length;
    const afterLen = String(afterFiles[bf] || '').trim().length;
    if (beforeLen >= 80 && afterLen < 40) {
      emptiedBackendFiles.push(bf);
    }
  }

  const afterCombinedCode = Object.entries(afterFiles)
    .filter(([fPath]) => /\.(?:js|mjs|ts|jsx|tsx|html)$/i.test(fPath) && !/assets\/media\./i.test(fPath))
    .map(([, content]) => content)
    .join('\n');

  const missingStorageKeys = checkedStorageKeys.filter((k) => !afterCombinedCode.includes(k));

  const missingExports: string[] = [];
  for (const bf of checkedBackendFiles) {
    const afterCode = afterFiles[bf];
    if (!afterCode) continue;
    const afterExports = new Set(extractBackendExports(afterCode));
    for (const exp of extractBackendExports(beforeFiles[bf])) {
      if (!afterExports.has(exp)) {
        missingExports.push(`${bf}:${exp}`);
      }
    }
  }

  const ok =
    missingBackendFiles.length === 0 &&
    emptiedBackendFiles.length === 0 &&
    missingStorageKeys.length === 0 &&
    missingExports.length === 0;

  return {
    ok,
    checkedBackendFiles,
    checkedStorageKeys,
    checkedExports: Array.from(checkedExportsSet),
    missingBackendFiles,
    emptiedBackendFiles,
    missingStorageKeys,
    missingExports,
  };
}

export function restoreDroppedBackendFiles(
  beforeFiles: StudioFileMap,
  afterFiles: StudioFileMap
): { files: StudioFileMap; restoredPaths: string[] } {
  const next: StudioFileMap = { ...afterFiles };
  const restoredPaths: string[] = [];
  for (const bf of findBackendFiles(beforeFiles)) {
    const beforeContent = String(beforeFiles[bf] || '');
    const afterContent = next[bf];
    const dropped = !(bf in next);
    const emptied =
      typeof afterContent === 'string' &&
      beforeContent.trim().length >= 80 &&
      afterContent.trim().length < 40;
    if (dropped || emptied) {
      next[bf] = beforeContent;
      restoredPaths.push(bf);
    }
  }
  return { files: next, restoredPaths };
}
