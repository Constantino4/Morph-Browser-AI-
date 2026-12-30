import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  OperationType,
  handleFirestoreError,
  isFirestoreOfflineError,
  ensureFirestoreOnline,
  FIREBASE_PROJECT_ID,
  setWorkspaceAccessToken,
  clearWorkspaceAccessToken,
} from '../firebase';
import { GoogleAuthProvider } from 'firebase/auth';
import type {
  ChatMessage,
  CodeProject,
  EncryptedCredentialRecord,
  EncryptedSessionVaultRecord,
  NavigationTimelineStep,
  ScheduledTaskItem,
  StudioFileMap,
  StudioRuntime,
  VaultNoteItem,
  VaultTaskItem,
  VoiceProfileId,
  WorkspaceConnectorPrefs,
} from '../types/agent';
import {
  normalizeStudioFileMap,
  normalizeStudioFilePath,
  serializeFileDocId,
} from '../utils/studioFiles';

export interface PersistedTabSnapshot {
  id: string;
  url: string;
  title: string;
  scrollY: number;
}

export interface CompactTimelineStep {
  id: string;
  order: number;
  title: string;
  detail: string;
  status: 'in_progress' | 'completed' | 'warning';
  timestamp: number;
  url?: string;
}

export interface PersistedWorkspaceSnapshot {
  activeTabId: string;
  activeUrl: string;
  scrollY: number;
  isBrowserOpen: boolean;
  isVoiceActive: boolean;
  currentObjective: string;
  tabs: PersistedTabSnapshot[];
  historyTopics: string[];
  timelineSteps: CompactTimelineStep[];
  updatedAtMs: number;
}

export interface LocalSnapshotEnvelope {
  workspace: PersistedWorkspaceSnapshot;
  messages: ChatMessage[];
}

const LOCAL_GUEST_KEY = 'morph_persistent_workspace_v2_guest';
const LOCAL_LAST_KEY = 'morph_persistent_workspace_v2_last';

function getUserLocalKey(uid: string): string {
  return `morph_persistent_workspace_v2_user_${uid}`;
}

export function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function truncateUtf8(raw: string, maxBytes: number): string {
  const str = String(raw || '');
  if (!utf8Encoder) return str.slice(0, maxBytes);
  if (utf8Encoder.encode(str).length <= maxBytes) return str;
  let lo = 0;
  let hi = Math.min(str.length, maxBytes);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (utf8Encoder.encode(str.slice(0, mid)).length <= maxBytes) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  let sliced = str.slice(0, lo);
  if (sliced.length > 0) {
    const lastCode = sliced.charCodeAt(sliced.length - 1);
    if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
      sliced = sliced.slice(0, -1);
    }
  }
  return sliced;
}

export function clampWorkspaceSnapshot(
  input: PersistedWorkspaceSnapshot
): PersistedWorkspaceSnapshot {
  const safeTabs: PersistedTabSnapshot[] = (input.tabs || []).slice(0, 15).map((t) => ({
    id: sanitizeDocId(t.id || 'tab_1').slice(0, 64),
    url: String(t.url || 'about:blank').slice(0, 2048),
    title: String(t.title || 'Nova Aba').slice(0, 160),
    scrollY: Math.max(0, Math.min(500000, Math.round(Number(t.scrollY) || 0))),
  }));

  const safeTopics: string[] = (input.historyTopics || [])
    .slice(0, 25)
    .map((topic) => String(topic || '').trim().slice(0, 200))
    .filter(Boolean);

  const safeSteps: CompactTimelineStep[] = (input.timelineSteps || []).slice(-30).map((s, idx) => ({
    id: sanitizeDocId(s.id || `step_${idx}`).slice(0, 64),
    order: Number(s.order) || idx + 1,
    title: String(s.title || '').slice(0, 140),
    detail: String(s.detail || '').slice(0, 320),
    status: s.status === 'warning' || s.status === 'in_progress' ? s.status : 'completed',
    timestamp: Number(s.timestamp) || Date.now(),
    ...(s.url ? { url: String(s.url).slice(0, 1024) } : {}),
  }));

  return {
    activeTabId: sanitizeDocId(input.activeTabId || safeTabs[0]?.id || 'tab_1').slice(0, 64),
    activeUrl: String(input.activeUrl || 'about:blank').slice(0, 2048),
    scrollY: Math.max(0, Math.min(500000, Math.round(Number(input.scrollY) || 0))),
    isBrowserOpen: Boolean(input.isBrowserOpen),
    isVoiceActive: Boolean(input.isVoiceActive),
    currentObjective: String(input.currentObjective || '').slice(0, 500),
    tabs: safeTabs,
    historyTopics: safeTopics,
    timelineSteps: safeSteps,
    updatedAtMs: Number(input.updatedAtMs) || Date.now(),
  };
}

export function compactTimelineSteps(steps: NavigationTimelineStep[]): CompactTimelineStep[] {
  return steps.slice(-30).map((s, idx) => ({
    id: sanitizeDocId(s.id || `step_${idx}`),
    order: s.order || idx + 1,
    title: String(s.title || '').slice(0, 140),
    detail: String(s.detail || '').slice(0, 320),
    status: s.status,
    timestamp: s.timestamp || Date.now(),
    ...(s.url ? { url: String(s.url).slice(0, 1024) } : {}),
  }));
}

export function saveLocalSnapshot(uid: string | null, envelope: LocalSnapshotEnvelope): void {
  try {
    const cleanWorkspace = clampWorkspaceSnapshot(envelope.workspace);
    const boundedMessages = (envelope.messages || []).slice(-100).map((m) => ({
      ...m,
      content: String(m.content || '').slice(0, 32000),
    }));
    const serialized = JSON.stringify({
      workspace: cleanWorkspace,
      messages: boundedMessages,
    });
    localStorage.setItem(LOCAL_LAST_KEY, serialized);
    if (uid) {
      localStorage.setItem(getUserLocalKey(uid), serialized);
    } else {
      localStorage.setItem(LOCAL_GUEST_KEY, serialized);
    }
  } catch (err) {
    console.warn('[Persistence] Local snapshot save warning:', err);
  }
}

export function loadLocalSnapshot(uid: string | null): LocalSnapshotEnvelope | null {
  try {
    const keys = uid
      ? [getUserLocalKey(uid), LOCAL_LAST_KEY]
      : [LOCAL_GUEST_KEY, LOCAL_LAST_KEY];
    let best: LocalSnapshotEnvelope | null = null;
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.workspace) continue;
      const candidate: LocalSnapshotEnvelope = {
        workspace: clampWorkspaceSnapshot(parsed.workspace),
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
      if (!best || candidate.workspace.updatedAtMs > best.workspace.updatedAtMs) {
        best = candidate;
      }
    }
    return best;
  } catch {
    return null;
  }
}

export function mapFirebaseAuthError(error: any): { code: string; message: string; needsProviderEnable?: boolean } {
  const code = String(error?.code || '');
  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        code,
        needsProviderEnable: true,
        message: `O login por email e palavra-passe ainda não está ativo na Consola Firebase do projeto (${FIREBASE_PROJECT_ID}). Ativa "Email/Password" em Authentication → Sign-in method.`,
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'Este endereço de email já possui uma conta registada. Inicia sessão ou usa "Esqueci a palavra-passe".',
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'O endereço de email introduzido não é válido.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'A palavra-passe deve ter pelo menos 6 caracteres.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message: 'Email ou palavra-passe incorretos. Se não te lembras, clica em "Esqueci a palavra-passe".',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Demasiadas tentativas seguidas. Aguarda alguns instantes antes de tentar novamente.',
      };
    case 'auth/expired-action-code':
      return {
        code,
        message: 'Este link de redefinição expirou. Pede um novo link para o teu email.',
      };
    case 'auth/invalid-action-code':
      return {
        code,
        message: 'Este link de redefinição já foi utilizado ou é inválido. Pede um novo link.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'A janela de autenticação Google foi fechada antes de concluir.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'O pedido anterior de autenticação Google foi cancelado. Tenta novamente.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'O navegador bloqueou a janela da Google. Permite pop-ups para este site e tenta novamente.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        needsProviderEnable: true,
        message: `Este domínio precisa de estar autorizado em Firebase Console → Authentication → Settings → Authorized domains.`,
      };
    default:
      return {
        code,
        message: error?.message || 'Não foi possível concluir a autenticação. Tenta novamente.',
      };
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName && displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) }).catch(() => {});
  }
  await sendEmailVerification(cred.user, {
    url: window.location.origin,
    handleCodeInApp: false,
  }).catch(() => sendEmailVerification(cred.user));
  return cred.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function loginWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  const googleCred = GoogleAuthProvider.credentialFromResult(cred);
  if (googleCred?.accessToken) {
    setWorkspaceAccessToken(googleCred.accessToken);
  }
  return cred.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) throw new Error('Nenhum utilizador autenticado.');
  await sendEmailVerification(auth.currentUser, {
    url: window.location.origin,
    handleCodeInApp: false,
  }).catch(() => sendEmailVerification(auth.currentUser!));
}

export async function refreshCurrentUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function requestPasswordResetLink(email: string): Promise<{ sentWithInAppContinue: boolean }> {
  const cleanEmail = email.trim();
  try {
    await sendPasswordResetEmail(auth, cleanEmail, {
      url: window.location.origin,
      handleCodeInApp: true,
    });
    return { sentWithInAppContinue: true };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      // Fallback to Firebase's official reset-password direct web page link (never an OTP code)
      await sendPasswordResetEmail(auth, cleanEmail);
      return { sentWithInAppContinue: false };
    }
    throw err;
  }
}

export async function verifyResetLinkCode(oobCode: string): Promise<string> {
  return verifyPasswordResetCode(auth, oobCode);
}

export async function completePasswordReset(oobCode: string, newPassword: string): Promise<void> {
  await confirmPasswordReset(auth, oobCode, newPassword);
}

export async function logoutUser(): Promise<void> {
  clearWorkspaceAccessToken();
  await signOut(auth);
}

// Track which docs exist in Firestore during this runtime to dispatch exact create vs update shapes
const profileExistsCache = new Set<string>();
const workspaceExistsCache = new Set<string>();
const savedMessageIdsCache = new Set<string>();
const savedCodeProjectIdsCache = new Set<string>();
const workspaceEnsureLocks = new Map<string, Promise<void>>();
const codeProjectWriteQueues = new Map<string, Promise<void>>();

export async function syncVerifiedUserAndWorkspaceOnBoot(
  user: User,
  localFallback: LocalSnapshotEnvelope | null
): Promise<{ workspace: PersistedWorkspaceSnapshot | null; messages: ChatMessage[] }> {
  if (!user.emailVerified) {
    return {
      workspace: localFallback?.workspace || null,
      messages: localFallback?.messages || [],
    };
  }

  const uid = sanitizeDocId(user.uid);
  const userPath = `users/${uid}`;
  const workspacePath = `users/${uid}/workspace/state`;
  const messagesPath = `users/${uid}/messages`;

  const userRef = doc(db, 'users', uid);
  const workspaceRef = doc(db, 'users', uid, 'workspace', 'state');

  let userExists = false;
  try {
    const snap = await getDoc(userRef);
    userExists = snap.exists();
    if (userExists) profileExistsCache.add(uid);
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return {
        workspace: localFallback?.workspace || null,
        messages: localFallback?.messages || [],
      };
    }
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  let cloudWorkspace: PersistedWorkspaceSnapshot | null = null;
  let workspaceExists = false;
  try {
    const wsSnap = await getDoc(workspaceRef);
    const data = wsSnap.data();
    workspaceExists = wsSnap.exists() && Boolean(data);
    if (workspaceExists && data) {
      workspaceExistsCache.add(uid);
      cloudWorkspace = clampWorkspaceSnapshot({
        activeTabId: String(data.activeTabId || 'tab_1'),
        activeUrl: String(data.activeUrl || 'about:blank'),
        scrollY: Number(data.scrollY) || 0,
        isBrowserOpen: Boolean(data.isBrowserOpen),
        isVoiceActive: Boolean(data.isVoiceActive),
        currentObjective: String(data.currentObjective || ''),
        tabs: Array.isArray(data.tabs) ? data.tabs : [],
        historyTopics: Array.isArray(data.historyTopics) ? data.historyTopics : [],
        timelineSteps: Array.isArray(data.timelineSteps) ? data.timelineSteps : [],
        updatedAtMs: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return {
        workspace: localFallback?.workspace || null,
        messages: localFallback?.messages || [],
      };
    }
    handleFirestoreError(err, OperationType.GET, workspacePath);
  }

  // Ensure parent user + workspace exist cleanly using atomic batch (respecting existsAfter Master Gate)
  if (!userExists || !workspaceExists) {
    const initialWs = clampWorkspaceSnapshot(
      localFallback?.workspace || {
        activeTabId: 'tab_1',
        activeUrl: 'about:blank',
        scrollY: 0,
        isBrowserOpen: false,
        isVoiceActive: false,
        currentObjective: '',
        tabs: [{ id: 'tab_1', url: 'about:blank', title: 'Nova Aba', scrollY: 0 }],
        historyTopics: [],
        timelineSteps: [],
        updatedAtMs: Date.now(),
      }
    );

    try {
      const batch = writeBatch(db);
      if (!userExists) {
        batch.set(userRef, {
          uid,
          email: String(user.email || `${uid}@morph.local`).slice(0, 320),
          ...(user.displayName ? { displayName: String(user.displayName).slice(0, 120) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (!workspaceExists) {
        batch.set(workspaceRef, {
          userId: uid,
          activeTabId: initialWs.activeTabId,
          activeUrl: initialWs.activeUrl,
          scrollY: initialWs.scrollY,
          isBrowserOpen: initialWs.isBrowserOpen,
          isVoiceActive: initialWs.isVoiceActive,
          currentObjective: initialWs.currentObjective,
          tabs: initialWs.tabs,
          historyTopics: initialWs.historyTopics,
          timelineSteps: initialWs.timelineSteps,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      profileExistsCache.add(uid);
      workspaceExistsCache.add(uid);
      if (!cloudWorkspace) cloudWorkspace = initialWs;
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        void ensureFirestoreOnline();
        return {
          workspace: localFallback?.workspace || initialWs,
          messages: localFallback?.messages || [],
        };
      }
      handleFirestoreError(err, OperationType.CREATE, !userExists ? userPath : workspacePath);
    }
  }

  // Fetch saved messages using query enforced by Pillar 8 (`where('userId', '==', uid)`)
  const cloudMessages: ChatMessage[] = [];
  try {
    const msgQuery = query(
      collection(db, 'users', uid, 'messages'),
      where('userId', '==', uid),
      orderBy('timestamp', 'asc'),
      limit(100)
    );
    const snap = await getDocs(msgQuery);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const safeId = sanitizeDocId(String(d.id || docSnap.id));
      savedMessageIdsCache.add(`${uid}:${safeId}`);
      cloudMessages.push({
        id: safeId,
        runId: typeof d.runId === 'string' ? d.runId : undefined,
        role: d.role === 'user' ? 'user' : 'assistant',
        content: String(d.content || ''),
        timestamp: Number(d.timestamp) || Date.now(),
        ...(d.platformUrl
          ? {
              platformAction: {
                name: String(d.platformName || 'Plataforma Oficial'),
                url: String(d.platformUrl),
                verified: true,
              },
            }
          : {}),
      });
    });
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return {
        workspace: cloudWorkspace || localFallback?.workspace || null,
        messages: localFallback?.messages || [],
      };
    }
    handleFirestoreError(err, OperationType.LIST, messagesPath);
  }

  // Prefer whichever workspace is newer if local has un-synced active work while offline
  let chosenWorkspace = cloudWorkspace;
  if (localFallback?.workspace) {
    const localHasRealUrl =
      localFallback.workspace.activeUrl && localFallback.workspace.activeUrl !== 'about:blank';
    const cloudIsBlank = !cloudWorkspace || cloudWorkspace.activeUrl === 'about:blank';
    if (cloudIsBlank && localHasRealUrl) {
      chosenWorkspace = localFallback.workspace;
      await saveCloudWorkspace(user, chosenWorkspace);
    }
  }

  const chosenMessages =
    cloudMessages.length > 0 ? cloudMessages : localFallback?.messages || [];

  if (cloudMessages.length === 0 && localFallback?.messages?.length) {
    for (const msg of localFallback.messages.slice(-30)) {
      if (msg.content.trim()) {
        await upsertCloudMessage(user, msg);
      }
    }
  }

  return {
    workspace: chosenWorkspace,
    messages: chosenMessages,
  };
}

async function ensureCloudUserProfileExists(user: User): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  if (profileExistsCache.has(uid)) return;

  while (!profileExistsCache.has(uid)) {
    const existingLock = workspaceEnsureLocks.get(uid);
    if (existingLock) {
      await existingLock;
      continue;
    }

    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);
    const lockPromise = (async () => {
      try {
        const uSnap = await getDoc(userRef);
        if (!uSnap.exists()) {
          await setDoc(userRef, {
            uid,
            email: truncateUtf8(String(user.email || `${uid}@morph.local`), 320),
            ...(user.displayName ? { displayName: truncateUtf8(String(user.displayName), 120) } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        profileExistsCache.add(uid);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          void ensureFirestoreOnline();
          return;
        }
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }
    })();

    workspaceEnsureLocks.set(uid, lockPromise);
    try {
      await lockPromise;
    } finally {
      if (workspaceEnsureLocks.get(uid) === lockPromise) {
        workspaceEnsureLocks.delete(uid);
      }
    }
    return;
  }
}

export async function saveCloudWorkspace(
  user: User | null,
  rawWorkspace: PersistedWorkspaceSnapshot
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const ws = clampWorkspaceSnapshot(rawWorkspace);
  const workspacePath = `users/${uid}/workspace/state`;
  const workspaceRef = doc(db, 'users', uid, 'workspace', 'state');

  while (!profileExistsCache.has(uid) || !workspaceExistsCache.has(uid)) {
    const existingLock = workspaceEnsureLocks.get(uid);
    if (existingLock) {
      await existingLock;
      continue;
    }

    const lockPromise = (async () => {
      const userRef = doc(db, 'users', uid);
      try {
        const [uSnap, wSnap] = await Promise.all([getDoc(userRef), getDoc(workspaceRef)]);
        if (uSnap.exists()) profileExistsCache.add(uid);
        if (wSnap.exists()) workspaceExistsCache.add(uid);

        if (!uSnap.exists() || !wSnap.exists()) {
          const batch = writeBatch(db);
          if (!uSnap.exists()) {
            batch.set(userRef, {
              uid,
              email: truncateUtf8(String(user.email || `${uid}@morph.local`), 320),
              ...(user.displayName ? { displayName: truncateUtf8(String(user.displayName), 120) } : {}),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          if (!wSnap.exists()) {
            batch.set(workspaceRef, {
              userId: uid,
              activeTabId: ws.activeTabId,
              activeUrl: ws.activeUrl,
              scrollY: ws.scrollY,
              isBrowserOpen: ws.isBrowserOpen,
              isVoiceActive: ws.isVoiceActive,
              currentObjective: ws.currentObjective,
              tabs: ws.tabs,
              historyTopics: ws.historyTopics,
              timelineSteps: ws.timelineSteps,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          profileExistsCache.add(uid);
          workspaceExistsCache.add(uid);
        }
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          void ensureFirestoreOnline();
          return;
        }
        handleFirestoreError(err, OperationType.WRITE, workspacePath);
      }
    })();

    workspaceEnsureLocks.set(uid, lockPromise);
    try {
      await lockPromise;
    } finally {
      if (workspaceEnsureLocks.get(uid) === lockPromise) {
        workspaceEnsureLocks.delete(uid);
      }
    }
    return;
  }

  try {
    await updateDoc(workspaceRef, {
      activeTabId: ws.activeTabId,
      activeUrl: ws.activeUrl,
      scrollY: ws.scrollY,
      isBrowserOpen: ws.isBrowserOpen,
      isVoiceActive: ws.isVoiceActive,
      currentObjective: ws.currentObjective,
      tabs: ws.tabs,
      historyTopics: ws.historyTopics,
      timelineSteps: ws.timelineSteps,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, workspacePath);
  }
}

export async function upsertCloudMessage(user: User | null, msg: ChatMessage): Promise<void> {
  if (!user || !user.emailVerified) return;
  if (!msg.content || !msg.content.trim()) return;

  const uid = sanitizeDocId(user.uid);
  const safeMsgId = sanitizeDocId(msg.id);
  const msgPath = `users/${uid}/messages/${safeMsgId}`;
  const msgRef = doc(db, 'users', uid, 'messages', safeMsgId);
  const cacheKey = `${uid}:${safeMsgId}`;

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  let exists = savedMessageIdsCache.has(cacheKey);
  if (!exists) {
    try {
      const snap = await getDoc(msgRef);
      exists = snap.exists();
      if (exists) savedMessageIdsCache.add(cacheKey);
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        void ensureFirestoreOnline();
        return;
      }
      handleFirestoreError(err, OperationType.GET, msgPath);
    }
  }

  const safeContent = String(msg.content).slice(0, 32000);
  const safePlatformUrl = msg.platformAction?.url
    ? String(msg.platformAction.url).slice(0, 2048)
    : undefined;
  const safePlatformName = msg.platformAction?.name
    ? String(msg.platformAction.name).slice(0, 160)
    : undefined;

  if (!exists) {
    try {
      await setDoc(msgRef, {
        userId: uid,
        id: safeMsgId,
        ...(msg.runId ? { runId: String(msg.runId).slice(0, 128) } : {}),
        role: msg.role,
        content: safeContent,
        timestamp: Number(msg.timestamp) || Date.now(),
        ...(safePlatformUrl ? { platformUrl: safePlatformUrl } : {}),
        ...(safePlatformName ? { platformName: safePlatformName } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      savedMessageIdsCache.add(cacheKey);
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        void ensureFirestoreOnline();
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, msgPath);
    }
  } else {
    try {
      await updateDoc(msgRef, {
        content: safeContent,
        ...(safePlatformUrl ? { platformUrl: safePlatformUrl } : {}),
        ...(safePlatformName ? { platformName: safePlatformName } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        void ensureFirestoreOnline();
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, msgPath);
    }
  }
}

export async function clearCloudChatHistory(user: User | null): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const messagesPath = `users/${uid}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'messages'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
      savedMessageIdsCache.delete(`${uid}:${sanitizeDocId(docSnap.id)}`);
    });
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, messagesPath);
  }
}

export interface CloudBackgroundJobRecord {
  id: string;
  objective: string;
  status: 'running' | 'completed' | 'failed';
  summary: string;
  alertRead: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

const savedBackgroundJobIdsCache = new Set<string>();
const inFlightBackgroundJobWrites = new Map<string, Promise<void>>();

export async function upsertCloudBackgroundJob(
  user: User | null,
  job: CloudBackgroundJobRecord
): Promise<void> {
  if (!user || !user.emailVerified) return;
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
  const uid = sanitizeDocId(user.uid);
  const safeJobId = sanitizeDocId(job.id);
  const jobPath = `users/${uid}/backgroundJobs/${safeJobId}`;
  const jobRef = doc(db, 'users', uid, 'backgroundJobs', safeJobId);
  const cacheKey = `${uid}:${safeJobId}`;

  const previous = inFlightBackgroundJobWrites.get(cacheKey);
  const runWrite = async () => {
    if (previous) {
      await previous.catch(() => {});
    }

    if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;

    if (!profileExistsCache.has(uid)) {
      await ensureCloudUserProfileExists(user);
    }
    if (!profileExistsCache.has(uid)) {
      // Profile creation skipped (e.g. offline); avoid failing parentUserExists() on create
      return;
    }

    let exists = savedBackgroundJobIdsCache.has(cacheKey);
    if (!exists) {
      try {
        const snap = await getDoc(jobRef);
        exists = snap.exists();
        if (exists) savedBackgroundJobIdsCache.add(cacheKey);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          void ensureFirestoreOnline();
          return;
        }
        handleFirestoreError(err, OperationType.GET, jobPath);
      }
    }

    const safeObjective = truncateUtf8(String(job.objective || 'Tarefa em segundo plano'), 500);
    const safeStatus: 'running' | 'completed' | 'failed' =
      job.status === 'completed' || job.status === 'failed' ? job.status : 'running';
    const safeSummary = truncateUtf8(String(job.summary || ''), 16000);
    const safeAlertRead = Boolean(job.alertRead);

    if (!exists) {
      try {
        await setDoc(jobRef, {
          userId: uid,
          id: safeJobId,
          objective: safeObjective,
          status: safeStatus,
          summary: safeSummary,
          alertRead: safeAlertRead,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedBackgroundJobIdsCache.add(cacheKey);
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          void ensureFirestoreOnline();
          return;
        }
        const code = String((err as { code?: unknown })?.code || '').toLowerCase();
        // If parent user doc was stale in local cache or deleted remotely, self-heal atomically once
        if (code === 'permission-denied') {
          try {
            const userRef = doc(db, 'users', uid);
            const [uSnap, jSnap] = await Promise.all([
              getDocFromServer(userRef),
              getDocFromServer(jobRef),
            ]);
            if (jSnap.exists()) {
              savedBackgroundJobIdsCache.add(cacheKey);
              await updateDoc(jobRef, {
                status: safeStatus,
                summary: safeSummary,
                alertRead: safeAlertRead,
                updatedAt: serverTimestamp(),
              });
              return;
            }
            if (!uSnap.exists()) {
              const healBatch = writeBatch(db);
              healBatch.set(userRef, {
                uid,
                email: truncateUtf8(String(user.email || `${uid}@morph.local`), 320),
                ...(user.displayName ? { displayName: truncateUtf8(String(user.displayName), 120) } : {}),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              healBatch.set(jobRef, {
                userId: uid,
                id: safeJobId,
                objective: safeObjective,
                status: safeStatus,
                summary: safeSummary,
                alertRead: safeAlertRead,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              await healBatch.commit();
              profileExistsCache.add(uid);
              savedBackgroundJobIdsCache.add(cacheKey);
              return;
            }
          } catch {}
        }
        handleFirestoreError(err, OperationType.CREATE, jobPath);
      }
    } else {
      try {
        await updateDoc(jobRef, {
          status: safeStatus,
          summary: safeSummary,
          alertRead: safeAlertRead,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (isFirestoreOfflineError(err)) {
          void ensureFirestoreOnline();
          return;
        }
        handleFirestoreError(err, OperationType.UPDATE, jobPath);
      }
    }
  };

  const promise = runWrite();
  inFlightBackgroundJobWrites.set(cacheKey, promise);
  try {
    await promise;
  } finally {
    if (inFlightBackgroundJobWrites.get(cacheKey) === promise) {
      inFlightBackgroundJobWrites.delete(cacheKey);
    }
  }
}

export async function listCloudBackgroundJobs(
  user: User | null
): Promise<CloudBackgroundJobRecord[]> {
  if (!user || !user.emailVerified) return [];
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) return [];
  const uid = sanitizeDocId(user.uid);
  const jobsPath = `users/${uid}/backgroundJobs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'backgroundJobs'),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items: CloudBackgroundJobRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const safeId = sanitizeDocId(String(d.id || docSnap.id));
      savedBackgroundJobIdsCache.add(`${uid}:${safeId}`);
      items.push({
        id: safeId,
        objective: String(d.objective || ''),
        status:
          d.status === 'completed' || d.status === 'failed' ? d.status : 'running',
        summary: String(d.summary || ''),
        alertRead: Boolean(d.alertRead),
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : undefined,
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : undefined,
      });
    });
    return items
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0))
      .slice(0, 25);
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, jobsPath);
  }
}

export async function markCloudBackgroundJobRead(
  user: User | null,
  jobId: string
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const safeJobId = sanitizeDocId(jobId);
  const jobPath = `users/${uid}/backgroundJobs/${safeJobId}`;
  const jobRef = doc(db, 'users', uid, 'backgroundJobs', safeJobId);
  try {
    await updateDoc(jobRef, {
      alertRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, jobPath);
  }
}

export async function upsertCloudBrowserPrefs(
  user: User | null,
  prefs: {
    theme: 'dark' | 'light';
    wallpaper?: string;
    tabLayout: 'list' | 'grid';
    searchEngine: 'google' | 'duckduckgo' | 'bing' | 'brave';
    adBlockEnabled: boolean;
    trackerBlockEnabled: boolean;
    antiFingerprintEnabled: boolean;
    lowMemoryMode: boolean;
    enabledExtensions?: string[];
    homeShortcuts?: Array<{ id: string; label: string; url: string }>;
    voiceProfile?: VoiceProfileId;
    autoSaveCredentials?: boolean;
  }
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const prefId = 'main';
  const prefPath = `users/${uid}/browserPrefs/${prefId}`;
  const prefRef = doc(db, 'users', uid, 'browserPrefs', prefId);

  const validVoice: VoiceProfileId =
    prefs.voiceProfile && ['Aoede', 'Puck', 'Kore', 'Zephyr', 'Fenrir'].includes(prefs.voiceProfile)
      ? prefs.voiceProfile
      : 'Aoede';

  const payload = {
    theme: prefs.theme === 'light' ? 'light' : 'dark',
    wallpaper: String(prefs.wallpaper || 'graphite-minimal').slice(0, 145000),
    tabLayout: prefs.tabLayout === 'grid' ? 'grid' : 'list',
    searchEngine: (['google', 'duckduckgo', 'bing', 'brave'].includes(prefs.searchEngine)
      ? prefs.searchEngine
      : 'google') as 'google' | 'duckduckgo' | 'bing' | 'brave',
    adBlockEnabled: Boolean(prefs.adBlockEnabled),
    trackerBlockEnabled: Boolean(prefs.trackerBlockEnabled),
    antiFingerprintEnabled: Boolean(prefs.antiFingerprintEnabled),
    lowMemoryMode: Boolean(prefs.lowMemoryMode),
    enabledExtensions: (prefs.enabledExtensions || [])
      .slice(0, 20)
      .map((s) => String(s).slice(0, 80)),
    homeShortcuts: (prefs.homeShortcuts || []).slice(0, 20).map((s, idx) => ({
      id: sanitizeDocId(s.id || `hs_${idx}`).slice(0, 40),
      label: String(s.label || 'Atalho').slice(0, 60),
      url: String(s.url || 'https://www.google.com').slice(0, 1024),
    })),
    voiceProfile: validVoice,
    autoSaveCredentials: prefs.autoSaveCredentials !== false,
  };

  try {
    const snap = await getDoc(prefRef);
    if (!snap.exists()) {
      await setDoc(prefRef, {
        userId: uid,
        id: prefId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(prefRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, prefPath);
  }
}

export async function fetchCloudBrowserPrefs(user: User | null): Promise<{
  theme: 'dark' | 'light';
  wallpaper: string;
  tabLayout: 'list' | 'grid';
  searchEngine: 'google' | 'duckduckgo' | 'bing' | 'brave';
  adBlockEnabled: boolean;
  trackerBlockEnabled: boolean;
  antiFingerprintEnabled: boolean;
  lowMemoryMode: boolean;
  enabledExtensions: string[];
  homeShortcuts: Array<{ id: string; label: string; url: string }>;
  voiceProfile: VoiceProfileId;
  autoSaveCredentials: boolean;
} | null> {
  if (!user || !user.emailVerified) return null;
  const uid = sanitizeDocId(user.uid);
  const prefPath = `users/${uid}/browserPrefs/main`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'browserPrefs', 'main'));
    if (!snap.exists()) return null;
    const d = snap.data();
    const voiceProfile: VoiceProfileId = ['Aoede', 'Puck', 'Kore', 'Zephyr', 'Fenrir'].includes(
      d.voiceProfile
    )
      ? d.voiceProfile
      : 'Aoede';
    return {
      theme: d.theme === 'light' ? 'light' : 'dark',
      wallpaper: String(d.wallpaper || 'graphite-minimal'),
      tabLayout: d.tabLayout === 'grid' ? 'grid' : 'list',
      searchEngine: ['google', 'duckduckgo', 'bing', 'brave'].includes(d.searchEngine)
        ? d.searchEngine
        : 'google',
      adBlockEnabled: Boolean(d.adBlockEnabled),
      trackerBlockEnabled: Boolean(d.trackerBlockEnabled),
      antiFingerprintEnabled: Boolean(d.antiFingerprintEnabled),
      lowMemoryMode: Boolean(d.lowMemoryMode),
      enabledExtensions: Array.isArray(d.enabledExtensions) ? d.enabledExtensions : [],
      homeShortcuts: Array.isArray(d.homeShortcuts) ? d.homeShortcuts : [],
      voiceProfile,
      autoSaveCredentials: d.autoSaveCredentials !== false,
    };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return null;
    }
    handleFirestoreError(err, OperationType.GET, prefPath);
    return null;
  }
}

export async function upsertCloudBookmark(
  user: User | null,
  bookmark: { id: string; title: string; url: string; folder?: string }
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(bookmark.id);
  const bmPath = `users/${uid}/bookmarks/${safeId}`;
  const bmRef = doc(db, 'users', uid, 'bookmarks', safeId);

  const safeTitle = String(bookmark.title || bookmark.url || 'Favorito').trim().slice(0, 200) || 'Favorito';
  const safeUrl = String(bookmark.url || 'https://www.google.com').trim().slice(0, 2048);
  const safeFolder = String(bookmark.folder || 'Geral').trim().slice(0, 80) || 'Geral';

  try {
    const snap = await getDoc(bmRef);
    if (!snap.exists()) {
      await setDoc(bmRef, {
        userId: uid,
        id: safeId,
        title: safeTitle,
        url: safeUrl,
        folder: safeFolder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(bmRef, {
        title: safeTitle,
        url: safeUrl,
        folder: safeFolder,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, bmPath);
  }
}

export async function deleteCloudBookmark(user: User | null, bookmarkId: string): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(bookmarkId);
  const bmPath = `users/${uid}/bookmarks/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'bookmarks', safeId));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, bmPath);
  }
}

export async function fetchCloudBookmarks(
  user: User | null
): Promise<Array<{ id: string; title: string; url: string; folder: string; createdAt: number }>> {
  if (!user || !user.emailVerified) return [];
  const uid = sanitizeDocId(user.uid);
  const bmPath = `users/${uid}/bookmarks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'bookmarks'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: Array<{ id: string; title: string; url: string; folder: string; createdAt: number }> = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      items.push({
        id: sanitizeDocId(String(d.id || docSnap.id)),
        title: String(d.title || ''),
        url: String(d.url || ''),
        folder: String(d.folder || 'Geral'),
        createdAt: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
      });
    });
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, bmPath);
    return [];
  }
}

export async function recordCloudHistoryEntry(
  user: User | null,
  entry: { id: string; title: string; url: string; visitedAt: number; incognito?: boolean }
): Promise<void> {
  if (!user || !user.emailVerified) return;
  if (entry.incognito) return;
  if (!entry.url || entry.url === 'about:blank' || entry.url.startsWith('about:')) return;

  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(entry.id);
  const histPath = `users/${uid}/browsingHistory/${safeId}`;
  const histRef = doc(db, 'users', uid, 'browsingHistory', safeId);

  const safeTitle = String(entry.title || entry.url).trim().slice(0, 200) || 'Página Web';
  const safeUrl = String(entry.url).trim().slice(0, 2048);
  const safeVisitedAt = Math.max(0, Number(entry.visitedAt) || Date.now());

  try {
    const snap = await getDoc(histRef);
    if (!snap.exists()) {
      await setDoc(histRef, {
        userId: uid,
        id: safeId,
        title: safeTitle,
        url: safeUrl,
        visitedAt: safeVisitedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(histRef, {
        title: safeTitle,
        url: safeUrl,
        visitedAt: safeVisitedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, histPath);
  }
}

export async function clearCloudHistory(user: User | null): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const histPath = `users/${uid}/browsingHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'browsingHistory'),
      where('userId', '==', uid),
      limit(150)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, histPath);
  }
}

export async function upsertCloudPluginsConfig(
  user: User | null,
  config: {
    googleEmail?: string;
    autoSignInWithGoogle?: boolean;
    confirmNewAccountSignup?: boolean;
    socialDirectSend?: boolean;
    bridgeConnected?: boolean;
    outboundWebhookUrl?: string;
    telegramEnabled?: boolean;
    customWebhookUrl?: string;
    customWebhookLabel?: string;
    rssFeeds?: Array<{ id: string; label: string; url: string }>;
    shortcuts?: Array<{ id: string; slash: string; title: string; promptTemplate: string }>;
    siteRules?: Array<{ id: string; hostPattern: string; policy: string }>;
    connectorEmail?: string;
    connectorDrive?: boolean;
    connectorDocs?: boolean;
    connectorCalendar?: boolean;
    connectorGmail?: boolean;
    connectorConnectedAt?: number;
  }
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const pluginId = 'default';
  const pluginPath = `users/${uid}/plugins/${pluginId}`;
  const pluginRef = doc(db, 'users', uid, 'plugins', pluginId);

  const payload: Record<string, any> = {
    googleEmail: String(config.googleEmail || '').slice(0, 320),
    autoSignInWithGoogle: Boolean(config.autoSignInWithGoogle),
    confirmNewAccountSignup: config.confirmNewAccountSignup !== false,
    socialDirectSend: Boolean(config.socialDirectSend),
    bridgeConnected: Boolean(config.bridgeConnected),
    outboundWebhookUrl: String(config.outboundWebhookUrl || '').slice(0, 2048),
    telegramEnabled: Boolean(config.telegramEnabled),
    customWebhookUrl: String(config.customWebhookUrl || '').slice(0, 2048),
    customWebhookLabel: String(config.customWebhookLabel || '').slice(0, 120),
    rssFeeds: (config.rssFeeds || []).slice(0, 15).map((f) => ({
      id: sanitizeDocId(f.id),
      label: String(f.label || '').slice(0, 100),
      url: String(f.url || '').slice(0, 2048),
    })),
    shortcuts: (config.shortcuts || []).slice(0, 25).map((s) => ({
      id: sanitizeDocId(s.id),
      slash: String(s.slash || '').slice(0, 40),
      title: String(s.title || '').slice(0, 120),
      promptTemplate: String(s.promptTemplate || '').slice(0, 1000),
    })),
    siteRules: (config.siteRules || []).slice(0, 40).map((r) => ({
      id: sanitizeDocId(r.id),
      hostPattern: String(r.hostPattern || '').slice(0, 200),
      policy: r.policy === 'block' || r.policy === 'allow' ? r.policy : 'ask',
    })),
    connectorEmail: String(config.connectorEmail || '').slice(0, 320),
    connectorDrive: config.connectorDrive !== false,
    connectorDocs: config.connectorDocs !== false,
    connectorCalendar: config.connectorCalendar !== false,
    connectorGmail: config.connectorGmail !== false,
    ...(typeof config.connectorConnectedAt === 'number'
      ? { connectorConnectedAt: Math.max(0, Math.round(config.connectorConnectedAt)) }
      : {}),
  };

  try {
    const snap = await getDoc(pluginRef);
    if (!snap.exists()) {
      await setDoc(pluginRef, {
        userId: uid,
        id: pluginId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(pluginRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, pluginPath);
  }
}

export async function fetchCloudPluginsConfig(user: User | null): Promise<{
  connectorEmail: string;
  connectorDrive: boolean;
  connectorDocs: boolean;
  connectorCalendar: boolean;
  connectorGmail: boolean;
  connectorConnectedAt?: number;
} | null> {
  if (!user || !user.emailVerified) return null;
  const uid = sanitizeDocId(user.uid);
  const pluginPath = `users/${uid}/plugins/default`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'plugins', 'default'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      connectorEmail: String(d.connectorEmail || d.googleEmail || ''),
      connectorDrive: d.connectorDrive !== false,
      connectorDocs: d.connectorDocs !== false,
      connectorCalendar: d.connectorCalendar !== false,
      connectorGmail: d.connectorGmail !== false,
      connectorConnectedAt:
        typeof d.connectorConnectedAt === 'number' ? d.connectorConnectedAt : undefined,
    };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return null;
    }
    handleFirestoreError(err, OperationType.GET, pluginPath);
    return null;
  }
}

export async function fetchCloudCredentialVault(
  user: User | null
): Promise<EncryptedCredentialRecord[]> {
  if (!user || !user.emailVerified) return [];
  const uid = sanitizeDocId(user.uid);
  const vaultPath = `users/${uid}/credentialVault`;
  try {
    const q = query(
      collection(db, 'users', uid, 'credentialVault'),
      where('userId', '==', uid),
      limit(120)
    );
    const snap = await getDocs(q);
    const items: EncryptedCredentialRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!d.ciphertext || !d.iv || !d.authTag || !d.domain || !d.rootDomain) return;
      items.push({
        id: sanitizeDocId(String(d.id || docSnap.id)),
        entryType:
          d.entryType === 'bank_account' || d.entryType === 'card' || d.entryType === 'identity'
            ? d.entryType
            : 'credential',
        domain: String(d.domain),
        rootDomain: String(d.rootDomain),
        label: String(d.label || d.rootDomain),
        accountHint: String(d.accountHint || ''),
        trusted: Boolean(d.trusted),
        ciphertext: String(d.ciphertext),
        iv: String(d.iv),
        authTag: String(d.authTag),
        lastUsedAt: typeof d.lastUsedAt === 'number' ? d.lastUsedAt : undefined,
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });
    return items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, vaultPath);
    return [];
  }
}

export async function upsertCloudCredentialVaultEntry(
  user: User | null,
  envelope: EncryptedCredentialRecord
): Promise<void> {
  if (!user || !user.emailVerified) return;
  if (!envelope?.id || !envelope.ciphertext || !envelope.iv || !envelope.authTag) return;

  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(envelope.id);
  const credPath = `users/${uid}/credentialVault/${safeId}`;
  const credRef = doc(db, 'users', uid, 'credentialVault', safeId);

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  const mutableFields = {
    entryType:
      envelope.entryType === 'bank_account' ||
      envelope.entryType === 'card' ||
      envelope.entryType === 'identity'
        ? envelope.entryType
        : 'credential',
    label: String(envelope.label || envelope.rootDomain).slice(0, 120),
    accountHint: String(envelope.accountHint || '').slice(0, 160),
    trusted: Boolean(envelope.trusted),
    ciphertext: String(envelope.ciphertext).slice(0, 16000),
    iv: String(envelope.iv).slice(0, 64),
    authTag: String(envelope.authTag).slice(0, 64),
    lastUsedAt: Number(envelope.lastUsedAt) || Date.now(),
  };

  try {
    const snap = await getDoc(credRef);
    if (!snap.exists()) {
      await setDoc(credRef, {
        userId: uid,
        id: safeId,
        domain: String(envelope.domain).slice(0, 255),
        rootDomain: String(envelope.rootDomain).slice(0, 255),
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(credRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, credPath);
  }
}

export async function deleteCloudCredentialVaultEntry(
  user: User | null,
  credId: string
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(credId);
  const credPath = `users/${uid}/credentialVault/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'credentialVault', safeId));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, credPath);
  }
}

export async function fetchCloudSessionVault(
  user: User | null
): Promise<EncryptedSessionVaultRecord | null> {
  if (!user || !user.emailVerified) return null;
  const uid = sanitizeDocId(user.uid);
  const vaultPath = `users/${uid}/sessionVault/main`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'sessionVault', 'main'));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (!d?.ciphertext || !d?.iv || !d?.authTag) return null;
    return {
      id: 'main',
      ciphertext: String(d.ciphertext),
      iv: String(d.iv),
      authTag: String(d.authTag),
      cookiesCount: Number(d.cookiesCount) || 0,
      originsCount: Number(d.originsCount) || 0,
      updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
    };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return null;
    }
    handleFirestoreError(err, OperationType.GET, vaultPath);
    return null;
  }
}

export async function saveCloudSessionVault(
  user: User | null,
  envelope: EncryptedSessionVaultRecord
): Promise<void> {
  if (!user || !user.emailVerified) return;
  if (!envelope?.ciphertext || !envelope.iv || !envelope.authTag) return;

  const uid = sanitizeDocId(user.uid);
  const vaultId = 'main';
  const vaultPath = `users/${uid}/sessionVault/${vaultId}`;
  const vaultRef = doc(db, 'users', uid, 'sessionVault', vaultId);

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  const mutableFields = {
    ciphertext: String(envelope.ciphertext).slice(0, 500000),
    iv: String(envelope.iv).slice(0, 64),
    authTag: String(envelope.authTag).slice(0, 64),
    cookiesCount: Math.max(0, Math.round(Number(envelope.cookiesCount) || 0)),
    originsCount: Math.max(0, Math.round(Number(envelope.originsCount) || 0)),
  };

  try {
    const snap = await getDoc(vaultRef);
    if (!snap.exists()) {
      await setDoc(vaultRef, {
        userId: uid,
        id: vaultId,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(vaultRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, vaultPath);
  }
}

const VALID_STUDIO_RUNTIMES: StudioRuntime[] = [
  'game3d',
  'game2d',
  'web',
  'python',
  'javascript',
  'typescript',
  'c',
  'cpp',
  'bash',
];

export async function fetchCloudCodeProjects(user: User | null): Promise<CodeProject[]> {
  if (!user || !user.emailVerified) return [];
  const uid = sanitizeDocId(user.uid);
  const colPath = `users/${uid}/codeProjects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'codeProjects'),
      where('userId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    const projects: CodeProject[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const safeId = sanitizeDocId(String(d.id || docSnap.id));
      savedCodeProjectIdsCache.add(`${uid}:${safeId}`);
      const rt = VALID_STUDIO_RUNTIMES.includes(d.runtime) ? (d.runtime as StudioRuntime) : 'web';
      const entryFile =
        typeof d.entryFile === 'string' && d.entryFile.trim()
          ? normalizeStudioFilePath(d.entryFile)
          : undefined;
      projects.push({
        id: safeId,
        title: String(d.title || 'Projeto Sem Título').slice(0, 160),
        runtime: rt,
        code: String(d.code || ''),
        ...(entryFile ? { entryFile } : {}),
        stdin: typeof d.stdin === 'string' ? d.stdin : '',
        lastOutput: typeof d.lastOutput === 'string' ? d.lastOutput : '',
        lastExitCode: typeof d.lastExitCode === 'number' ? d.lastExitCode : null,
        lastDurationMs: typeof d.lastDurationMs === 'number' ? d.lastDurationMs : undefined,
        prompt: typeof d.prompt === 'string' ? d.prompt : '',
        createdAt: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAt: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });

    await Promise.all(
      projects.map(async (proj) => {
        try {
          const filesQuery = query(
            collection(db, 'users', uid, 'codeProjects', proj.id, 'files'),
            where('userId', '==', uid),
            limit(30)
          );
          const filesSnap = await getDocs(filesQuery);
          if (!filesSnap.empty) {
            const filesMap: StudioFileMap = {};
            filesSnap.forEach((fDoc) => {
              const fd = fDoc.data();
              const fPath = normalizeStudioFilePath(String(fd.path || ''));
              if (fPath && typeof fd.content === 'string') {
                filesMap[fPath] = fd.content;
              }
            });
            if (Object.keys(filesMap).length > 0) {
              const resolved = normalizeStudioFileMap(filesMap, proj.code, proj.runtime, proj.entryFile);
              proj.files = resolved.files;
              proj.entryFile = resolved.entryFile;
              if (!proj.code && resolved.files[resolved.entryFile]) {
                proj.code = resolved.files[resolved.entryFile];
              }
            }
          }
        } catch {
          // Graceful fallback to single-code mode if subcollection hasn't been populated yet
        }
      })
    );

    return projects.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, colPath);
    return [];
  }
}

export async function upsertCloudCodeProject(
  user: User | null,
  project: CodeProject
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const safeRuntime: StudioRuntime = VALID_STUDIO_RUNTIMES.includes(project.runtime)
    ? project.runtime
    : 'web';
  const normalizedWorkspace = normalizeStudioFileMap(
    project.files,
    project.code,
    safeRuntime,
    project.entryFile
  );
  const primaryCode = String(
    project.code?.trim() ? project.code : normalizedWorkspace.files[normalizedWorkspace.entryFile] || ''
  );
  if (!project?.id || !primaryCode.trim()) return;

  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(project.id);
  const queueKey = `${uid}:${safeId}`;

  const runSerialized = async () => {
    const docPath = `users/${uid}/codeProjects/${safeId}`;
    const docRef = doc(db, 'users', uid, 'codeProjects', safeId);

    if (!profileExistsCache.has(uid)) {
      await ensureCloudUserProfileExists(user);
    }

    const safeCode = truncateUtf8(primaryCode, 240000);
    if (!safeCode.trim()) return;
    const safeTitle = truncateUtf8(String(project.title || '').trim(), 150).trim() || 'Projeto Morph Studio';
    const safeEntryFile = truncateUtf8(normalizedWorkspace.entryFile, 160);

    const mutableFields = {
      title: safeTitle,
      runtime: safeRuntime,
      code: safeCode,
      entryFile: safeEntryFile,
      stdin: truncateUtf8(String(project.stdin || ''), 3800),
      lastOutput: truncateUtf8(String(project.lastOutput || ''), 15000),
      lastExitCode:
        typeof project.lastExitCode === 'number' && Number.isFinite(project.lastExitCode)
          ? Math.max(-999, Math.min(9999, Math.round(project.lastExitCode)))
          : 0,
      lastDurationMs:
        typeof project.lastDurationMs === 'number' && Number.isFinite(project.lastDurationMs)
          ? Math.max(0, Math.round(project.lastDurationMs))
          : 0,
      prompt: truncateUtf8(String(project.prompt || ''), 1900),
    };

    try {
      let exists = savedCodeProjectIdsCache.has(queueKey);
      if (!exists) {
        const snap = await getDoc(docRef);
        exists = snap.exists();
        if (exists) savedCodeProjectIdsCache.add(queueKey);
      }

      if (!exists) {
        await setDoc(docRef, {
          userId: uid,
          id: safeId,
          ...mutableFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedCodeProjectIdsCache.add(queueKey);
      } else {
        await updateDoc(docRef, {
          ...mutableFields,
          updatedAt: serverTimestamp(),
        });
      }

      // Sync multi-file entries into subcollection when project has explicit files
      const entries = Object.entries(normalizedWorkspace.files).slice(0, 28);
      if (entries.length > 0) {
        const filesCol = collection(db, 'users', uid, 'codeProjects', safeId, 'files');
        const existingSnap = await getDocs(query(filesCol, where('userId', '==', uid), limit(40)));
        const existingIds = new Set<string>();
        existingSnap.forEach((d) => existingIds.add(d.id));

        const targetIds = new Set<string>();
        const batch = writeBatch(db);
        let ops = 0;

        for (const [rawPath, rawContent] of entries) {
          const filePath = truncateUtf8(normalizeStudioFilePath(rawPath), 180);
          if (!filePath) continue;
          const fileDocId = sanitizeDocId(serializeFileDocId(filePath));
          targetIds.add(fileDocId);
          const fileRef = doc(db, 'users', uid, 'codeProjects', safeId, 'files', fileDocId);
          const safeContent = truncateUtf8(String(rawContent || ''), 240000);
          if (existingIds.has(fileDocId)) {
            batch.update(fileRef, {
              path: filePath,
              content: safeContent,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(fileRef, {
              userId: uid,
              projectId: safeId,
              id: fileDocId,
              path: filePath,
              content: safeContent,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          ops += 1;
        }

        for (const oldId of existingIds) {
          if (!targetIds.has(oldId)) {
            batch.delete(doc(db, 'users', uid, 'codeProjects', safeId, 'files', oldId));
            ops += 1;
          }
        }

        if (ops > 0) {
          await batch.commit();
        }
      }
    } catch (err) {
      if (isFirestoreOfflineError(err)) {
        void ensureFirestoreOnline();
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  };

  const previous = codeProjectWriteQueues.get(queueKey) || Promise.resolve();
  const next = previous.catch(() => {}).then(runSerialized);
  codeProjectWriteQueues.set(queueKey, next);
  try {
    await next;
  } finally {
    if (codeProjectWriteQueues.get(queueKey) === next) {
      codeProjectWriteQueues.delete(queueKey);
    }
  }
}

export async function deleteCloudCodeProject(
  user: User | null,
  projectId: string
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(projectId);
  const docPath = `users/${uid}/codeProjects/${safeId}`;
  savedCodeProjectIdsCache.delete(`${uid}:${safeId}`);
  try {
    const filesSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'codeProjects', safeId, 'files'),
        where('userId', '==', uid),
        limit(40)
      )
    ).catch(() => null);
    const batch = writeBatch(db);
    if (filesSnap) {
      filesSnap.forEach((fDoc) => batch.delete(fDoc.ref));
    }
    batch.delete(doc(db, 'users', uid, 'codeProjects', safeId));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function upsertCloudConnectorPrefs(
  user: User | null,
  connectors: WorkspaceConnectorPrefs
): Promise<void> {
  if (!user || !user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const pluginId = 'default';
  const pluginPath = `users/${uid}/plugins/${pluginId}`;
  const pluginRef = doc(db, 'users', uid, 'plugins', pluginId);

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  const connectorFields: Record<string, any> = {
    connectorEmail: truncateUtf8(String(connectors.email || ''), 320),
    connectorDrive: connectors.drive !== false,
    connectorDocs: connectors.docs !== false,
    connectorCalendar: connectors.calendar !== false,
    connectorGmail: connectors.gmail !== false,
    ...(typeof connectors.connectedAt === 'number' && connectors.connectedAt >= 0
      ? { connectorConnectedAt: Math.round(connectors.connectedAt) }
      : {}),
  };

  try {
    const snap = await getDoc(pluginRef);
    if (!snap.exists()) {
      await setDoc(pluginRef, {
        userId: uid,
        id: pluginId,
        ...connectorFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(pluginRef, {
        ...connectorFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, pluginPath);
  }
}

export async function fetchCloudVaultNotes(user: User | null): Promise<VaultNoteItem[]> {
  if (!user || !user.emailVerified) return [];
  const uid = sanitizeDocId(user.uid);
  const colPath = `users/${uid}/vaultNotes`;
  try {
    const q = query(collection(db, 'users', uid, 'vaultNotes'), where('userId', '==', uid), limit(150));
    const snap = await getDocs(q);
    const items: VaultNoteItem[] = [];
    snap.forEach((dSnap) => {
      const d = dSnap.data();
      const safeId = sanitizeDocId(String(d.id || dSnap.id));
      items.push({
        id: safeId,
        title: String(d.title || 'Nota Sem Título').slice(0, 160),
        folder: String(d.folder || 'Notas').slice(0, 120),
        content: String(d.content || '').slice(0, 64000),
        tags: Array.isArray(d.tags) ? d.tags.map((t: any) => String(t).slice(0, 60)).slice(0, 25) : [],
        links: Array.isArray(d.links) ? d.links.map((l: any) => String(l).slice(0, 160)).slice(0, 40) : [],
        pinned: Boolean(d.pinned),
        source:
          d.source === 'chat' || d.source === 'scheduler' || d.source === 'workspace'
            ? d.source
            : 'manual',
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });
    return items.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAtMs - a.updatedAtMs;
    });
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, colPath);
    return [];
  }
}

export async function upsertCloudVaultNote(
  user: User | null,
  note: VaultNoteItem
): Promise<void> {
  if (!user || !user.emailVerified || !note?.id) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(note.id);
  const notePath = `users/${uid}/vaultNotes/${safeId}`;
  const noteRef = doc(db, 'users', uid, 'vaultNotes', safeId);

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  const safeTitle = truncateUtf8(String(note.title || '').trim(), 160) || 'Nota Sem Título';
  const safeFolder = truncateUtf8(String(note.folder || 'Notas').trim(), 120) || 'Notas';
  const safeContent = truncateUtf8(String(note.content || ''), 64000);
  const safeTags = (note.tags || [])
    .map((t) => truncateUtf8(String(t).replace(/^#/, '').trim().toLowerCase(), 60))
    .filter(Boolean)
    .slice(0, 25);
  const safeLinks = (note.links || [])
    .map((l) => truncateUtf8(String(l).trim(), 160))
    .filter(Boolean)
    .slice(0, 40);
  const safeSource =
    note.source === 'chat' || note.source === 'scheduler' || note.source === 'workspace'
      ? note.source
      : 'manual';

  const mutableFields = {
    title: safeTitle,
    folder: safeFolder,
    content: safeContent,
    tags: safeTags,
    links: safeLinks,
    pinned: Boolean(note.pinned),
    source: safeSource,
  };

  try {
    const snap = await getDoc(noteRef);
    if (!snap.exists()) {
      await setDoc(noteRef, {
        userId: uid,
        id: safeId,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(noteRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, notePath);
  }
}

export async function deleteCloudVaultNote(user: User | null, noteId: string): Promise<void> {
  if (!user || !user.emailVerified || !noteId) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(noteId);
  const notePath = `users/${uid}/vaultNotes/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'vaultNotes', safeId));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, notePath);
  }
}

export async function fetchCloudVaultTasks(user: User | null): Promise<VaultTaskItem[]> {
  if (!user || !user.emailVerified) return [];
  const uid = sanitizeDocId(user.uid);
  const colPath = `users/${uid}/vaultTasks`;
  try {
    const q = query(collection(db, 'users', uid, 'vaultTasks'), where('userId', '==', uid), limit(150));
    const snap = await getDocs(q);
    const items: VaultTaskItem[] = [];
    snap.forEach((dSnap) => {
      const d = dSnap.data();
      const safeId = sanitizeDocId(String(d.id || dSnap.id));
      items.push({
        id: safeId,
        title: String(d.title || 'Tarefa').slice(0, 240),
        completed: Boolean(d.completed),
        priority: d.priority === 'high' || d.priority === 'low' ? d.priority : 'medium',
        ...(typeof d.noteId === 'string' && d.noteId ? { noteId: d.noteId.slice(0, 128) } : {}),
        ...(typeof d.dueAt === 'number' && d.dueAt >= 0 ? { dueAt: d.dueAt } : {}),
        ...(typeof d.scheduledJobId === 'string' && d.scheduledJobId
          ? { scheduledJobId: d.scheduledJobId.slice(0, 128) }
          : {}),
        tags: Array.isArray(d.tags) ? d.tags.map((t: any) => String(t).slice(0, 60)).slice(0, 15) : [],
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });
    return items.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return b.updatedAtMs - a.updatedAtMs;
    });
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, colPath);
    return [];
  }
}

export async function upsertCloudVaultTask(
  user: User | null,
  task: VaultTaskItem
): Promise<void> {
  if (!user || !user.emailVerified || !task?.id) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(task.id);
  const taskPath = `users/${uid}/vaultTasks/${safeId}`;
  const taskRef = doc(db, 'users', uid, 'vaultTasks', safeId);

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  const safeTitle = truncateUtf8(String(task.title || '').trim(), 240) || 'Nova tarefa';
  const safePriority = task.priority === 'high' || task.priority === 'low' ? task.priority : 'medium';
  const safeTags = (task.tags || [])
    .map((t) => truncateUtf8(String(t).replace(/^#/, '').trim().toLowerCase(), 60))
    .filter(Boolean)
    .slice(0, 15);

  const mutableFields: Record<string, any> = {
    title: safeTitle,
    completed: Boolean(task.completed),
    priority: safePriority,
    tags: safeTags,
    ...(task.noteId ? { noteId: sanitizeDocId(task.noteId).slice(0, 128) } : {}),
    ...(typeof task.dueAt === 'number' && task.dueAt >= 0 ? { dueAt: Math.round(task.dueAt) } : {}),
    ...(task.scheduledJobId
      ? { scheduledJobId: sanitizeDocId(task.scheduledJobId).slice(0, 128) }
      : {}),
  };

  try {
    const snap = await getDoc(taskRef);
    if (!snap.exists()) {
      await setDoc(taskRef, {
        userId: uid,
        id: safeId,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(taskRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, taskPath);
  }
}

export async function deleteCloudVaultTask(user: User | null, taskId: string): Promise<void> {
  if (!user || !user.emailVerified || !taskId) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(taskId);
  const taskPath = `users/${uid}/vaultTasks/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'vaultTasks', safeId));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, taskPath);
  }
}

export async function fetchCloudScheduledTasks(user: User | null): Promise<ScheduledTaskItem[]> {
  if (!user || !user.emailVerified) return [];
  const uid = sanitizeDocId(user.uid);
  const colPath = `users/${uid}/scheduledTasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scheduledTasks'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: ScheduledTaskItem[] = [];
    snap.forEach((dSnap) => {
      const d = dSnap.data();
      const safeId = sanitizeDocId(String(d.id || dSnap.id));
      const mode = d.mode === 'recurring' ? 'recurring' : 'once';
      const status =
        d.status === 'running' ||
        d.status === 'completed' ||
        d.status === 'paused' ||
        d.status === 'failed'
          ? d.status
          : 'scheduled';
      items.push({
        id: safeId,
        title: String(d.title || 'Tarefa Agendada').slice(0, 180),
        objective: String(d.objective || '').slice(0, 2000),
        mode,
        runAtMs: Number(d.runAtMs) || Date.now(),
        intervalMinutes: Number(d.intervalMinutes) || 0,
        status,
        saveToVault: Boolean(d.saveToVault),
        ...(typeof d.lastRunAtMs === 'number' ? { lastRunAtMs: d.lastRunAtMs } : {}),
        ...(typeof d.lastSummary === 'string' ? { lastSummary: d.lastSummary } : {}),
        ...(typeof d.resultNoteId === 'string' ? { resultNoteId: d.resultNoteId } : {}),
        runCount: Number(d.runCount) || 0,
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });
    return items.sort((a, b) => a.runAtMs - b.runAtMs);
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return [];
    }
    handleFirestoreError(err, OperationType.LIST, colPath);
    return [];
  }
}

export async function upsertCloudScheduledTask(
  user: User | null,
  task: ScheduledTaskItem
): Promise<void> {
  if (!user || !user.emailVerified || !task?.id) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(task.id);
  const taskPath = `users/${uid}/scheduledTasks/${safeId}`;
  const taskRef = doc(db, 'users', uid, 'scheduledTasks', safeId);

  if (!profileExistsCache.has(uid)) {
    await ensureCloudUserProfileExists(user);
  }

  const safeTitle = truncateUtf8(String(task.title || '').trim(), 180) || 'Tarefa Agendada';
  const safeObjective = truncateUtf8(String(task.objective || safeTitle).trim(), 2000);
  const safeMode = task.mode === 'recurring' ? 'recurring' : 'once';
  const safeRunAtMs = Math.max(0, Math.round(Number(task.runAtMs) || Date.now()));
  const safeIntervalMinutes =
    safeMode === 'recurring'
      ? Math.max(5, Math.min(525600, Math.round(Number(task.intervalMinutes) || 1440)))
      : 0;
  const safeStatus =
    task.status === 'running' ||
    task.status === 'completed' ||
    task.status === 'paused' ||
    task.status === 'failed'
      ? task.status
      : 'scheduled';
  const safeRunCount = Math.max(0, Math.round(Number(task.runCount) || 0));

  try {
    const snap = await getDoc(taskRef);
    if (!snap.exists()) {
      await setDoc(taskRef, {
        userId: uid,
        id: safeId,
        title: safeTitle,
        objective: safeObjective,
        mode: safeMode,
        runAtMs: safeRunAtMs,
        intervalMinutes: safeIntervalMinutes,
        status: safeStatus,
        saveToVault: Boolean(task.saveToVault),
        ...(typeof task.lastRunAtMs === 'number' && task.lastRunAtMs >= 0
          ? { lastRunAtMs: Math.round(task.lastRunAtMs) }
          : {}),
        ...(task.lastSummary ? { lastSummary: truncateUtf8(String(task.lastSummary), 16000) } : {}),
        ...(task.resultNoteId ? { resultNoteId: sanitizeDocId(task.resultNoteId).slice(0, 128) } : {}),
        runCount: safeRunCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existing = snap.data();
    // Terminal lock in firestore.rules: non-recurring completed tasks cannot be updated
    if (existing.mode !== 'recurring' && existing.status === 'completed') {
      return;
    }

    const hasRunChanges =
      (Number(existing.runCount) || 0) !== safeRunCount ||
      existing.lastRunAtMs !== task.lastRunAtMs ||
      existing.lastSummary !== task.lastSummary ||
      existing.resultNoteId !== task.resultNoteId;

    if (hasRunChanges) {
      await updateDoc(taskRef, {
        status: safeStatus,
        runAtMs: safeRunAtMs,
        ...(typeof task.lastRunAtMs === 'number' && task.lastRunAtMs >= 0
          ? { lastRunAtMs: Math.round(task.lastRunAtMs) }
          : {}),
        ...(task.lastSummary ? { lastSummary: truncateUtf8(String(task.lastSummary), 16000) } : {}),
        ...(task.resultNoteId ? { resultNoteId: sanitizeDocId(task.resultNoteId).slice(0, 128) } : {}),
        runCount: safeRunCount,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(taskRef, {
        title: safeTitle,
        objective: safeObjective,
        mode: safeMode,
        runAtMs: safeRunAtMs,
        intervalMinutes: safeIntervalMinutes,
        status: safeStatus,
        saveToVault: Boolean(task.saveToVault),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, taskPath);
  }
}

export async function deleteCloudScheduledTask(
  user: User | null,
  taskId: string
): Promise<void> {
  if (!user || !user.emailVerified || !taskId) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(taskId);
  const taskPath = `users/${uid}/scheduledTasks/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'scheduledTasks', safeId));
    await batch.commit();
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return;
    }
    handleFirestoreError(err, OperationType.DELETE, taskPath);
  }
}



