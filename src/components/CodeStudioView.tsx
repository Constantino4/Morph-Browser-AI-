import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  History,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  MousePointerClick,
  PenTool,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  StudioSketchCanvas,
  type ExportedStudioSketch,
  type Sketch2DElement,
  type Sketch3DBlock,
  type StudioSketchHandle,
} from './StudioSketchCanvas';
import { StudioAssetLibraryDrawer } from './StudioAssetLibraryDrawer';
import { StudioProtectedFeaturesPanel } from './StudioProtectedFeaturesPanel';
import { StudioPublishModal, type PublishedAppInfo } from './StudioPublishModal';
import { injectStudioPreviewNavGuard } from '../utils/studioPreviewGuard';
import {
  getProjectVersions,
  saveProjectVersion,
  deleteSingleProjectVersion,
} from '../services/studioVersions';
import {
  injectMorphAudioIntoCode,
  type StudioLanguagePreset,
} from '../services/studioAssets';
import {
  buildStudioFileTree,
  getDefaultEntryFileForRuntime,
  getSortedStudioFilePaths,
  normalizeStudioFilePath,
  resolveProjectFiles,
  type StudioFileTreeNode,
} from '../utils/studioFiles';
import {
  PROTECTED_FEATURES_FILE_PATH,
  detectProjectFeatures,
  mergeProtectedFeatures,
  parseProtectedFeaturesJson,
  serializeProtectedFeaturesJson,
  type ProtectedFeature,
} from '../utils/studioProtection';
import {
  STUDIO_STORAGE_MAX_BYTES,
  hydrateStorageFromServer,
  mergeStoredStateSafely,
  sanitizeStorageSnapshot,
  type StudioStorageSnapshot,
} from '../utils/studioStorageMerge';
import type {
  CodeProject,
  CodeProjectVersion,
  SitePermissionSetting,
  StudioFileMap,
  StudioRunResult,
  StudioRuntime,
  StudioSelectedElement,
  StudioTemplate,
  StudioVisualQaReport,
  StudioFunctionalContract,
  StudioFunctionalQaReport,
} from '../types/agent';
import { getMicrophoneBlockedMessage } from '../utils/sitePermissions';

interface StudioDiagnosticIssueItem {
  id: string;
  severity: 'error' | 'warning';
  source: 'compile' | 'static' | 'runtime' | 'dom';
  message: string;
  filePath?: string;
}

interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error' | 'runtime_error';
  message: string;
  timestamp: number;
}

interface CodeStudioViewProps {
  projects: CodeProject[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (project: CodeProject) => void;
  onUpdateProject: (project: CodeProject) => void;
  onDeleteProject: (id: string) => void;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  isAuthenticated?: boolean;
  onSyncCloudProject?: (project: CodeProject) => Promise<void>;
  isVoiceActive?: boolean;
  onToggleVoice?: () => void;
  microphonePermission?: SitePermissionSetting;
}

const RUNTIME_OPTIONS: Array<{ id: StudioRuntime; label: string; shortLabel: string; ext: string }> = [
  { id: 'web', label: 'App Web / Site (HTML/JS)', shortLabel: 'Web', ext: 'html' },
  { id: 'python', label: 'Python 3', shortLabel: 'Python', ext: 'py' },
  { id: 'javascript', label: 'Node.js (JS)', shortLabel: 'Node.js', ext: 'mjs' },
  { id: 'typescript', label: 'TypeScript', shortLabel: 'TypeScript', ext: 'ts' },
  { id: 'c', label: 'C (GCC)', shortLabel: 'C', ext: 'c' },
  { id: 'cpp', label: 'C++17 (G++)', shortLabel: 'C++17', ext: 'cpp' },
  { id: 'bash', label: 'Bash Script', shortLabel: 'Bash', ext: 'sh' },
];

const STREAM_INACTIVITY_TIMEOUT_MS = 95_000;
const STREAM_CEILING_TIMEOUT_MS = 420_000;
const FIX_CLIENT_TIMEOUT_MS = 40_000;
const RUN_CLIENT_TIMEOUT_MS = 18_000;

interface BuildStepItem {
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'failed';
}

function isPreviewMode(runtime: StudioRuntime): boolean {
  return runtime === 'game3d' || runtime === 'game2d' || runtime === 'web';
}

function getRuntimeShortLabel(runtime: StudioRuntime): string {
  return RUNTIME_OPTIONS.find((r) => r.id === runtime)?.shortLabel || runtime;
}

const STUDIO_GLB_CACHE = new Map<string, Promise<ArrayBuffer | null>>();

function fetchStudioGlbCached(fileName: string): Promise<ArrayBuffer | null> {
  const safe = String(fileName || '').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!/\.glb$/i.test(safe)) return Promise.resolve(null);
  const existing = STUDIO_GLB_CACHE.get(safe);
  if (existing) return existing;
  const p = fetch(`/studio-models/${encodeURIComponent(safe)}`)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  STUDIO_GLB_CACHE.set(safe, p);
  return p;
}

function getRuntimeExt(runtime: StudioRuntime): string {
  return RUNTIME_OPTIONS.find((r) => r.id === runtime)?.ext || 'txt';
}

function shouldModifyActiveProject(
  prompt: string,
  activeProject: CodeProject | null,
  isNewDraftMode: boolean,
  hasSelectedElement = false
): boolean {
  if (!activeProject || isNewDraftMode) return false;
  if (activeProject.id.startsWith('tpl_')) return false;
  if (hasSelectedElement) return true;

  const trimmed = prompt.trim();
  const wantsBrandNewProject =
    /\b(novo\s+projeto|nova\s+cria[çc][ãa]o|come[çc]ar\s+do\s+zero|do\s+zero|cria\s+outro|crie\s+outro|faz\s+outro|cria\s+um\s+novo|crie\s+um\s+novo|faz\s+um\s+novo|gera\s+um\s+novo|substitui\s+tudo)\b/i.test(
      trimmed
    );

  if (wantsBrandNewProject) return false;

  const referencesCurrentProject =
    /\b(neste|nesta|nesse|nessa|deste|desta|atual|atualmente|aqui|agora\s+(?:muda|altera|corrige|adiciona|coloca)|no\s+preview|no\s+site|na\s+loja|no\s+jogo|no\s+app|altera|altere|muda|mude|troca|troque|corrige|corrija|conserta|repara|adiciona|adicione|acrescenta|coloca|insere|remove|remova|tira|melhora|ajusta|faz\s+funcionar)\b/i.test(
      trimmed
    );

  const asksToBuildNewDomainProduct =
    /\b(cria|crie|faz|fa[çc]a|desenvolva|desenvolve|constr[óo]i|construa|gera|gere|monta|monte|quero)\s+(?:um|uma)\s+(?:novo|nova|loja|site|website|web\s*app|p[áa]gina|landing|app|aplica[çc][ãa]o|aplicativo|plataforma|sistema|portal|dashboard|painel|crm|erp|saas|jogo|game|clone|e-?commerce|marketplace|chat|chatbot|rede\s+social|portf[óo]lio)\b/i.test(
      trimmed
    ) ||
    /\b(inspirad[oa]\s+n?[aeo]|estilo\s+d[aeo]|igual\s+a[oe]?)\s+[a-z0-9]/i.test(trimmed);

  if (asksToBuildNewDomainProduct && !/\b(neste|nesta|atual|aqui|este\s+projeto|esta\s+loja|este\s+site|este\s+jogo|este\s+app)\b/i.test(trimmed)) {
    return false;
  }

  if (referencesCurrentProject) return true;

  return true;
}

export const CodeStudioView: React.FC<CodeStudioViewProps> = ({
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  apiFetch,
  onSyncCloudProject,
  isVoiceActive = false,
  onToggleVoice,
  microphonePermission = 'ask',
}) => {
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const [viewTab, setViewTab] = useState<'preview' | 'code' | 'sketch'>('preview');
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [isNewDraftMode, setIsNewDraftMode] = useState(false);

  // Persistent Drawing Mode (2D & 3D) state across tab switches
  const [sketchMode, setSketchMode] = useState<'2d' | '3d'>('2d');
  const [sketchElements2D, setSketchElements2D] = useState<Sketch2DElement[]>([]);
  const [sketchBlocks3D, setSketchBlocks3D] = useState<Sketch3DBlock[]>([]);
  const sketchCanvasRef = useRef<StudioSketchHandle | null>(null);

  // Prompt & execution state
  const [agentPrompt, setAgentPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [buildSteps, setBuildSteps] = useState<BuildStepItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isAutoRepairing, setIsAutoRepairing] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  // Runtime Preview & Terminal state
  const [compiledHtml, setCompiledHtml] = useState<string>('');
  const [previewRunKey, setPreviewRunKey] = useState(0);
  const [runResult, setRunResult] = useState<StudioRunResult | null>(null);
  const [runtimeErrorBanner, setRuntimeErrorBanner] = useState<string | null>(null);
  const [studioIssues, setStudioIssues] = useState<StudioDiagnosticIssueItem[]>([]);
  const [showIssuesList, setShowIssuesList] = useState(false);
  const [visualQaByProject, setVisualQaByProject] = useState<Record<string, StudioVisualQaReport>>({});
  const [showVisualQaDetails, setShowVisualQaDetails] = useState(false);
  const [functionalQaByProject, setFunctionalQaByProject] = useState<Record<string, StudioFunctionalQaReport>>({});
  const [functionalContractByProject, setFunctionalContractByProject] = useState<Record<string, StudioFunctionalContract>>({});
  const [showFunctionalQaDetails, setShowFunctionalQaDetails] = useState(false);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showStdinBox, setShowStdinBox] = useState(false);

  // Version History, Protected Features, Direct Preview Element Selector, & Asset Library
  const [projectVersions, setProjectVersions] = useState<CodeProjectVersion[]>([]);
  const [showVersionsMenu, setShowVersionsMenu] = useState(false);
  const [showProtectedMenu, setShowProtectedMenu] = useState(false);
  const [protectedFeatures, setProtectedFeatures] = useState<ProtectedFeature[]>([]);
  const [missingProtectedWarning, setMissingProtectedWarning] = useState<string[]>([]);
  const [isInspectingPreview, setIsInspectingPreview] = useState(false);
  const [selectedPreviewElement, setSelectedPreviewElement] = useState<StudioSelectedElement | null>(null);
  const [showAssetLibrary, setShowAssetLibrary] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishedSlugByProject, setPublishedSlugByProject] = useState<Record<string, string>>({});
  const [starterTemplates, setStarterTemplates] = useState<StudioTemplate[]>([]);

  // Multi-file Code Explorer state
  const resolvedWorkspace = useMemo(() => resolveProjectFiles(activeProject), [activeProject]);
  const workspaceFilePaths = useMemo(
    () => getSortedStudioFilePaths(resolvedWorkspace.files, resolvedWorkspace.entryFile),
    [resolvedWorkspace]
  );
  const workspaceFileTree = useMemo(
    () => buildStudioFileTree(resolvedWorkspace.files, resolvedWorkspace.entryFile),
    [resolvedWorkspace]
  );
  const workspaceFingerprint = useMemo(
    () =>
      workspaceFilePaths
        .map((p) => `${p}:${(resolvedWorkspace.files[p] || '').length}`)
        .join('|'),
    [workspaceFilePaths, resolvedWorkspace.files]
  );

  const [selectedFilePath, setSelectedFilePath] = useState<string>(resolvedWorkspace.entryFile);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    styles: true,
    src: true,
    'src/data': true,
    'src/api': true,
    'src/game': true,
    'src/engine': true,
    'src/shaders': true,
    'src/assets': false,
  });
  const [showMobileFilesDrawer, setShowMobileFilesDrawer] = useState(false);
  const [isAddingNewFile, setIsAddingNewFile] = useState(false);
  const [newFilePathInput, setNewFilePathInput] = useState('');
  const [lastTouchedFiles, setLastTouchedFiles] = useState<string[]>([]);

  const activeFilePath =
    selectedFilePath && selectedFilePath in resolvedWorkspace.files
      ? selectedFilePath
      : resolvedWorkspace.entryFile;
  const activeFileContent = resolvedWorkspace.files[activeFilePath] ?? activeProject?.code ?? '';

  const [serverStorageVersion, setServerStorageVersion] = useState(0);
  const latestAppStorageByProjectRef = useRef<Map<string, StudioStorageSnapshot>>(new Map());
  const serverStorageSyncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const previewSrcDoc = useMemo(() => {
    if (!compiledHtml) return '';
    const scripts: string[] = [];
    if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
      scripts.push(`<script>window.__MORPH_ASSET_BASE__=${JSON.stringify(window.location.origin)};</script>`);
    }
    if (typeof window !== 'undefined' && activeProject?.id) {
      try {
        let seedObj: StudioStorageSnapshot | null =
          latestAppStorageByProjectRef.current.get(activeProject.id) ?? null;
        if (!seedObj) {
          const rawSaved = window.localStorage.getItem(`morph_studio_app_state_${activeProject.id}`);
          if (rawSaved && rawSaved.length <= STUDIO_STORAGE_MAX_BYTES) {
            seedObj = sanitizeStorageSnapshot(JSON.parse(rawSaved), STUDIO_STORAGE_MAX_BYTES);
            if (seedObj) {
              latestAppStorageByProjectRef.current.set(activeProject.id, seedObj);
            }
          }
        }
        if (seedObj && Object.keys(seedObj).length > 0) {
          scripts.push(`<script>window.__MORPH_INITIAL_STORAGE__=${JSON.stringify(seedObj)};</script>`);
        }
      } catch {
        // ignore invalid or unavailable localStorage
      }
    }
    if (scripts.length === 0) return injectStudioPreviewNavGuard(compiledHtml);
    const injected = scripts.join('\n');
    const withHostScripts = /<head[^>]*>/i.test(compiledHtml)
      ? compiledHtml.replace(/<head([^>]*)>/i, `<head$1>\n${injected}`)
      : `${injected}\n${compiledHtml}`;
    return injectStudioPreviewNavGuard(withHostScripts);
  }, [compiledHtml, activeProject?.id, previewRunKey, serverStorageVersion]);

  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const fullscreenIframeRef = useRef<HTMLIFrameElement | null>(null);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const autoFixRemainingRef = useRef<number>(0);
  const autoFixInFlightRef = useRef<boolean>(false);
  const previewStartTimeRef = useRef<number>(0);
  const latestActiveProjectRef = useRef<CodeProject | null>(activeProject);
  latestActiveProjectRef.current = activeProject;

  const agentAbortRef = useRef<AbortController | null>(null);
  const pollJobAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const userCancelledRef = useRef<boolean>(false);
  const streamAbortReasonRef = useRef<'user' | 'timeout' | null>(null);
  const runAbortRef = useRef<AbortController | null>(null);
  const inFlightRunSigRef = useRef<string | null>(null);
  const fixAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);
  const lastCompiledSignatureRef = useRef<string>('');
  const codeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync version snapshots, default active file & clear transient inspect target when switching project
  useEffect(() => {
    setProjectVersions(activeProject?.id ? getProjectVersions(activeProject.id) : []);
    setRuntimeErrorBanner(null);
    setStudioIssues([]);
    setShowIssuesList(false);
    setShowVisualQaDetails(false);
    setShowFunctionalQaDetails(false);
    setSelectedPreviewElement(null);
    setIsInspectingPreview(false);
    setShowVersionsMenu(false);
    setShowProtectedMenu(false);
    setMissingProtectedWarning([]);
    setLastTouchedFiles([]);
    setIsAddingNewFile(false);
    setNewFilePathInput('');
    setShowMobileFilesDrawer(false);
    if (activeProject) {
      const resolved = resolveProjectFiles(activeProject);
      setSelectedFilePath(resolved.entryFile);
      const savedFeatures = parseProtectedFeaturesJson(resolved.files[PROTECTED_FEATURES_FILE_PATH]);
      const detected = detectProjectFeatures(resolved.files, activeProject.runtime);
      setProtectedFeatures(mergeProtectedFeatures(savedFeatures, detected));
    } else {
      setProtectedFeatures([]);
    }
  }, [activeProject?.id]);

  // Hydrate Studio project backend data from persistent server storage when switching/opening projects
  useEffect(() => {
    const projId = activeProject?.id;
    if (!projId) return;
    let cancelled = false;
    let localSnap: StudioStorageSnapshot = latestAppStorageByProjectRef.current.get(projId) || {};
    if (Object.keys(localSnap).length === 0 && typeof window !== 'undefined') {
      try {
        const rawLocal = window.localStorage.getItem(`morph_studio_app_state_${projId}`);
        if (rawLocal && rawLocal.length <= STUDIO_STORAGE_MAX_BYTES) {
          localSnap = sanitizeStorageSnapshot(JSON.parse(rawLocal), STUDIO_STORAGE_MAX_BYTES) || {};
          if (Object.keys(localSnap).length > 0) {
            latestAppStorageByProjectRef.current.set(projId, localSnap);
          }
        }
      } catch {
        // ignore invalid local cache
      }
    }
    void apiFetch(`/api/studio/data/${encodeURIComponent(projId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !data.storage) return;
        const serverSnap = sanitizeStorageSnapshot(data.storage, STUDIO_STORAGE_MAX_BYTES) || {};
        if (Object.keys(serverSnap).length === 0) return;
        const currentLocal = latestAppStorageByProjectRef.current.get(projId) || localSnap;
        const hydrated = hydrateStorageFromServer(serverSnap, currentLocal, STUDIO_STORAGE_MAX_BYTES);
        const addedFromServer = Object.keys(hydrated).some(
          (k) => !(k in currentLocal) || (currentLocal[k] === '' && hydrated[k] !== '')
        );
        latestAppStorageByProjectRef.current.set(projId, hydrated);
        try {
          window.localStorage.setItem(`morph_studio_app_state_${projId}`, JSON.stringify(hydrated));
        } catch {
          // ignore quota errors
        }
        if (addedFromServer) {
          setServerStorageVersion((v) => v + 1);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeProject?.id, apiFetch]);

  // Keep auto-detected protected features refreshed whenever project files change
  useEffect(() => {
    if (!activeProject) return;
    const saved = parseProtectedFeaturesJson(resolvedWorkspace.files[PROTECTED_FEATURES_FILE_PATH]);
    const detected = detectProjectFeatures(resolvedWorkspace.files, activeProject.runtime);
    setProtectedFeatures((prev) => mergeProtectedFeatures(saved.length > 0 ? saved : prev, detected));
  }, [activeProject?.id, workspaceFingerprint]);

  // Keep selectedFilePath valid if files map mutates
  useEffect(() => {
    if (!activeProject) return;
    if (!selectedFilePath || !(selectedFilePath in resolvedWorkspace.files)) {
      setSelectedFilePath(resolvedWorkspace.entryFile);
    }
  }, [activeProject, selectedFilePath, resolvedWorkspace]);

  // Sync inspect mode with active preview iframe
  useEffect(() => {
    try {
      previewIframeRef.current?.contentWindow?.postMessage(
        { source: 'morph-studio-host', type: 'set_inspect_mode', enabled: isInspectingPreview },
        '*'
      );
    } catch {}
  }, [isInspectingPreview, compiledHtml]);

  // Fetch studio starter templates once
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/studio/templates')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.templates)) {
          setStarterTemplates(data.templates);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiFetch]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      agentAbortRef.current?.abort();
      runAbortRef.current?.abort();
      fixAbortRef.current?.abort();
      if (codeDebounceRef.current) clearTimeout(codeDebounceRef.current);
      try {
        recognitionRef.current?.stop?.();
      } catch {}
    };
  }, []);

  const executeProjectImmediately = useCallback(
    async (proj: CodeProject, forceFreshServerRun = false) => {
      if (!proj) return;
      const resolved = resolveProjectFiles(proj);
      const hasAnyContent = Object.values(resolved.files).some((v) => v.trim().length > 0);
      if (!proj.code.trim() && !hasAnyContent) return;

      const filesLengthSum = Object.values(resolved.files).reduce((s, v) => s + v.length, 0);
      const sig = `${proj.id}:${proj.runtime}:${Object.keys(resolved.files).length}:${filesLengthSum}:${proj.updatedAt}:${proj.stdin || ''}`;

      if (!forceFreshServerRun && inFlightRunSigRef.current === sig && runAbortRef.current && !runAbortRef.current.signal.aborted) {
        return;
      }

      runAbortRef.current?.abort();
      const controller = new AbortController();
      runAbortRef.current = controller;
      inFlightRunSigRef.current = sig;
      const timer = setTimeout(() => controller.abort(), RUN_CLIENT_TIMEOUT_MS);

      setRuntimeErrorBanner(null);

      if (isPreviewMode(proj.runtime)) {
        if (!forceFreshServerRun && sig === lastCompiledSignatureRef.current && compiledHtml) {
          clearTimeout(timer);
          inFlightRunSigRef.current = null;
          setIsRunning(false);
          return;
        }
        setIsRunning(true);
        try {
          const res = await apiFetch('/api/studio/compile-preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              runtime: proj.runtime,
              code: resolved.files[resolved.entryFile] ?? proj.code,
              files: resolved.files,
              entryFile: resolved.entryFile,
            }),
            signal: controller.signal,
          });
          const data = await res.json();
          if (!controller.signal.aborted && data?.html) {
            lastCompiledSignatureRef.current = sig;
            previewStartTimeRef.current = Date.now();
            setCompiledHtml(data.html);
            setPreviewRunKey((k) => k + 1);
            const staticAudit: StudioDiagnosticIssueItem[] = Array.isArray(data.auditIssues) ? data.auditIssues : [];
            setStudioIssues(staticAudit);
            if (data.compileError) {
              setRuntimeErrorBanner(String(data.compileError));
            }
          }
        } catch (err: any) {
          if (err?.name !== 'AbortError') {
            setStatusNotice({ text: 'Não foi possível preparar o preview agora.', tone: 'error' });
          }
        } finally {
          clearTimeout(timer);
          if (runAbortRef.current === controller) {
            inFlightRunSigRef.current = null;
            setIsRunning(false);
          }
        }
      } else {
        // Server language (Python, Node, TS, C, C++, Bash)
        setCompiledHtml('');
        if (
          !forceFreshServerRun &&
          proj.lastOutput !== undefined &&
          proj.lastOutput !== '' &&
          proj.lastExitCode !== null &&
          proj.lastExitCode !== undefined
        ) {
          clearTimeout(timer);
          inFlightRunSigRef.current = null;
          setIsRunning(false);
          setRunResult({
            ok: proj.lastExitCode === 0,
            runtime: proj.runtime,
            mode: 'server',
            stdout: proj.lastExitCode === 0 ? proj.lastOutput : '',
            stderr: proj.lastExitCode !== 0 ? proj.lastOutput : '',
            exitCode: proj.lastExitCode ?? 0,
            durationMs: proj.lastDurationMs ?? 0,
          });
          return;
        }

        setIsRunning(true);
        try {
          const res = await apiFetch('/api/studio/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              runtime: proj.runtime,
              code: resolved.files[resolved.entryFile] ?? proj.code,
              files: resolved.files,
              entryFile: resolved.entryFile,
              stdin: proj.stdin || '',
            }),
            signal: controller.signal,
          });
          const result: StudioRunResult = await res.json();
          if (controller.signal.aborted) return;
          setRunResult(result);

          const combinedOutput = result.ok
            ? result.stdout
            : result.stderr || result.compileError || 'Erro na execução.';
          const updated: CodeProject = {
            ...proj,
            lastOutput: combinedOutput.slice(0, 16000),
            lastExitCode: result.exitCode ?? (result.ok ? 0 : 1),
            lastDurationMs: result.durationMs,
            updatedAt: Date.now(),
          };
          onUpdateProject(updated);
          void onSyncCloudProject?.(updated);
        } catch (err: any) {
          if (err?.name !== 'AbortError') {
            setStatusNotice({ text: err?.message || 'Erro ao executar o código.', tone: 'error' });
          }
        } finally {
          clearTimeout(timer);
          if (runAbortRef.current === controller) {
            inFlightRunSigRef.current = null;
            setIsRunning(false);
          }
        }
      }
    },
    [apiFetch, compiledHtml, onSyncCloudProject, onUpdateProject]
  );

  // Auto-run / auto-compile immediately when switching project, changing runtime, or receiving external updates while viewing Preview
  useEffect(() => {
    if (!activeProject) {
      setCompiledHtml('');
      setRunResult(null);
      return;
    }
    if (viewTab === 'code' || viewTab === 'sketch') return;
    setRuntimeErrorBanner(null);
    void executeProjectImmediately(activeProject, false);
  }, [activeProject?.id, activeProject?.runtime, workspaceFingerprint, viewTab]);

  // Trigger bounded automatic repair on iframe runtime error
  const triggerBoundedAiFix = useCallback(
    async (targetProj: CodeProject, errorTrace: string) => {
      if (autoFixInFlightRef.current) return;
      autoFixInFlightRef.current = true;
      fixAbortRef.current?.abort();
      const controller = new AbortController();
      fixAbortRef.current = controller;
      const timer = setTimeout(() => controller.abort(), FIX_CLIENT_TIMEOUT_MS);

      setIsAutoRepairing(true);
      setStatusNotice({ text: 'A ajustar um detalhe detetado no preview...', tone: 'info' });

      try {
        const resolved = resolveProjectFiles(targetProj);
        const fixRes = await apiFetch('/api/studio/fix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            runtime: targetProj.runtime,
            code: resolved.files[resolved.entryFile] ?? targetProj.code,
            files: resolved.files,
            entryFile: resolved.entryFile,
            errorTrace,
            originalPrompt: targetProj.prompt,
            stdin: targetProj.stdin,
          }),
          signal: controller.signal,
        });
        const fixed = await fixRes.json();
        if (!controller.signal.aborted && fixRes.ok && (fixed.code || fixed.files)) {
          if (fixed.rejected || fixed.improved === false || fixed.runResult?.ok === false) {
            setStatusNotice({
              text:
                fixed.reason ||
                'Mantive a versão atual porque a tentativa de correção não melhorou o projeto.',
              tone: 'info',
            });
            setTimeout(() => setStatusNotice(null), 4200);
            return;
          }
          setProjectVersions(saveProjectVersion(targetProj, 'Antes da correção'));
          const nextFiles: StudioFileMap | undefined =
            fixed.files && typeof fixed.files === 'object' ? fixed.files : targetProj.files;
          const nextEntryFile = fixed.entryFile || targetProj.entryFile || resolved.entryFile;
          const updated: CodeProject = {
            ...targetProj,
            code: fixed.code || (nextFiles ? nextFiles[nextEntryFile] : undefined) || targetProj.code,
            entryFile: nextEntryFile,
            files: nextFiles,
            updatedAt: Date.now(),
          };
          if (Array.isArray(fixed.touchedFiles) && fixed.touchedFiles.length > 0) {
            setLastTouchedFiles(fixed.touchedFiles);
          }
          onUpdateProject(updated);
          void onSyncCloudProject?.(updated);

          if (fixed.runResult?.compiledHtml) {
            const updatedResolved = resolveProjectFiles(updated);
            const lenSum = Object.values(updatedResolved.files).reduce((s, v) => s + v.length, 0);
            lastCompiledSignatureRef.current = `${updated.id}:${updated.runtime}:${Object.keys(updatedResolved.files).length}:${lenSum}:${updated.updatedAt}`;
            previewStartTimeRef.current = Date.now();
            setCompiledHtml(fixed.runResult.compiledHtml);
            setPreviewRunKey((k) => k + 1);
            setStudioIssues(Array.isArray(fixed.runResult.auditIssues) ? fixed.runResult.auditIssues : []);
          } else {
            setStudioIssues([]);
          }
          setRuntimeErrorBanner(null);
          setShowIssuesList(false);
          setStatusNotice({
            text:
              Array.isArray(fixed.touchedFiles) && fixed.touchedFiles.length > 0
                ? `Correção cirúrgica aplicada: ${fixed.touchedFiles.slice(0, 2).join(', ')}.`
                : 'Erro corrigido sem alterar o restante projeto.',
            tone: 'info',
          });
          setTimeout(() => setStatusNotice(null), 3000);
        }
      } catch {
        setStatusNotice(null);
      } finally {
        clearTimeout(timer);
        setIsAutoRepairing(false);
        autoFixInFlightRef.current = false;
      }
    },
    [apiFetch, onSyncCloudProject, onUpdateProject]
  );

  // Listen to sandboxed preview iframe runtime errors, DOM audit reports, MorphAI bridge & element selection
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const payload = ev.data;
      if (!payload) return;

      if (payload.type === 'morph-glb-ping') {
        const replyTarget = (ev.source as Window | null) || previewIframeRef.current?.contentWindow || fullscreenIframeRef.current?.contentWindow;
        replyTarget?.postMessage({ type: 'morph-glb-pong' }, '*');
        return;
      }

      if (payload.type === 'morph-request-glb' && typeof payload.fileName === 'string') {
        const replyTarget = (ev.source as Window | null) || previewIframeRef.current?.contentWindow || fullscreenIframeRef.current?.contentWindow;
        void fetchStudioGlbCached(payload.fileName).then((buf) => {
          if (!replyTarget) return;
          if (buf) {
            const copy = buf.slice(0);
            replyTarget.postMessage({ type: 'morph-glb-data', fileName: payload.fileName, buffer: copy }, '*', [copy]);
          } else {
            replyTarget.postMessage({ type: 'morph-glb-data', fileName: payload.fileName, buffer: null }, '*');
          }
        });
        return;
      }

      if (payload.source !== 'morph-studio-preview') return;

      if (payload.type === 'storage_sync' && payload.storage && typeof payload.storage === 'object' && !Array.isArray(payload.storage)) {
        const fromPreview =
          ev.source === previewIframeRef.current?.contentWindow ||
          ev.source === fullscreenIframeRef.current?.contentWindow;
        const projId = latestActiveProjectRef.current?.id;
        if (fromPreview && projId) {
          try {
            const incoming = sanitizeStorageSnapshot(payload.storage, STUDIO_STORAGE_MAX_BYTES);
            if (!incoming) return;
            let prevSnap: StudioStorageSnapshot = latestAppStorageByProjectRef.current.get(projId) || {};
            if (Object.keys(prevSnap).length === 0) {
              try {
                const rawPrev = window.localStorage.getItem(`morph_studio_app_state_${projId}`);
                if (rawPrev && rawPrev.length <= STUDIO_STORAGE_MAX_BYTES) {
                  prevSnap = sanitizeStorageSnapshot(JSON.parse(rawPrev), STUDIO_STORAGE_MAX_BYTES) || {};
                }
              } catch {
                // ignore invalid JSON
              }
            }
            const explicitClear = Boolean(payload.explicitClear);
            const removedKeys = Array.isArray(payload.removedKeys)
              ? payload.removedKeys.filter((k: unknown): k is string => typeof k === 'string')
              : [];
            const merged = mergeStoredStateSafely(prevSnap, incoming, {
              explicitClear,
              removedKeys,
              maxBytes: STUDIO_STORAGE_MAX_BYTES,
            });
            latestAppStorageByProjectRef.current.set(projId, merged);
            const serialized = JSON.stringify(merged);
            if (serialized.length <= STUDIO_STORAGE_MAX_BYTES) {
              window.localStorage.setItem(`morph_studio_app_state_${projId}`, serialized);
            }
            const prevTimer = serverStorageSyncTimersRef.current.get(projId);
            if (prevTimer) clearTimeout(prevTimer);
            if (explicitClear || removedKeys.length > 0) {
              // Flush clear/delete immediately so a subsequent setItem cannot accidentally revive deleted keys on server
              serverStorageSyncTimersRef.current.delete(projId);
              void apiFetch(`/api/studio/data/${encodeURIComponent(projId)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  storage: merged,
                  explicitClear,
                  removedKeys,
                }),
              }).catch(() => {});
            } else {
              const timer = setTimeout(() => {
                serverStorageSyncTimersRef.current.delete(projId);
                const latest = latestAppStorageByProjectRef.current.get(projId) || merged;
                void apiFetch(`/api/studio/data/${encodeURIComponent(projId)}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    storage: latest,
                    explicitClear: false,
                    removedKeys: [],
                  }),
                }).catch(() => {});
              }, 300);
              serverStorageSyncTimersRef.current.set(projId, timer);
            }
          } catch {
            // ignore quota errors
          }
        }
        return;
      }

      if (payload.type === 'ai_request' && payload.requestId) {
        const replyTarget = (ev.source as Window | null) || previewIframeRef.current?.contentWindow || fullscreenIframeRef.current?.contentWindow;
        void (async () => {
          try {
            const res = await apiFetch('/api/studio/app-ai', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: payload.prompt || '',
                systemPrompt: payload.systemPrompt || '',
                history: Array.isArray(payload.history) ? payload.history : [],
              }),
            });
            const data = await res.json();
            replyTarget?.postMessage(
              {
                source: 'morph-studio-host',
                type: 'ai_response',
                requestId: payload.requestId,
                text: res.ok ? data?.text || '' : '',
                error: res.ok ? undefined : data?.error || 'Falha na resposta da IA.',
              },
              '*'
            );
          } catch (err: any) {
            replyTarget?.postMessage(
              {
                source: 'morph-studio-host',
                type: 'ai_response',
                requestId: payload.requestId,
                error: err?.message || 'Erro de ligação com a IA.',
              },
              '*'
            );
          }
        })();
        return;
      }

      if (payload.type === 'audit_report' && Array.isArray(payload.issues)) {
        const incoming = payload.issues as StudioDiagnosticIssueItem[];
        setStudioIssues((prev) => {
          const nonDom = prev.filter((item) => item.source !== 'dom');
          const seen = new Set(nonDom.map((i) => i.id));
          const merged = [...nonDom];
          for (const item of incoming) {
            if (item && item.id && !seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        return;
      }

      if (payload.type === 'element_selected' && payload.element) {
        setSelectedPreviewElement(payload.element as StudioSelectedElement);
        setIsInspectingPreview(false);
        requestAnimationFrame(() => promptInputRef.current?.focus());
        return;
      }

      const level = payload.level;
      if (level !== 'runtime_error' && level !== 'error') return;

      const message = String(payload.message || '').slice(0, 600);
      if (!message) return;
      setRuntimeErrorBanner(message);
      setStudioIssues((prev) => {
        const key = `rt_${message.slice(0, 60)}`;
        if (prev.some((p) => p.id === key || p.message === message)) return prev;
        return [
          { id: key, severity: 'error', source: 'runtime', message },
          ...prev,
        ];
      });

      const isNoiseMessage =
        /favicon|ResizeObserver|Failed to load resource|ERR_BLOCKED_BY_CLIENT|fonts\.googleapis|gstatic|unsplash|picsum|Mixed Content|AbortError|Non-Error promise rejection/i.test(
          message
        );
      const isFatalCrash =
        level === 'runtime_error' &&
        !isNoiseMessage &&
        /\b(Uncaught|TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|is not a function|is not defined|Cannot read properties of (?:null|undefined)|Cannot set properties of (?:null|undefined)|Unexpected token|Unexpected end of input)\b/i.test(
          message
        );

      if (
        isFatalCrash &&
        autoFixRemainingRef.current > 0 &&
        !autoFixInFlightRef.current &&
        Date.now() - previewStartTimeRef.current < 6000 &&
        latestActiveProjectRef.current
      ) {
        autoFixRemainingRef.current -= 1;
        void triggerBoundedAiFix(latestActiveProjectRef.current, message);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [apiFetch, triggerBoundedAiFix]);

  const submitStudioPrompt = useCallback(
    async (
      rawPrompt: string,
      opts?: {
        forceTargetProject?: CodeProject | null;
        forceNewProject?: boolean;
        overrideSketch?: ExportedStudioSketch | null;
        preferredRuntime?: StudioRuntime | 'auto';
      }
    ) => {
      if (isGenerating) return;
      const rawText = rawPrompt.trim();

      let exportedSketch: ExportedStudioSketch | null = opts?.overrideSketch ?? null;
      if (!exportedSketch && viewTab === 'sketch' && sketchCanvasRef.current) {
        exportedSketch = await sketchCanvasRef.current.exportSketch();
      }
      const hasSketch = Boolean(exportedSketch?.hasContent && exportedSketch.imageBase64);
      const prompt =
        rawText ||
        (exportedSketch
          ? 'Converte este esboço numa aplicação Web ou site interativo e funcional.'
          : '');

      if (!prompt) return;

      agentAbortRef.current?.abort();
      pollJobAbortRef.current?.abort();
      activeJobIdRef.current = null;
      const controller = new AbortController();
      agentAbortRef.current = controller;
      userCancelledRef.current = false;
      streamAbortReasonRef.current = null;
      let currentJobId: string | null = null;
      const clearSavedJob = () => {
        try {
          if (typeof window !== 'undefined') window.sessionStorage.removeItem('morph_studio_active_job');
        } catch {}
      };
      const saveActiveJob = (jobId: string) => {
        currentJobId = jobId;
        activeJobIdRef.current = jobId;
        try {
          if (typeof window !== 'undefined') {
            window.sessionStorage.setItem(
              'morph_studio_active_job',
              JSON.stringify({ jobId, prompt, targetProjectId: targetProject?.id || null, startedAt: Date.now() })
            );
          }
        } catch {}
      };
      const pollActiveJob = async (jobId: string): Promise<'completed' | 'error' | 'aborted' | 'missing'> => {
        pollJobAbortRef.current?.abort();
        const pollCtrl = new AbortController();
        pollJobAbortRef.current = pollCtrl;
        const pollDeadline = Date.now() + STREAM_CEILING_TIMEOUT_MS;
        let consecutiveNetworkErrors = 0;

        setStatusNotice({ text: 'A retomar ligação à construção em curso...', tone: 'info' });

        while (Date.now() < pollDeadline) {
          if (pollCtrl.signal.aborted || userCancelledRef.current) return 'aborted';
          await new Promise((resolve) => setTimeout(resolve, 2500));
          if (pollCtrl.signal.aborted || userCancelledRef.current) return 'aborted';

          try {
            const pollRes = await apiFetch(`/api/studio/jobs/${encodeURIComponent(jobId)}`, {
              method: 'GET',
              signal: pollCtrl.signal,
            });
            if (pollRes.status === 404 || pollRes.status === 403) {
              clearSavedJob();
              return 'missing';
            }
            if (!pollRes.ok) {
              consecutiveNetworkErrors++;
              if (consecutiveNetworkErrors >= 8) return 'missing';
              continue;
            }
            consecutiveNetworkErrors = 0;
            const job = await pollRes.json();
            if (Array.isArray(job?.steps) && job.steps.length > 0) {
              setBuildSteps(job.steps);
            }
            if (job?.status === 'completed' && job?.result) {
              clearSavedJob();
              applyFinalResult(job.result);
              return 'completed';
            }
            if (job?.status === 'error') {
              clearSavedJob();
              setBuildSteps([]);
              setStatusNotice({
                text: job?.error || 'Não foi possível concluir agora. Tenta novamente.',
                tone: 'error',
              });
              return 'error';
            }
            if (job?.detail) {
              setStatusNotice({ text: String(job.detail), tone: 'info' });
            }
          } catch (pollErr: any) {
            if (pollErr?.name === 'AbortError' || userCancelledRef.current) return 'aborted';
            consecutiveNetworkErrors++;
            if (consecutiveNetworkErrors >= 8) return 'missing';
          }
        }
        clearSavedJob();
        return 'missing';
      };

      let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
      const resetInactivityTimer = () => {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        inactivityTimer = setTimeout(() => {
          streamAbortReasonRef.current = 'timeout';
          controller.abort();
        }, STREAM_INACTIVITY_TIMEOUT_MS);
      };
      resetInactivityTimer();

      const ceilingTimer = setTimeout(() => {
        streamAbortReasonRef.current = 'timeout';
        controller.abort();
      }, STREAM_CEILING_TIMEOUT_MS);

      const explicitProjectEdit = /\b(adiciona|acrescenta|altera|muda|corrige|neste\s+projeto|no\s+projeto\s+atual)\b/i.test(
        rawText
      );
      const targetProject = opts?.forceNewProject
        ? null
        : opts?.forceTargetProject !== undefined
          ? opts.forceTargetProject
          : (hasSketch
              ? Boolean(explicitProjectEdit && activeProject && !isNewDraftMode && !activeProject.id.startsWith('tpl_'))
              : shouldModifyActiveProject(prompt, activeProject, isNewDraftMode, Boolean(selectedPreviewElement)))
            ? activeProject
            : null;
      const shouldModifyCurrent = Boolean(targetProject);

      setIsGenerating(true);
      setRuntimeErrorBanner(null);
      setBuildSteps([
        {
          title: hasSketch
            ? 'Analisar esboço e arquitetura'
            : shouldModifyCurrent
              ? 'Preservar estrutura atual e planear alteração'
              : 'Planear arquitetura e design',
          status: 'in_progress',
        },
        { title: 'Construir sistemas e código real', status: 'pending' },
        { title: 'Compilar e validar preview', status: 'pending' },
      ]);
      setStatusNotice({
        text: hasSketch
          ? 'A analisar o teu desenho e a construir código...'
          : shouldModifyCurrent
            ? 'A aplicar apenas o que pediste mantendo a estrutura...'
            : 'A criar projeto completo...',
        tone: 'info',
      });

      const applyFinalResult = (data: any) => {
        const now = Date.now();
        const nextRuntime: StudioRuntime =
          data.runtime ||
          (shouldModifyCurrent && targetProject
            ? targetProject.runtime
            : opts?.preferredRuntime && opts.preferredRuntime !== 'auto'
              ? opts.preferredRuntime
              : 'web');
        const nextEntryFile =
          data.entryFile ||
          (shouldModifyCurrent && targetProject?.entryFile) ||
          getDefaultEntryFileForRuntime(nextRuntime);
        const nextFiles: StudioFileMap | undefined =
          data.files && typeof data.files === 'object' && Object.keys(data.files).length > 0
            ? data.files
            : shouldModifyCurrent && targetProject?.files
              ? {
                  ...targetProject.files,
                  [nextEntryFile]: data.code || targetProject.code,
                }
              : data.code
                ? { [nextEntryFile]: data.code }
                : undefined;
        const resolvedCode =
          data.code || (nextFiles ? nextFiles[nextEntryFile] : undefined) || targetProject?.code || '';

        const touched: string[] = Array.isArray(data.touchedFiles)
          ? data.touchedFiles.filter((p: unknown) => typeof p === 'string' && p.length > 0)
          : [];
        setLastTouchedFiles(touched);

        const nextOutput = data.runResult?.ok
          ? data.runResult?.stdout || ''
          : data.runResult?.stderr || data.runResult?.compileError || '';
        const explicitRename = /\b(muda\s+o\s+t[íi]tulo|renomeia|chama\s+de)\b/i.test(prompt);

        const buildSignature = (id: string, rt: StudioRuntime, filesMap: StudioFileMap | undefined, fallbackCode: string, ts: number) => {
          const map = filesMap || { [nextEntryFile]: fallbackCode };
          const lenSum = Object.values(map).reduce((s, v) => s + v.length, 0);
          return `${id}:${rt}:${Object.keys(map).length}:${lenSum}:${ts}`;
        };

        const nextFilesWithFeatures: StudioFileMap | undefined = nextFiles
          ? (() => {
              const savedFromResult = parseProtectedFeaturesJson(nextFiles[PROTECTED_FEATURES_FILE_PATH]);
              const baseList =
                Array.isArray(data.protectedFeatures) && data.protectedFeatures.length > 0
                  ? data.protectedFeatures
                  : savedFromResult.length > 0
                    ? savedFromResult
                    : protectedFeatures;
              const detectedNext = detectProjectFeatures(nextFiles, nextRuntime);
              const mergedList = mergeProtectedFeatures(baseList, detectedNext);
              setProtectedFeatures(mergedList);
              return isPreviewMode(nextRuntime) && mergedList.length > 0
                ? {
                    ...nextFiles,
                    [PROTECTED_FEATURES_FILE_PATH]: serializeProtectedFeaturesJson(mergedList),
                  }
                : nextFiles;
            })()
          : nextFiles;

        const missingList: string[] = Array.isArray(data.missingProtectedFeatures)
          ? data.missingProtectedFeatures.filter((s: unknown) => typeof s === 'string' && s.length > 0)
          : [];
        setMissingProtectedWarning(missingList);
        if (missingList.length > 0) {
          setShowProtectedMenu(true);
        }

        if (shouldModifyCurrent && targetProject) {
          setProjectVersions(
            saveProjectVersion(targetProject, `Antes de: ${prompt.slice(0, 36)}`)
          );
          const updated: CodeProject = {
            ...targetProject,
            title: explicitRename && data.title ? data.title : targetProject.title,
            runtime: nextRuntime,
            code: resolvedCode,
            entryFile: nextEntryFile,
            files: nextFilesWithFeatures,
            stdin: data.stdin ?? targetProject.stdin,
            prompt,
            lastOutput: nextOutput,
            lastExitCode: data.runResult?.exitCode ?? 0,
            lastDurationMs: data.runResult?.durationMs ?? 0,
            updatedAt: now,
          };
          autoFixRemainingRef.current = isPreviewMode(updated.runtime) ? 1 : 0;
          if (data.runResult?.compiledHtml) {
            lastCompiledSignatureRef.current = buildSignature(
              updated.id,
              updated.runtime,
              updated.files,
              updated.code,
              updated.updatedAt
            );
            previewStartTimeRef.current = Date.now();
            setCompiledHtml(data.runResult.compiledHtml);
            setPreviewRunKey((k) => k + 1);
          }
          setStudioIssues(Array.isArray(data.runResult?.auditIssues) ? data.runResult.auditIssues : []);
          setRunResult(data.runResult || null);
          onUpdateProject(updated);
          void onSyncCloudProject?.(updated);
        } else {
          const newProj: CodeProject = {
            id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
            title: data.title || 'Nova Criação',
            runtime: nextRuntime,
            code: resolvedCode,
            entryFile: nextEntryFile,
            files: nextFilesWithFeatures,
            stdin: data.stdin || '',
            prompt,
            lastOutput: nextOutput,
            lastExitCode: data.runResult?.exitCode ?? 0,
            lastDurationMs: data.runResult?.durationMs ?? 0,
            createdAt: now,
            updatedAt: now,
          };
          autoFixRemainingRef.current = isPreviewMode(newProj.runtime) ? 1 : 0;
          if (data.runResult?.compiledHtml) {
            lastCompiledSignatureRef.current = buildSignature(
              newProj.id,
              newProj.runtime,
              newProj.files,
              newProj.code,
              newProj.updatedAt
            );
            previewStartTimeRef.current = Date.now();
            setCompiledHtml(data.runResult.compiledHtml);
            setPreviewRunKey((k) => k + 1);
          }
          setStudioIssues(Array.isArray(data.runResult?.auditIssues) ? data.runResult.auditIssues : []);
          setRunResult(data.runResult || null);
          if (data.visualQa && typeof data.visualQa === 'object') {
            setVisualQaByProject((prev) => ({ ...prev, [newProj.id]: data.visualQa }));
          }
          if (data.functionalQa && typeof data.functionalQa === 'object') {
            setFunctionalQaByProject((prev) => ({ ...prev, [newProj.id]: data.functionalQa }));
          }
          if (data.functionalContract && typeof data.functionalContract === 'object') {
            setFunctionalContractByProject((prev) => ({ ...prev, [newProj.id]: data.functionalContract }));
          }
          onCreateProject(newProj);
          onSelectProject(newProj.id);
        }

        if (shouldModifyCurrent && targetProject) {
          if (data.visualQa && typeof data.visualQa === 'object') {
            setVisualQaByProject((prev) => ({ ...prev, [targetProject.id]: data.visualQa }));
          }
          if (data.functionalQa && typeof data.functionalQa === 'object') {
            setFunctionalQaByProject((prev) => ({ ...prev, [targetProject.id]: data.functionalQa }));
          }
          if (data.functionalContract && typeof data.functionalContract === 'object') {
            setFunctionalContractByProject((prev) => ({ ...prev, [targetProject.id]: data.functionalContract }));
          }
        }
        setShowVisualQaDetails(false);
        setShowFunctionalQaDetails(false);

        const primaryFocusFile =
          touched.find((f) => !f.includes('assets/media.')) || touched[0] || nextEntryFile;
        setSelectedFilePath(primaryFocusFile);
        setIsNewDraftMode(false);
        setSelectedPreviewElement(null);
        setIsInspectingPreview(false);
        setViewTab('preview');
        setAgentPrompt('');
        setBuildSteps([]);

        if (missingList.length > 0) {
          setStatusNotice({
            text: `Aviso: verifique funções protegidas (${missingList.join(', ')}). Pode restaurar a versão anterior.`,
            tone: 'error',
          });
        } else if (shouldModifyCurrent && touched.length > 0) {
          setStatusNotice({
            text: `Atualizado: ${touched.slice(0, 3).join(', ')}${touched.length > 3 ? ` (+${touched.length - 3})` : ''}`,
            tone: 'info',
          });
          setTimeout(() => setStatusNotice(null), 3500);
        } else {
          setStatusNotice(null);
        }
      };

      const existingWorkspacePayload =
        shouldModifyCurrent && targetProject ? resolveProjectFiles(targetProject) : null;

      try {
        const res = await apiFetch('/api/studio/agent/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            runtime:
              shouldModifyCurrent && targetProject
                ? targetProject.runtime
                : opts?.preferredRuntime || 'auto',
            existingCode:
              existingWorkspacePayload && targetProject
                ? existingWorkspacePayload.files[existingWorkspacePayload.entryFile] ?? targetProject.code
                : undefined,
            existingFiles: existingWorkspacePayload?.files,
            existingEntryFile: existingWorkspacePayload?.entryFile,
            existingRuntime: shouldModifyCurrent && targetProject ? targetProject.runtime : undefined,
            stdin: shouldModifyCurrent ? targetProject?.stdin : undefined,
            protectedFeatures:
              shouldModifyCurrent && protectedFeatures.length > 0 ? protectedFeatures : undefined,
            selectedElement:
              shouldModifyCurrent && selectedPreviewElement ? selectedPreviewElement : undefined,
            sketch: exportedSketch
              ? {
                  mode: exportedSketch.mode,
                  imageBase64: exportedSketch.imageBase64,
                  mimeType: exportedSketch.mimeType,
                  elementsSummary: exportedSketch.elementsSummary,
                }
              : undefined,
          }),
          signal: controller.signal,
        });

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('text/event-stream') || !res.body) {
          const data = await res.json();
          if (!res.ok) {
            setStatusNotice({
              text: data?.error || 'Não foi possível concluir agora. Tenta novamente.',
              tone: 'error',
            });
            return;
          }
          applyFinalResult(data);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let completed = false;

        const processSseBlock = (rawBlock: string) => {
          let eventName = 'message';
          const dataLines: string[] = [];

          for (const line of rawBlock.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length === 0) return;

          try {
            const payload = JSON.parse(dataLines.join('\n'));
            if (eventName === 'job' && typeof payload?.jobId === 'string' && payload.jobId) {
              saveActiveJob(payload.jobId);
            } else if (eventName === 'progress') {
              if (Array.isArray(payload.steps)) {
                setBuildSteps(payload.steps);
              }
              if (payload.detail) {
                setStatusNotice({ text: String(payload.detail), tone: 'info' });
              }
            } else if (eventName === 'result') {
              completed = true;
              clearSavedJob();
              applyFinalResult(payload);
            } else if (eventName === 'error') {
              completed = true;
              clearSavedJob();
              setBuildSteps([]);
              setStatusNotice({
                text: payload?.error || 'Não foi possível concluir agora. Tenta novamente.',
                tone: 'error',
              });
            }
          } catch {}
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetInactivityTimer();
          buffer += decoder.decode(value, { stream: true });

          let sepIndex: number;
          while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
            const rawBlock = buffer.slice(0, sepIndex);
            buffer = buffer.slice(sepIndex + 2);
            processSseBlock(rawBlock);
          }
        }

        // Flush trailing chunk if the stream closed immediately after the final event without \n\n
        if (buffer.trim()) {
          processSseBlock(buffer);
          buffer = '';
        }

        if (!completed && !userCancelledRef.current) {
          if (currentJobId) {
            const outcome = await pollActiveJob(currentJobId);
            if (outcome === 'missing') {
              setBuildSteps([]);
              setStatusNotice({ text: 'A ligação terminou antes da conclusão. Tenta novamente.', tone: 'error' });
            }
          } else {
            setBuildSteps([]);
            setStatusNotice({ text: 'A ligação terminou antes da conclusão. Tenta novamente.', tone: 'error' });
          }
        }
      } catch (err: any) {
        if (currentJobId && !userCancelledRef.current && streamAbortReasonRef.current !== 'user') {
          const outcome = await pollActiveJob(currentJobId);
          if (outcome === 'completed' || outcome === 'error' || outcome === 'aborted') {
            return;
          }
        }
        setBuildSteps([]);
        if (err?.name === 'AbortError') {
          if (userCancelledRef.current || streamAbortReasonRef.current === 'user') {
            clearSavedJob();
            setStatusNotice({ text: 'Geração interrompida.', tone: 'info' });
          } else {
            clearSavedJob();
            setStatusNotice({
              text: 'O servidor demorou demasiado tempo sem enviar progresso. Tenta novamente.',
              tone: 'error',
            });
          }
        } else {
          clearSavedJob();
          setStatusNotice({ text: 'Falha ao comunicar com o servidor. Tenta novamente.', tone: 'error' });
        }
      } finally {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        clearTimeout(ceilingTimer);
        if (agentAbortRef.current === controller) {
          agentAbortRef.current = null;
        }
        pollJobAbortRef.current = null;
        activeJobIdRef.current = null;
        setIsGenerating(false);
      }
    },
    [
      activeProject,
      apiFetch,
      isGenerating,
      isNewDraftMode,
      onCreateProject,
      onSelectProject,
      onSyncCloudProject,
      onUpdateProject,
      protectedFeatures,
      selectedPreviewElement,
      viewTab,
    ]
  );

  const persistProtectedFeatures = useCallback(
    (nextList: ProtectedFeature[]) => {
      setProtectedFeatures(nextList);
      if (!activeProject || isNewDraftMode) return;
      const resolved = resolveProjectFiles(activeProject);
      const nextFiles: StudioFileMap = {
        ...resolved.files,
        [PROTECTED_FEATURES_FILE_PATH]: serializeProtectedFeaturesJson(nextList),
      };
      const updated: CodeProject = {
        ...activeProject,
        files: nextFiles,
        updatedAt: Date.now(),
      };
      onUpdateProject(updated);
      void onSyncCloudProject?.(updated);
    },
    [activeProject, isNewDraftMode, onSyncCloudProject, onUpdateProject]
  );

  const handleToggleProtectedLock = useCallback(
    (featureId: string) => {
      const nextList = protectedFeatures.map((f) =>
        f.id === featureId ? { ...f, locked: !f.locked } : f
      );
      persistProtectedFeatures(nextList);
    },
    [protectedFeatures, persistProtectedFeatures]
  );

  const handleAddCustomProtectedFeature = useCallback(
    (label: string, marker: string) => {
      const id = `feat_custom_${marker.toLowerCase().replace(/[^a-z0-9_]/g, '_')}_${Date.now().toString(36)}`;
      const nextFeature: ProtectedFeature = {
        id,
        label,
        category: 'custom',
        locked: true,
        autoDetected: false,
        markers: [marker],
        description: `Regra manual protegida: "${marker}"`,
        createdAt: Date.now(),
      };
      persistProtectedFeatures([...protectedFeatures, nextFeature]);
    },
    [protectedFeatures, persistProtectedFeatures]
  );

  const handleRemoveCustomProtectedFeature = useCallback(
    (featureId: string) => {
      persistProtectedFeatures(protectedFeatures.filter((f) => f.id !== featureId));
    },
    [protectedFeatures, persistProtectedFeatures]
  );

  const handleRestoreLatestVersion = useCallback(() => {
    if (!activeProject || projectVersions.length === 0) return;
    const latest = projectVersions[0];
    saveProjectVersion(activeProject, 'Antes de restaurar');
    const restored: CodeProject = {
      ...activeProject,
      runtime: latest.runtime,
      code: latest.code,
      entryFile: latest.entryFile,
      files: latest.files,
      stdin: latest.stdin ?? activeProject.stdin,
      updatedAt: Date.now(),
    };
    setProjectVersions(getProjectVersions(activeProject.id));
    setMissingProtectedWarning([]);
    setShowProtectedMenu(false);
    onUpdateProject(restored);
    void onSyncCloudProject?.(restored);
    setViewTab('preview');
    void executeProjectImmediately(restored, true);
    setStatusNotice({ text: `Restaurada versão: ${latest.label}`, tone: 'info' });
    setTimeout(() => setStatusNotice(null), 3500);
  }, [activeProject, projectVersions, onUpdateProject, onSyncCloudProject, executeProjectImmediately]);

  const handleStopGenerating = () => {
    userCancelledRef.current = true;
    streamAbortReasonRef.current = 'user';
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    pollJobAbortRef.current?.abort();
    pollJobAbortRef.current = null;
    activeJobIdRef.current = null;
    try {
      if (typeof window !== 'undefined') window.sessionStorage.removeItem('morph_studio_active_job');
    } catch {}
    setIsGenerating(false);
    setBuildSteps([]);
    setStatusNotice(null);
  };

  useEffect(() => {
    if (microphonePermission === 'block' && isDictating) {
      try {
        recognitionRef.current?.stop?.();
      } catch {}
      setIsDictating(false);
      setStatusNotice({ text: getMicrophoneBlockedMessage(), tone: 'error' });
    }
  }, [microphonePermission, isDictating]);

  const handleMicToggle = () => {
    if (isDictating) {
      try {
        recognitionRef.current?.stop?.();
      } catch {}
      setIsDictating(false);
      return;
    }

    if (microphonePermission === 'block') {
      setStatusNotice({ text: getMicrophoneBlockedMessage(), tone: 'error' });
      return;
    }

    const SpeechRec =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRec) {
      onToggleVoice?.();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'pt-PT';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      let latestTranscript = '';

      rec.onstart = () => {
        setIsDictating(true);
        setStatusNotice(null);
      };

      rec.onresult = (event: any) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0]?.transcript || '';
        }
        latestTranscript = combined.trim();
        setAgentPrompt(latestTranscript);
      };

      rec.onerror = () => {
        setIsDictating(false);
      };

      rec.onend = () => {
        setIsDictating(false);
        recognitionRef.current = null;
        const clean = latestTranscript.trim();
        if (clean) {
          void submitStudioPrompt(clean);
        }
      };

      rec.start();
    } catch {
      setIsDictating(false);
      onToggleVoice?.();
    }
  };

  const handleCodeChange = (nextContent: string) => {
    if (!activeProject) return;
    const nextFiles: StudioFileMap = {
      ...resolvedWorkspace.files,
      [activeFilePath]: nextContent,
    };
    const nextEntryCode =
      activeFilePath === resolvedWorkspace.entryFile
        ? nextContent
        : nextFiles[resolvedWorkspace.entryFile] ?? activeProject.code;
    const updated: CodeProject = {
      ...activeProject,
      entryFile: resolvedWorkspace.entryFile,
      files: nextFiles,
      code: nextEntryCode,
      updatedAt: Date.now(),
    };
    onUpdateProject(updated);
    if (codeDebounceRef.current) clearTimeout(codeDebounceRef.current);
    codeDebounceRef.current = setTimeout(() => {
      void executeProjectImmediately(updated, true);
    }, 900);
  };

  const handleCreateWorkspaceFile = () => {
    if (!activeProject) return;
    const norm = normalizeStudioFilePath(newFilePathInput);
    if (!norm) return;
    if (norm in resolvedWorkspace.files) {
      setSelectedFilePath(norm);
      setIsAddingNewFile(false);
      setNewFilePathInput('');
      return;
    }
    const starter = norm.endsWith('.css')
      ? `/* ${norm} */\n`
      : norm.endsWith('.html')
        ? `<!DOCTYPE html>\n<html lang="pt">\n<head><meta charset="UTF-8"><title>${activeProject.title}</title></head>\n<body>\n</body>\n</html>\n`
        : norm.endsWith('.json')
          ? `{}\n`
          : `// ${norm}\n`;
    const nextFiles: StudioFileMap = {
      ...resolvedWorkspace.files,
      [norm]: starter,
    };
    const updated: CodeProject = {
      ...activeProject,
      entryFile: resolvedWorkspace.entryFile,
      files: nextFiles,
      updatedAt: Date.now(),
    };
    onUpdateProject(updated);
    void onSyncCloudProject?.(updated);
    const parentFolder = norm.includes('/') ? norm.split('/').slice(0, -1).join('/') : '';
    if (parentFolder) {
      setExpandedFolders((prev) => ({ ...prev, [parentFolder]: true }));
    }
    setSelectedFilePath(norm);
    setIsAddingNewFile(false);
    setNewFilePathInput('');
  };

  const handleDeleteWorkspaceFile = (targetPath: string) => {
    if (!activeProject) return;
    if (targetPath === resolvedWorkspace.entryFile || workspaceFilePaths.length <= 1) return;
    const nextFiles: StudioFileMap = { ...resolvedWorkspace.files };
    delete nextFiles[targetPath];
    const updated: CodeProject = {
      ...activeProject,
      entryFile: resolvedWorkspace.entryFile,
      files: nextFiles,
      updatedAt: Date.now(),
    };
    onUpdateProject(updated);
    void onSyncCloudProject?.(updated);
    if (activeFilePath === targetPath) {
      setSelectedFilePath(resolvedWorkspace.entryFile);
    }
  };

  const handleCreateFromTemplate = (tpl: StudioTemplate) => {
    const entryFile = tpl.entryFile || getDefaultEntryFileForRuntime(tpl.runtime);
    const files: StudioFileMap = tpl.files ? { ...tpl.files } : { [entryFile]: tpl.code };
    const now = Date.now();
    const project: CodeProject = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: tpl.title,
      runtime: tpl.runtime,
      code: files[entryFile] ?? tpl.code,
      entryFile,
      files,
      stdin: tpl.stdin || '',
      createdAt: now,
      updatedAt: now,
    };
    setIsNewDraftMode(false);
    onCreateProject(project);
    void onSyncCloudProject?.(project);
    setViewTab('preview');
    setSelectedFilePath(entryFile);
    void executeProjectImmediately(project, true);
  };

  const handleLaunchLanguageStarter = (preset: StudioLanguagePreset) => {
    if (preset.templateId) {
      const matched = starterTemplates.find((t) => t.id === preset.templateId);
      if (matched) {
        handleCreateFromTemplate(matched);
        return;
      }
    }
    const entryFile = getDefaultEntryFileForRuntime(preset.runtime);
    const files: StudioFileMap = preset.starterFiles ? { ...preset.starterFiles } : { [entryFile]: preset.starterCode };
    const now = Date.now();
    const project: CodeProject = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: preset.starterTitle,
      runtime: preset.runtime,
      code: files[entryFile] ?? preset.starterCode,
      entryFile,
      files,
      stdin: '',
      createdAt: now,
      updatedAt: now,
    };
    setIsNewDraftMode(false);
    onCreateProject(project);
    void onSyncCloudProject?.(project);
    setViewTab(isPreviewMode(preset.runtime) ? 'preview' : 'code');
    setSelectedFilePath(entryFile);
    void executeProjectImmediately(project, true);
  };

  const handleInjectEngineModule = (filePath: string, code: string, title: string) => {
    if (!code) return;
    if (activeProject && !isNewDraftMode && isPreview) {
      setProjectVersions(saveProjectVersion(activeProject, `Antes de injetar ${filePath}`));
      const resolved = resolveProjectFiles(activeProject);
      const nextFiles: StudioFileMap = {
        ...resolved.files,
        [filePath]: code,
      };
      const updated: CodeProject = {
        ...activeProject,
        entryFile: resolved.entryFile,
        files: nextFiles,
        updatedAt: Date.now(),
      };
      onUpdateProject(updated);
      void onSyncCloudProject?.(updated);
      setExpandedFolders((prev) => ({ ...prev, src: true, 'src/engine': true }));
      setLastTouchedFiles([filePath]);
      setSelectedFilePath(filePath);
      setViewTab('code');
      setShowAssetLibrary(false);
      setStatusNotice({ text: `Módulo "${title}" adicionado em ${filePath}.`, tone: 'info' });
      setTimeout(() => setStatusNotice(null), 2800);
      return;
    }

    const baseTpl = starterTemplates.find((t) => t.id === 'tpl_engine3d_sandbox');
    const entryFile = baseTpl?.entryFile || 'index.html';
    const baseFiles: StudioFileMap = baseTpl?.files
      ? { ...baseTpl.files, [filePath]: code }
      : {
          'index.html': `<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8"><title>${title}</title></head><body style="margin:0;background:#090d16;color:#f8fafc;font-family:system-ui"><script type="module" src="./src/main.js"></script></body></html>`,
          'src/main.js': `import * as Mod from './${filePath.replace(/^src\//, '')}';\nconsole.log('Módulo carregado:', Object.keys(Mod));\n`,
          [filePath]: code,
        };
    const now = Date.now();
    const project: CodeProject = {
      id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: `Sandbox: ${title}`,
      runtime: 'web',
      code: baseFiles[entryFile] ?? '',
      entryFile,
      files: baseFiles,
      createdAt: now,
      updatedAt: now,
    };
    setIsNewDraftMode(false);
    onCreateProject(project);
    void onSyncCloudProject?.(project);
    setExpandedFolders((prev) => ({ ...prev, src: true, 'src/engine': true }));
    setLastTouchedFiles([filePath]);
    setSelectedFilePath(filePath);
    setViewTab('code');
    setShowAssetLibrary(false);
    setStatusNotice({ text: `Sandbox criado com o módulo ${filePath}.`, tone: 'info' });
    setTimeout(() => setStatusNotice(null), 2800);
  };

  const handleExport = async () => {
    if (!activeProject) return;
    if (isPreviewMode(activeProject.runtime)) {
      try {
        const res = await apiFetch('/api/studio/export-html', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            runtime: activeProject.runtime,
            code: resolvedWorkspace.files[resolvedWorkspace.entryFile] ?? activeProject.code,
            files: resolvedWorkspace.files,
            entryFile: resolvedWorkspace.entryFile,
          }),
        });
        const data = await res.json();
        const htmlOut = data?.html || compiledHtml;
        if (!htmlOut) return;
        const blob = new Blob([htmlOut], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${activeProject.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase() || 'morph_app'}.html`;
        a.click();
        URL.revokeObjectURL(url);
      } catch {}
    } else {
      const ext = getRuntimeExt(activeProject.runtime);
      const blob = new Blob([activeFileContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        activeFilePath || `${activeProject.title.replace(/[^a-z0-9-_]+/gi, '_').toLowerCase() || 'codigo'}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleCopyCode = async () => {
    if (!activeProject) return;
    try {
      await navigator.clipboard.writeText(activeFileContent);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {}
  };

  const codeLines = useMemo(() => {
    const count = activeFileContent ? activeFileContent.split('\n').length : 1;
    return Array.from({ length: Math.min(8000, Math.max(1, count)) }, (_, i) => i + 1);
  }, [activeFileContent]);

  const toggleFolderExpanded = (folderPath: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderPath]: !(prev[folderPath] ?? true),
    }));
  };

  const renderTreeNodes = (nodes: StudioFileTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        const isOpen = expandedFolders[node.path] ?? true;
        return (
          <div key={`folder_${node.path}`}>
            <button
              type="button"
              onClick={() => toggleFolderExpanded(node.path)}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full py-1.5 pr-2 flex items-center gap-1.5 text-left text-[12px] font-medium text-slate-300 hover:bg-white/5 rounded-md cursor-pointer"
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
            {isOpen && node.children && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const isSelected = activeFilePath === node.path;
      const isEntry = node.path === resolvedWorkspace.entryFile;
      const isTouched = lastTouchedFiles.includes(node.path);
      const canDelete = !isEntry && workspaceFilePaths.length > 1;

      return (
        <div
          key={`file_${node.path}`}
          style={{ paddingLeft: `${12 + depth * 12}px` }}
          className={`group flex items-center justify-between gap-1 pr-1.5 py-1 rounded-md text-[12px] transition-colors ${
            isSelected
              ? 'bg-blue-600/20 text-blue-300 font-medium'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setSelectedFilePath(node.path);
              setShowMobileFilesDrawer(false);
            }}
            className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer py-0.5"
          >
            <FileCode2
              className={`w-3.5 h-3.5 shrink-0 ${
                node.name.endsWith('.css')
                  ? 'text-sky-400'
                  : node.name.endsWith('.html')
                    ? 'text-orange-400'
                    : node.name.endsWith('.json')
                      ? 'text-amber-300'
                      : /\.(vert|frag|glsl|wgsl)$/i.test(node.name)
                        ? 'text-fuchsia-400'
                        : 'text-emerald-400'
              }`}
            />
            <span className="truncate">{node.name}</span>
            {isTouched && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                title="Modificado nesta edição"
              />
            )}
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteWorkspaceFile(node.path);
              }}
              aria-label={`Remover ${node.name}`}
              className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      );
    });
  };

  const isPreview = activeProject ? isPreviewMode(activeProject.runtime) : true;
  const sketchHasContent =
    viewTab === 'sketch' && (sketchMode === '2d' ? sketchElements2D.length > 0 : sketchBlocks3D.length > 0);

  return (
    <div className="relative flex-1 flex flex-col min-h-0 h-full bg-slate-50 dark:bg-[#0d1016] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Minimal Top Bar */}
      <div className="h-12 px-2 sm:px-4 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#131720] flex items-center justify-between gap-1.5 sm:gap-2 shrink-0">
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink-0 sm:shrink">
          <button
            type="button"
            onClick={() => setShowHistoryDrawer((v) => !v)}
            className="min-h-[36px] px-2 sm:px-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap"
            aria-label="Abrir histórico de criações"
          >
            <History className="w-4 h-4" />
            <span className="hidden sm:inline">Histórico</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsNewDraftMode(true);
              setAgentPrompt('');
              setViewTab('preview');
              setRuntimeErrorBanner(null);
              setStatusNotice(null);
              setShowHistoryDrawer(false);
            }}
            className={`min-h-[34px] sm:min-h-[36px] px-2 sm:px-2.5 rounded-lg text-[12px] sm:text-[12.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              isNewDraftMode
                ? 'bg-blue-600 text-white'
                : 'bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400'
            }`}
            title="Iniciar um novo projeto do zero"
            aria-label="Novo projeto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo</span>
          </button>

          {(activeProject || isNewDraftMode) && (
            <span className="hidden lg:inline max-w-[180px] xl:max-w-[240px] text-[13px] font-semibold text-slate-800 dark:text-slate-100 truncate">
              {isNewDraftMode ? 'Novo projeto' : activeProject?.title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0b0e14] border border-slate-200 dark:border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => {
                const alreadyOnPreview = viewTab === 'preview';
                setViewTab('preview');
                if (alreadyOnPreview && activeProject && !isNewDraftMode) {
                  void executeProjectImmediately(activeProject, true);
                }
              }}
              className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 rounded-md text-[11.5px] sm:text-[12.5px] font-medium flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewTab === 'preview'
                  ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {isPreview ? <Eye className="w-3.5 h-3.5" /> : <Terminal className="w-3.5 h-3.5" />}
              <span>{isPreview ? 'Preview' : 'Saída'}</span>
            </button>

            <button
              type="button"
              onClick={() => setViewTab('code')}
              className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 rounded-md text-[11.5px] sm:text-[12.5px] font-medium flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewTab === 'code'
                  ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Código</span>
            </button>

            <button
              type="button"
              onClick={() => setViewTab('sketch')}
              className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 rounded-md text-[11.5px] sm:text-[12.5px] font-medium flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewTab === 'sketch'
                  ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Desenho</span>
            </button>
          </div>

          {activeProject && !isNewDraftMode && isPreview && viewTab === 'preview' && (
            <button
              type="button"
              onClick={() => setIsInspectingPreview((v) => !v)}
              className={`min-h-[36px] px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                isInspectingPreview
                  ? 'bg-blue-600 text-white'
                  : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300'
              }`}
              title="Clicar num elemento no preview para o editar diretamente"
              aria-label="Selecionar elemento no preview"
            >
              <MousePointerClick className="w-4 h-4" />
              <span className="hidden md:inline">{isInspectingPreview ? 'A selecionar...' : 'Selecionar'}</span>
            </button>
          )}

          {activeProject && !isNewDraftMode && (
            <button
              type="button"
              onClick={() => {
                setShowProtectedMenu((v) => !v);
                setShowVersionsMenu(false);
              }}
              className={`min-h-[36px] px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                missingProtectedWarning.length > 0
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : showProtectedMenu
                    ? 'bg-slate-200 dark:bg-white/15 text-slate-900 dark:text-white'
                    : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300'
              }`}
              title="Lista de funções protegidas contra regressão"
              aria-label="Funções protegidas do projeto"
            >
              <ShieldCheck className={`w-4 h-4 ${missingProtectedWarning.length > 0 ? 'text-amber-500' : 'text-emerald-500'}`} />
              <span className="hidden lg:inline">Protegidas</span>
              {protectedFeatures.filter((f) => f.locked).length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {protectedFeatures.filter((f) => f.locked).length}
                </span>
              )}
            </button>
          )}

          {activeProject && !isNewDraftMode && (
            <button
              type="button"
              onClick={() => {
                setShowVersionsMenu((v) => !v);
                setShowProtectedMenu(false);
              }}
              className={`min-h-[36px] px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                showVersionsMenu
                  ? 'bg-slate-200 dark:bg-white/15 text-slate-900 dark:text-white'
                  : 'hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300'
              }`}
              title="Pontos de restauro e histórico de versões"
              aria-label="Versões do projeto"
            >
              <GitBranch className="w-4 h-4" />
              <span className="hidden lg:inline">Versões</span>
              {projectVersions.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {projectVersions.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAssetLibrary(true)}
            className="min-h-[36px] px-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            title="Biblioteca de sons, efeitos e recursos visuais"
            aria-label="Abrir recursos visuais e sons"
          >
            <Sparkles className="w-4 h-4 text-blue-500 dark:text-blue-400" />
            <span className="hidden lg:inline">Recursos</span>
          </button>

          {activeProject && !isNewDraftMode && viewTab === 'preview' && (
            <button
              type="button"
              onClick={() => void executeProjectImmediately(activeProject, true)}
              disabled={isRunning}
              className="min-h-[36px] min-w-[36px] p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              title="Reiniciar"
              aria-label="Reiniciar preview"
            >
              <RotateCcw className={`w-4 h-4 ${isRunning ? 'animate-spin' : ''}`} />
            </button>
          )}

          {activeProject && !isNewDraftMode && isPreview && viewTab === 'preview' && (
            <button
              type="button"
              onClick={() => setIsFullscreenPreview(true)}
              className="min-h-[36px] min-w-[36px] p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              title="Expandir preview em ecrã inteiro"
              aria-label="Expandir preview em ecrã inteiro"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          {activeProject && !isNewDraftMode && isPreview && (
            <button
              type="button"
              onClick={() => {
                setShowPublishModal(true);
                setShowVersionsMenu(false);
                setShowProtectedMenu(false);
              }}
              className="min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] sm:text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title="Publicar aplicação num endereço real e ver estatísticas"
              aria-label="Publicar aplicação"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Publicar</span>
              {publishedSlugByProject[activeProject.id] && (
                <span className="w-1.5 h-1.5 rounded-full bg-white" aria-hidden="true" />
              )}
            </button>
          )}

          {activeProject && !isNewDraftMode && (
            <button
              type="button"
              onClick={() => void handleExport()}
              className="min-h-[36px] min-w-[36px] p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              title={isPreview ? 'Descarregar HTML' : 'Descarregar código'}
              aria-label="Descarregar criação"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Unclipped toolbar popover panels */}
      {activeProject && !isNewDraftMode && showProtectedMenu && (
        <div className="absolute right-2 sm:right-4 top-12 z-50">
          <StudioProtectedFeaturesPanel
            features={protectedFeatures}
            missingWarning={missingProtectedWarning}
            onToggleLock={handleToggleProtectedLock}
            onAddCustom={handleAddCustomProtectedFeature}
            onRemoveCustom={handleRemoveCustomProtectedFeature}
            onRestoreLatest={projectVersions.length > 0 ? handleRestoreLatestVersion : undefined}
            onDismissWarning={() => setMissingProtectedWarning([])}
            onClose={() => setShowProtectedMenu(false)}
          />
        </div>
      )}

      {activeProject && !isNewDraftMode && showPublishModal && (
        <StudioPublishModal
          project={activeProject}
          resolvedFiles={resolvedWorkspace.files}
          entryFile={resolvedWorkspace.entryFile}
          apiFetch={apiFetch}
          onExportHtml={() => void handleExport()}
          onPublishedChange={(projId: string, meta: PublishedAppInfo | null) => {
            setPublishedSlugByProject((prev) => {
              const next = { ...prev };
              if (meta?.slug) next[projId] = meta.slug;
              else delete next[projId];
              return next;
            });
          }}
          onClose={() => setShowPublishModal(false)}
        />
      )}

      {activeProject && !isNewDraftMode && showVersionsMenu && (
        <div className="absolute right-2 sm:right-4 top-12 mt-1.5 w-72 sm:w-80 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#151a24] shadow-2xl z-50 overflow-hidden">
          <div className="px-3 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-slate-900 dark:text-white">
              Versões do Projeto
            </span>
            <button
              type="button"
              onClick={() => {
                if (!activeProject) return;
                setProjectVersions(saveProjectVersion(activeProject, 'Ponto manual'));
              }}
              className="min-h-[28px] px-2.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3 h-3" />
              <span>Guardar ponto</span>
            </button>
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
            {projectVersions.length === 0 ? (
              <div className="px-3 py-4 text-[12px] text-slate-500 dark:text-slate-400 text-center">
                Os pontos de restauro são guardados automaticamente antes de cada alteração.
              </div>
            ) : (
              projectVersions.map((ver) => (
                <div
                  key={ver.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-slate-800 dark:text-slate-100 truncate">
                      {ver.label}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(ver.createdAt).toLocaleTimeString('pt-PT', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}{' '}
                      · {getRuntimeShortLabel(ver.runtime)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!activeProject) return;
                        saveProjectVersion(activeProject, 'Antes de restaurar');
                        const restored: CodeProject = {
                          ...activeProject,
                          runtime: ver.runtime,
                          code: ver.code,
                          entryFile: ver.entryFile,
                          files: ver.files,
                          stdin: ver.stdin ?? activeProject.stdin,
                          updatedAt: Date.now(),
                        };
                        setProjectVersions(getProjectVersions(activeProject.id));
                        onUpdateProject(restored);
                        void onSyncCloudProject?.(restored);
                        setShowVersionsMenu(false);
                        setViewTab('preview');
                        void executeProjectImmediately(restored, true);
                      }}
                      className="min-h-[28px] px-2 rounded-md bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-700 dark:text-emerald-300 text-[11.5px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Restaurar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setProjectVersions(deleteSingleProjectVersion(activeProject.id, ver.id))
                      }
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Apagar ponto de restauro"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Main Stage: Drawing Canvas OR Preview / Terminal Output OR Code Editor */}
      <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden bg-[#080b12]">
        {viewTab === 'sketch' ? (
          <StudioSketchCanvas
            ref={sketchCanvasRef}
            mode={sketchMode}
            onModeChange={setSketchMode}
            elements2D={sketchElements2D}
            onElements2DChange={setSketchElements2D}
            blocks3D={sketchBlocks3D}
            onBlocks3DChange={setSketchBlocks3D}
            isGenerating={isGenerating}
            onConvertSketch={() => void submitStudioPrompt(agentPrompt)}
          />
        ) : (!activeProject || isNewDraftMode) && isGenerating ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#080b12]">
            <div className="max-w-md w-full space-y-5 p-6 rounded-2xl border border-white/10 bg-[#0d121d]">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-[16px] font-semibold text-white">
                  A programar o projeto com IA
                </h2>
                <p className="text-[12.5px] text-slate-400 leading-relaxed">
                  {statusNotice?.text || 'A IA está a escrever, compilar e validar o código real passo a passo.'}
                </p>
              </div>
              {buildSteps.length > 0 && (
                <div className="text-left space-y-2 pt-2 border-t border-white/10">
                  {buildSteps.map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-[12px]">
                      {step.status === 'done' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : step.status === 'in_progress' ? (
                        <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-slate-600 mx-0.5 shrink-0" />
                      )}
                      <span
                        className={
                          step.status === 'done'
                            ? 'text-emerald-300'
                            : step.status === 'in_progress'
                              ? 'text-white font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {step.title}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (!activeProject || isNewDraftMode) ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-8 flex flex-col items-center">
            <div className="w-full max-w-4xl space-y-6 my-auto">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <h2 className="text-lg sm:text-xl font-semibold text-white">
                    Novo Projeto no Estúdio
                  </h2>
                  <p className="text-[13.5px] text-slate-400 max-w-xl">
                    Escolhe uma base limpa para sites, apps web, Python, TypeScript ou C++ — ou descreve em baixo o que queres criar.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowAssetLibrary(true)}
                    className="min-h-[36px] px-3 rounded-lg bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-[12.5px] font-medium text-blue-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Explorar Linguagens &amp; Recursos</span>
                  </button>
                  {activeProject && isNewDraftMode && (
                    <button
                      type="button"
                      onClick={() => setIsNewDraftMode(false)}
                      className="min-h-[36px] px-3 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-[12.5px] text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      Voltar ao atual
                    </button>
                  )}
                </div>
              </div>

              {starterTemplates.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {starterTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleCreateFromTemplate(tpl)}
                      className="group text-left p-4 rounded-xl border border-white/10 bg-[#111622] hover:bg-[#171d2c] hover:border-blue-500/40 transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono uppercase tracking-wider text-blue-400">
                            {getRuntimeShortLabel(tpl.runtime)}
                          </span>
                          <span className="text-[11px] text-slate-500 group-hover:text-blue-400 transition-colors">
                            Abrir →
                          </span>
                        </div>
                        <div className="text-[13.5px] font-semibold text-white leading-snug">
                          {tpl.title}
                        </div>
                        <p className="text-[12px] text-slate-400 leading-relaxed line-clamp-2">
                          {tpl.description}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : viewTab === 'preview' ? (
          isPreview ? (
            <div className="relative flex-1 min-h-0 bg-[#070b14]">
              {compiledHtml ? (
                <iframe
                  ref={previewIframeRef}
                  key={previewRunKey}
                  title={`Preview: ${activeProject.title}`}
                  sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock"
                  srcDoc={previewSrcDoc}
                  onLoad={() => {
                    try {
                      previewIframeRef.current?.contentWindow?.postMessage(
                        {
                          source: 'morph-studio-host',
                          type: 'set_inspect_mode',
                          enabled: isInspectingPreview,
                        },
                        '*'
                      );
                    } catch {}
                  }}
                  className="w-full h-full border-0 bg-[#070b14]"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                  <span className="text-[13.5px]">A abrir preview...</span>
                </div>
              )}

              {(() => {
                const visualQaReport = activeProject ? visualQaByProject[activeProject.id] : undefined;
                const functionalQaReport = activeProject ? functionalQaByProject[activeProject.id] : undefined;
                const functionalContract = activeProject ? functionalContractByProject[activeProject.id] : undefined;
                if ((!visualQaReport && !functionalQaReport) || isAutoRepairing || isGenerating) return null;
                return (
                <div className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1.5 max-w-[calc(100%-1.5rem)] sm:max-w-sm">
                  {functionalQaReport && showFunctionalQaDetails && (
                    <div className="w-full sm:w-80 bg-[#0b101b]/95 border border-white/15 text-slate-100 rounded-xl shadow-2xl px-3 py-2.5 text-[11.5px] space-y-2 max-h-64 overflow-y-auto">
                      <p className="text-slate-200 leading-snug">{functionalQaReport.summary}</p>
                      <div className="space-y-1">
                        {functionalQaReport.checks.map((chk) => (
                          <div key={chk.id} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-slate-300">{chk.label}</span>
                            <span
                              className={`font-medium text-right ${
                                chk.status === 'pass'
                                  ? 'text-emerald-400'
                                  : chk.status === 'fail'
                                    ? 'text-rose-400'
                                    : chk.status === 'warn'
                                      ? 'text-amber-400'
                                      : 'text-slate-500'
                              }`}
                            >
                              {chk.detail}
                            </span>
                          </div>
                        ))}
                      </div>
                      {functionalContract && (
                        <div className="pt-1.5 border-t border-white/10 space-y-1 text-[10.5px] text-slate-400">
                          <div>
                            <span className="text-slate-300 font-semibold">Backend:</span> API local persistente ({functionalContract.apiOperations.length} ops)
                          </div>
                          <div>
                            <span className="text-slate-300 font-semibold">Entidades:</span>{' '}
                            {functionalContract.entities.map((e) => e.name).join(', ')}
                          </div>
                          <div>
                            <span className="text-slate-300 font-semibold">Fluxos:</span>{' '}
                            {functionalContract.requiredActions.length} ação(ões) ligada(s)
                          </div>
                        </div>
                      )}
                      {functionalQaReport.defects.length > 0 && (
                        <div className="pt-1 border-t border-white/10 space-y-1">
                          {functionalQaReport.defects.slice(0, 4).map((d, idx) => (
                            <div key={`${d.area}_${idx}`} className="text-slate-300 leading-snug text-[11px]">
                              <span
                                className={`font-semibold uppercase text-[9.5px] mr-1.5 ${
                                  d.severity === 'high' ? 'text-rose-400' : 'text-amber-400'
                                }`}
                              >
                                {d.area}
                              </span>
                              <span>{d.description}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {visualQaReport && showVisualQaDetails && (
                    <div className="w-full sm:w-80 bg-[#0b101b]/95 border border-white/15 text-slate-100 rounded-xl shadow-2xl px-3 py-2.5 text-[11.5px] space-y-2 max-h-56 overflow-y-auto">
                      <p className="text-slate-200 leading-snug">{visualQaReport.summary}</p>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-300">
                        <div>
                          Desktop:{' '}
                          <span className={visualQaReport.desktopChecked ? 'text-emerald-400' : 'text-slate-500'}>
                            {visualQaReport.desktopChecked
                              ? visualQaReport.metrics.desktopOverflow
                                ? `Overflow +${visualQaReport.metrics.desktopOverflowPx}px`
                                : 'OK'
                              : '—'}
                          </span>
                        </div>
                        <div>
                          Telemóvel:{' '}
                          <span className={visualQaReport.mobileChecked ? 'text-emerald-400' : 'text-slate-500'}>
                            {visualQaReport.mobileChecked
                              ? visualQaReport.metrics.mobileOverflow
                                ? `Overflow +${visualQaReport.metrics.mobileOverflowPx}px`
                                : 'OK'
                              : '—'}
                          </span>
                        </div>
                        <div>
                          Erros JS:{' '}
                          <span
                            className={
                              visualQaReport.metrics.pageErrors.length + visualQaReport.metrics.consoleErrors.length === 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }
                          >
                            {visualQaReport.metrics.pageErrors.length + visualQaReport.metrics.consoleErrors.length}
                          </span>
                        </div>
                        <div>
                          Imagens:{' '}
                          <span
                            className={
                              visualQaReport.metrics.brokenImages === 0 ? 'text-emerald-400' : 'text-rose-400'
                            }
                          >
                            {visualQaReport.metrics.brokenImages === 0
                              ? 'OK'
                              : `${visualQaReport.metrics.brokenImages} quebrada(s)`}
                          </span>
                        </div>
                      </div>
                      {visualQaReport.defects.length > 0 && (
                        <div className="pt-1 border-t border-white/10 space-y-1">
                          {visualQaReport.defects.slice(0, 4).map((d, idx) => (
                            <div key={`${d.area}_${idx}`} className="text-slate-300 leading-snug">
                              <span
                                className={`font-semibold uppercase text-[9.5px] mr-1.5 ${
                                  d.severity === 'high'
                                    ? 'text-rose-400'
                                    : d.severity === 'medium'
                                      ? 'text-amber-400'
                                      : 'text-slate-400'
                                }`}
                              >
                                {d.area}
                              </span>
                              <span>{d.description}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {functionalQaReport && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowFunctionalQaDetails((v) => !v);
                          setShowVisualQaDetails(false);
                        }}
                        className="bg-[#111726]/95 border border-white/15 text-slate-100 rounded-xl shadow-2xl px-3 py-2 flex items-center gap-2 text-[12px] hover:bg-[#1a2236] transition-colors cursor-pointer"
                      >
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 ${
                            functionalQaReport.score >= 88
                              ? 'text-emerald-400'
                              : functionalQaReport.score >= 65
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        />
                        <span className="font-semibold tabular-nums whitespace-nowrap">
                          QA Funcional {functionalQaReport.score}/100
                        </span>
                        {functionalQaReport.repaired && typeof functionalQaReport.initialScore === 'number' && (
                          <span className="text-[11px] text-emerald-300 whitespace-nowrap">
                            ({functionalQaReport.initialScore}→{functionalQaReport.score})
                          </span>
                        )}
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                            showFunctionalQaDetails ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}

                    {visualQaReport && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowVisualQaDetails((v) => !v);
                          setShowFunctionalQaDetails(false);
                        }}
                        className="bg-[#111726]/95 border border-white/15 text-slate-100 rounded-xl shadow-2xl px-3 py-2 flex items-center gap-2 text-[12px] hover:bg-[#1a2236] transition-colors cursor-pointer"
                      >
                        <ShieldCheck
                          className={`w-3.5 h-3.5 shrink-0 ${
                            visualQaReport.score >= 85
                              ? 'text-emerald-400'
                              : visualQaReport.score >= 65
                                ? 'text-amber-400'
                                : 'text-rose-400'
                          }`}
                        />
                        <span className="font-semibold tabular-nums whitespace-nowrap">
                          QA Visual {visualQaReport.score}/100
                        </span>
                        {visualQaReport.polished && typeof visualQaReport.initialScore === 'number' && (
                          <span className="text-[11px] text-emerald-300 whitespace-nowrap">
                            ({visualQaReport.initialScore}→{visualQaReport.score})
                          </span>
                        )}
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                            showVisualQaDetails ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}
                  </div>
                </div>
                );
              })()}

              {(studioIssues.length > 0 || runtimeErrorBanner) && !isAutoRepairing && (
                <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-lg z-20 bg-[#111726]/95 border border-amber-500/40 text-slate-100 rounded-xl shadow-2xl overflow-hidden">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                    <button
                      type="button"
                      onClick={() => setShowIssuesList((v) => !v)}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="font-medium truncate">
                        {studioIssues.length > 0
                          ? `${studioIssues.length} ${studioIssues.length === 1 ? 'problema detetado' : 'problemas detetados'}`
                          : runtimeErrorBanner}
                      </span>
                      {studioIssues.length > 0 && (
                        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${showIssuesList ? 'rotate-180' : ''}`} />
                      )}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const combinedTrace = [
                            ...(runtimeErrorBanner ? [`[Erro runtime] ${runtimeErrorBanner}`] : []),
                            ...studioIssues.map((it, idx) => `${idx + 1}. [${it.source}] ${it.message}${it.filePath ? ` (${it.filePath})` : ''}`),
                          ].join('\n');
                          const trace = combinedTrace || runtimeErrorBanner;
                          if (!trace) return;
                          void triggerBoundedAiFix(activeProject, trace);
                        }}
                        className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Corrigir erros
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRuntimeErrorBanner(null);
                          setStudioIssues([]);
                          setShowIssuesList(false);
                        }}
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Fechar diagnósticos"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {showIssuesList && studioIssues.length > 0 && (
                    <div className="border-t border-white/10 px-3.5 py-2 max-h-40 overflow-y-auto space-y-1.5 bg-[#0b101b]/95 text-[11.5px]">
                      {studioIssues.map((it, idx) => (
                        <div key={`${it.id}_${idx}`} className="flex items-start gap-2 text-slate-300">
                          <span className={`font-semibold uppercase text-[10px] mt-0.5 shrink-0 ${it.severity === 'error' ? 'text-rose-400' : 'text-amber-400'}`}>
                            {it.source}
                          </span>
                          <span className="leading-snug">{it.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 bg-[#0b0e14] text-slate-100">
              <div className="px-4 py-2 border-b border-white/10 bg-[#10141c] flex items-center justify-between gap-2 text-[12px] shrink-0">
                <span className="font-medium text-slate-300">
                  {getRuntimeShortLabel(activeProject.runtime)}
                </span>
                {runResult && (
                  <span className={`font-mono tabular-nums ${runResult.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                    Código {runResult.exitCode ?? 0} · {runResult.durationMs} ms
                  </span>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-4 font-mono text-[13px] leading-6 whitespace-pre-wrap">
                {isRunning ? (
                  <div className="flex items-center gap-2 text-blue-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>A executar...</span>
                  </div>
                ) : !runResult ? (
                  <div className="text-slate-500">A preparar execução...</div>
                ) : (
                  <>
                    {runResult.stdout && <div className="text-slate-100">{runResult.stdout}</div>}
                    {runResult.stderr && <div className="text-rose-400 mt-2">{runResult.stderr}</div>}
                    {!runResult.stdout && !runResult.stderr && (
                      <div className="text-slate-500">
                        (Concluído com código {runResult.exitCode ?? 0})
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        ) : (
          /* Code Tab — Multi-File Explorer + Active File Editor */
          <div className="flex-1 flex flex-col min-h-0 bg-[#0d1117] text-slate-100">
            <div className="px-3 py-1.5 border-b border-white/10 bg-[#11161f] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowMobileFilesDrawer((v) => !v)}
                  className="md:hidden min-h-[30px] px-2 rounded-md border border-white/10 bg-[#1a202c] text-[12px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Folder className="w-3.5 h-3.5 text-amber-400" />
                  <span>Ficheiros ({workspaceFilePaths.length})</span>
                </button>

                <select
                  value={activeProject.runtime}
                  onChange={(e) => {
                    setProjectVersions(saveProjectVersion(activeProject, 'Antes de mudar runtime'));
                    const updated: CodeProject = {
                      ...activeProject,
                      runtime: e.target.value as StudioRuntime,
                      updatedAt: Date.now(),
                    };
                    onUpdateProject(updated);
                  }}
                  aria-label="Linguagem do código"
                  className="px-2.5 py-1 rounded-md border border-white/10 bg-[#1a202c] text-[12px] text-slate-200 outline-none"
                >
                  {RUNTIME_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <span className="hidden sm:inline font-mono text-[12px] text-slate-400 truncate">
                  {activeFilePath}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!isPreview && (
                  <button
                    type="button"
                    onClick={() => setShowStdinBox((v) => !v)}
                    className="px-2.5 py-1 rounded-md text-[12px] text-slate-300 hover:bg-white/10 cursor-pointer whitespace-nowrap"
                  >
                    stdin
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/15 text-[12px] text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>

            <div className="relative flex-1 flex min-h-0 overflow-hidden">
              {/* Desktop Multi-File Explorer */}
              <aside className="hidden md:flex flex-col w-60 border-r border-white/10 bg-[#0b0f17] shrink-0 overflow-hidden">
                <div className="px-2.5 py-2 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Ficheiros ({workspaceFilePaths.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingNewFile((v) => !v);
                      setNewFilePathInput('');
                    }}
                    className="p-1 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
                    title="Criar novo ficheiro"
                    aria-label="Criar novo ficheiro"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isAddingNewFile && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleCreateWorkspaceFile();
                    }}
                    className="p-2 border-b border-white/10 bg-[#111622] flex items-center gap-1 shrink-0"
                  >
                    <input
                      type="text"
                      value={newFilePathInput}
                      onChange={(e) => setNewFilePathInput(e.target.value)}
                      placeholder="src/novo.js"
                      autoFocus
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-[#080b12] border border-white/15 text-[12px] font-mono text-slate-100 outline-none"
                    />
                    <button
                      type="submit"
                      className="p-1 rounded bg-blue-600 text-white cursor-pointer"
                      aria-label="Confirmar novo ficheiro"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingNewFile(false);
                        setNewFilePathInput('');
                      }}
                      className="p-1 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
                      aria-label="Cancelar"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}

                <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                  {renderTreeNodes(workspaceFileTree)}
                </div>
              </aside>

              {/* Mobile File Drawer Overlay */}
              {showMobileFilesDrawer && (
                <div className="md:hidden absolute inset-0 z-20 flex">
                  <div className="w-64 max-w-[82vw] h-full bg-[#0b0f17] border-r border-white/15 shadow-2xl flex flex-col overflow-hidden">
                    <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                      <span className="text-[12px] font-semibold text-slate-200">
                        Ficheiros ({workspaceFilePaths.length})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNewFile((v) => !v);
                            setNewFilePathInput('');
                          }}
                          className="p-1 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
                          aria-label="Criar novo ficheiro"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowMobileFilesDrawer(false)}
                          className="p-1 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
                          aria-label="Fechar ficheiros"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isAddingNewFile && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleCreateWorkspaceFile();
                        }}
                        className="p-2 border-b border-white/10 bg-[#111622] flex items-center gap-1 shrink-0"
                      >
                        <input
                          type="text"
                          value={newFilePathInput}
                          onChange={(e) => setNewFilePathInput(e.target.value)}
                          placeholder="src/novo.js"
                          autoFocus
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-[#080b12] border border-white/15 text-[12px] font-mono text-slate-100 outline-none"
                        />
                        <button
                          type="submit"
                          className="p-1 rounded bg-blue-600 text-white cursor-pointer"
                          aria-label="Confirmar novo ficheiro"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    )}

                    <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                      {renderTreeNodes(workspaceFileTree)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMobileFilesDrawer(false)}
                    className="flex-1 bg-black/50 cursor-pointer"
                    aria-label="Fechar lista de ficheiros"
                  />
                </div>
              )}

              {/* Active File Code Editor */}
              <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
                <div className="sm:hidden px-3 py-1 border-b border-white/5 bg-[#0b0f17] font-mono text-[11.5px] text-slate-400 truncate shrink-0">
                  {activeFilePath}
                </div>
                <div className="flex-1 flex min-h-0 overflow-auto font-mono text-[13px] leading-6">
                  <div
                    aria-hidden="true"
                    className="select-none py-3 px-2.5 text-right text-slate-500 bg-[#0b0e14] border-r border-white/5 tabular-nums shrink-0"
                  >
                    {codeLines.map((n) => (
                      <div key={n}>{n}</div>
                    ))}
                  </div>
                  <textarea
                    value={activeFileContent}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab') {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const nextVal = activeFileContent.slice(0, start) + '  ' + activeFileContent.slice(end);
                        handleCodeChange(nextVal);
                        requestAnimationFrame(() => {
                          target.selectionStart = target.selectionEnd = start + 2;
                        });
                      }
                    }}
                    spellCheck={false}
                    aria-label={`Editor de código (${activeFilePath})`}
                    className="flex-1 min-w-0 min-h-full p-3 bg-transparent text-slate-100 outline-none resize-none whitespace-pre overflow-x-auto font-mono text-[13px] leading-6"
                  />
                </div>
              </div>
            </div>

            {!isPreview && showStdinBox && (
              <div className="border-t border-white/10 bg-[#11151d] p-2.5 shrink-0">
                <textarea
                  rows={2}
                  value={activeProject.stdin || ''}
                  onChange={(e) =>
                    onUpdateProject({
                      ...activeProject,
                      stdin: e.target.value,
                      updatedAt: Date.now(),
                    })
                  }
                  placeholder="Entrada padrão (stdin)..."
                  className="w-full rounded-lg bg-[#0b0e14] border border-white/10 p-2 text-[12.5px] font-mono text-slate-100 outline-none resize-none"
                />
              </div>
            )}
          </div>
        )}

        {/* Slide-Over Creations History Drawer */}
        {showHistoryDrawer && (
          <div className="absolute inset-0 z-30 flex">
            <aside className="w-72 sm:w-80 max-w-[85vw] h-full bg-white dark:bg-[#131720] border-r border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden">
              <div className="h-12 px-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
                <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                  Histórico de Criações
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewDraftMode(true);
                      setShowHistoryDrawer(false);
                      setAgentPrompt('');
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nova</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHistoryDrawer(false)}
                    className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer flex items-center justify-center"
                    aria-label="Fechar histórico"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {projects.length === 0 ? (
                  <div className="px-3 py-6 text-[13px] text-slate-500 text-center">
                    Os teus sites, apps web e códigos ficam guardados aqui.
                  </div>
                ) : (
                  projects.map((proj) => {
                    const isActive = !isNewDraftMode && activeProject?.id === proj.id;
                    return (
                      <div
                        key={proj.id}
                        className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl transition-colors ${
                          isActive
                            ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                            : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setIsNewDraftMode(false);
                            onSelectProject(proj.id);
                            setViewTab('preview');
                            setShowHistoryDrawer(false);
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="text-[13.5px] font-medium truncate">{proj.title}</div>
                          <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                            {getRuntimeShortLabel(proj.runtime)}
                          </div>
                        </button>
                        {projects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteProject(proj.id)}
                            aria-label={`Apagar ${proj.title}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(false)}
              className="flex-1 bg-black/45 cursor-pointer"
              aria-label="Fechar painel"
            />
          </div>
        )}
      </div>

      {/* Gemini-Style Bottom Prompt + Mic Composer */}
      <div className="shrink-0 bg-white dark:bg-[#131720] border-t border-slate-200 dark:border-white/10 px-3 sm:px-6 py-2.5">
        <div className="max-w-3xl mx-auto space-y-1.5">
          {isGenerating && buildSteps.length > 0 && (activeProject && !isNewDraftMode || viewTab === 'sketch') && (
            <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e14] space-y-1.5">
              {statusNotice && (
                <div className="flex items-center gap-2 text-[12.5px] font-medium text-blue-600 dark:text-blue-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{statusNotice.text}</span>
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-1.5 sm:gap-3">
                {buildSteps.map((step, idx) => (
                  <div
                    key={`${step.title}_${idx}`}
                    className={`flex items-center gap-1.5 text-[12px] ${
                      step.status === 'done'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : step.status === 'in_progress'
                          ? 'text-slate-900 dark:text-white font-medium'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {step.status === 'done' ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : step.status === 'in_progress' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-current opacity-50 mx-0.5 shrink-0" />
                    )}
                    <span className="truncate">{step.title}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isGenerating && statusNotice && (
            <div
              className={`px-3 py-1.5 rounded-lg text-[12.5px] flex items-center justify-between gap-2 ${
                statusNotice.tone === 'error'
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                  : 'bg-blue-500/10 text-blue-700 dark:text-blue-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isAutoRepairing && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                <span className="truncate">{statusNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
                aria-label="Fechar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {selectedPreviewElement && !isNewDraftMode && (
            <div className="px-3 py-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-[12px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MousePointerClick className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Alvo no preview: <code className="font-mono font-semibold">&lt;{selectedPreviewElement.tagName}&gt;</code>
                  {selectedPreviewElement.textSnippet
                    ? ` "${selectedPreviewElement.textSnippet.slice(0, 48)}"`
                    : ` (${selectedPreviewElement.selector})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedPreviewElement(null);
                  try {
                    previewIframeRef.current?.contentWindow?.postMessage(
                      { source: 'morph-studio-host', type: 'clear_selected_element' },
                      '*'
                    );
                  } catch {}
                }}
                className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
                aria-label="Limpar elemento selecionado"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitStudioPrompt(agentPrompt);
            }}
            className="flex items-center gap-1.5 rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0b0e14] px-2.5 py-1.5 focus-within:border-blue-500 transition-colors"
          >
            <input
              ref={promptInputRef}
              type="text"
              value={agentPrompt}
              onChange={(e) => setAgentPrompt(e.target.value)}
              placeholder={
                viewTab === 'sketch'
                  ? 'Descreve o que este esboço deve fazer (ou envia direto)...'
                  : selectedPreviewElement
                    ? `O que queres alterar em <${selectedPreviewElement.tagName}>?`
                    : isNewDraftMode || !activeProject
                      ? 'Pede um site, app web, dashboard ou script...'
                      : 'Pede para alterar ou melhorar este projeto...'
              }
              className="flex-1 min-w-0 min-h-[40px] px-2 bg-transparent text-[14.5px] text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none"
            />

            <button
              type="button"
              onClick={handleMicToggle}
              aria-label={isDictating ? 'Parar ditado por voz' : 'Falar pedido por voz'}
              className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                isDictating || isVoiceActive
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
              }`}
              title={isDictating ? 'A ouvir...' : 'Falar'}
            >
              <Mic className="w-4 h-4" />
            </button>

            {isGenerating ? (
              <button
                type="button"
                onClick={handleStopGenerating}
                aria-label="Cancelar"
                title="Cancelar"
                className="min-h-[42px] min-w-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!agentPrompt.trim() && !sketchHasContent}
                aria-label="Aplicar"
                title={viewTab === 'sketch' ? 'Converter desenho e abrir preview' : 'Enviar e aplicar na hora'}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Fullscreen Playable Stage Modal */}
      {isFullscreenPreview && activeProject && isPreview && (
        <div className="fixed inset-0 z-50 bg-[#070b14] flex flex-col">
          <div className="h-12 px-4 bg-[#0f172a] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="text-[14px] font-semibold text-white truncate">
              {activeProject.title}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void executeProjectImmediately(activeProject, true)}
                className="min-h-[36px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                onClick={() => setIsFullscreenPreview(false)}
                className="min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </div>
          </div>
          <iframe
            ref={fullscreenIframeRef}
            key={`fs_${previewRunKey}`}
            title={`Fullscreen Preview: ${activeProject.title}`}
            sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock"
            srcDoc={previewSrcDoc}
            className="flex-1 w-full h-full border-0 bg-[#070b14]"
          />
        </div>
      )}
      {/* Engine Modules, Languages, Visual & Sound Asset Library Drawer */}
      <StudioAssetLibraryDrawer
        isOpen={showAssetLibrary}
        onClose={() => setShowAssetLibrary(false)}
        hasActiveProject={Boolean(activeProject && !isNewDraftMode)}
        isPreviewProject={isPreview}
        activeRuntime={activeProject?.runtime}
        apiFetch={apiFetch}
        onInjectAudioEngine={() => {
          if (!activeProject || !isPreview) return;
          const resolved = resolveProjectFiles(activeProject);
          const entryCode = resolved.files[resolved.entryFile] ?? activeProject.code;
          const res = injectMorphAudioIntoCode(entryCode);
          if (res.alreadyPresent) {
            setStatusNotice({ text: 'Motor de áudio já está ativo neste projeto.', tone: 'info' });
            setTimeout(() => setStatusNotice(null), 2200);
            return;
          }
          setProjectVersions(saveProjectVersion(activeProject, 'Antes de injetar MorphAudio'));
          const updated: CodeProject = {
            ...activeProject,
            code: res.code,
            entryFile: resolved.entryFile,
            files: {
              ...resolved.files,
              [resolved.entryFile]: res.code,
            },
            updatedAt: Date.now(),
          };
          onUpdateProject(updated);
          void onSyncCloudProject?.(updated);
          void executeProjectImmediately(updated, true);
          setStatusNotice({ text: 'Motor MorphAudio injetado e preview atualizado.', tone: 'info' });
          setTimeout(() => setStatusNotice(null), 2500);
        }}
        onInjectEngineModule={handleInjectEngineModule}
        onLaunchLanguageStarter={handleLaunchLanguageStarter}
        onApplyAssetWithAi={(instructionPrompt) => {
          void submitStudioPrompt(instructionPrompt);
        }}
      />
    </div>
  );
};
