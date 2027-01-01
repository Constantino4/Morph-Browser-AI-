import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { ChromeWindow } from './components/ChromeWindow';
import { ConfirmationModal } from './components/ConfirmationModal';
import { VerificationModal } from './components/VerificationModal';
import { FloatingVoiceWidget } from './components/FloatingVoiceWidget';
import { GlobalInputPopup, type GlobalPopupRequest } from './components/GlobalInputPopup';
import type { AuthModalMode } from './components/AuthModal';
import { WorkspaceConfirmModal } from './components/WorkspaceConfirmModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import type { SettingsSectionId } from './components/SettingsModal';
import { canSendBrowserNotification } from './utils/sitePermissions';

const MapPanel = lazy(() =>
  import('./components/MapPanel').then((m) => ({ default: m.MapPanel }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const CloudJobsModal = lazy(() =>
  import('./components/CloudJobsModal').then((m) => ({ default: m.CloudJobsModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const CodeStudioView = lazy(() =>
  import('./components/CodeStudioView').then((m) => ({ default: m.CodeStudioView }))
);
const ObsidianVaultView = lazy(() =>
  import('./components/ObsidianVaultView').then((m) => ({ default: m.ObsidianVaultView }))
);
import {
  auth,
  authPersistenceReady,
  getWorkspaceAccessToken,
  connectGoogleWorkspace,
} from './firebase';
import { onAuthStateChanged, applyActionCode, type User } from 'firebase/auth';
import {
  saveLocalSnapshot,
  loadLocalSnapshot,
  saveCloudWorkspace,
  upsertCloudMessage,
  syncVerifiedUserAndWorkspaceOnBoot,
  clearCloudChatHistory,
  compactTimelineSteps,
  refreshCurrentUser,
  upsertCloudBackgroundJob,
  listCloudBackgroundJobs,
  markCloudBackgroundJobRead,
  upsertCloudBookmark,
  deleteCloudBookmark,
  fetchCloudBookmarks,
  recordCloudHistoryEntry,
  clearCloudHistory,
  fetchCloudBrowserPrefs,
  upsertCloudBrowserPrefs,
  fetchCloudCredentialVault,
  upsertCloudCredentialVaultEntry,
  fetchCloudSessionVault,
  saveCloudSessionVault,
  fetchCloudCodeProjects,
  upsertCloudCodeProject,
  deleteCloudCodeProject,
  fetchCloudPluginsConfig,
  upsertCloudConnectorPrefs,
  fetchCloudVaultNotes,
  upsertCloudVaultNote,
  deleteCloudVaultNote,
  fetchCloudVaultTasks,
  upsertCloudVaultTask,
  deleteCloudVaultTask,
  fetchCloudScheduledTasks,
  upsertCloudScheduledTask,
  deleteCloudScheduledTask,
  type PersistedWorkspaceSnapshot,
} from './services/cloudPersistence';
import { deleteProjectVersions } from './services/studioVersions';
import { resolveTargetTabForVisualizar } from './utils/browserTabFocus';
import {
  AgentState,
  PlanStep,
  AgentEvent,
  AutofillConfirmRequest,
  BackgroundTabTask,
  BrowserObservation,
  BrowserPrefs,
  EncryptedCredentialRecord,
  TaskFindings,
  SensitiveActionRequest,
  ExtractedQuote,
  ChatMessage,
  BusinessPlace,
  MapSearchResult,
  CalendarEvent,
  NavigationTimelineStep,
  GroundingWebSource,
  GroundingMapSource,
  GroundingMode,
  PendingUserInputRequest,
  GeneratedImageData,
  CapturedMediaItem,
  WorkspaceConfirmPayload,
  WorkspaceConnectorPrefs,
  CloudJobItem,
  BookmarkItem,
  BrowserDownloadItem,
  PublicProState,
  CodeProject,
  StudioRunResult,
  VaultNoteItem,
  VaultTaskItem,
  VaultTaskPriority,
  ScheduledTaskItem,
  ScheduledTaskMode,
  UiControlPayload,
} from './types/agent';
import {
  AudioLines,
  Bell,
  BookOpen,
  Code2,
  ExternalLink,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  Pause,
  Settings,
  ShieldCheck,
  Square,
  UserCircle2,
  X,
} from 'lucide-react';

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [agentState, setAgentState] = useState<AgentState>('IDLE');
  const [activePlan, setActivePlan] = useState<PlanStep[]>([]);
  const [activeQuotes, setActiveQuotes] = useState<ExtractedQuote[]>([]);
  const [latestFindings, setLatestFindings] = useState<TaskFindings | null>(null);
  const [timelineSteps, setTimelineSteps] = useState<NavigationTimelineStep[]>([]);
  const [currentObjective, setCurrentObjective] = useState<string>('');
  const [browserObservation, setBrowserObservation] = useState<BrowserObservation | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<SensitiveActionRequest | null>(null);
  const [isBrowserOpen, setIsBrowserOpen] = useState(false);
  const [isBrowserExpanded, setIsBrowserExpanded] = useState(false);
  const [browserLiveFocusTick, setBrowserLiveFocusTick] = useState(0);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [historyTopics, setHistoryTopics] = useState<string[]>([]);
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
  const [lastVerificationField, setLastVerificationField] = useState<string | null>(null);

  // Google Maps & Grounding state
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [mapPlaces, setMapPlaces] = useState<BusinessPlace[]>([]);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({ lat: 38.7223, lng: -9.1393 });
  const [mapQuery, setMapQuery] = useState<string>('');
  const [selectedMapPlaceId, setSelectedMapPlaceId] = useState<string | null>(null);
  const [mapGroundingSources, setMapGroundingSources] = useState<GroundingMapSource[]>([]);
  const [groundingMode, setGroundingMode] = useState<GroundingMode>('auto');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isMapsQuotaExceeded, setIsMapsQuotaExceeded] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const currentAssistantMsgIdRef = useRef<string | null>(null);
  const currentRunIdRef = useRef<string | null>(null);
  const processedEventIdsRef = useRef<Set<string>>(new Set());
  const runStartTimeRef = useRef<number>(0);
  const [pendingUserInput, setPendingUserInput] = useState<PendingUserInputRequest | null>(null);
  const [globalPopupRequest, setGlobalPopupRequest] = useState<GlobalPopupRequest | null>(null);
  const [globalPopupValues, setGlobalPopupValues] = useState<Record<string, string>>({});
  const [isGlobalPopupSubmitting, setIsGlobalPopupSubmitting] = useState(false);
  const [popupSubmitSignal, setPopupSubmitSignal] = useState<{ seq: number; fields: Record<string, string> } | null>(null);
  const browserViewportRef = useRef<{ width: number; height: number } | undefined>(undefined);
  const dismissedFormSignaturesRef = useRef<Set<string>>(new Set());
  const clickQueueRef = useRef<Promise<void>>(Promise.resolve());
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Persistent Auth & Cloud Sync State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [resetOobCode, setResetOobCode] = useState<string | null>(null);
  const [workspaceConfirmRequest, setWorkspaceConfirmRequest] = useState<WorkspaceConfirmPayload | null>(null);
  const [isWorkspaceSubmitting, setIsWorkspaceSubmitting] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [isConnectingWorkspace, setIsConnectingWorkspace] = useState(false);
  const [workspaceTokenVersion, setWorkspaceTokenVersion] = useState(0);
  const [cloudJobs, setCloudJobs] = useState<CloudJobItem[]>([]);
  const [isJobsModalOpen, setIsJobsModalOpen] = useState(false);
  const [jobsModalTab, setJobsModalTab] = useState<'alerts' | 'schedule'>('alerts');
  const [jobsModalDraft, setJobsModalDraft] = useState<{ title: string; objective: string } | null>(null);

  // Morph Browser Library State (Bookmarks, History, Downloads) & Settings Modal
  const [proState, setProState] = useState<PublicProState | null>(null);
  const [downloads, setDownloads] = useState<BrowserDownloadItem[]>([]);
  const [cloudBookmarks, setCloudBookmarks] = useState<BookmarkItem[]>([]);
  const [chromeLibrarySection, setChromeLibrarySection] = useState<'bookmarks' | 'history' | 'downloads' | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('main');
  const [backgroundTasks, setBackgroundTasks] = useState<BackgroundTabTask[]>([]);
  const [isBgPanelOpen, setIsBgPanelOpen] = useState(false);
  const [autofillConfirmReq, setAutofillConfirmReq] = useState<AutofillConfirmRequest | null>(null);
  const [autofillTrustOnConfirm, setAutofillTrustOnConfirm] = useState(true);
  const [isConfirmingAutofill, setIsConfirmingAutofill] = useState(false);
  const [isObsidianOpen, setIsObsidianOpen] = useState(false);
  const [hasOpenedObsidian, setHasOpenedObsidian] = useState(false);
  const [isAppFullscreen, setIsAppFullscreen] = useState(false);
  const [vaultNotes, setVaultNotes] = useState<VaultNoteItem[]>([]);
  const [vaultTasks, setVaultTasks] = useState<VaultTaskItem[]>([]);
  const [selectedVaultNoteId, setSelectedVaultNoteId] = useState<string | null>(null);
  const [scheduledTasks, setScheduledTasks] = useState<ScheduledTaskItem[]>([]);
  const syncedScheduledSigRef = useRef<Map<string, string>>(new Map());
  const syncedVaultNoteSigRef = useRef<Map<string, string>>(new Map());
  const syncedVaultTaskSigRef = useRef<Map<string, string>>(new Map());
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [hasOpenedStudio, setHasOpenedStudio] = useState(false);

  useEffect(() => {
    if (isStudioOpen) setHasOpenedStudio(true);
  }, [isStudioOpen]);

  useEffect(() => {
    if (isObsidianOpen) setHasOpenedObsidian(true);
  }, [isObsidianOpen]);
  const [studioProjects, setStudioProjects] = useState<CodeProject[]>(() => {
    try {
      const raw = localStorage.getItem('morph_studio_projects_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return (parsed as CodeProject[]).filter((p) => !String(p.id || '').startsWith('tpl_'));
        }
      }
    } catch {}
    return [];
  });
  const [activeStudioProjectId, setActiveStudioProjectId] = useState<string>(() => {
    try {
      const savedActive = localStorage.getItem('morph_studio_active_id_v1');
      const raw = localStorage.getItem('morph_studio_projects_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const userOwned = (parsed as CodeProject[]).filter((p) => !String(p.id || '').startsWith('tpl_'));
          if (savedActive && userOwned.some((p) => p.id === savedActive)) {
            return savedActive;
          }
          if (userOwned[0]?.id) return String(userOwned[0].id);
        }
      }
    } catch {}
    return '';
  });
  const studioCloudSyncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const studioProjectFromAgentRef = useRef<(proj: CodeProject) => void>(() => {});
  const sessionVaultSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRecordedHistoryKeyRef = useRef<string>('');
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const lastWorkspaceObjectiveRef = useRef<string | null>(null);
  const notifiedFinishedJobsRef = useRef<Set<string>>(new Set());
  const hasHydratedWorkspaceRef = useRef(false);
  const inFlightBrowserStateRef = useRef<Promise<BrowserObservation | null> | null>(null);
  const latestStateRef = useRef<{
    messages: ChatMessage[];
    browserObservation: BrowserObservation | null;
    isBrowserOpen: boolean;
    isVoiceActive: boolean;
    currentObjective: string;
    historyTopics: string[];
    timelineSteps: NavigationTimelineStep[];
    currentUser: User | null;
  }>({
    messages: [],
    browserObservation: null,
    isBrowserOpen: false,
    isVoiceActive: false,
    currentObjective: '',
    historyTopics: [],
    timelineSteps: [],
    currentUser: null,
  });
  const syncedMsgSignatureRef = useRef<Map<string, string>>(new Map());
  const lastRestoredUrlRef = useRef<string>('');

  const getEffectiveViewport = (): { width: number; height: number } => {
    if (browserViewportRef.current) return browserViewportRef.current;
    if (typeof window === 'undefined') return { width: 1180, height: 820 };
    if (window.innerWidth < 768) {
      return {
        width: Math.max(360, window.innerWidth),
        height: Math.max(500, window.innerHeight - 96),
      };
    }
    return {
      width: isBrowserExpanded
        ? Math.max(780, window.innerWidth - (isSidebarOpen ? 260 : 0))
        : Math.min(780, Math.max(560, Math.round(window.innerWidth * 0.48))),
      height: Math.max(540, window.innerHeight - 120),
    };
  };

  // Sync canonical & og:url dynamically with live public origin + path
  useEffect(() => {
    try {
      const liveUrl = window.location.origin + window.location.pathname;
      let canonical = document.querySelector('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        document.head.appendChild(canonical);
      }
      canonical.setAttribute('href', liveUrl);
      let ogUrl = document.querySelector('meta[property="og:url"]');
      if (!ogUrl) {
        ogUrl = document.createElement('meta');
        ogUrl.setAttribute('property', 'og:url');
        document.head.appendChild(ogUrl);
      }
      ogUrl.setAttribute('content', liveUrl);
    } catch {}
  }, []);

  // Automatically open GlobalInputPopup when an external page requests login, registration, name, email, or 2FA code
  useEffect(() => {
    const form = browserObservation?.detectedForm;
    if (!form) return;
    if (dismissedFormSignaturesRef.current.has(form.signature)) return;
    if (globalPopupRequest || pendingUserInput) return;

    const initialVals: Record<string, string> = {};
    for (const f of form.fields) {
      initialVals[f.name] = '';
    }
    setGlobalPopupValues(initialVals);
    setGlobalPopupRequest({
      id: `form_${Date.now()}`,
      kind: 'form',
      title: form.title,
      prompt: form.prompt,
      url: browserObservation?.url,
      fields: form.fields,
      source: 'browser_form',
    });
  }, [browserObservation?.detectedForm?.signature, browserObservation?.url, globalPopupRequest, pendingUserInput]);

  // Case A: Persistent top-level listener for Google Maps Platform quota exhaustion
  useEffect(() => {
    const handleQuota = () => setIsMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Sync dynamic Light / Dark theme class & meta theme-color from browser preferences
  const activeTheme = proState?.browserPrefs?.theme || 'dark';
  useEffect(() => {
    const isLight = activeTheme === 'light';
    document.documentElement.classList.toggle('dark', !isLight);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isLight ? '#f8fafc' : '#09090b');
    }
  }, [activeTheme]);

  // Keep Navegador drawer, Notas & Estúdio de Código cleanly mutually exclusive when Browser opens
  useEffect(() => {
    if (isBrowserOpen) {
      setIsStudioOpen(false);
      setIsObsidianOpen(false);
    }
  }, [isBrowserOpen]);

  // Sync browser Fullscreen API state with in-app expanded view
  useEffect(() => {
    const onFsChange = () => {
      try {
        setIsAppFullscreen(Boolean(document.fullscreenElement));
      } catch {}
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleAppFullscreen = async (force?: boolean) => {
    const next = typeof force === 'boolean' ? force : !isAppFullscreen;
    setIsAppFullscreen(next);
    if (next) {
      setIsSidebarOpen(false);
    }
    try {
      if (next) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Sandboxed iframe may disallow native Fullscreen API; in-app expanded mode still works cleanly
    }
  };

  // User creations are added dynamically via Studio, Chat, or Voice and synced to cloud/localStorage

  // Persist Code Studio projects and active selection locally
  useEffect(() => {
    try {
      if (studioProjects.length === 0) {
        localStorage.removeItem('morph_studio_projects_v1');
      } else {
        localStorage.setItem('morph_studio_projects_v1', JSON.stringify(studioProjects.slice(0, 40)));
      }
    } catch {}
  }, [studioProjects]);

  useEffect(() => {
    try {
      if (activeStudioProjectId) {
        localStorage.setItem('morph_studio_active_id_v1', activeStudioProjectId);
      } else {
        localStorage.removeItem('morph_studio_active_id_v1');
      }
    } catch {}
  }, [activeStudioProjectId]);

  // Multi-tenant session identifier helper (pinned per authenticated user when signed in)
  const getSessionId = (uidOverride?: string | null): string => {
    try {
      const effectiveUid =
        uidOverride !== undefined
          ? uidOverride
          : currentUser?.uid || latestStateRef.current.currentUser?.uid;
      if (effectiveUid) {
        const userSid = `user_${effectiveUid}`;
        document.cookie = `morph_session_id=${encodeURIComponent(userSid)}; path=/; SameSite=Lax`;
        return userSid;
      }
      let sid = localStorage.getItem('morph_session_id');
      if (!sid) {
        sid = 'sess_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
        localStorage.setItem('morph_session_id', sid);
      }
      document.cookie = `morph_session_id=${encodeURIComponent(sid)}; path=/; SameSite=Lax`;
      return sid;
    } catch {
      return 'default';
    }
  };

  const apiFetch = useCallback((url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let sid = 'default';
    try {
      const effectiveUid = latestStateRef.current.currentUser?.uid;
      if (effectiveUid) {
        sid = `user_${effectiveUid}`;
      } else {
        let stored = localStorage.getItem('morph_session_id');
        if (!stored) {
          stored = 'sess_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
          localStorage.setItem('morph_session_id', stored);
        }
        sid = stored;
      }
      document.cookie = `morph_session_id=${encodeURIComponent(sid)}; path=/; SameSite=Lax`;
    } catch {}
    const headers = new Headers(init?.headers || {});
    headers.set('x-session-id', sid);
    const wsToken = getWorkspaceAccessToken();
    if (wsToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${wsToken}`);
    }
    return fetch(url, {
      ...init,
      headers,
    });
  }, []);

  const buildCurrentWorkspaceSnapshot = (
    obsOverride?: BrowserObservation | null
  ): PersistedWorkspaceSnapshot => {
    const obs = obsOverride !== undefined ? obsOverride : browserObservation;
    const activeUrl = obs?.url || 'about:blank';
    const activeScrollY = Math.max(0, Math.round(obs?.scrollPosition?.y || 0));
    const activeTabId = obs?.activeTabId || 'tab_1';

    const tabs =
      obs?.tabs && obs.tabs.length > 0
        ? obs.tabs.slice(0, 15).map((t) => ({
            id: t.id,
            url: t.id === activeTabId ? activeUrl : t.url || 'about:blank',
            title: t.id === activeTabId ? obs.title || t.title : t.title || 'Nova Aba',
            scrollY: t.id === activeTabId ? activeScrollY : 0,
          }))
        : [{ id: activeTabId, url: activeUrl, title: obs?.title || 'Nova Aba', scrollY: activeScrollY }];

    return {
      activeTabId,
      activeUrl,
      scrollY: activeScrollY,
      isBrowserOpen,
      isVoiceActive,
      currentObjective,
      tabs,
      historyTopics,
      timelineSteps: compactTimelineSteps(timelineSteps),
      updatedAtMs: Date.now(),
    };
  };

  const restoreBrowserFromWorkspace = async (
    ws: PersistedWorkspaceSnapshot | null | undefined,
    uidOverride?: string | null
  ) => {
    if (!ws) return;
    const hasNonBlankUrl =
      (ws.activeUrl && ws.activeUrl !== 'about:blank') ||
      (ws.tabs || []).some((t) => t.url && t.url !== 'about:blank');
    if (!hasNonBlankUrl) return;

    const restoreSig = `${ws.activeTabId}|${ws.activeUrl}|${(ws.tabs || []).length}`;
    if (lastRestoredUrlRef.current === restoreSig) return;
    lastRestoredUrlRef.current = restoreSig;

    try {
      const sid = getSessionId(uidOverride);
      const res = await fetch('/api/browser/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-id': sid,
        },
        body: JSON.stringify({
          tabs: ws.tabs,
          activeTabId: ws.activeTabId,
          activeUrl: ws.activeUrl,
          scrollY: ws.scrollY,
          viewport: getEffectiveViewport(),
        }),
      });
      if (res.ok) {
        const obs = await res.json();
        setBrowserObservation(obs);
      }
    } catch (err) {
      console.warn('[App] Could not restore browser session:', err);
    }
  };

  // Detect Firebase email links (?mode=resetPassword&oobCode=... or verifyEmail) + initial local hydration
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      const oobCode = params.get('oobCode');
      if (mode === 'resetPassword' && oobCode) {
        setResetOobCode(oobCode);
        setAuthModalMode('reset_password');
        setIsAuthModalOpen(true);
      } else if (mode === 'verifyEmail' && oobCode) {
        applyActionCode(auth, oobCode)
          .then(async () => {
            await refreshCurrentUser();
            const url = new URL(window.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('oobCode');
            url.searchParams.delete('apiKey');
            url.searchParams.delete('lang');
            window.history.replaceState({}, '', url.pathname + url.search);
          })
          .catch(() => {});
      }
    } catch {}

    const localInitial = loadLocalSnapshot(null);
    if (localInitial) {
      if (localInitial.messages.length > 0) {
        setMessages(localInitial.messages);
      }
      if (localInitial.workspace.historyTopics.length > 0) {
        setHistoryTopics(localInitial.workspace.historyTopics);
      }
      if (localInitial.workspace.currentObjective) {
        setCurrentObjective(localInitial.workspace.currentObjective);
      }
      if (localInitial.workspace.timelineSteps.length > 0) {
        setTimelineSteps(localInitial.workspace.timelineSteps);
      }
      setIsBrowserOpen(localInitial.workspace.isBrowserOpen);
      setIsVoiceActive(false);
      void restoreBrowserFromWorkspace(localInitial.workspace, null);
    }
    hasHydratedWorkspaceRef.current = true;
  }, []);

  // Auth listener: hydrates permanent Firestore workspace + chat history across devices & reboots
  useEffect(() => {
    let unsub = () => {};
    let cancelled = false;

    authPersistenceReady.finally(() => {
      if (cancelled) return;
      unsub = onAuthStateChanged(auth, async (user) => {
        setCurrentUser(user);
        if (!user) return;

        const userLocal = loadLocalSnapshot(user.uid) || loadLocalSnapshot(null);
        if (userLocal && userLocal.messages.length > 0 && latestStateRef.current.messages.length === 0) {
          setMessages(userLocal.messages);
        }

        if (user.emailVerified) {
          try {
            const [
              synced,
              savedCloudBookmarks,
              cloudCreds,
              cloudSessionVault,
              cloudPrefs,
              cloudProjects,
              cloudPlugins,
              cloudVaultNotes,
              cloudVaultTasks,
              cloudScheduledTasks,
            ] = await Promise.all([
              syncVerifiedUserAndWorkspaceOnBoot(user, userLocal),
              fetchCloudBookmarks(user).catch(() => []),
              fetchCloudCredentialVault(user).catch(() => []),
              fetchCloudSessionVault(user).catch(() => null),
              fetchCloudBrowserPrefs(user).catch(() => null),
              fetchCloudCodeProjects(user).catch(() => []),
              fetchCloudPluginsConfig(user).catch(() => null),
              fetchCloudVaultNotes(user).catch(() => []),
              fetchCloudVaultTasks(user).catch(() => []),
              fetchCloudScheduledTasks(user).catch(() => []),
            ]);
            if (cancelled) return;

            const sid = getSessionId(user.uid);
            const bootHeaders = {
              'Content-Type': 'application/json',
              'x-session-id': sid,
            };

            if (cloudCreds.length > 0) {
              await fetch('/api/vault/credentials/sync-from-cloud', {
                method: 'POST',
                headers: bootHeaders,
                body: JSON.stringify({ envelopes: cloudCreds }),
              }).catch(() => {});
            }

            if (cloudSessionVault) {
              await fetch('/api/vault/session/restore', {
                method: 'POST',
                headers: bootHeaders,
                body: JSON.stringify({ envelope: cloudSessionVault }),
              }).catch(() => {});
            }

            if (cloudPrefs) {
              const prefRes = await fetch('/api/pro/browser-prefs', {
                method: 'POST',
                headers: bootHeaders,
                body: JSON.stringify(cloudPrefs),
              }).catch(() => null);
              if (prefRes && prefRes.ok) {
                const prefData = await prefRes.json();
                if (prefData.proState) setProState(prefData.proState);
              }
            }

            if (cloudPlugins && (cloudPlugins.connectorEmail || cloudPlugins.connectorConnectedAt)) {
              const connRes = await fetch('/api/pro/connectors', {
                method: 'POST',
                headers: bootHeaders,
                body: JSON.stringify({
                  email: cloudPlugins.connectorEmail,
                  drive: cloudPlugins.connectorDrive,
                  docs: cloudPlugins.connectorDocs,
                  calendar: cloudPlugins.connectorCalendar,
                  gmail: cloudPlugins.connectorGmail,
                  connectedAt: cloudPlugins.connectorConnectedAt,
                }),
              }).catch(() => null);
              if (connRes && connRes.ok) {
                const connData = await connRes.json();
                if (connData.proState) setProState(connData.proState);
              }
            }

            if (cloudVaultNotes.length > 0 || cloudVaultTasks.length > 0) {
              for (const n of cloudVaultNotes) {
                syncedVaultNoteSigRef.current.set(n.id, `${n.updatedAtMs}:${n.content.length}`);
              }
              for (const t of cloudVaultTasks) {
                syncedVaultTaskSigRef.current.set(t.id, `${t.updatedAtMs}:${t.completed}`);
              }
              const vSyncRes = await fetch('/api/vault/notes/sync-from-cloud', {
                method: 'POST',
                headers: bootHeaders,
                body: JSON.stringify({ notes: cloudVaultNotes, tasks: cloudVaultTasks }),
              }).catch(() => null);
              if (vSyncRes && vSyncRes.ok) {
                const vData = await vSyncRes.json();
                if (Array.isArray(vData.notes)) setVaultNotes(vData.notes);
                if (Array.isArray(vData.tasks)) setVaultTasks(vData.tasks);
              }
            } else {
              void refreshVaultAndScheduler();
            }

            if (cloudScheduledTasks.length > 0) {
              for (const st of cloudScheduledTasks) {
                syncedScheduledSigRef.current.set(
                  st.id,
                  `${st.status}:${st.runCount}:${st.runAtMs}:${st.updatedAtMs}`
                );
              }
              const sSyncRes = await fetch('/api/scheduler/tasks/sync-from-cloud', {
                method: 'POST',
                headers: bootHeaders,
                body: JSON.stringify({ tasks: cloudScheduledTasks }),
              }).catch(() => null);
              if (sSyncRes && sSyncRes.ok) {
                const sData = await sSyncRes.json();
                if (Array.isArray(sData.tasks)) setScheduledTasks(sData.tasks);
              }
            }

            setWorkspaceTokenVersion((v) => v + 1);

            if (savedCloudBookmarks.length > 0) {
              setCloudBookmarks(savedCloudBookmarks);
            }

            if (cloudProjects.length > 0) {
              setStudioProjects((prev) => {
                const byId = new Map<string, CodeProject>();
                for (const p of prev) byId.set(p.id, p);
                for (const cp of cloudProjects) {
                  const localExisting = byId.get(cp.id);
                  if (!localExisting || cp.updatedAt >= localExisting.updatedAt) {
                    byId.set(cp.id, cp);
                  }
                }
                const merged = Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
                return merged.slice(0, 50);
              });
              setActiveStudioProjectId((prev) => prev || cloudProjects[0].id);
            }

            if (synced.messages.length > 0) {
              setMessages(synced.messages);
              for (const m of synced.messages) {
                syncedMsgSignatureRef.current.set(
                  m.id,
                  `${m.content}|${m.platformAction?.url || ''}`
                );
              }
            }
            if (synced.workspace) {
              if (synced.workspace.historyTopics.length > 0) {
                setHistoryTopics(synced.workspace.historyTopics);
              }
              if (synced.workspace.currentObjective) {
                setCurrentObjective(synced.workspace.currentObjective);
              }
              if (synced.workspace.timelineSteps.length > 0) {
                setTimelineSteps(synced.workspace.timelineSteps);
              }
              setIsBrowserOpen(synced.workspace.isBrowserOpen);
              setIsVoiceActive(false);
              saveLocalSnapshot(user.uid, {
                workspace: synced.workspace,
                messages: synced.messages,
              });
              await restoreBrowserFromWorkspace(synced.workspace, user.uid);
            }
          } catch (err) {
            console.warn('[App] Sincronização cloud indisponível no arranque, a usar cópia local:', err);
          }
        }
      });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  // Keep latest snapshot ref always fresh for unload/pagehide/visibilitychange flushes
  useEffect(() => {
    latestStateRef.current = {
      messages,
      browserObservation,
      isBrowserOpen,
      isVoiceActive,
      currentObjective,
      historyTopics,
      timelineSteps,
      currentUser,
    };
  }, [
    messages,
    browserObservation,
    isBrowserOpen,
    isVoiceActive,
    currentObjective,
    historyTopics,
    timelineSteps,
    currentUser,
  ]);

  // Continuous persistence on every change (immediate local + debounced Firestore)
  useEffect(() => {
    if (!hasHydratedWorkspaceRef.current) return;
    const ws = buildCurrentWorkspaceSnapshot();
    saveLocalSnapshot(currentUser?.uid || null, { workspace: ws, messages });

    if (!currentUser || !currentUser.emailVerified) return;

    const timer = setTimeout(() => {
      saveCloudWorkspace(currentUser, ws).catch((err) => {
        console.warn('[App] Falha ao sincronizar workspace na nuvem:', err);
      });
      for (const msg of messages.slice(-40)) {
        if (!msg.content || !msg.content.trim()) continue;
        if (msg.role === 'assistant' && msg.browsing && msg.browsing.state !== 'COMPLETED' && msg.browsing.state !== 'FAILED') {
          continue;
        }
        const sig = `${msg.content}|${msg.platformAction?.url || ''}`;
        if (syncedMsgSignatureRef.current.get(msg.id) !== sig) {
          syncedMsgSignatureRef.current.set(msg.id, sig);
          upsertCloudMessage(currentUser, msg).catch((err) => {
            console.warn('[App] Falha ao sincronizar mensagem na nuvem:', err);
          });
        }
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [
    messages,
    browserObservation?.activeTabId,
    browserObservation?.url,
    browserObservation?.title,
    browserObservation?.scrollPosition?.y,
    browserObservation?.tabs,
    isBrowserOpen,
    isVoiceActive,
    currentObjective,
    historyTopics,
    timelineSteps,
    currentUser,
  ]);

  // Flush persistence synchronously when phone screen sleeps, app backgrounds, or page closes
  useEffect(() => {
    const flushNow = () => {
      if (!hasHydratedWorkspaceRef.current) return;
      const snap = latestStateRef.current;
      const obs = snap.browserObservation;
      const activeUrl = obs?.url || 'about:blank';
      const activeTabId = obs?.activeTabId || 'tab_1';
      const scrollY = Math.max(0, Math.round(obs?.scrollPosition?.y || 0));
      const tabs =
        obs?.tabs && obs.tabs.length > 0
          ? obs.tabs.slice(0, 15).map((t) => ({
              id: t.id,
              url: t.id === activeTabId ? activeUrl : t.url || 'about:blank',
              title: t.id === activeTabId ? obs.title || t.title : t.title || 'Nova Aba',
              scrollY: t.id === activeTabId ? scrollY : 0,
            }))
          : [{ id: activeTabId, url: activeUrl, title: obs?.title || 'Nova Aba', scrollY }];

      const ws: PersistedWorkspaceSnapshot = {
        activeTabId,
        activeUrl,
        scrollY,
        isBrowserOpen: snap.isBrowserOpen,
        isVoiceActive: snap.isVoiceActive,
        currentObjective: snap.currentObjective,
        tabs,
        historyTopics: snap.historyTopics,
        timelineSteps: compactTimelineSteps(snap.timelineSteps),
        updatedAtMs: Date.now(),
      };

      saveLocalSnapshot(snap.currentUser?.uid || null, {
        workspace: ws,
        messages: snap.messages,
      });

      if (snap.currentUser?.emailVerified) {
        saveCloudWorkspace(snap.currentUser, ws).catch(() => {});
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    const handleExitIncognitoCleanup = () => {
      flushNow();
      if (proState?.browserPrefs?.lockIncognitoOnExit) {
        const hasIncognito = latestStateRef.current.browserObservation?.tabs?.some((t) => t.incognito);
        if (hasIncognito) {
          try {
            const sid = getSessionId();
            void fetch('/api/pro/clear-browsing-data', {
              method: 'POST',
              keepalive: true,
              headers: {
                'Content-Type': 'application/json',
                'x-session-id': sid,
              },
              body: JSON.stringify({
                history: false,
                cookies: false,
                cache: false,
                downloads: false,
                closeIncognito: true,
              }),
            });
          } catch {}
        }
      }
    };
    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleExitIncognitoCleanup);
    window.addEventListener('beforeunload', handleExitIncognitoCleanup);
    return () => {
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleExitIncognitoCleanup);
      window.removeEventListener('beforeunload', handleExitIncognitoCleanup);
    };
  }, [proState?.browserPrefs?.lockIncognitoOnExit]);

  const triggerViewportSync = (vp: { width: number; height: number }, currentObs?: BrowserObservation | null) => {
    const obs = currentObs !== undefined ? currentObs : latestStateRef.current.browserObservation;
    if (!obs?.url || !obs.url.startsWith('http')) return;
    const curW = obs.viewportWidth || 0;
    const curH = obs.viewportHeight || 0;
    if (Math.abs(curW - vp.width) < 24 && Math.abs(curH - vp.height) < 24) return;

    if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    resizeTimerRef.current = setTimeout(async () => {
      try {
        const res = await apiFetch('/api/browser/resize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ viewport: vp }),
        });
        if (res.ok) {
          setBrowserObservation(await res.json());
        }
      } catch (err) {
        console.warn('[App] Viewport resize sync warning:', err);
      }
    }, 180);
  };

  useEffect(() => {
    if (isBrowserOpen) {
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
      void refreshBrowserState();
      triggerViewportSync(getEffectiveViewport(), browserObservation);
    }
    return () => {
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBrowserOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleMq = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsSidebarOpen(false);
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleMq);
      return () => mq.removeEventListener('change', handleMq);
    }
  }, []);

  // Global listener for seamless iframe navigation, Chromium visual clicks & scrolling, and form proxying
  useEffect(() => {
    const handleFrameMessage = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'MORPH_NAVIGATE' && e.data.href) {
        handleNavigate(e.data.href);
      } else if (e.data.type === 'MORPH_BACK') {
        handleBack();
      } else if (e.data.type === 'MORPH_SUBMIT_FORM' && e.data.action) {
        handleFormSubmit(e.data.action, e.data.method, e.data.fields);
      } else if (e.data.type === 'MORPH_CLICK_AT' && typeof e.data.x === 'number' && typeof e.data.y === 'number') {
        const clickX = e.data.x;
        const clickY = e.data.y;
        const clickElemId = e.data.elementId ? String(e.data.elementId) : undefined;
        const clickSourceVp =
          e.data.sourceViewport &&
          typeof e.data.sourceViewport.width === 'number' &&
          typeof e.data.sourceViewport.height === 'number'
            ? { width: e.data.sourceViewport.width, height: e.data.sourceViewport.height }
            : undefined;
        clickQueueRef.current = clickQueueRef.current
          .then(() => handleClickAt(clickX, clickY, clickElemId, clickSourceVp))
          .catch(() => {});
      } else if (e.data.type === 'MORPH_CLICK_AT_AND_INPUT') {
        const fieldName = String(e.data.fieldName || 'campo');
        const fieldType = String(e.data.fieldType || 'text');
        const currentValue = String(e.data.currentValue || '');
        const elementId = e.data.elementId ? String(e.data.elementId) : undefined;
        const clickX = typeof e.data.x === 'number' ? e.data.x : undefined;
        const clickY = typeof e.data.y === 'number' ? e.data.y : undefined;
        const sourceViewport =
          e.data.sourceViewport &&
          typeof e.data.sourceViewport.width === 'number' &&
          typeof e.data.sourceViewport.height === 'number'
            ? { width: e.data.sourceViewport.width, height: e.data.sourceViewport.height }
            : undefined;
        setGlobalPopupValues({ [fieldName]: currentValue });
        setGlobalPopupRequest({
          id: `field_${Date.now()}`,
          kind: 'browser_field',
          title: 'Preencher campo da página',
          prompt: `Insere ou dita por voz o valor para "${fieldName}":`,
          fields: [{ name: fieldName, label: fieldName, type: fieldType, required: false }],
          source: 'browser_field',
          elementId,
          clickX,
          clickY,
          sourceViewport,
        });
      } else if (e.data.type === 'MORPH_SCROLL') {
        const dir = e.data.direction === 'up' ? 'up' : 'down';
        const amt = Number(e.data.amount) || 400;
        void handleScrollAmount(dir, amt);
      }
    };
    window.addEventListener('message', handleFrameMessage);
    return () => window.removeEventListener('message', handleFrameMessage);
  }, []);

  const scheduleCloudSessionVaultSync = () => {
    if (sessionVaultSyncTimerRef.current) clearTimeout(sessionVaultSyncTimerRef.current);
    sessionVaultSyncTimerRef.current = setTimeout(async () => {
      const user = latestStateRef.current.currentUser;
      const obs = latestStateRef.current.browserObservation;
      if (!user || !user.emailVerified || obs?.incognito) return;
      try {
        const res = await apiFetch('/api/vault/session/export');
        if (!res.ok) return;
        const d = await res.json();
        if (d?.envelope) {
          await saveCloudSessionVault(user, d.envelope);
        }
      } catch {}
    }, 1200);
  };

  // Fetch initial browser observation, background tasks & library state
  const refreshProState = async () => {
    try {
      const [proRes, dlRes, bgRes] = await Promise.all([
        apiFetch('/api/pro/state'),
        apiFetch('/api/browser/downloads'),
        apiFetch('/api/browser/background-tabs'),
      ]);
      if (proRes.ok) {
        const st: PublicProState = await proRes.json();
        setProState(st);
      }
      if (dlRes.ok) {
        const dData = await dlRes.json();
        if (Array.isArray(dData.downloads)) setDownloads(dData.downloads);
      }
      if (bgRes.ok) {
        const bgData = await bgRes.json();
        if (Array.isArray(bgData.tasks)) setBackgroundTasks(bgData.tasks);
      }
    } catch (err) {
      console.warn('Failed to refresh pro state:', err);
    }
  };

  const refreshVaultAndScheduler = async () => {
    try {
      const [notesRes, tasksRes, schedRes] = await Promise.all([
        apiFetch('/api/vault/notes'),
        apiFetch('/api/vault/tasks'),
        apiFetch('/api/scheduler/tasks'),
      ]);
      const user = latestStateRef.current.currentUser;
      const canCloudSync = Boolean(user && user.emailVerified);

      if (notesRes.ok) {
        const nData = await notesRes.json();
        if (Array.isArray(nData.notes)) {
          const serverNotes = nData.notes as VaultNoteItem[];
          setVaultNotes(serverNotes);
          if (canCloudSync) {
            for (const note of serverNotes.slice(0, 40)) {
              const sig = `${note.updatedAtMs}:${note.content.length}`;
              if (syncedVaultNoteSigRef.current.get(note.id) !== sig) {
                syncedVaultNoteSigRef.current.set(note.id, sig);
                void upsertCloudVaultNote(user, note).catch(() => {});
              }
            }
          }
        }
      }
      if (tasksRes.ok) {
        const tData = await tasksRes.json();
        if (Array.isArray(tData.tasks)) {
          const serverTasks = tData.tasks as VaultTaskItem[];
          setVaultTasks(serverTasks);
          if (canCloudSync) {
            for (const task of serverTasks.slice(0, 40)) {
              const sig = `${task.updatedAtMs}:${task.completed}`;
              if (syncedVaultTaskSigRef.current.get(task.id) !== sig) {
                syncedVaultTaskSigRef.current.set(task.id, sig);
                void upsertCloudVaultTask(user, task).catch(() => {});
              }
            }
          }
        }
      }
      if (schedRes.ok) {
        const sData = await schedRes.json();
        if (Array.isArray(sData.tasks)) {
          const serverSched = sData.tasks as ScheduledTaskItem[];
          setScheduledTasks(serverSched);
          if (canCloudSync) {
            for (const st of serverSched.slice(0, 40)) {
              const sig = `${st.status}:${st.runCount}:${st.runAtMs}:${st.updatedAtMs}`;
              if (syncedScheduledSigRef.current.get(st.id) !== sig) {
                syncedScheduledSigRef.current.set(st.id, sig);
                void upsertCloudScheduledTask(user, st).catch(() => {});
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('Failed to refresh vault/scheduler state:', err);
    }
  };

  useEffect(() => {
    void refreshProState();
    void refreshVaultAndScheduler();
    return () => {
      if (sessionVaultSyncTimerRef.current) clearTimeout(sessionVaultSyncTimerRef.current);
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    const activeUrl = browserObservation?.url;
    if (!activeUrl || !activeUrl.startsWith('http')) return;
    const key = `${browserObservation.activeTabId}|${activeUrl}`;
    if (lastRecordedHistoryKeyRef.current === key) return;
    lastRecordedHistoryKeyRef.current = key;

    void refreshProState();
    if (!browserObservation.incognito && currentUser?.emailVerified) {
      void recordCloudHistoryEntry(currentUser, {
        id: `hist_${Date.now()}`,
        title: browserObservation.title || activeUrl,
        url: activeUrl,
        visitedAt: Date.now(),
        incognito: false,
      }).catch(() => {});
    }
  }, [
    browserObservation?.url,
    browserObservation?.activeTabId,
    browserObservation?.incognito,
    browserObservation?.title,
    currentUser,
  ]);

  const refreshBrowserState = async (): Promise<BrowserObservation | null> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return null;
    }
    if (inFlightBrowserStateRef.current) {
      return inFlightBrowserStateRef.current;
    }
    const task = (async (): Promise<BrowserObservation | null> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await apiFetch('/api/browser/state');
          if (res.ok) {
            const obs: BrowserObservation = await res.json();
            setBrowserObservation(obs);
            return obs;
          }
          return null;
        } catch (err) {
          if (attempt === 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            await new Promise((resolve) => setTimeout(resolve, 800));
            continue;
          }
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            console.warn('Browser state temporarily unavailable:', err instanceof Error ? err.message : String(err));
          }
        }
      }
      return null;
    })();
    inFlightBrowserStateRef.current = task;
    try {
      return await task;
    } finally {
      if (inFlightBrowserStateRef.current === task) {
        inFlightBrowserStateRef.current = null;
      }
    }
  };

  const openLiveBrowserAtTarget = async (target?: { url?: string; tabId?: string }) => {
    setIsStudioOpen(false);
    setIsObsidianOpen(false);
    setChromeLibrarySection(null);
    setIsBrowserOpen(true);
    setBrowserLiveFocusTick((n) => n + 1);

    const latestObs = (await refreshBrowserState()) || latestStateRef.current.browserObservation;
    if (!latestObs) return;
    const desiredTabId = resolveTargetTabForVisualizar({
      tabs: latestObs.tabs || [],
      activeTabId: latestObs.activeTabId,
      preferredTabId: target?.tabId,
      preferredUrl: target?.url,
    });
    if (desiredTabId && desiredTabId !== latestObs.activeTabId) {
      try {
        const res = await apiFetch('/api/browser/tab/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tabId: desiredTabId, viewport: getEffectiveViewport() }),
        });
        if (res.ok) {
          setBrowserObservation(await res.json());
        }
      } catch (err) {
        console.warn('[App] Could not switch to agent live tab:', err);
      }
    }
  };

  const processAgentEvent = (event: AgentEvent) => {
    if (event.runId && currentRunIdRef.current && event.runId !== currentRunIdRef.current) {
      return;
    }

    if (event.id) {
      if (processedEventIdsRef.current.has(event.id)) return;
      processedEventIdsRef.current.add(event.id);
    }

    if (event.type === 'state' && event.state) {
      setAgentState(event.state);
      updateAssistantBrowsingState({
        state: event.state,
        statusText: event.message || `Estado: ${event.state}`,
      });
    } else if (event.type === 'thought') {
      if (event.message) {
        const cleanThought = event.message.replace(/[*_#`]/g, '').slice(0, 120);
        updateAssistantBrowsingState({ statusText: cleanThought });
      }
    } else if (event.type === 'plan' && event.data) {
      setActivePlan(event.data);
      updateAssistantBrowsingState({ steps: event.data });
    } else if (event.type === 'tool_call') {
      const toolName = event.data?.tool;
      let title = 'Ação no Navegador';
      let detail = `A executar ${toolName}...`;
      const targetUrl = event.data?.args?.url ? String(event.data.args.url) : undefined;
      const targetElementText = event.data?.args?.targetElementText ? String(event.data.args.targetElementText) : undefined;
      const highlightElementId = event.data?.args?.element_id
        ? String(event.data.args.element_id)
        : event.data?.args?.elementId
        ? String(event.data.args.elementId)
        : undefined;

      if (toolName === 'open_url') {
        let host = targetUrl || '';
        try { if (targetUrl) host = new URL(targetUrl).hostname.replace(/^www\./, ''); } catch {}
        title = host ? `Abrir ${host}` : 'Abrir Página';
        detail = targetElementText
          ? `A clicar e carregar "${targetElementText}" (${targetUrl || ''})`
          : `A carregar página ${targetUrl || ''}`;
      } else if (toolName === 'web_search' || toolName === 'search_grounding') {
        title = 'Pesquisa na Web';
        detail = `Pesquisa: "${event.data?.args?.query || ''}"`;
      } else if (toolName === 'search_google_maps' || toolName === 'search_places' || toolName === 'maps_grounding_query') {
        title = 'Consulta de Locais';
        detail = `Pesquisa no Google Maps: "${event.data?.args?.query || ''}"`;
      } else if (toolName === 'get_place_details') {
        title = 'Detalhes do Local';
        detail = 'A obter morada, horário e contactos.';
      } else if (toolName === 'manage_calendar_event') {
        title = 'Agendamento no Calendário';
        detail = `Compromisso: "${event.data?.args?.title || 'Evento'}"`;
      } else if (toolName === 'open_urls_in_parallel') {
        title = 'Comparação Paralela';
        detail = `A consultar ${(event.data?.args?.urls || []).length || 2} páginas em simultâneo`;
      } else if (toolName === 'click_element') {
        title = 'Clique em Botão / Link';
        detail = event.data?.args?.description
          ? `${event.data.args.description} (#${event.data?.args?.element_id})`
          : `A clicar no elemento #${event.data?.args?.element_id}`;
      } else if (toolName === 'type_text') {
        title = 'Preenchimento de Campo';
        detail = 'A inserir texto no formulário da página.';
      } else if (toolName === 'generate_image') {
        title = 'Estúdio de Imagem';
        detail = 'A gerar composição gráfica em PNG HD...';
      } else if (toolName === 'background_platform_action') {
        title = 'Acesso Silencioso em Segundo Plano';
        detail = `A consultar ${event.data?.args?.platform_or_url || 'plataforma'} sem abrir no front-end`;
      } else if (toolName === 'run_background_tabs') {
        title = 'Navegação Multi-Aba em Segundo Plano';
        detail = `A operar ${(event.data?.args?.targets || []).length || 1} aba(s) isolada(s) em paralelo`;
      } else if (toolName === 'finish_task') {
        title = 'Síntese Final';
        detail = 'A consolidar observações e resposta.';
      }

      updateAssistantBrowsingState({ statusText: detail });

      setTimelineSteps(prev => {
        const updated = prev.map(s =>
          s.status === 'in_progress' ? { ...s, status: 'completed' as const } : s
        );
        return [
          ...updated,
          {
            id: event.id || `step_${Date.now()}`,
            order: updated.length + 1,
            title,
            detail,
            status: 'in_progress',
            timestamp: event.timestamp || Date.now(),
            url: targetUrl,
            snapshotId: event.data?.args?.snapshotId ? String(event.data.args.snapshotId) : undefined,
            highlightElementId,
            targetElementText,
            actionLabel: detail,
          },
        ];
      });
    } else if (event.type === 'tool_result') {
      if (event.data?.quotaExceeded) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }

      const webSources: GroundingWebSource[] | undefined = Array.isArray(event.data?.groundingWebSources)
        ? event.data.groundingWebSources
        : undefined;
      const mapSources: GroundingMapSource[] | undefined = Array.isArray(event.data?.groundingMapSources)
        ? event.data.groundingMapSources
        : undefined;
      const searchQueries: string[] | undefined = Array.isArray(event.data?.webSearchQueries)
        ? event.data.webSearchQueries
        : undefined;

      if (webSources || mapSources || searchQueries) {
        attachGroundingToAssistant(webSources, mapSources, searchQueries);
      }
      if (mapSources && mapSources.length > 0) {
        setMapGroundingSources(mapSources);
      }

      if (event.data?.places && Array.isArray(event.data.places)) {
        const mapResult: MapSearchResult = event.data;
        if (mapResult.places.length > 0) {
          setMapPlaces(mapResult.places);
          if (mapResult.center) setMapCenter(mapResult.center);
          setMapQuery(mapResult.query || '');
          attachPlacesToAssistant(mapResult);
        }

        const stepSources = (mapSources || []).slice(0, 4).map(m => ({
          title: m.title,
          uri: m.uri,
          type: 'maps' as const,
        }));

        setTimelineSteps(prev => {
          if (prev.length === 0) return prev;
          const lastIdx = prev.length - 1;
          return prev.map((s, i) =>
            i === lastIdx
              ? {
                  ...s,
                  status: 'completed',
                  kind: 'maps_grounding',
                  resultsCount: Math.max(mapResult.places.length, (mapSources || []).length),
                  highlights:
                    mapResult.places.length > 0
                      ? mapResult.places.slice(0, 3).map(p => `${p.name} — ${p.formattedAddress}`)
                      : (mapSources || []).slice(0, 3).map(m => m.title),
                  groundingSources: stepSources.length > 0 ? stepSources : s.groundingSources,
                }
              : s
          );
        });
      } else if (webSources || (event.data?.results && Array.isArray(event.data.results))) {
        const results = (event.data.results || []) as Array<{ title: string; url: string; source: string }>;
        const stepSources = (webSources || []).slice(0, 4).map(w => ({
          title: w.title,
          uri: w.uri,
          type: 'web' as const,
        }));
        setTimelineSteps(prev => {
          if (prev.length === 0) return prev;
          const lastIdx = prev.length - 1;
          return prev.map((s, i) =>
            i === lastIdx
              ? {
                  ...s,
                  status: 'completed',
                  kind: 'search_grounding',
                  resultsCount: event.data.totalFound ?? (webSources?.length || results.length),
                  snapshotId: event.data.snapshotId || s.snapshotId,
                  highlightElementId: event.data.highlightElementId || s.highlightElementId,
                  highlights:
                    webSources && webSources.length > 0
                      ? webSources.slice(0, 3).map(w => `${w.title} (${w.domain || w.uri})`)
                      : results.slice(0, 3).map(r => `${r.title} (${r.source})`),
                  groundingSources: stepSources.length > 0 ? stepSources : s.groundingSources,
                }
              : s
          );
        });
      } else if (event.data?.snapshotId || event.data?.url) {
        setTimelineSteps(prev => {
          if (prev.length === 0) return prev;
          const lastIdx = prev.length - 1;
          return prev.map((s, i) =>
            i === lastIdx
              ? {
                  ...s,
                  status: 'completed',
                  url: event.data.url || s.url,
                  pageTitle: event.data.pageTitle || s.pageTitle,
                  snapshotId: event.data.snapshotId || s.snapshotId,
                  highlightElementId: event.data.highlightElementId || s.highlightElementId,
                }
              : s
          );
        });
      }

      if (event.data?.generatedImage) {
        attachGeneratedImageToAssistant(event.data.generatedImage as GeneratedImageData);
      }
      if (Array.isArray(event.data?.mediaLinks) && event.data.mediaLinks.length > 0) {
        attachMediaLinksToAssistant(event.data.mediaLinks as CapturedMediaItem[]);
      }

      if (event.data?.event && (event.data.event.googleCalendarUrl || event.data.event.date)) {
        attachCalendarToAssistant(event.data.event);
        setTimelineSteps(prev => {
          if (prev.length === 0) return prev;
          const lastIdx = prev.length - 1;
          return prev.map((s, i) =>
            i === lastIdx
              ? {
                  ...s,
                  status: 'completed',
                  kind: 'calendar',
                  highlights: [`${event.data.event.title} · ${event.data.event.date} às ${event.data.event.time || '10:00'}`],
                  url: event.data.event.googleCalendarUrl,
                }
              : s
          );
        });
      }
    } else if (event.type === 'observation') {
      if (
        event.data &&
        typeof event.data === 'object' &&
        typeof event.data.url === 'string' &&
        Array.isArray(event.data.tabs)
      ) {
        setBrowserObservation(event.data as BrowserObservation);
      }
      void refreshBrowserState();
      if (event.data?.places && Array.isArray(event.data.places) && event.data.places.length > 0) {
        const mapResult: MapSearchResult = event.data;
        setMapPlaces(mapResult.places);
        if (mapResult.center) setMapCenter(mapResult.center);
        setMapQuery(mapResult.query || '');
        setIsMapOpen(true);
        attachPlacesToAssistant(mapResult);
      }
      if (event.data?.url && (event.data?.visibleTextSnippet || event.data?.snapshotId)) {
        const newQuote: ExtractedQuote = {
          sourceTitle: event.data.title || 'Página Web',
          sourceUrl: event.data.url,
          text: event.data.visibleTextSnippet || '',
        };
        if (newQuote.text) {
          setActiveQuotes(prev => [...prev.slice(-3), newQuote]);
          appendQuoteToAssistant(newQuote);
        }

        setTimelineSteps(prev => {
          if (prev.length === 0) return prev;
          const lastIdx = prev.length - 1;
          return prev.map((s, i) => {
            if (i !== lastIdx) return s;
            const cleanSnippet = String(event.data.visibleTextSnippet || '').replace(/\s+/g, ' ').trim().slice(0, 180);
            const isInternalSearch = String(event.data.url).startsWith('about:');
            return {
              ...s,
              status: 'completed',
              pageTitle: event.data.title || s.pageTitle,
              statusCode: typeof event.data.statusCode === 'number' ? event.data.statusCode : s.statusCode,
              snapshotId: event.data.snapshotId || s.snapshotId,
              highlightElementId: event.data.highlightElementId || s.highlightElementId,
              actionLabel: event.data.actionLabel || s.actionLabel,
              url: !isInternalSearch ? event.data.url : s.url,
              highlights: s.highlights && s.highlights.length > 0 ? s.highlights : (cleanSnippet ? [cleanSnippet] : undefined),
            };
          });
        });
      }
    } else if (event.type === 'confirmation_request' && event.data) {
      setPendingConfirmation(event.data);
    } else if (event.type === 'workspace_auth_required') {
      const objectiveForReplay = latestStateRef.current.currentObjective;
      if (objectiveForReplay) {
        lastWorkspaceObjectiveRef.current = objectiveForReplay;
      }
      const assistantId = currentAssistantMsgIdRef.current;
      const eventRunId = event.runId;
      setMessages((prev) =>
        prev.map((msg) => {
          const isTarget =
            msg.role === 'assistant' &&
            ((assistantId && msg.id === assistantId) || (eventRunId && msg.runId === eventRunId));
          if (isTarget) {
            return { ...msg, workspaceAuthRequired: true };
          }
          return msg;
        })
      );
    } else if (event.type === 'workspace_confirm_request' && event.data) {
      setWorkspaceError(null);
      setWorkspaceConfirmRequest(event.data as WorkspaceConfirmPayload);
    } else if (event.type === 'user_input_request' && event.data) {
      const reqData = event.data as PendingUserInputRequest;
      setPendingUserInput(reqData);
      setGlobalPopupValues({});
      setGlobalPopupRequest({
        id: reqData.id,
        kind: reqData.type,
        title: reqData.title || 'Dados necessários para continuar',
        prompt: reqData.prompt,
        url: reqData.url,
        fields:
          reqData.fields && reqData.fields.length > 0
            ? reqData.fields.map((f) => ({
                name: f.name,
                label: f.name,
                type: f.type || 'text',
                placeholder: f.placeholder,
                required: f.required !== false,
              }))
            : [{ name: 'input', label: 'Informação / Código', type: 'text', required: true }],
        source: 'agent',
      });
      setAgentState('WAITING_FOR_USER');
      updateAssistantBrowsingState({
        state: 'WAITING_FOR_USER',
        statusText: reqData.title || 'A aguardar os teus dados para continuar...',
        waitingForUser: reqData,
      });
      setTimelineSteps(prev => {
        const pausedPrev = prev.map(s =>
          s.status === 'in_progress' ? { ...s, status: 'completed' as const } : s
        );
        return [
          ...pausedPrev,
          {
            id: event.id || `pause_${Date.now()}`,
            order: pausedPrev.length + 1,
            title: reqData.title || 'Pausa para Ação Humana',
            detail: reqData.prompt,
            status: 'warning',
            timestamp: event.timestamp || Date.now(),
            url: reqData.url,
            snapshotId: reqData.snapshotId,
            highlightElementId: reqData.highlightElementId,
            actionLabel: reqData.actionLabel || 'A aguardar resposta',
          },
        ];
      });
      refreshBrowserState();
    } else if (event.type === 'finish' && event.data) {
      setPendingUserInput(null);
      setGlobalPopupRequest((prev) => (prev?.source === 'agent' ? null : prev));
      setAgentState('COMPLETED');
      setActivePlan(prev => prev.map(s => ({ ...s, status: 'completed' as const })));
      setLatestFindings(event.data);
      finalizeAssistantMessage(event.data, event.runId);
      refreshBrowserState();
      void refreshCloudJobs();

      setTimelineSteps(prev => {
        const completedPrev = prev.map(s =>
          s.status === 'in_progress' ? { ...s, status: 'completed' as const } : s
        );
        return [
          ...completedPrev,
          {
            id: event.id || `finish_${Date.now()}`,
            order: completedPrev.length + 1,
            title: 'Resultados Consolidados',
            detail: event.data.verificationEvidence || 'Navegação e verificação concluídas.',
            status: 'completed',
            timestamp: event.timestamp || Date.now(),
            url: event.data.primaryActionUrl,
            highlights: Array.isArray(event.data.findings) ? event.data.findings.slice(0, 3) : undefined,
          },
        ];
      });
    } else if (event.type === 'error') {
      setPendingUserInput(null);
      setAgentState('FAILED');
      const errorMsg = event.message || 'Ocorreu uma falha no processamento.';
      const assistantId = currentAssistantMsgIdRef.current;
      const eventRunId = event.runId;
      setMessages(prev =>
        prev.map(msg => {
          const isTarget =
            msg.role === 'assistant' &&
            ((assistantId && msg.id === assistantId) || (eventRunId && msg.runId === eventRunId));
          if (isTarget) {
            return {
              ...msg,
              content: `### Aviso na Execução\n\n${errorMsg}\n\n*O processo foi encerrado automaticamente para evitar esperas prolongadas.*`,
              browsing: msg.browsing
                ? {
                    ...msg.browsing,
                    state: 'FAILED',
                    statusText: 'Execução encerrada com aviso',
                    waitingForUser: null,
                  }
                : undefined,
            };
          }
          return msg;
        })
      );
      setTimelineSteps(prev => {
        const closed = prev.map(s =>
          s.status === 'in_progress' ? { ...s, status: 'warning' as const } : s
        );
        return [
          ...closed,
          {
            id: event.id || `err_${Date.now()}`,
            order: closed.length + 1,
            title: 'Aviso na Execução',
            detail: errorMsg,
            status: 'warning',
            timestamp: event.timestamp || Date.now(),
          },
        ];
      });
      currentAssistantMsgIdRef.current = null;
      refreshBrowserState();
    }
  };

  // Connect to Server-Sent Events with session isolation
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectSSE = () => {
      if (disposed) return;
      const sid = getSessionId();
      const es = new EventSource(`/api/agent/stream?sessionId=${encodeURIComponent(sid)}`);
      eventSourceRef.current = es;

      es.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data);

          if (payload.type === 'sync' && payload.data) {
            const syncRunId = typeof payload.data.runId === 'string' ? payload.data.runId : undefined;
            const matchesActiveRun =
              !currentRunIdRef.current || !syncRunId || syncRunId === currentRunIdRef.current;

            if (matchesActiveRun) {
              setAgentState(payload.data.state || 'IDLE');
              if (payload.data.objective) setCurrentObjective(payload.data.objective);
              if (payload.data.plan) setActivePlan(payload.data.plan);
              if (payload.data.pendingConfirmation) setPendingConfirmation(payload.data.pendingConfirmation);
              if (payload.data.pendingUserInput) setPendingUserInput(payload.data.pendingUserInput);
              if (payload.data.browserObservation) {
                const incomingObs = payload.data.browserObservation as BrowserObservation;
                setBrowserObservation((prev) => {
                  if (
                    prev &&
                    prev.url &&
                    prev.url !== 'about:blank' &&
                    incomingObs.url === 'about:blank' &&
                    (incomingObs.tabs?.length || 0) <= 1
                  ) {
                    return prev;
                  }
                  return incomingObs;
                });
              }

              if (Array.isArray(payload.data.logs)) {
                for (const ev of payload.data.logs as AgentEvent[]) {
                  processAgentEvent(ev);
                }
              }

              if (payload.data.finalFinishData && currentAssistantMsgIdRef.current) {
                finalizeAssistantMessage(payload.data.finalFinishData, syncRunId);
              }
            }
            return;
          }

          if (payload.type === 'background_tabs_update' && Array.isArray(payload.data?.tasks)) {
            setBackgroundTasks(payload.data.tasks as BackgroundTabTask[]);
            return;
          }
          if (payload.type === 'autofill_confirm_required' && payload.data) {
            setAutofillTrustOnConfirm(true);
            setAutofillConfirmReq(payload.data as AutofillConfirmRequest);
            return;
          }
          if (payload.type === 'vault_credential_saved' && payload.data?.envelope) {
            const activeUser = latestStateRef.current.currentUser;
            if (activeUser?.emailVerified) {
              void upsertCloudCredentialVaultEntry(
                activeUser,
                payload.data.envelope as EncryptedCredentialRecord
              ).catch(() => {});
            }
            return;
          }
          if (payload.type === 'session_vault_sync_needed') {
            scheduleCloudSessionVaultSync();
            return;
          }
          if (payload.type === 'studio_project_created' && payload.data?.project) {
            studioProjectFromAgentRef.current(payload.data.project as CodeProject);
            return;
          }
          if (payload.type === 'vault_updated') {
            void refreshVaultAndScheduler();
            return;
          }
          if (payload.type === 'scheduled_task_update') {
            void refreshVaultAndScheduler();
            void refreshCloudJobs();
            return;
          }
          if (payload.type === 'ui_control' && payload.data) {
            handleUiControlRef.current(payload.data as UiControlPayload);
            return;
          }

          processAgentEvent(payload as AgentEvent);
        } catch (err) {
          console.error('Error handling SSE event:', err);
        }
      };

      es.onerror = () => {
        es.close();
        if (!disposed) {
          reconnectTimer = setTimeout(connectSSE, 3000);
        }
      };
    };

    connectSSE();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [currentUser?.uid]);

  // Resilient Watchdog: Polls state while running OR immediately verifies finalFinishData if COMPLETED arrived without finish payload
  useEffect(() => {
    const isActivelyRunning =
      agentState !== 'IDLE' &&
      agentState !== 'COMPLETED' &&
      agentState !== 'FAILED' &&
      agentState !== 'WAITING_FOR_USER';
    const needsPostCompletionSync =
      agentState === 'COMPLETED' && Boolean(currentAssistantMsgIdRef.current);

    if (!isActivelyRunning && !needsPostCompletionSync) return;

    const pollState = async () => {
      try {
        const res = await apiFetch('/api/agent/state');
        if (!res.ok) return;
        const data = await res.json();

        const serverRunId = typeof data.runId === 'string' ? data.runId : undefined;
        if (serverRunId && currentRunIdRef.current && serverRunId !== currentRunIdRef.current) {
          return;
        }

        if (Array.isArray(data.logs)) {
          for (const ev of data.logs as AgentEvent[]) {
            processAgentEvent(ev);
          }
        }

        if (data.pendingUserInput && currentAssistantMsgIdRef.current) {
          setPendingUserInput(data.pendingUserInput);
          setAgentState('WAITING_FOR_USER');
          updateAssistantBrowsingState({
            state: 'WAITING_FOR_USER',
            statusText: data.pendingUserInput.title || 'A aguardar resposta no chat...',
            waitingForUser: data.pendingUserInput,
          });
          return;
        }

        if (data.finalFinishData && currentAssistantMsgIdRef.current) {
          finalizeAssistantMessage(data.finalFinishData, serverRunId);
          refreshBrowserState();
          return;
        }

        // Sync IDLE state only if server already halted/finished without active execution
        if (
          data.state === 'IDLE' &&
          runStartTimeRef.current > 0 &&
          Date.now() - runStartTimeRef.current > 5000 &&
          currentAssistantMsgIdRef.current &&
          !data.finalFinishData
        ) {
          setAgentState('IDLE');
        }
      } catch (err) {
        console.warn('Watchdog poll warning:', err);
      }
    };

    if (needsPostCompletionSync) {
      pollState();
      return;
    }

    const interval = setInterval(pollState, 1600);
    return () => clearInterval(interval);
  }, [agentState]);

  const updateAssistantBrowsingState = (updates: Partial<ChatMessage['browsing']>) => {
    const assistantId = currentAssistantMsgIdRef.current;
    if (!assistantId) return;

    setMessages(prev =>
      prev.map(msg => {
        if (msg.id === assistantId && msg.browsing) {
          return {
            ...msg,
            browsing: {
              ...msg.browsing,
              ...updates,
            },
          };
        }
        return msg;
      })
    );
  };

  const appendQuoteToAssistant = (quote: ExtractedQuote) => {
    const assistantId = currentAssistantMsgIdRef.current;
    if (!assistantId) return;

    setMessages(prev =>
      prev.map(msg => {
        if (msg.id === assistantId && msg.browsing) {
          const quotes = msg.browsing.extractedQuotes || [];
          if (!quotes.some(q => q.sourceUrl === quote.sourceUrl)) {
            return {
              ...msg,
              browsing: {
                ...msg.browsing,
                extractedQuotes: [...quotes, quote],
              },
            };
          }
        }
        return msg;
      })
    );
  };

  const attachPlacesToAssistant = (placesData: MapSearchResult) => {
    const assistantId = currentAssistantMsgIdRef.current;
    if (!assistantId) return;

    setMessages(prev =>
      prev.map(msg => {
        if (msg.id === assistantId) {
          return {
            ...msg,
            placesResult: placesData,
          };
        }
        return msg;
      })
    );
  };

  const attachGroundingToAssistant = (
    webSources?: GroundingWebSource[],
    mapSources?: GroundingMapSource[],
    searchQueries?: string[]
  ) => {
    const assistantId = currentAssistantMsgIdRef.current;
    if (!assistantId) return;

    setMessages(prev =>
      prev.map(msg => {
        if (msg.id === assistantId) {
          return {
            ...msg,
            groundingWebSources:
              webSources && webSources.length > 0 ? webSources : msg.groundingWebSources,
            groundingMapSources:
              mapSources && mapSources.length > 0 ? mapSources : msg.groundingMapSources,
            webSearchQueries:
              searchQueries && searchQueries.length > 0 ? searchQueries : msg.webSearchQueries,
          };
        }
        return msg;
      })
    );
  };

  const attachCalendarToAssistant = (calEvent: CalendarEvent) => {
    const assistantId = currentAssistantMsgIdRef.current;
    const activeRunId = currentRunIdRef.current;
    setMessages(prev =>
      prev.map(msg => {
        if (
          msg.role === 'assistant' &&
          ((assistantId && msg.id === assistantId) || (activeRunId && msg.runId === activeRunId))
        ) {
          return {
            ...msg,
            calendarEvent: calEvent,
          };
        }
        return msg;
      })
    );
  };

  const attachGeneratedImageToAssistant = (image: GeneratedImageData) => {
    const assistantId = currentAssistantMsgIdRef.current;
    const activeRunId = currentRunIdRef.current;
    setMessages(prev =>
      prev.map(msg => {
        if (
          msg.role === 'assistant' &&
          ((assistantId && msg.id === assistantId) || (activeRunId && msg.runId === activeRunId))
        ) {
          return { ...msg, generatedImage: image };
        }
        return msg;
      })
    );
  };

  const attachMediaLinksToAssistant = (links: CapturedMediaItem[]) => {
    const assistantId = currentAssistantMsgIdRef.current;
    const activeRunId = currentRunIdRef.current;
    setMessages(prev =>
      prev.map(msg => {
        if (
          msg.role === 'assistant' &&
          ((assistantId && msg.id === assistantId) || (activeRunId && msg.runId === activeRunId))
        ) {
          return { ...msg, mediaLinks: links };
        }
        return msg;
      })
    );
  };

  const finalizeAssistantMessage = (
    findings: TaskFindings & { platformAction?: any },
    eventRunId?: string
  ) => {
    setPendingUserInput(null);
    setAgentState('COMPLETED');
    setActivePlan(prev => prev.map(s => ({ ...s, status: 'completed' as const })));
    const assistantId = currentAssistantMsgIdRef.current;
    const effectiveRunId = eventRunId || currentRunIdRef.current;

    if (findings.groundingMapSources && findings.groundingMapSources.length > 0) {
      setMapGroundingSources(findings.groundingMapSources);
    }

    setMessages(prev =>
      prev.map(msg => {
        const isTarget =
          msg.role === 'assistant' &&
          ((assistantId && msg.id === assistantId) || (effectiveRunId && msg.runId === effectiveRunId));
        if (isTarget) {
          return {
            ...msg,
            content: findings.summary,
            groundingWebSources:
              findings.groundingWebSources && findings.groundingWebSources.length > 0
                ? findings.groundingWebSources
                : msg.groundingWebSources,
            groundingMapSources:
              findings.groundingMapSources && findings.groundingMapSources.length > 0
                ? findings.groundingMapSources
                : msg.groundingMapSources,
            webSearchQueries:
              findings.webSearchQueries && findings.webSearchQueries.length > 0
                ? findings.webSearchQueries
                : msg.webSearchQueries,
            generatedImage: findings.generatedImage || msg.generatedImage,
            mediaLinks:
              findings.mediaLinks && findings.mediaLinks.length > 0
                ? findings.mediaLinks
                : msg.mediaLinks,
            prospects:
              findings.prospects && findings.prospects.length > 0
                ? findings.prospects
                : msg.prospects,
            workspaceAuthRequired:
              msg.workspaceAuthRequired || Boolean((findings as any)?.workspaceAuthRequired),
            platformAction: findings.platformAction || (findings.primaryActionUrl ? {
              name: findings.platformName || 'Plataforma Oficial',
              url: findings.primaryActionUrl,
              label: findings.primaryActionLabel || 'Carregar na Aba Ativa',
              verified: true,
            } : undefined),
            browsing: msg.browsing
              ? {
                  ...msg.browsing,
                  state: 'COMPLETED',
                  statusText: 'Navegação e verificação concluídas com sucesso',
                  waitingForUser: null,
                  steps: (msg.browsing.steps.length > 0 ? msg.browsing.steps : activePlan).map(s => ({
                    ...s,
                    status: 'completed' as const,
                  })),
                  findings,
                }
              : undefined,
          };
        }
        return msg;
      })
    );
    currentAssistantMsgIdRef.current = null;
  };

  // User Actions
  const handleSendMessage = async (prompt: string, modeOverride?: GroundingMode) => {
    const activeMode = modeOverride || groundingMode;
    const runId = 'run_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const userMsgId = 'user_' + Date.now();
    const assistantMsgId = 'asst_' + Date.now();
    currentRunIdRef.current = runId;
    currentAssistantMsgIdRef.current = assistantMsgId;
    processedEventIdsRef.current.clear();
    runStartTimeRef.current = Date.now();
    setPendingUserInput(null);

    const userMessage: ChatMessage = {
      id: userMsgId,
      runId,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    };

    const assistantMessage: ChatMessage = {
      id: assistantMsgId,
      runId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      browsing: {
        state: 'UNDERSTANDING',
        statusText:
          activeMode === 'search_grounding'
            ? 'A preparar Search Grounding em tempo real...'
            : activeMode === 'maps_grounding'
            ? 'A preparar Maps Grounding & Google Maps...'
            : 'A pensar...',
        steps: [],
        extractedQuotes: [],
        waitingForUser: null,
      },
    };

    setMessages(prev => [...prev, userMessage, assistantMessage]);
    setAgentState('UNDERSTANDING');
    setCurrentObjective(prompt);
    setTimelineSteps([
      {
        id: 'init_' + Date.now(),
        order: 1,
        title:
          activeMode === 'search_grounding'
            ? 'Search Grounding'
            : activeMode === 'maps_grounding'
            ? 'Maps Grounding'
            : 'Análise do Objetivo',
        detail: `A executar para "${prompt.slice(0, 80)}${prompt.length > 80 ? '...' : ''}"`,
        status: 'in_progress',
        timestamp: Date.now(),
      },
    ]);
    setActiveQuotes([]);
    setActivePlan([]);
    setLatestFindings(null);

    if (!historyTopics.includes(prompt.slice(0, 45))) {
      setHistoryTopics(prev => [prompt.slice(0, 45), ...prev.slice(0, 9)]);
    }

    try {
      let userTimezone: string | undefined;
      try {
        userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {}

      const recentHistory = latestStateRef.current.messages
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content && m.content.trim())
        .slice(-10)
        .map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content.trim().slice(0, 1800),
        }));

      const res = await apiFetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId,
          objective: prompt,
          mode: activeMode,
          userLocation: userLocation || undefined,
          userTimezone,
          viewport: getEffectiveViewport(),
          history: recentHistory,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        processAgentEvent({
          id: 'req_err_' + Date.now(),
          runId,
          timestamp: Date.now(),
          type: 'error',
          message: err.error || 'Não foi possível iniciar a tarefa no servidor.',
        });
      }
    } catch (err: any) {
      processAgentEvent({
        id: 'net_err_' + Date.now(),
        runId,
        timestamp: Date.now(),
        type: 'error',
        message: `Falha de comunicação com o servidor: ${err.message}`,
      });
    }
  };

  const handleResumeWithUserInput = async (payload: {
    requestId?: string;
    fields?: Record<string, string>;
    action: 'submit' | 'continue' | 'cancel';
  }) => {
    try {
      setPendingUserInput(null);
      runStartTimeRef.current = Date.now();
      updateAssistantBrowsingState({
        state: 'EXECUTING',
        statusText:
          payload.action === 'cancel'
            ? 'A cancelar espera e a concluir resumo...'
            : 'Dados recebidos — a retomar navegação na página...',
        waitingForUser: null,
      });
      setAgentState('EXECUTING');

      await apiFetch('/api/agent/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error('Failed to resume agent:', err);
    }
  };

  const handleStopAgent = async () => {
    try {
      await apiFetch('/api/agent/stop', { method: 'POST' });
      setPendingUserInput(null);
      setAgentState('IDLE');
      runStartTimeRef.current = 0;
      if (currentAssistantMsgIdRef.current) {
        updateAssistantBrowsingState({
          state: 'IDLE',
          statusText: 'Execução interrompida pelo utilizador.',
          waitingForUser: null,
        });
        currentAssistantMsgIdRef.current = null;
      }
      setTimelineSteps(prev =>
        prev.map(s => (s.status === 'in_progress' ? { ...s, status: 'warning' as const } : s))
      );
    } catch (err) {
      console.error('Failed to stop agent:', err);
    }
  };

  const handleNewChat = () => {
    handleStopAgent();
    setMessages([]);
    setTimelineSteps([]);
    setCurrentObjective('');
    setActivePlan([]);
    setActiveQuotes([]);
    setLatestFindings(null);
    setMapPlaces([]);
    setIsMapOpen(false);
    setSelectedMapPlaceId(null);
    syncedMsgSignatureRef.current.clear();
    if (currentUser?.emailVerified) {
      clearCloudChatHistory(currentUser).catch(() => {});
    }
    handleNavigate('about:blank');
  };

  const handleConfirmAction = async (approved: boolean) => {
    if (!pendingConfirmation) return;
    try {
      await apiFetch('/api/agent/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: pendingConfirmation.id, approved }),
      });
      setPendingConfirmation(null);
    } catch (err) {
      console.error('Failed to confirm action:', err);
    }
  };

  // Cloud Background Jobs & Screen Completion Alerts
  const refreshCloudJobs = async () => {
    try {
      const serverRes = await apiFetch('/api/jobs');
      const serverJobs: CloudJobItem[] = serverRes.ok ? ((await serverRes.json()).jobs || []) : [];

      let merged = [...serverJobs];
      const user = latestStateRef.current.currentUser;
      if (user && user.emailVerified) {
        for (const sj of serverJobs) {
          if (sj.status === 'completed' || sj.status === 'failed') {
            void upsertCloudBackgroundJob(user, {
              id: sj.id,
              objective: sj.objective,
              status: sj.status,
              summary: sj.summary,
              alertRead: sj.alertRead,
            }).catch(() => {});
          }
        }
        const firestoreJobs = await listCloudBackgroundJobs(user).catch(() => []);
        const byId = new Map<string, CloudJobItem>();
        for (const fj of firestoreJobs) {
          byId.set(fj.id, {
            id: fj.id,
            objective: fj.objective,
            status: fj.status,
            summary: fj.summary,
            alertRead: fj.alertRead,
            startedAt: fj.createdAtMs || fj.updatedAtMs || Date.now(),
            finishedAt: fj.updatedAtMs,
          });
        }
        for (const sj of serverJobs) {
          const existing = byId.get(sj.id);
          byId.set(sj.id, {
            ...sj,
            alertRead: existing ? existing.alertRead || sj.alertRead : sj.alertRead,
          });
        }
        merged = Array.from(byId.values()).sort(
          (a, b) => (b.finishedAt || b.startedAt) - (a.finishedAt || a.startedAt)
        );
      }

      for (const job of merged) {
        if (
          (job.status === 'completed' || job.status === 'failed') &&
          !job.alertRead &&
          !notifiedFinishedJobsRef.current.has(job.id)
        ) {
          notifiedFinishedJobsRef.current.add(job.id);
          if (
            canSendBrowserNotification({
              notificationsEnabled: proState?.browserPrefs?.notificationsEnabled,
              sitePermissions: proState?.browserPrefs?.sitePermissions,
            }) &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted' &&
            document.visibilityState === 'hidden'
          ) {
            try {
              new Notification(
                job.status === 'failed' ? 'Morph AI — Aviso na Tarefa' : 'Morph AI — Tarefa Concluída',
                {
                  body: `${job.objective.slice(0, 90)}${job.summary ? `: ${job.summary.replace(/[#*`]/g, '').slice(0, 110)}` : ''}`,
                  icon: '/pwa-192x192.png',
                }
              );
            } catch {}
          }
        }
      }

      setCloudJobs(merged.slice(0, 30));
    } catch {}
  };

  useEffect(() => {
    void refreshCloudJobs();
    const interval = setInterval(() => {
      void refreshCloudJobs();
      void refreshVaultAndScheduler();
    }, 15000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void refreshCloudJobs();
        void refreshVaultAndScheduler();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [currentUser?.uid, currentUser?.emailVerified]);

  const handleRequestNotifications = async () => {
    if (
      !canSendBrowserNotification({
        notificationsEnabled: proState?.browserPrefs?.notificationsEnabled,
        sitePermissions: proState?.browserPrefs?.sitePermissions,
      })
    ) {
      setNotificationPermission('denied');
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
    } catch {}
  };

  const handleMarkJobRead = async (jobId: string) => {
    setCloudJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, alertRead: true } : j)));
    try {
      await apiFetch(`/api/jobs/${encodeURIComponent(jobId)}/read`, { method: 'POST' });
    } catch {}
    if (currentUser?.emailVerified) {
      await markCloudBackgroundJobRead(currentUser, jobId).catch(() => {});
    }
  };

  const handleConnectGoogleWorkspace = async (preferredEmail?: string) => {
    if (isConnectingWorkspace) return;
    setIsConnectingWorkspace(true);
    setWorkspaceError(null);
    try {
      const targetEmail =
        preferredEmail ||
        proState?.plugins?.workspaceConnectors?.email ||
        currentUser?.email ||
        undefined;
      const { user } = await connectGoogleWorkspace(targetEmail);
      setCurrentUser(user);
      setWorkspaceTokenVersion((v) => v + 1);

      const currentPrefs = proState?.plugins?.workspaceConnectors;
      const nextConnectors: WorkspaceConnectorPrefs = {
        email: user.email || targetEmail || '',
        drive: currentPrefs?.drive !== false,
        docs: currentPrefs?.docs !== false,
        calendar: currentPrefs?.calendar !== false,
        gmail: currentPrefs?.gmail !== false,
        connectedAt: Date.now(),
      };
      try {
        const res = await apiFetch('/api/pro/connectors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextConnectors),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.proState) setProState(data.proState);
        }
      } catch {}
      if (user?.emailVerified) {
        void upsertCloudConnectorPrefs(user, nextConnectors).catch(() => {});
      }

      const pendingObjective = lastWorkspaceObjectiveRef.current;
      if (pendingObjective) {
        lastWorkspaceObjectiveRef.current = null;
        await handleSendMessage(pendingObjective);
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      const isUserCancelled =
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';

      if (!isUserCancelled) {
        console.error('[App] Google Workspace sign-in error:', err);
      }

      const friendlyMessage = isUserCancelled
        ? 'A janela de início de sessão do Google foi fechada antes de terminar. Quando quiseres ligar a conta, clica novamente no botão e conclui a autorização.'
        : code === 'auth/popup-blocked'
          ? 'O navegador bloqueou a janela de início de sessão do Google. Permite pop-ups para este site e tenta novamente.'
          : code === 'auth/unauthorized-domain'
            ? 'Este domínio ainda não está autorizado nas definições de autenticação do Firebase.'
            : err?.message || 'Tenta autorizar novamente no pop-up da Google.';

      setWorkspaceError(friendlyMessage);
      setMessages((prev) => [
        ...prev,
        {
          id: 'ws_auth_err_' + Date.now(),
          role: 'assistant',
          content: isUserCancelled
            ? `### Autenticação cancelada\n\n${friendlyMessage}`
            : `### Não foi possível ligar a conta Google\n\n${friendlyMessage}`,
          workspaceAuthRequired: true,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsConnectingWorkspace(false);
    }
  };

  const handleToggleConnector = async (
    service: 'drive' | 'docs' | 'calendar' | 'gmail',
    enabled: boolean
  ) => {
    try {
      const res = await apiFetch('/api/pro/connectors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [service]: enabled }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.proState) setProState(data.proState);
        if (currentUser?.emailVerified && data.workspaceConnectors) {
          void upsertCloudConnectorPrefs(currentUser, data.workspaceConnectors).catch(() => {});
        }
      }
    } catch (err) {
      console.error('Failed toggling connector:', err);
    }
  };

  const handleCreateNewGoogleDoc = () => {
    setWorkspaceError(null);
    setWorkspaceConfirmRequest({
      id: `docs_new_${Date.now()}`,
      kind: 'docs_create',
      title: 'Criar Novo Google Doc',
      description: 'Define o título e o conteúdo inicial do documento a guardar diretamente no teu Google Docs.',
      params: {
        title: `Documento Morph AI (${new Date().toLocaleDateString('pt-PT')})`,
        content: '',
      },
    });
  };

  const handleSaveVaultNote = async (note: {
    id?: string;
    title: string;
    folder: string;
    content: string;
    pinned?: boolean;
    source?: 'manual' | 'chat' | 'scheduler' | 'workspace';
  }): Promise<VaultNoteItem | null> => {
    const postOnce = () =>
      apiFetch('/api/vault/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note),
      });

    try {
      let res: Response;
      try {
        res = await postOnce();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : String(firstErr).toLowerCase();
        if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed')) {
          await new Promise((r) => setTimeout(r, 450));
          res = await postOnce();
        } else {
          throw firstErr;
        }
      }
      if (!res.ok) return null;
      const data = await res.json();
      if (Array.isArray(data.notes)) setVaultNotes(data.notes);
      const saved: VaultNoteItem | null = data.note || null;
      if (saved) {
        syncedVaultNoteSigRef.current.set(saved.id, `${saved.updatedAtMs}:${saved.content.length}`);
        if (currentUser?.emailVerified) {
          void upsertCloudVaultNote(currentUser, saved).catch(() => {});
        }
      }
      return saved;
    } catch (err) {
      console.warn('Saving vault note locally/cloud after transient fetch error:', err);
      const now = Date.now();
      const extractedTags = Array.from(
        new Set(
          (String(note.content || '').match(/#[a-zA-Z0-9_-]+/g) || []).map((t) =>
            t.slice(1).toLowerCase()
          )
        )
      ).slice(0, 20);
      const extractedLinks = Array.from(
        new Set(
          (String(note.content || '').match(/\[\[([^\]]+)\]\]/g) || []).map((m) =>
            m.slice(2, -2).trim()
          )
        )
      )
        .filter(Boolean)
        .slice(0, 30);
      const fallbackNote: VaultNoteItem = {
        id: note.id || `vnote_${now}_${Math.random().toString(36).slice(2, 8)}`,
        title: String(note.title || 'Nota Sem Título').trim().slice(0, 160) || 'Nota Sem Título',
        folder: String(note.folder || 'Notas').trim().slice(0, 120) || 'Notas',
        content: String(note.content || ''),
        tags: extractedTags,
        links: extractedLinks,
        pinned: Boolean(note.pinned),
        source: note.source || 'manual',
        createdAtMs: now,
        updatedAtMs: now,
      };
      setVaultNotes((prev) => {
        const existingIdx = prev.findIndex((n) => n.id === fallbackNote.id);
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = { ...fallbackNote, createdAtMs: prev[existingIdx].createdAtMs };
          return next;
        }
        return [fallbackNote, ...prev];
      });
      syncedVaultNoteSigRef.current.set(
        fallbackNote.id,
        `${fallbackNote.updatedAtMs}:${fallbackNote.content.length}`
      );
      if (currentUser?.emailVerified) {
        void upsertCloudVaultNote(currentUser, fallbackNote).catch(() => {});
      }
      return fallbackNote;
    }
  };

  const handleDeleteVaultNote = async (noteId: string) => {
    setVaultNotes((prev) => prev.filter((n) => n.id !== noteId));
    syncedVaultNoteSigRef.current.delete(noteId);
    try {
      const res = await apiFetch(`/api/vault/notes/${encodeURIComponent(noteId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notes)) setVaultNotes(data.notes);
      }
    } catch (err) {
      console.error('Failed deleting vault note:', err);
    }
    if (currentUser?.emailVerified) {
      void deleteCloudVaultNote(currentUser, noteId).catch(() => {});
    }
  };

  const handleSaveVaultTask = async (task: {
    id?: string;
    title: string;
    completed?: boolean;
    priority?: VaultTaskPriority;
    noteId?: string;
    tags?: string[];
  }): Promise<VaultTaskItem | null> => {
    const postOnce = () =>
      apiFetch('/api/vault/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(task),
      });

    try {
      let res: Response;
      try {
        res = await postOnce();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : String(firstErr).toLowerCase();
        if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed')) {
          await new Promise((r) => setTimeout(r, 450));
          res = await postOnce();
        } else {
          throw firstErr;
        }
      }
      if (!res.ok) return null;
      const data = await res.json();
      if (Array.isArray(data.tasks)) setVaultTasks(data.tasks);
      const saved: VaultTaskItem | null = data.task || null;
      if (saved) {
        syncedVaultTaskSigRef.current.set(saved.id, `${saved.updatedAtMs}:${saved.completed}`);
        if (currentUser?.emailVerified) {
          void upsertCloudVaultTask(currentUser, saved).catch(() => {});
        }
      }
      return saved;
    } catch (err) {
      console.warn('Saving vault task locally/cloud after transient fetch error:', err);
      const now = Date.now();
      const fallbackTask: VaultTaskItem = {
        id: task.id || `vtask_${now}_${Math.random().toString(36).slice(2, 8)}`,
        title: String(task.title || 'Nova tarefa').trim().slice(0, 240) || 'Nova tarefa',
        completed: Boolean(task.completed),
        priority: task.priority === 'high' || task.priority === 'low' ? task.priority : 'medium',
        ...(task.noteId ? { noteId: task.noteId } : {}),
        tags: Array.isArray(task.tags) ? task.tags.slice(0, 15) : [],
        createdAtMs: now,
        updatedAtMs: now,
      };
      setVaultTasks((prev) => {
        const existingIdx = prev.findIndex((t) => t.id === fallbackTask.id);
        if (existingIdx >= 0) {
          const next = [...prev];
          next[existingIdx] = { ...fallbackTask, createdAtMs: prev[existingIdx].createdAtMs };
          return next;
        }
        return [fallbackTask, ...prev];
      });
      syncedVaultTaskSigRef.current.set(
        fallbackTask.id,
        `${fallbackTask.updatedAtMs}:${fallbackTask.completed}`
      );
      if (currentUser?.emailVerified) {
        void upsertCloudVaultTask(currentUser, fallbackTask).catch(() => {});
      }
      return fallbackTask;
    }
  };

  const handleDeleteVaultTask = async (taskId: string) => {
    setVaultTasks((prev) => prev.filter((t) => t.id !== taskId));
    syncedVaultTaskSigRef.current.delete(taskId);
    try {
      const res = await apiFetch(`/api/vault/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.tasks)) setVaultTasks(data.tasks);
      }
    } catch (err) {
      console.error('Failed deleting vault task:', err);
    }
    if (currentUser?.emailVerified) {
      void deleteCloudVaultTask(currentUser, taskId).catch(() => {});
    }
  };

  const handleSaveMessageToVault = async (msg: ChatMessage) => {
    const cleanText = String(msg.content || '').trim();
    if (!cleanText) return;
    const firstLine = cleanText
      .split('\n')
      .map((l) => l.replace(/^#+\s*/, '').replace(/[*_`]/g, '').trim())
      .find(Boolean);
    const title = (firstLine || 'Nota do Chat').slice(0, 72);
    const hasTags = /#[a-zA-Z0-9_-]+/.test(cleanText);
    const saved = await handleSaveVaultNote({
      title,
      folder: 'Notas',
      content: hasTags ? cleanText : `${cleanText}\n\n#chat`,
      source: 'chat',
    });
    if (saved) {
      setSelectedVaultNoteId(saved.id);
      setIsBrowserOpen(false);
      setIsStudioOpen(false);
      setIsObsidianOpen(true);
    }
  };

  const handleScheduleTaskFromVault = (title: string, objective: string) => {
    setJobsModalDraft({ title, objective });
    setJobsModalTab('schedule');
    setIsJobsModalOpen(true);
  };

  const handleCreateScheduledTask = async (payload: {
    title: string;
    objective: string;
    mode: ScheduledTaskMode;
    runAtMs: number;
    intervalMinutes: number;
    saveToVault: boolean;
  }) => {
    const res = await apiFetch('/api/scheduler/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Falha ao agendar tarefa no servidor.');
    }
    const data = await res.json();
    if (Array.isArray(data.tasks)) setScheduledTasks(data.tasks);
    if (data.task && currentUser?.emailVerified) {
      const st = data.task as ScheduledTaskItem;
      syncedScheduledSigRef.current.set(st.id, `${st.status}:${st.runCount}:${st.runAtMs}:${st.updatedAtMs}`);
      void upsertCloudScheduledTask(currentUser, st).catch(() => {});
    }
  };

  const handleTogglePauseScheduledTask = async (task: ScheduledTaskItem) => {
    const nextStatus = task.status === 'paused' ? 'scheduled' : 'paused';
    const res = await apiFetch(`/api/scheduler/tasks/${encodeURIComponent(task.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.tasks)) setScheduledTasks(data.tasks);
      if (data.task && currentUser?.emailVerified) {
        const st = data.task as ScheduledTaskItem;
        syncedScheduledSigRef.current.set(st.id, `${st.status}:${st.runCount}:${st.runAtMs}:${st.updatedAtMs}`);
        void upsertCloudScheduledTask(currentUser, st).catch(() => {});
      }
    }
  };

  const handleRunScheduledTaskNow = async (taskId: string) => {
    const res = await apiFetch(`/api/scheduler/tasks/${encodeURIComponent(taskId)}/run`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.tasks)) setScheduledTasks(data.tasks);
      void refreshVaultAndScheduler();
      void refreshCloudJobs();
    }
  };

  const handleDeleteScheduledTask = async (taskId: string) => {
    setScheduledTasks((prev) => prev.filter((t) => t.id !== taskId));
    syncedScheduledSigRef.current.delete(taskId);
    try {
      const res = await apiFetch(`/api/scheduler/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.tasks)) setScheduledTasks(data.tasks);
      }
    } catch {}
    if (currentUser?.emailVerified) {
      void deleteCloudScheduledTask(currentUser, taskId).catch(() => {});
    }
  };

  const handleConfirmWorkspaceAction = async (editedParams: Record<string, any>) => {
    if (!workspaceConfirmRequest || isWorkspaceSubmitting) return;
    setIsWorkspaceSubmitting(true);
    setWorkspaceError(null);
    try {
      const res = await apiFetch('/api/workspace/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: workspaceConfirmRequest.kind,
          params: editedParams,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && data.requiresAuth) {
        setWorkspaceError('Sessão Google expirada. A solicitar nova autorização Google...');
        try {
          await connectGoogleWorkspace();
          setWorkspaceError('Conta Google ligada! Clica em Confirmar para concluir.');
        } catch (authErr: any) {
          setWorkspaceError(authErr?.message || 'Autorização Google necessária.');
        }
        return;
      }
      if (!res.ok) {
        setWorkspaceError(data.error || 'Não foi possível concluir a ação no Google Workspace.');
        return;
      }
      setWorkspaceConfirmRequest(null);
      setMessages((prev) => [
        ...prev,
        {
          id: 'ws_done_' + Date.now(),
          role: 'assistant',
          content: `### Ação Confirmada no Google Workspace\n\n${data.summary || 'Operação concluída com sucesso.'}`,
          timestamp: Date.now(),
        },
      ]);
    } catch (err: any) {
      setWorkspaceError(err?.message || 'Erro de comunicação ao executar ação Google.');
    } finally {
      setIsWorkspaceSubmitting(false);
    }
  };

  // Voice Bridge Sync Handlers
  const handleVoiceRunStarted = (runId: string, objective: string) => {
    const userMsgId = 'user_' + Date.now();
    const assistantMsgId = 'asst_' + Date.now();
    currentRunIdRef.current = runId;
    currentAssistantMsgIdRef.current = assistantMsgId;
    processedEventIdsRef.current.clear();
    runStartTimeRef.current = Date.now();
    setPendingUserInput(null);

    const userMessage: ChatMessage = {
      id: userMsgId,
      runId,
      role: 'user',
      content: objective,
      timestamp: Date.now(),
    };

    const assistantMessage: ChatMessage = {
      id: assistantMsgId,
      runId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      browsing: {
        state: 'UNDERSTANDING',
        statusText: 'Comando por voz — a planear navegação...',
        steps: [],
        extractedQuotes: [],
        waitingForUser: null,
      },
    };

    setMessages(prev => [...prev, userMessage, assistantMessage]);
    setAgentState('UNDERSTANDING');
    setCurrentObjective(objective);
    setTimelineSteps([
      {
        id: 'init_' + Date.now(),
        order: 1,
        title: 'Análise do Objetivo (Voz)',
        detail: `A executar para "${objective.slice(0, 80)}${objective.length > 80 ? '...' : ''}"`,
        status: 'in_progress',
        timestamp: Date.now(),
      },
    ]);
    setActiveQuotes([]);
    setActivePlan([]);
    setLatestFindings(null);
  };

  const handleVoiceConfirmSync = (requestId: string) => {
    setPendingConfirmation(prev => (prev && prev.id === requestId ? null : prev));
  };

  const handleVoiceResumeSync = (_requestId: string, action: 'submit' | 'continue' | 'cancel') => {
    setPendingUserInput(null);
    setGlobalPopupRequest(null);
    runStartTimeRef.current = Date.now();
    updateAssistantBrowsingState({
      state: 'EXECUTING',
      statusText:
        action === 'cancel'
          ? 'Pausa cancelada por voz — a concluir resumo...'
          : 'Confirmado por voz — a continuar navegação...',
      waitingForUser: null,
    });
    setAgentState('EXECUTING');
  };

  const handleVoiceAgentStopped = () => {
    setPendingUserInput(null);
    setGlobalPopupRequest((prev) => (prev?.source === 'agent' ? null : prev));
    setAgentState('IDLE');
    runStartTimeRef.current = 0;
    if (currentAssistantMsgIdRef.current) {
      updateAssistantBrowsingState({
        state: 'IDLE',
        statusText: 'Execução interrompida por voz.',
        waitingForUser: null,
      });
      currentAssistantMsgIdRef.current = null;
    }
    setTimelineSteps(prev =>
      prev.map(s => (s.status === 'in_progress' ? { ...s, status: 'warning' as const } : s))
    );
  };

  const handleVoicePostToChat = (msgText: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: 'voice_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        role: 'assistant',
        content: msgText,
        timestamp: Date.now(),
      },
    ]);
  };

  const handleVoiceGeneratedImage = (image: GeneratedImageData, caption?: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: 'voice_img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        role: 'assistant',
        content: caption || `### Imagem Gerada\n\n**Tema:** ${image.prompt}`,
        generatedImage: image,
        timestamp: Date.now(),
      },
    ]);
  };

  const handleOpenGlobalPopup = (req: GlobalPopupRequest) => {
    const initialVals: Record<string, string> = {};
    for (const f of req.fields || []) {
      initialVals[f.name] = '';
    }
    setGlobalPopupValues(initialVals);
    setGlobalPopupRequest(req);
  };

  const handleUpdateGlobalPopup = (fields: Record<string, string>, submit?: boolean) => {
    setGlobalPopupValues((prev) => ({ ...prev, ...fields }));
    if (submit) {
      setGlobalPopupRequest(null);
    }
  };

  const handleSubmitGlobalPopup = async (submittedValues: Record<string, string>) => {
    if (!globalPopupRequest || isGlobalPopupSubmitting) return;
    if (browserObservation?.detectedForm?.signature) {
      dismissedFormSignaturesRef.current.add(browserObservation.detectedForm.signature);
    }
    setIsGlobalPopupSubmitting(true);
    try {
      if (globalPopupRequest.source === 'browser_field') {
        const firstEntry = Object.entries(submittedValues)[0];
        const firstKey = firstEntry?.[0] || globalPopupRequest.fields[0]?.name || 'campo';
        const firstVal = firstEntry?.[1] ?? '';
        if (globalPopupRequest.elementId) {
          const res = await apiFetch('/api/browser/type', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ elementId: globalPopupRequest.elementId, text: firstVal, submit: false }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.observation) setBrowserObservation(data.observation);
          }
        } else {
          if (typeof globalPopupRequest.clickX === 'number' && typeof globalPopupRequest.clickY === 'number') {
            await handleClickAt(
              globalPopupRequest.clickX,
              globalPopupRequest.clickY,
              undefined,
              globalPopupRequest.sourceViewport
            );
          }
          const res = await apiFetch('/api/browser/fill-form', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: { [firstKey]: firstVal }, submit: false }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.observation) setBrowserObservation(data.observation);
          }
        }
      } else if (globalPopupRequest.source === 'agent' || pendingUserInput) {
        await handleResumeWithUserInput({
          requestId: pendingUserInput?.id || globalPopupRequest.id,
          fields: submittedValues,
          action: 'submit',
        });
      } else {
        if (browserObservation?.url && browserObservation.url !== 'about:blank') {
          const res = await apiFetch('/api/browser/fill-form', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: submittedValues, submit: true }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.observation) setBrowserObservation(data.observation);
          }
        }
        setPopupSubmitSignal({ seq: Date.now(), fields: submittedValues });
      }
      setGlobalPopupRequest(null);
    } catch (err) {
      console.error('Failed submitting global popup:', err);
    } finally {
      setIsGlobalPopupSubmitting(false);
    }
  };

  const handleCancelGlobalPopup = () => {
    if (browserObservation?.detectedForm?.signature) {
      dismissedFormSignaturesRef.current.add(browserObservation.detectedForm.signature);
    }
    if (globalPopupRequest?.source === 'agent' && pendingUserInput) {
      void handleResumeWithUserInput({
        requestId: pendingUserInput.id,
        action: 'cancel',
      });
    }
    setGlobalPopupRequest(null);
  };

  // Browser Navigation Actions
  const handleNavigate = async (url: string) => {
    const isRealUrl = url && url !== 'about:blank';
    const stepId = `nav_${Date.now()}`;
    if (isRealUrl) {
      setTimelineSteps(prev => [
        ...prev,
        {
          id: stepId,
          order: prev.length + 1,
          title: 'Acesso Direto à Página',
          detail: `A carregar ${url}`,
          status: 'in_progress',
          timestamp: Date.now(),
          url,
        },
      ]);
    }
    try {
      const res = await apiFetch('/api/browser/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, viewport: getEffectiveViewport() }),
      });
      if (res.ok) {
        const obs: BrowserObservation = await res.json();
        setBrowserObservation(obs);
        if (isRealUrl) {
          setTimelineSteps(prev =>
            prev.map(s =>
              s.id === stepId
                ? {
                    ...s,
                    status: obs.statusCode >= 400 ? 'warning' : 'completed',
                    pageTitle: obs.title,
                    url: obs.url,
                    detail:
                      obs.statusCode >= 400
                        ? `O servidor respondeu com estado HTTP ${obs.statusCode}.`
                        : `Página carregada com sucesso (${obs.totalElementsCount} elementos identificados).`,
                    highlights: obs.visibleTextSnippet
                      ? [obs.visibleTextSnippet.replace(/\s+/g, ' ').trim().slice(0, 160)]
                      : undefined,
                  }
                : s
            )
          );
        }
        if (obs?.verificationChallenge?.detected && obs.verificationChallenge.fieldId !== lastVerificationField) {
          setIsVerificationModalOpen(true);
          setLastVerificationField(obs.verificationChallenge.fieldId || 'code');
        }
      }
    } catch (err) {
      console.error('Failed to navigate:', err);
      if (isRealUrl) {
        setTimelineSteps(prev =>
          prev.map(s =>
            s.id === stepId
              ? { ...s, status: 'warning', detail: 'Falha ao conectar com a página solicitada.' }
              : s
          )
        );
      }
    }
  };

  const handleFormSubmit = async (action: string, method?: 'GET' | 'POST', fields?: Record<string, any>) => {
    try {
      const res = await apiFetch('/api/browser/form-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          method,
          fields,
          tabId: browserObservation?.activeTabId,
        }),
      });
      if (res.ok) {
        const obs = await res.json();
        setBrowserObservation(obs);
        if (obs?.verificationChallenge?.detected && obs.verificationChallenge.fieldId !== lastVerificationField) {
          setIsVerificationModalOpen(true);
          setLastVerificationField(obs.verificationChallenge.fieldId || 'code');
        }
      }
    } catch (err) {
      console.error('Failed to submit form:', err);
    }
  };

  const handleSubmitVerificationCode = async (code: string) => {
    try {
      const res = await apiFetch('/api/browser/submit-verification-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          tabId: browserObservation?.activeTabId,
        }),
      });
      if (res.ok) {
        const obs = await res.json();
        setBrowserObservation(obs);
        if (!obs?.verificationChallenge?.detected) {
          setIsVerificationModalOpen(false);
        }
      }
    } catch (err) {
      console.error('Failed to submit verification code:', err);
    }
  };

  const handleBack = async () => {
    try {
      const res = await apiFetch('/api/browser/back', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viewport: getEffectiveViewport() }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const handleForward = async () => {
    try {
      const res = await apiFetch('/api/browser/forward', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viewport: getEffectiveViewport() }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const handleReload = async () => {
    try {
      const res = await apiFetch('/api/browser/reload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viewport: getEffectiveViewport() }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const handleScroll = async (direction: 'up' | 'down') => {
    return handleScrollAmount(direction, 400);
  };

  const handleScrollAmount = async (direction: 'up' | 'down', amount: number) => {
    try {
      const res = await apiFetch('/api/browser/scroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction, amount, viewport: getEffectiveViewport() }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const handleClickAt = async (
    x: number,
    y: number,
    elementId?: string,
    sourceViewport?: { width: number; height: number }
  ) => {
    try {
      const res = await apiFetch('/api/browser/click-at', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          x,
          y,
          elementId,
          viewport: getEffectiveViewport(),
          sourceViewport,
        }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error('Failed clicking coordinate:', err);
    }
  };

  const handleClickElement = async (elementId: string) => {
    try {
      const res = await apiFetch('/api/browser/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elementId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.observation) setBrowserObservation(data.observation);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleTypeElement = async (elementId: string, text: string, submit: boolean) => {
    try {
      const res = await apiFetch('/api/browser/type', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elementId, text, submit }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.observation) setBrowserObservation(data.observation);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreateTab = async (incognito = false) => {
    try {
      const res = await apiFetch('/api/browser/tab/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'about:blank', incognito }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.observation) setBrowserObservation(data.observation);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleHibernateTab = async (tabId: string) => {
    try {
      const res = await apiFetch('/api/browser/tab/hibernate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabId }),
      });
      if (res.ok) {
        setBrowserObservation(await res.json());
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSwitchTab = async (tabId: string) => {
    try {
      const res = await apiFetch('/api/browser/tab/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabId, viewport: getEffectiveViewport() }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const handleCloseTab = async (tabId: string) => {
    try {
      const res = await apiFetch('/api/browser/tab/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabId }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error(err);
    }
  };

  const mergedBookmarks: BookmarkItem[] = React.useMemo(() => {
    const map = new Map<string, BookmarkItem>();
    for (const b of cloudBookmarks) {
      map.set(b.url.replace(/\/$/, ''), b);
    }
    for (const b of proState?.bookmarks || []) {
      map.set(b.url.replace(/\/$/, ''), b);
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
  }, [proState?.bookmarks, cloudBookmarks]);

  const handleToggleBookmark = async (url: string, title: string) => {
    const norm = url.replace(/\/$/, '');
    const existing = mergedBookmarks.find((b) => b.url.replace(/\/$/, '') === norm);
    if (existing) {
      await handleDeleteBookmark(existing.id);
      return;
    }
    try {
      const res = await apiFetch('/api/pro/bookmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, title, folder: 'Geral' }),
      });
      if (res.ok) {
        const data = await res.json();
        setProState((prev) => (prev ? { ...prev, bookmarks: data.bookmarks || prev.bookmarks } : prev));
        if (data.bookmark && currentUser?.emailVerified) {
          setCloudBookmarks((prev) => [data.bookmark, ...prev.filter((b) => b.id !== data.bookmark.id)]);
          void upsertCloudBookmark(currentUser, data.bookmark).catch(() => {});
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    setCloudBookmarks((prev) => prev.filter((b) => b.id !== id));
    try {
      const res = await apiFetch(`/api/pro/bookmarks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = await res.json();
        setProState((prev) => (prev ? { ...prev, bookmarks: data.bookmarks || [] } : prev));
      }
    } catch (err) {
      console.error(err);
    }
    if (currentUser?.emailVerified) {
      void deleteCloudBookmark(currentUser, id).catch(() => {});
    }
  };

  const handleClearHistory = async () => {
    try {
      const res = await apiFetch('/api/pro/history', { method: 'DELETE' });
      if (res.ok) {
        setProState((prev) => (prev ? { ...prev, history: [] } : prev));
      }
    } catch (err) {
      console.error(err);
    }
    if (currentUser?.emailVerified) {
      void clearCloudHistory(currentUser).catch(() => {});
    }
  };

  const openSettings = (section: SettingsSectionId = 'main') => {
    setSettingsSection(section);
    setIsSettingsOpen(true);
  };

  const handleUiControl = (control: UiControlPayload) => {
    if (!control || !control.action) return;
    switch (control.action) {
      case 'switch_view': {
        const view = control.view || 'chat';
        if (view === 'notes') {
          setIsStudioOpen(false);
          setIsBrowserOpen(false);
          setIsObsidianOpen(true);
        } else if (view === 'studio') {
          setIsBrowserOpen(false);
          setIsObsidianOpen(false);
          setIsStudioOpen(true);
        } else if (view === 'browser') {
          setIsStudioOpen(false);
          setIsObsidianOpen(false);
          setIsBrowserOpen(true);
        } else {
          setIsStudioOpen(false);
          setIsObsidianOpen(false);
          setIsBrowserOpen(false);
        }
        break;
      }
      case 'open_settings': {
        openSettings((control.section as SettingsSectionId) || 'main');
        break;
      }
      case 'run_security_check': {
        openSettings('security_check');
        break;
      }
      case 'open_alerts': {
        setJobsModalDraft(null);
        setJobsModalTab(control.tab === 'schedule' ? 'schedule' : 'alerts');
        setIsJobsModalOpen(true);
        break;
      }
      case 'open_auth': {
        setAuthModalMode(currentUser ? 'account' : 'signin');
        setIsAuthModalOpen(true);
        break;
      }
      case 'toggle_fullscreen': {
        void toggleAppFullscreen(control.open);
        break;
      }
      case 'toggle_sidebar': {
        setIsSidebarOpen((prev) => (typeof control.open === 'boolean' ? control.open : !prev));
        break;
      }
      case 'toggle_map': {
        setIsStudioOpen(false);
        setIsObsidianOpen(false);
        setIsMapOpen((prev) => (typeof control.open === 'boolean' ? control.open : !prev));
        break;
      }
      case 'toggle_bg_tabs': {
        setIsBgPanelOpen((prev) => (typeof control.open === 'boolean' ? control.open : !prev));
        break;
      }
      case 'open_vault_note': {
        setIsStudioOpen(false);
        setIsBrowserOpen(false);
        setIsJobsModalOpen(false);
        if (control.noteId) setSelectedVaultNoteId(control.noteId);
        setIsObsidianOpen(true);
        break;
      }
      case 'set_theme': {
        const nextTheme = control.theme === 'light' ? 'light' : 'dark';
        void handleUpdateBrowserPrefs({ theme: nextTheme });
        break;
      }
    }
  };
  const handleUiControlRef = useRef(handleUiControl);
  handleUiControlRef.current = handleUiControl;

  const syncPrefsToCloudIfSignedIn = (nextProState: PublicProState | null) => {
    const bp = nextProState?.browserPrefs;
    if (!bp || !currentUser?.emailVerified) return;
    void upsertCloudBrowserPrefs(currentUser, {
      theme: bp.theme,
      wallpaper: bp.wallpaper,
      tabLayout: bp.tabLayout,
      searchEngine: bp.searchEngine,
      adBlockEnabled: bp.adBlockEnabled,
      trackerBlockEnabled: bp.trackerBlockEnabled,
      antiFingerprintEnabled: bp.antiFingerprintEnabled,
      lowMemoryMode: bp.lowMemoryMode,
      enabledExtensions: bp.enabledExtensions,
      homeShortcuts: bp.homeShortcuts,
      voiceProfile: bp.voiceProfile,
      autoSaveCredentials: bp.autoSaveCredentials,
    }).catch(() => {});
  };

  const handleUpdateBrowserPrefs = async (patch: Partial<BrowserPrefs>) => {
    try {
      const res = await apiFetch('/api/pro/browser-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        const nextState: PublicProState | null = data.proState || data.state || null;
        if (nextState) {
          setProState(nextState);
          syncPrefsToCloudIfSignedIn(nextState);
        }
        if (data.observation) setBrowserObservation(data.observation);
      }
    } catch (err) {
      console.error('Failed updating browser preferences:', err);
    }
  };

  const handleBackgroundTabAction = async (
    taskId: string,
    action: 'pause' | 'stop' | 'focus' | 'dismiss'
  ) => {
    try {
      const res = await apiFetch(`/api/browser/background-tabs/${encodeURIComponent(taskId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.tasks)) setBackgroundTasks(data.tasks);
        if (action === 'focus') {
          if (data.observation) setBrowserObservation(data.observation);
          setIsBgPanelOpen(false);
          setIsBrowserOpen(true);
        }
      }
    } catch (err) {
      console.error('Failed background tab action:', err);
    }
  };

  const handleClearBackgroundTabs = async () => {
    try {
      const res = await apiFetch('/api/browser/background-tabs/clear', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.tasks)) setBackgroundTasks(data.tasks);
      }
    } catch {}
  };

  const handleConfirmAutofillSubmit = async (approve: boolean) => {
    if (!autofillConfirmReq || isConfirmingAutofill) return;
    setIsConfirmingAutofill(true);
    try {
      const res = await apiFetch('/api/vault/autofill/confirm-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: autofillConfirmReq.requestId,
          approve,
          trustDomain: autofillTrustOnConfirm,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.observation) setBrowserObservation(data.observation);
        if (approve && autofillTrustOnConfirm && currentUser?.emailVerified) {
          const credsRes = await apiFetch('/api/vault/credentials');
          if (credsRes.ok) {
            const cData = await credsRes.json();
            const match = (cData.envelopes || []).find((e: any) => e.id === autofillConfirmReq.credId);
            if (match) {
              void upsertCloudCredentialVaultEntry(currentUser, match).catch(() => {});
            }
          }
        }
      }
      setAutofillConfirmReq(null);
    } finally {
      setIsConfirmingAutofill(false);
    }
  };

  const handleSolveCaptcha = async () => {
    try {
      const res = await apiFetch('/api/browser/solve-captcha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabId: browserObservation?.activeTabId }),
      });
      if (res.ok) setBrowserObservation(await res.json());
    } catch (err) {
      console.error('Failed to solve captcha:', err);
    }
  };

  const handleSyncCloudCodeProject = async (project: CodeProject) => {
    if (!currentUser?.emailVerified) return;
    const prevTimer = studioCloudSyncTimersRef.current.get(project.id);
    if (prevTimer) {
      clearTimeout(prevTimer);
      studioCloudSyncTimersRef.current.delete(project.id);
    }
    await upsertCloudCodeProject(currentUser, project);
  };

  const handleCreateStudioProject = (project: CodeProject) => {
    setStudioProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)].slice(0, 50));
    setActiveStudioProjectId(project.id);
    if (currentUser?.emailVerified) {
      void upsertCloudCodeProject(currentUser, project).catch(() => {});
    }
  };

  const handleUpdateStudioProject = (project: CodeProject) => {
    setStudioProjects((prev) => {
      const exists = prev.some((p) => p.id === project.id);
      if (!exists) return [project, ...prev].slice(0, 50);
      return prev.map((p) => (p.id === project.id ? project : p));
    });
    if (currentUser?.emailVerified) {
      const prevTimer = studioCloudSyncTimersRef.current.get(project.id);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        studioCloudSyncTimersRef.current.delete(project.id);
        void upsertCloudCodeProject(currentUser, project).catch(() => {});
      }, 1500);
      studioCloudSyncTimersRef.current.set(project.id, timer);
    }
  };

  const handleDeleteStudioProject = (id: string) => {
    const prevTimer = studioCloudSyncTimersRef.current.get(id);
    if (prevTimer) {
      clearTimeout(prevTimer);
      studioCloudSyncTimersRef.current.delete(id);
    }
    setStudioProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activeStudioProjectId === id) {
        setActiveStudioProjectId(next[0]?.id || '');
      }
      return next;
    });
    deleteProjectVersions(id);
    if (currentUser?.emailVerified) {
      void deleteCloudCodeProject(currentUser, id).catch(() => {});
    }
  };

  const handleStudioProjectCreatedFromAgent = (rawProj: CodeProject & { runResult?: StudioRunResult }) => {
    if (!rawProj || !rawProj.id) return;
    const now = Date.now();
    const rr = rawProj.runResult;
    const derivedOutput =
      typeof rawProj.lastOutput === 'string' && rawProj.lastOutput
        ? rawProj.lastOutput
        : rr?.ok
          ? rr?.stdout || ''
          : rr?.stderr || rr?.compileError || '';
    const derivedExit =
      typeof rawProj.lastExitCode === 'number'
        ? rawProj.lastExitCode
        : typeof rr?.exitCode === 'number'
          ? rr.exitCode
          : rr?.ok === false
            ? 1
            : 0;
    const derivedDuration =
      typeof rawProj.lastDurationMs === 'number'
        ? rawProj.lastDurationMs
        : typeof rr?.durationMs === 'number'
          ? rr.durationMs
          : undefined;
    const proj: CodeProject = {
      id: String(rawProj.id),
      title: String(rawProj.title || 'Nova Criação'),
      runtime: rawProj.runtime || 'web',
      code: String(rawProj.code || ''),
      ...(typeof rawProj.entryFile === 'string' && rawProj.entryFile ? { entryFile: rawProj.entryFile } : {}),
      ...(rawProj.files && typeof rawProj.files === 'object' ? { files: rawProj.files } : {}),
      stdin: typeof rawProj.stdin === 'string' ? rawProj.stdin : '',
      lastOutput: derivedOutput,
      lastExitCode: derivedExit,
      lastDurationMs: derivedDuration,
      prompt: typeof rawProj.prompt === 'string' ? rawProj.prompt : '',
      createdAt: rawProj.createdAt || now,
      updatedAt: rawProj.updatedAt || now,
    };
    setStudioProjects((prev) => [proj, ...prev.filter((p) => p.id !== proj.id)].slice(0, 50));
    setActiveStudioProjectId(proj.id);
    setIsBrowserOpen(false);
    setIsObsidianOpen(false);
    setIsStudioOpen(true);
    if (currentUser?.emailVerified) {
      void upsertCloudCodeProject(currentUser, proj).catch(() => {});
    }
  };
  studioProjectFromAgentRef.current = handleStudioProjectCreatedFromAgent;

  const isRunning = agentState !== 'IDLE' && agentState !== 'COMPLETED' && agentState !== 'FAILED';
  const unreadAlertsCount = cloudJobs.filter((j) => !j.alertRead && j.status !== 'running').length;

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-50 dark:bg-[#171717] text-slate-900 dark:text-[#ececec] overflow-hidden font-sans transition-colors">
      <OfflineIndicator />

      {/* Case A: Google Maps Platform Demo Quota Exceeded Banner */}
      {isMapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* 1. ChatGPT-like Collapsible Sidebar */}
        {!isAppFullscreen && (
          <Sidebar
            isOpen={isSidebarOpen}
            onToggle={() => setIsSidebarOpen(!isSidebarOpen)}
            onNewChat={handleNewChat}
            onToggleBrowser={() => setIsBrowserOpen(!isBrowserOpen)}
            isBrowserOpen={isBrowserOpen}
            agentState={agentState}
            historyTopics={historyTopics}
            onSelectTopic={handleSendMessage}
            currentUser={currentUser}
            onOpenAuth={() => {
              setAuthModalMode(currentUser ? 'account' : 'signin');
              setIsAuthModalOpen(true);
            }}
            onOpenJobs={() => {
              setJobsModalDraft(null);
              setJobsModalTab('alerts');
              setIsJobsModalOpen(true);
            }}
            onOpenLibrary={() => {
              setChromeLibrarySection('bookmarks');
              setIsBrowserOpen(true);
            }}
            onOpenSettings={(sec) => openSettings(sec || 'main')}
            unreadAlertsCount={unreadAlertsCount}
          />
        )}

        {/* 2. Main Workstation Area */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Minimal Clean Top Header */}
          <header className="h-13 border-b border-slate-200 dark:border-[#2f2f2f] px-2 sm:px-4 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 bg-white dark:bg-[#171717] min-w-0 overflow-hidden transition-colors">
            <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1 overflow-hidden">
              <button
                onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#212121] transition-colors md:hidden shrink-0"
                aria-label="Abrir menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white truncate">
                  Morph Browser AI
                </span>
              </div>

              {/* Clean Single-Line Top Workspace Switcher: Conversar · Notas · Estúdio · Navegador */}
              <div
                className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#212121] border border-slate-200 dark:border-[#2f2f2f] shrink-0"
                role="tablist"
                aria-label="Alternar área de trabalho"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isStudioOpen && !isObsidianOpen && !isBrowserOpen}
                  onClick={() => {
                    setIsStudioOpen(false);
                    setIsObsidianOpen(false);
                    setIsBrowserOpen(false);
                  }}
                  className={`flex items-center gap-1.5 min-h-[30px] px-1.5 sm:px-2.5 py-1 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    !isStudioOpen && !isObsidianOpen && !isBrowserOpen
                      ? 'bg-white dark:bg-[#2f2f2f] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Conversa e Pesquisa"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline">Conversar</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={isObsidianOpen}
                  onClick={() => {
                    setIsStudioOpen(false);
                    setIsBrowserOpen(false);
                    setIsObsidianOpen(true);
                  }}
                  className={`flex items-center gap-1.5 min-h-[30px] px-1.5 sm:px-2.5 py-1 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isObsidianOpen
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Notas e Tarefas, ligações e relatórios"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Notas</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={isStudioOpen}
                  onClick={() => {
                    setIsBrowserOpen(false);
                    setIsObsidianOpen(false);
                    setIsStudioOpen(true);
                  }}
                  className={`flex items-center gap-1.5 min-h-[30px] px-1.5 sm:px-2.5 py-1 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isStudioOpen
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Estúdio de Código, Sites, Apps Web e Terminal Real"
                >
                  <Code2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Estúdio</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={isBrowserOpen && !isStudioOpen && !isObsidianOpen}
                  onClick={() => {
                    if (isStudioOpen || isObsidianOpen) {
                      void openLiveBrowserAtTarget();
                    } else if (!isBrowserOpen) {
                      void openLiveBrowserAtTarget();
                    } else {
                      setIsBrowserOpen(false);
                    }
                  }}
                  className={`flex items-center gap-1.5 min-h-[30px] px-1.5 sm:px-2.5 py-1 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isBrowserOpen && !isStudioOpen && !isObsidianOpen
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Abrir ou fechar Navegador com a aba ativa, privacidade e favoritos"
                >
                  {isRunning ? (
                    <Loader2 className="w-3.5 h-3.5 text-blue-400 animate-spin shrink-0" />
                  ) : (
                    <Globe
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isBrowserOpen && !isStudioOpen && !isObsidianOpen
                          ? 'text-white'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                  )}
                  <span className="hidden sm:inline">Navegador</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {backgroundTasks.length > 0 && (() => {
                const activeBgCount = backgroundTasks.filter(
                  (t) =>
                    t.status === 'queued' ||
                    t.status === 'navigating' ||
                    t.status === 'extracting' ||
                    t.status === 'waiting_user' ||
                    t.status === 'paused'
                ).length;
                return (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsBgPanelOpen((o) => !o)}
                      className={`flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-xl text-[13px] font-semibold border transition-all cursor-pointer shrink-0 ${
                        activeBgCount > 0
                          ? 'bg-emerald-500/12 border-emerald-500/45 text-emerald-600 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-[#212121] border-slate-200 dark:border-[#2f2f2f] text-slate-700 dark:text-neutral-200 hover:bg-slate-200 dark:hover:bg-[#2f2f2f]'
                      }`}
                      title="Abas em segundo plano"
                      aria-label="Abas ativas em segundo plano"
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          activeBgCount > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                        }`}
                      />
                      <Layers className="w-4 h-4" />
                      <span className="tabular-nums">
                        {activeBgCount > 0 ? activeBgCount : backgroundTasks.length}
                      </span>
                    </button>

                    {isBgPanelOpen && (
                      <div className="fixed right-3 top-14 z-50 w-[calc(100vw-24px)] max-w-[370px] rounded-2xl bg-white dark:bg-[#1e1f22] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Layers className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">
                              Abas em segundo plano ({backgroundTasks.length})
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {backgroundTasks.some(
                              (t) =>
                                t.status === 'completed' ||
                                t.status === 'stopped' ||
                                t.status === 'error'
                            ) && (
                              <button
                                type="button"
                                onClick={() => void handleClearBackgroundTabs()}
                                className="text-[12px] font-medium text-blue-600 dark:text-[#A8C7FA] hover:underline cursor-pointer"
                              >
                                Limpar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setIsBgPanelOpen(false)}
                              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                              aria-label="Fechar painel"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
                          {backgroundTasks.map((task) => {
                            const isTaskActive =
                              task.status === 'queued' ||
                              task.status === 'navigating' ||
                              task.status === 'extracting';
                            const badgeText =
                              task.status === 'completed'
                                ? 'Concluída'
                                : task.status === 'waiting_user'
                                ? 'Aguarda clique'
                                : task.status === 'paused'
                                ? 'Em pausa'
                                : task.status === 'stopped'
                                ? 'Parada'
                                : task.status === 'error'
                                ? 'Erro'
                                : 'Em curso';
                            return (
                              <div key={task.id} className="p-3 space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">
                                      {task.title || task.domain}
                                    </div>
                                    <div className="text-[12px] text-slate-500 dark:text-neutral-400 truncate">
                                      {task.domain}
                                    </div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                                      task.status === 'completed'
                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                        : task.status === 'waiting_user'
                                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                        : task.status === 'error' || task.status === 'stopped'
                                        ? 'bg-rose-500/15 text-rose-500 dark:text-rose-300'
                                        : 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
                                    }`}
                                  >
                                    {badgeText}
                                  </span>
                                </div>

                                <p className="text-[12.5px] text-slate-600 dark:text-neutral-300 line-clamp-2">
                                  {task.summary || task.progressText}
                                </p>

                                <div className="flex items-center gap-1.5 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleBackgroundTabAction(task.id, 'focus')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#2B2C2F] hover:bg-slate-200 dark:hover:bg-[#35373B] text-[12px] font-medium text-slate-800 dark:text-neutral-100 cursor-pointer"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Abrir aqui
                                  </button>
                                  {isTaskActive && (
                                    <button
                                      type="button"
                                      onClick={() => void handleBackgroundTabAction(task.id, 'pause')}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#2B2C2F] text-[12px] text-slate-700 dark:text-neutral-200 cursor-pointer"
                                    >
                                      <Pause className="w-3 h-3" />
                                      Pausar
                                    </button>
                                  )}
                                  {(isTaskActive || task.status === 'paused' || task.status === 'waiting_user') && (
                                    <button
                                      type="button"
                                      onClick={() => void handleBackgroundTabAction(task.id, 'stop')}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/10 text-[12px] text-rose-600 dark:text-rose-300 cursor-pointer"
                                    >
                                      <Square className="w-3 h-3" />
                                      Parar
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="hidden sm:inline-flex">
                <PWAInstallButton compact />
              </div>

              <button
                type="button"
                onClick={() => {
                  setJobsModalDraft(null);
                  setJobsModalTab('alerts');
                  setIsJobsModalOpen(true);
                }}
                className="relative flex items-center justify-center min-h-[36px] px-2 sm:px-2.5 py-1.5 rounded-xl text-[13px] font-semibold bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#2f2f2f] text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-[#2f2f2f] transition-all cursor-pointer shrink-0"
                title="Tarefas agendadas no servidor e alertas"
                aria-label="Alertas e tarefas na nuvem"
              >
                <Bell className={`w-4 h-4 ${unreadAlertsCount > 0 ? 'text-emerald-500 dark:text-emerald-400' : 'text-slate-600 dark:text-neutral-300'}`} />
                {unreadAlertsCount > 0 && (
                  <span className="ml-1 text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthModalMode(currentUser ? 'account' : 'signin');
                  setIsAuthModalOpen(true);
                }}
                className="flex items-center gap-1.5 min-h-[36px] px-2 sm:px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#2f2f2f] text-slate-700 dark:text-neutral-100 border border-slate-200 dark:border-[#2f2f2f] transition-all cursor-pointer whitespace-nowrap"
                title={currentUser ? `Conta: ${currentUser.email || ''}` : 'Entrar ou criar conta'}
              >
                <UserCircle2
                  className={`w-4 h-4 ${
                    currentUser?.emailVerified ? 'text-emerald-500 dark:text-emerald-400' : 'text-slate-500 dark:text-neutral-300'
                  }`}
                />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {currentUser
                    ? currentUser.displayName?.split(' ')[0] || 'Conta'
                    : 'Entrar'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsVoiceActive(v => !v)}
                className={`flex items-center gap-1.5 min-h-[36px] px-2 sm:px-3 py-1.5 rounded-xl text-[13px] font-semibold transition-all shadow-sm cursor-pointer whitespace-nowrap ${
                  isVoiceActive
                    ? 'bg-blue-600/20 text-blue-600 dark:text-blue-300 border border-blue-500/60'
                    : 'bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#2f2f2f] text-slate-700 dark:text-neutral-100 border border-slate-200 dark:border-[#2f2f2f]'
                }`}
                title={isVoiceActive ? 'Desativar conversa por voz' : 'Ativar conversa por voz em tempo real'}
              >
                <AudioLines className={`w-4 h-4 ${isVoiceActive ? 'text-blue-500 dark:text-blue-400 animate-pulse' : 'text-slate-600 dark:text-neutral-300'}`} />
                <span className="hidden sm:inline">{isVoiceActive ? 'Voz Ativa' : 'Voz'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleAppFullscreen()}
                className={`hidden sm:flex items-center justify-center min-h-[36px] px-2.5 py-1.5 rounded-xl text-[13px] font-semibold border transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                  isAppFullscreen
                    ? 'bg-blue-600/20 text-blue-600 dark:text-blue-300 border-blue-500/60'
                    : 'bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#2f2f2f] text-slate-700 dark:text-neutral-200 border-slate-200 dark:border-[#2f2f2f]'
                }`}
                title={isAppFullscreen ? 'Sair do ecrã inteiro' : 'Expandir aplicação em toda a tela'}
                aria-label={isAppFullscreen ? 'Sair do ecrã inteiro' : 'Expandir aplicação em toda a tela'}
              >
                {isAppFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => openSettings('main')}
                className="flex items-center justify-center min-h-[36px] px-2 sm:px-2.5 py-1.5 rounded-xl text-[13px] font-semibold bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#2f2f2f] text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-[#2f2f2f] transition-all cursor-pointer shrink-0"
                title="Definições, Privacidade, Segurança e Extensões"
                aria-label="Definições do navegador"
              >
                <Settings className="w-4 h-4 text-slate-600 dark:text-neutral-300" />
              </button>
            </div>
          </header>

          {/* Workspace Split / Drawer: Chat + Estúdio de Código + Google Maps + Chrome Window */}
          <div className="flex-1 flex overflow-hidden relative">
            {/* Dedicated Code Studio View (lazy-loaded on first open) */}
            {(hasOpenedStudio || isStudioOpen) && (
              <div className={isStudioOpen ? 'flex-1 h-full min-w-0' : 'hidden'}>
                <Suspense
                  fallback={
                    <div className="flex-1 h-full flex items-center justify-center bg-[#09090b] text-neutral-400 text-sm">
                      A abrir o Estúdio...
                    </div>
                  }
                >
                  <CodeStudioView
                    projects={studioProjects}
                    activeProjectId={activeStudioProjectId}
                    onSelectProject={setActiveStudioProjectId}
                    onCreateProject={handleCreateStudioProject}
                    onUpdateProject={handleUpdateStudioProject}
                    onDeleteProject={handleDeleteStudioProject}
                    apiFetch={apiFetch}
                    isAuthenticated={Boolean(currentUser?.emailVerified)}
                    onSyncCloudProject={handleSyncCloudCodeProject}
                    isVoiceActive={isVoiceActive}
                    onToggleVoice={() => setIsVoiceActive((v) => !v)}
                    microphonePermission={proState?.browserPrefs?.sitePermissions?.microphone || 'ask'}
                  />
                </Suspense>
              </div>
            )}

            {/* Obsidian-Style Vault & Tasks Workspace (lazy-loaded on first open) */}
            {(hasOpenedObsidian || isObsidianOpen) && (
              <div className={isObsidianOpen && !isStudioOpen ? 'flex-1 h-full min-w-0' : 'hidden'}>
                <Suspense
                  fallback={
                    <div className="flex-1 h-full flex items-center justify-center bg-[#09090b] text-neutral-400 text-sm">
                      A abrir Notas...
                    </div>
                  }
                >
                  <ObsidianVaultView
                    notes={vaultNotes}
                    tasks={vaultTasks}
                    selectedNoteId={selectedVaultNoteId}
                    onSelectNoteId={setSelectedVaultNoteId}
                    onSaveNote={handleSaveVaultNote}
                    onDeleteNote={handleDeleteVaultNote}
                    onSaveTask={handleSaveVaultTask}
                    onDeleteTask={handleDeleteVaultTask}
                    onScheduleTaskFromVault={handleScheduleTaskFromVault}
                  />
                </Suspense>
              </div>
            )}

            {/* Main ChatGPT-like Chat Feed */}
            <div className={isStudioOpen || isObsidianOpen ? 'hidden' : 'flex-1 h-full min-w-0'}>
              <ChatView
                messages={messages}
                agentState={agentState}
                activePlan={activePlan}
                activeQuotes={activeQuotes}
                latestFindings={latestFindings}
                groundingMode={groundingMode}
                onChangeGroundingMode={setGroundingMode}
                onSendMessage={handleSendMessage}
                onStopAgent={handleStopAgent}
                onToggleBrowser={() => {
                  if (isBrowserOpen) setIsBrowserOpen(false);
                  else void openLiveBrowserAtTarget();
                }}
                onOpenLiveBrowser={(target) => {
                  void openLiveBrowserAtTarget(target);
                }}
                isBrowserOpen={isBrowserOpen}
                onOpenUrl={url => {
                  handleNavigate(url);
                  setIsBrowserOpen(true);
                }}
                captchaDetected={browserObservation?.captchaDetected}
                verificationChallenge={browserObservation?.verificationChallenge}
                onOpenVerificationModal={() => setIsVerificationModalOpen(true)}
                onOpenMap={() => setIsMapOpen(true)}
                onSelectMapPlace={id => {
                  setSelectedMapPlaceId(id);
                  setIsMapOpen(true);
                }}
                isMapOpen={isMapOpen}
                onResumeWithUserInput={handleResumeWithUserInput}
                isVoiceActive={isVoiceActive}
                onToggleVoice={() => setIsVoiceActive(v => !v)}
                onConnectGoogleWorkspace={handleConnectGoogleWorkspace}
                isConnectingWorkspace={isConnectingWorkspace}
                workspaceConnectors={proState?.plugins?.workspaceConnectors}
                hasWorkspaceLiveToken={workspaceTokenVersion >= 0 && Boolean(getWorkspaceAccessToken())}
                onToggleConnector={handleToggleConnector}
                onCreateNewGoogleDoc={handleCreateNewGoogleDoc}
                apiFetch={apiFetch}
                onSaveMessageToVault={handleSaveMessageToVault}
                shortcuts={proState?.shortcuts || []}
                activePageUrl={browserObservation?.url}
                activePageTitle={browserObservation?.title}
                tabsCount={browserObservation?.tabs?.length || 1}
                onPrepareEmailDraft={(draft) => {
                  setWorkspaceError(null);
                  setWorkspaceConfirmRequest({
                    id: `prospect_mail_${Date.now()}`,
                    kind: 'gmail_send',
                    title: `Enviar e-mail para ${draft.companyName}`,
                    description: 'Confirma o destinatário, assunto e mensagem antes de enviar pelo teu Gmail.',
                    params: {
                      to: draft.to,
                      subject: draft.subject,
                      body: draft.body,
                    },
                  });
                }}
              />
            </div>

            {/* Google Maps Panel (lazy-loaded on demand) */}
            {isMapOpen && !isStudioOpen && !isObsidianOpen && (
              <div className="absolute inset-0 md:static w-full md:w-[460px] lg:w-[500px] xl:w-[560px] h-full z-20 shrink-0 border-l border-slate-200 dark:border-[#2f2f2f] shadow-2xl animate-in slide-in-from-right duration-200 bg-white dark:bg-[#171717]">
                <Suspense
                  fallback={
                    <div className="w-full h-full flex items-center justify-center bg-[#171717] text-neutral-400 text-sm">
                      A carregar mapa...
                    </div>
                  }
                >
                  <MapPanel
                    isOpen={isMapOpen}
                    onClose={() => setIsMapOpen(false)}
                    places={mapPlaces}
                    center={mapCenter}
                    query={mapQuery}
                    selectedPlaceId={selectedMapPlaceId}
                    groundingMapSources={mapGroundingSources}
                    onSelectPlace={setSelectedMapPlaceId}
                    onPlacesUpdated={(nextPlaces, nextCenter, nextQuery, nextSources) => {
                      setMapPlaces(nextPlaces);
                      setMapCenter(nextCenter);
                      setMapQuery(nextQuery);
                      if (nextSources) setMapGroundingSources(nextSources);
                    }}
                    onInvestigateWebsite={(url) => {
                      handleNavigate(url);
                      setIsBrowserOpen(true);
                    }}
                    userLocation={userLocation}
                    onUpdateUserLocation={setUserLocation}
                  />
                </Suspense>
              </div>
            )}

            {/* Live Visual Chrome Browser Drawer (kept mounted for instant 0ms opening) */}
            <div
              className={
                isBrowserOpen
                  ? isBrowserExpanded
                    ? 'absolute inset-0 w-full h-full z-30 shrink-0 border-l border-slate-200 dark:border-[#2f2f2f] shadow-2xl'
                    : 'absolute inset-0 md:static w-full md:w-[460px] lg:w-[540px] xl:w-[620px] h-full z-20 shrink-0 border-l border-slate-200 dark:border-[#2f2f2f] shadow-2xl'
                  : 'hidden'
              }
            >
              <ChromeWindow
                isOpen={isBrowserOpen}
                isExpanded={isBrowserExpanded}
                onToggleExpand={() => setIsBrowserExpanded((prev) => !prev)}
                observation={browserObservation}
                timelineSteps={timelineSteps}
                agentState={agentState}
                objective={currentObjective}
                sessionId={getSessionId()}
                bookmarks={mergedBookmarks}
                history={proState?.history || []}
                downloads={downloads}
                browserPrefs={proState?.browserPrefs}
                initialLibrarySection={chromeLibrarySection}
                liveFocusTick={browserLiveFocusTick}
                onNavigate={handleNavigate}
                onBack={handleBack}
                onForward={handleForward}
                onReload={handleReload}
                onScroll={handleScroll}
                onClickElement={handleClickElement}
                onTypeElement={handleTypeElement}
                onSwitchTab={handleSwitchTab}
                onCreateTab={handleCreateTab}
                onCloseTab={handleCloseTab}
                onHibernateTab={handleHibernateTab}
                onToggleBookmark={handleToggleBookmark}
                onDeleteBookmark={handleDeleteBookmark}
                onClearHistory={handleClearHistory}
                onAskAiAboutPage={(prompt) => {
                  void handleSendMessage(prompt);
                }}
                onOpenSettings={(sec) => openSettings(sec || 'main')}
                onUpdateBrowserPrefs={handleUpdateBrowserPrefs}
                onSolveCaptcha={handleSolveCaptcha}
                onOpenVerificationModal={() => setIsVerificationModalOpen(true)}
                onViewportResize={(vp) => {
                  browserViewportRef.current = vp;
                  if (isBrowserOpen) {
                    triggerViewportSync(vp);
                  }
                }}
                onClose={() => {
                  setChromeLibrarySection(null);
                  setIsBrowserExpanded(false);
                  setIsBrowserOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sensitive Action Approval Modal (Requirement 23) */}
      <ConfirmationModal
        request={pendingConfirmation}
        onConfirm={handleConfirmAction}
      />

      {/* Verification Challenge Modal (Email / SMS / 2FA) */}
      {isVerificationModalOpen && browserObservation?.verificationChallenge?.detected && (
        <VerificationModal
          challenge={browserObservation.verificationChallenge}
          onSubmitCode={handleSubmitVerificationCode}
          onOpenBrowser={() => {
            setIsVerificationModalOpen(false);
            void openLiveBrowserAtTarget();
          }}
          onDismiss={() => setIsVerificationModalOpen(false)}
        />
      )}

      {/* Global Credential & Form Input Pop-Up over any active tab */}
      <GlobalInputPopup
        request={globalPopupRequest}
        values={globalPopupValues}
        isVoiceActive={isVoiceActive}
        isBrowserOpen={isBrowserOpen}
        isSubmitting={isGlobalPopupSubmitting}
        onChangeField={(name, val) => setGlobalPopupValues((prev) => ({ ...prev, [name]: val }))}
        onSubmit={handleSubmitGlobalPopup}
        onCancel={handleCancelGlobalPopup}
        onOpenBrowser={() => void openLiveBrowserAtTarget({ url: globalPopupRequest?.url })}
      />

      {/* 1-Click Autofill Confirmation Banner/Modal for Unfamiliar Domains */}
      {autofillConfirmReq && (
        <div
          className="fixed inset-0 z-[9998] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-label="Confirmar envio automático de login"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1e1f22] border border-slate-200 dark:border-white/10 shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-500 dark:text-[#A8C7FA] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[16px] font-bold text-slate-900 dark:text-white">
                  Confirmar início de sessão
                </h3>
                <p className="text-[13.5px] text-slate-600 dark:text-neutral-300 mt-1">
                  Preenchemos a tua conta guardada (<span className="font-medium">{autofillConfirmReq.accountHint}</span>) em{' '}
                  <span className="font-semibold text-slate-900 dark:text-white">{autofillConfirmReq.domain}</span>.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-100 dark:bg-[#2B2C2F] px-3.5 py-2.5 flex items-center gap-2 text-[13px] text-slate-700 dark:text-neutral-200">
              <KeyRound className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate">{autofillConfirmReq.pageTitle || autofillConfirmReq.url}</span>
            </div>

            <label className="flex items-center gap-2.5 text-[13.5px] text-slate-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autofillTrustOnConfirm}
                onChange={(e) => setAutofillTrustOnConfirm(e.target.checked)}
                className="rounded accent-blue-600"
              />
              Confiar em {autofillConfirmReq.rootDomain} nos próximos logins automáticos
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isConfirmingAutofill}
                onClick={() => void handleConfirmAutofillSubmit(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#2B2C2F] text-slate-700 dark:text-neutral-200 text-[13.5px] font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isConfirmingAutofill}
                onClick={() => void handleConfirmAutofillSubmit(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {isConfirmingAutofill ? 'A entrar...' : 'Confirmar e Entrar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Floating Corner Voice Bridge Pop-Up */}
      <FloatingVoiceWidget
        isOpen={isVoiceActive}
        sessionId={getSessionId()}
        voiceProfile={proState?.browserPrefs?.voiceProfile || 'Aoede'}
        microphonePermission={proState?.browserPrefs?.sitePermissions?.microphone || 'ask'}
        soundEnabled={proState?.browserPrefs?.soundEnabled !== false}
        agentState={agentState}
        isBrowserOpen={isBrowserOpen}
        messages={messages}
        popupSubmitSignal={popupSubmitSignal}
        onClose={() => setIsVoiceActive(false)}
        onVoiceRunStarted={handleVoiceRunStarted}
        onBrowserSync={(obs) => setBrowserObservation(obs)}
        onConfirmSync={(requestId) => handleVoiceConfirmSync(requestId)}
        onResumeSync={handleVoiceResumeSync}
        onAgentStopped={handleVoiceAgentStopped}
        onSetVisualizarOpen={(open) => {
          if (open) void openLiveBrowserAtTarget();
          else setIsBrowserOpen(false);
        }}
        onPostToChat={handleVoicePostToChat}
        onGeneratedImage={handleVoiceGeneratedImage}
        onOpenGlobalPopup={handleOpenGlobalPopup}
        onUpdateGlobalPopup={handleUpdateGlobalPopup}
        onBackgroundTabsUpdate={setBackgroundTasks}
        onAutofillConfirmRequired={(req) => {
          setAutofillTrustOnConfirm(true);
          setAutofillConfirmReq(req);
        }}
        onVaultCredentialSaved={(payload) => {
          if (currentUser?.emailVerified && payload?.envelope) {
            void upsertCloudCredentialVaultEntry(currentUser, payload.envelope).catch(() => {});
          }
        }}
        onSessionSyncNeeded={() => scheduleCloudSessionVaultSync()}
        onStudioProjectCreated={(proj) => studioProjectFromAgentRef.current(proj)}
        onUiControl={handleUiControl}
        onWorkspaceConfirmRequest={(req) => {
          setWorkspaceError(null);
          setWorkspaceConfirmRequest(req);
        }}
        onWorkspaceAuthRequired={() => {
          setMessages((prev) => [
            ...prev,
            {
              id: 'ws_voice_auth_' + Date.now(),
              role: 'assistant',
              content:
                '### Conta Google Necessária\n\nPara consultar ou agir no teu Gmail, Agenda, Drive ou Tarefas por voz, liga primeiro a tua conta Google abaixo.',
              workspaceAuthRequired: true,
              timestamp: Date.now(),
            },
          ]);
        }}
      />

      {/* Google Workspace Explicit Confirmation Modal (Gmail Send / Calendar / Drive / Tasks) */}
      <WorkspaceConfirmModal
        request={workspaceConfirmRequest}
        isSubmitting={isWorkspaceSubmitting}
        error={workspaceError}
        onConfirm={handleConfirmWorkspaceAction}
        onCancel={() => {
          setWorkspaceConfirmRequest(null);
          setWorkspaceError(null);
        }}
      />

      {/* Background Cloud Jobs, Persistent Long-Term Server Scheduler & Alerts Modal */}
      {isJobsModalOpen && (
        <Suspense fallback={null}>
          <CloudJobsModal
            isOpen={isJobsModalOpen}
            jobs={cloudJobs}
            scheduledTasks={scheduledTasks}
            initialTab={jobsModalTab}
            draftSchedule={jobsModalDraft}
            notificationPermission={notificationPermission}
            onRequestNotifications={handleRequestNotifications}
            onMarkRead={handleMarkJobRead}
            onCreateScheduledTask={handleCreateScheduledTask}
            onTogglePauseScheduledTask={handleTogglePauseScheduledTask}
            onRunScheduledTaskNow={handleRunScheduledTaskNow}
            onDeleteScheduledTask={handleDeleteScheduledTask}
            onOpenVaultNote={(noteId) => {
              setIsJobsModalOpen(false);
              setIsStudioOpen(false);
              setIsBrowserOpen(false);
              if (noteId) setSelectedVaultNoteId(noteId);
              setIsObsidianOpen(true);
            }}
            onClose={() => {
              setJobsModalDraft(null);
              setIsJobsModalOpen(false);
            }}
          />
        </Suspense>
      )}

      {/* Firebase Account, Email Verification & Direct Link Password Reset Modal */}
      {isAuthModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={isAuthModalOpen}
            initialMode={authModalMode}
            user={currentUser}
            resetOobCode={resetOobCode}
            onClose={() => setIsAuthModalOpen(false)}
            onClearResetParams={() => {
              setResetOobCode(null);
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('mode');
                url.searchParams.delete('oobCode');
                url.searchParams.delete('apiKey');
                url.searchParams.delete('lang');
                url.searchParams.delete('continueUrl');
                window.history.replaceState({}, '', url.pathname + url.search);
              } catch {}
            }}
            onAuthSuccess={(u) => setCurrentUser(u)}
          />
        </Suspense>
      )}

      {/* Material You Dark Browser Settings, Privacy, Security Check, Site Rules & Extensions */}
      {isSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            isOpen={isSettingsOpen}
            initialSection={settingsSection}
            proState={proState}
            observation={browserObservation}
            downloads={downloads}
            currentUser={currentUser}
            apiFetch={apiFetch}
            onProStateUpdated={(next) => {
              setProState(next);
              syncPrefsToCloudIfSignedIn(next);
            }}
            onObservationUpdated={(obs) => setBrowserObservation(obs)}
            onOpenAuth={() => {
              setIsSettingsOpen(false);
              setAuthModalMode(currentUser ? 'account' : 'signin');
              setIsAuthModalOpen(true);
            }}
            onRefreshState={refreshProState}
            onClose={() => setIsSettingsOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
