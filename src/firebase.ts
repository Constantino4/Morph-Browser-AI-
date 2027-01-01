import { initializeApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  enableNetwork,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
] as const;

const configuredDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

export const app = initializeApp(firebaseConfig);
export const db = (() => {
  try {
    const localCache =
      typeof window !== 'undefined' && typeof indexedDB !== 'undefined'
        ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
        : memoryLocalCache();
    const settings = {
      experimentalAutoDetectLongPolling: true,
      localCache,
    };
    return configuredDbId
      ? initializeFirestore(app, settings, configuredDbId)
      : initializeFirestore(app, settings);
  } catch {
    try {
      const fallbackSettings = { experimentalAutoDetectLongPolling: true };
      return configuredDbId
        ? initializeFirestore(app, fallbackSettings, configuredDbId)
        : initializeFirestore(app, fallbackSettings);
    } catch {
      return configuredDbId ? getFirestore(app, configuredDbId) : getFirestore(app);
    }
  }
})();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = configuredDbId || '(default)';

// Permanently persist authentication locally across tab closes, phone restarts, and offline windows
export const authPersistenceReady = setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Firebase] Failed setting browserLocalPersistence:', err);
});

// Memory-only Google Workspace OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedWorkspaceToken: string | null = null;
let cachedWorkspaceTokenExpiresAt = 0;
const tokenListeners = new Set<(token: string | null) => void>();

function notifyWorkspaceTokenChange() {
  const token = getWorkspaceAccessToken();
  for (const listener of tokenListeners) {
    try {
      listener(token);
    } catch {}
  }
}

export function onWorkspaceTokenChange(listener: (token: string | null) => void): () => void {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

export function setWorkspaceAccessToken(token: string | null, expiresInSeconds = 3300): void {
  if (!token) {
    cachedWorkspaceToken = null;
    cachedWorkspaceTokenExpiresAt = 0;
  } else {
    cachedWorkspaceToken = token;
    cachedWorkspaceTokenExpiresAt = Date.now() + expiresInSeconds * 1000;
  }
  notifyWorkspaceTokenChange();
}

export function getWorkspaceAccessToken(): string | null {
  if (!cachedWorkspaceToken) return null;
  if (cachedWorkspaceTokenExpiresAt && Date.now() >= cachedWorkspaceTokenExpiresAt) {
    cachedWorkspaceToken = null;
    cachedWorkspaceTokenExpiresAt = 0;
    return null;
  }
  return cachedWorkspaceToken;
}

export function clearWorkspaceAccessToken(): void {
  setWorkspaceAccessToken(null);
}

export async function connectGoogleWorkspace(preferredEmail?: string): Promise<{ user: User; accessToken: string }> {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  if (preferredEmail && preferredEmail.includes('@')) {
    provider.setCustomParameters({ login_hint: preferredEmail.trim() });
  } else {
    provider.setCustomParameters({ prompt: 'select_account' });
  }
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Não foi possível obter a chave de acesso da sua conta Google. Tente novamente.');
  }
  setWorkspaceAccessToken(credential.accessToken);
  return { user: result.user, accessToken: credential.accessToken };
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    clearWorkspaceAccessToken();
  }
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown })?.code || '').toLowerCase();
  if (code === 'unavailable' || code === 'failed-precondition' && String((error as { message?: unknown })?.message || '').toLowerCase().includes('offline')) {
    return true;
  }
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes('the client is offline') ||
    message.includes('client is offline') ||
    message.includes('failed to get document because the client is offline') ||
    message.includes('could not reach cloud firestore') ||
    message.includes('network error') ||
    message.includes('unavailable')
  );
}

let lastEnableNetworkAttemptAt = 0;
let inFlightEnableNetwork: Promise<void> | null = null;

export async function ensureFirestoreOnline(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (inFlightEnableNetwork) return inFlightEnableNetwork;
  const now = Date.now();
  // Avoid resetting Firestore's built-in exponential backoff on rapid transient errors
  if (now - lastEnableNetworkAttemptAt < 30000) return;
  lastEnableNetworkAttemptAt = now;
  inFlightEnableNetwork = (async () => {
    try {
      await enableNetwork(db);
    } catch {
    } finally {
      inFlightEnableNetwork = null;
    }
  })();
  return inFlightEnableNetwork;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    lastEnableNetworkAttemptAt = 0;
    void ensureFirestoreOnline();
  });
}

export async function testConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  const probe = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
  };

  try {
    await probe();
  } catch (error) {
    if (isFirestoreOfflineError(error)) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      try {
        await probe();
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline') &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}

void testConnection();
