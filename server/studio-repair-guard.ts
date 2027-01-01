import type { StudioFileMap, StudioRuntime } from '../src/types/agent.js';
import {
  findBackendFiles,
  restoreDroppedBackendFiles,
} from './studio-persistence-guard.js';

export const PROTECTED_FEATURES_PATH = '.morph/protected-features.json';

export type StudioFileLayer = 'protected' | 'backend' | 'frontend';

export function classifyStudioFileLayer(
  filePath: string,
  runtime: StudioRuntime = 'web'
): StudioFileLayer {
  const clean = String(filePath || '').trim().replace(/^\.\//, '');
  if (!clean) return 'frontend';
  if (
    clean === PROTECTED_FEATURES_PATH ||
    /(^|\/)assets\/media\./i.test(clean) ||
    (runtime === 'game3d' && /^src\/engine\//i.test(clean))
  ) {
    return 'protected';
  }
  if (
    /(^|\/)(api|backend|server|storage|store|db|database)\//i.test(clean) ||
    /(localServer|storage|persistence|backend|database|repository)\.(js|mjs|cjs|ts)$/i.test(clean) ||
    /^src\/data\/.*\.(js|mjs|ts|json)$/i.test(clean)
  ) {
    return 'backend';
  }
  return 'frontend';
}

export function isAbbreviatedOrShrunkFile(prevContent: string, nextContent: string): boolean {
  const prev = String(prevContent || '');
  const next = String(nextContent || '');
  if (!prev) return false;
  if (next.trim().length === 0) return true;
  if (prev.length > 900 && next.length < prev.length * 0.72) {
    return true;
  }
  if (
    prev.length > 1500 &&
    next.length < prev.length * 0.85 &&
    /reutilizando|existentes|resto\s+do\s+c[óo]digo|restante\s+c[óo]digo|\.\.\.\s*$/im.test(next)
  ) {
    return true;
  }
  return false;
}

export function detectErrorRequiresBackendChange(errorTrace: string): boolean {
  const text = String(errorTrace || '');
  if (!text.trim()) return false;
  return /\b(localServer|localStorage|sessionStorage|storage|persist|persistence|backend|database|db\.js|src\/api\/|src\/data\/|JSON\.parse|crud|api\/|fetch\(|store\.js|repository|export\s+.*not\s+found|does\s+not\s+provide\s+an\s+export\s+named)\b/i.test(
    text
  );
}

export interface FilteredRepairPatchesResult {
  files: StudioFileMap;
  acceptedPaths: string[];
  blockedPaths: string[];
  shrunkPaths: string[];
  restoredBackendPaths: string[];
}

export function filterAllowedRepairPatches(params: {
  beforeFiles: StudioFileMap;
  patchFiles: StudioFileMap;
  runtime: StudioRuntime;
  allowBackendChange: boolean;
  protectExistingBackendOnly?: boolean;
}): FilteredRepairPatchesResult {
  const merged: StudioFileMap = { ...params.beforeFiles };
  const backendSet = new Set(findBackendFiles(params.beforeFiles));
  const acceptedPaths: string[] = [];
  const blockedPaths: string[] = [];
  const shrunkPaths: string[] = [];

  for (const [rawPath, rawContent] of Object.entries(params.patchFiles || {})) {
    const filePath = String(rawPath || '').trim();
    const content = typeof rawContent === 'string' ? rawContent : '';
    if (!filePath) continue;

    const layer = classifyStudioFileLayer(filePath, params.runtime);
    const isBackendFile = layer === 'backend' || backendSet.has(filePath);
    const prevContent = params.beforeFiles[filePath] ?? '';

    if (layer === 'protected') {
      blockedPaths.push(filePath);
      continue;
    }

    if (!params.allowBackendChange && isBackendFile) {
      blockedPaths.push(filePath);
      continue;
    }

    if (params.protectExistingBackendOnly && !isBackendFile && filePath in params.beforeFiles) {
      blockedPaths.push(filePath);
      continue;
    }

    if (filePath in params.beforeFiles && content === prevContent) {
      continue;
    }

    if (filePath in params.beforeFiles && isAbbreviatedOrShrunkFile(prevContent, content)) {
      shrunkPaths.push(filePath);
      continue;
    }

    merged[filePath] = content;
    acceptedPaths.push(filePath);
  }

  const restored = restoreDroppedBackendFiles(params.beforeFiles, merged);

  return {
    files: restored.files,
    acceptedPaths,
    blockedPaths,
    shrunkPaths,
    restoredBackendPaths: restored.restoredPaths,
  };
}

export interface RepairOutcomeEvaluation {
  accept: boolean;
  reason: string;
}

export function evaluateRepairOutcome(params: {
  beforeOk: boolean;
  afterOk: boolean;
  beforeAuditErrors?: number;
  afterAuditErrors?: number;
  backendAuditOk: boolean;
  beforeScore?: number;
  afterScore?: number;
  beforeDefects?: number;
  afterDefects?: number;
  criticalFixed?: boolean;
  mode: 'compile' | 'runtime_fix' | 'visual_polish' | 'functional_repair';
}): RepairOutcomeEvaluation {
  if (!params.backendAuditOk) {
    return {
      accept: false,
      reason: 'A tentativa alterou ou removeu chaves de dados ou funções do backend.',
    };
  }

  if (params.beforeOk && !params.afterOk) {
    return {
      accept: false,
      reason: 'A tentativa introduziu um erro de compilação que não existia.',
    };
  }

  if (params.mode === 'visual_polish') {
    const beforeScore = params.beforeScore ?? 0;
    const afterScore = params.afterScore ?? 0;
    if (afterScore < beforeScore) {
      return {
        accept: false,
        reason: `A qualidade visual desceu (${beforeScore} → ${afterScore}/100).`,
      };
    }
    if (afterScore > beforeScore) {
      return { accept: true, reason: `Qualidade visual melhorada (${beforeScore} → ${afterScore}/100).` };
    }
    if (params.criticalFixed) {
      return { accept: true, reason: 'Defeito visual crítico corrigido sem perda de pontuação.' };
    }
    return { accept: false, reason: 'O polimento visual não trouxe melhoria mensurável.' };
  }

  if (params.mode === 'functional_repair') {
    const beforeScore = params.beforeScore ?? 0;
    const afterScore = params.afterScore ?? 0;
    if (afterScore < beforeScore) {
      return {
        accept: false,
        reason: `A pontuação funcional desceu (${beforeScore} → ${afterScore}/100).`,
      };
    }
    if (afterScore > beforeScore || params.criticalFixed) {
      return { accept: true, reason: `Funcionalidade melhorada (${beforeScore} → ${afterScore}/100).` };
    }
    const bd = params.beforeDefects ?? 0;
    const ad = params.afterDefects ?? bd;
    if (ad < bd) {
      return { accept: true, reason: 'Reduziu defeitos funcionais sem regressões.' };
    }
    return { accept: false, reason: 'A tentativa não melhorou os testes funcionais.' };
  }

  // compile or runtime_fix
  if (!params.beforeOk && params.afterOk) {
    return { accept: true, reason: 'Erro de compilação resolvido.' };
  }

  if (params.beforeOk && params.afterOk) {
    const beforeErrs = params.beforeAuditErrors ?? 0;
    const afterErrs = params.afterAuditErrors ?? beforeErrs;
    if (afterErrs > beforeErrs) {
      return {
        accept: false,
        reason: `A tentativa aumentou o número de erros (${beforeErrs} → ${afterErrs}).`,
      };
    }
    if (params.mode === 'runtime_fix') {
      return { accept: true, reason: 'Correção aplicada mantendo compilação limpa e backend intacto.' };
    }
    if (afterErrs < beforeErrs) {
      return { accept: true, reason: 'Reduziu erros de auditoria sem regressões.' };
    }
  }

  if (!params.beforeOk && !params.afterOk) {
    return {
      accept: false,
      reason: 'A tentativa não resolveu o erro de compilação.',
    };
  }

  return { accept: true, reason: 'Alteração segura validada.' };
}

export function isFatalRuntimeErrorMessage(message: string): boolean {
  const msg = String(message || '').trim();
  if (!msg) return false;
  // Ignore harmless resource/network/media/CORS/warning noise that should never trigger AI rewrites
  if (
    /favicon|ResizeObserver|Failed to load resource|ERR_BLOCKED_BY_CLIENT|fonts\.googleapis|gstatic|unsplash|picsum|Mixed Content|AbortError|Non-Error promise rejection/i.test(
      msg
    )
  ) {
    return false;
  }
  return /\b(Uncaught|TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|is not a function|is not defined|Cannot read properties of (?:null|undefined)|Cannot set properties of (?:null|undefined)|Unexpected token|Unexpected end of input)\b/i.test(
    msg
  );
}
