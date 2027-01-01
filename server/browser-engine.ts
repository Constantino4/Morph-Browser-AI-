import * as cheerio from 'cheerio';
import * as fs from 'fs';
import * as path from 'path';
import { SearchEngine, SearchResultItem } from './search-engine';
import {
  ChromiumSessionManager,
  type ChromiumRenderSnapshot,
  type ChromiumViewport,
  type ChromiumIframeBox,
  type CapturedMediaItem,
  type ChromiumShieldStatus,
  type BrowserDownloadItem,
} from './chromium-session.js';
import {
  loadProState,
  addHistoryEntry,
  evaluateSitePolicy,
  type SearchEngineId,
} from './pro-hub.js';
import {
  decryptCredentialForUrl,
  decryptSessionStorageState,
  encryptSessionStorageState,
  extractRootDomain,
  getVaultPinStatus,
  normalizeHostFromInput,
  saveCredentialToVault,
  setCredentialTrust,
  type EncryptedSessionVaultEnvelope,
  type StoredCredentialEnvelope,
  type CredentialVaultMeta,
} from './vault-service.js';
import {
  assertSafePublicUrl,
  sanitizeUntrustedWebText,
  stripHiddenDomNodes,
} from './security-guard.js';

export interface InteractiveElement {
  id: string;
  tag: string;
  text: string;
  role?: string;
  type?: string;
  href?: string;
  placeholder?: string;
  name?: string;
  value?: string;
  ariaLabel?: string;
  bbox?: { x: number; y: number; width: number; height: number };
}

export interface BrowserTab {
  id: string;
  url: string;
  title: string;
  statusCode: number;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  incognito?: boolean;
  hibernated?: boolean;
  lastActiveAt?: number;
}

export interface VerificationChallenge {
  detected: boolean;
  type: 'email' | 'sms' | '2fa' | 'generic';
  prompt: string;
  fieldId?: string;
  fieldName?: string;
}

export interface DetectedFormInfo {
  signature: string;
  title: string;
  prompt: string;
  fields: Array<{
    name: string;
    label: string;
    type: string;
    placeholder?: string;
    required?: boolean;
  }>;
}

export interface CookieEntry {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
}

export interface BrowserObservation {
  tabs: BrowserTab[];
  activeTabId: string;
  url: string;
  title: string;
  statusCode: number;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  scrollPosition: { y: number; maxY: number; percentage: number };
  visibleTextSnippet: string;
  interactiveElements: InteractiveElement[];
  totalElementsCount: number;
  extractedHeadings: string[];
  metaDescription: string;
  captchaDetected: boolean;
  verificationChallenge?: VerificationChallenge;
  themeColor?: string;
  colorScheme?: 'light' | 'dark';
  viewportWidth?: number;
  viewportHeight?: number;
  iframeBoxes?: ChromiumIframeBox[];
  capturedMedia?: CapturedMediaItem[];
  detectedForm?: DetectedFormInfo;
  incognito?: boolean;
  hibernated?: boolean;
  shield?: ChromiumShieldStatus;
  searchEngine?: SearchEngineId;
  lastAction?: {
    elementId?: string;
    elementText?: string;
    label?: string;
    timestamp: number;
  };
  timestamp: number;
}

export interface BrowserSnapshot {
  id: string;
  url: string;
  title: string;
  statusCode: number;
  html: string;
  screenshotBase64?: string;
  viewportWidth?: number;
  viewportHeight?: number;
  themeColor?: string;
  colorScheme?: 'light' | 'dark';
  iframeBoxes?: ChromiumIframeBox[];
  capturedMedia?: CapturedMediaItem[];
  interactiveElements?: InteractiveElement[];
  highlightElementId?: string;
  actionLabel?: string;
  timestamp: number;
}

interface TabInternalState {
  id: string;
  url: string;
  title: string;
  html: string;
  screenshotBase64?: string;
  viewportWidth?: number;
  viewportHeight?: number;
  themeColor?: string;
  colorScheme?: 'light' | 'dark';
  isChromiumRendered?: boolean;
  iframeBoxes?: ChromiumIframeBox[];
  capturedMedia?: CapturedMediaItem[];
  statusCode: number;
  isLoading: boolean;
  history: string[];
  historyIndex: number;
  scrollY: number;
  maxScrollY: number;
  interactiveElements: InteractiveElement[];
  cleanedText: string;
  metaDescription: string;
  headings: string[];
  captchaDetected: boolean;
  verificationChallenge?: VerificationChallenge;
  incognito?: boolean;
  hibernated?: boolean;
  lastActiveAt?: number;
}

export interface BackgroundTabTask {
  id: string;
  tabId: string;
  url: string;
  domain: string;
  title: string;
  objective: string;
  status:
    | 'queued'
    | 'navigating'
    | 'extracting'
    | 'waiting_user'
    | 'paused'
    | 'completed'
    | 'stopped'
    | 'error';
  progressText: string;
  summary?: string;
  textSnippet?: string;
  headings?: string[];
  requiresAuth?: boolean;
  autofillStatus?: 'none' | 'filled_submitted' | 'pending_confirm' | 'no_credential' | 'pin_locked';
  screenshotThumb?: string;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
}

export interface AutofillConfirmRequest {
  requestId: string;
  credId: string;
  tabId: string;
  backgroundTaskId?: string;
  domain: string;
  rootDomain: string;
  accountHint: string;
  url: string;
  pageTitle: string;
}

export type BrowserEngineBackgroundEvent =
  | { type: 'background_tabs_update'; data: { tasks: BackgroundTabTask[]; activeCount: number } }
  | { type: 'autofill_confirm_required'; data: AutofillConfirmRequest }
  | { type: 'vault_credential_saved'; data: { envelope: StoredCredentialEnvelope; meta?: CredentialVaultMeta } }
  | { type: 'session_vault_sync_needed'; data: { reason: string; updatedAt: number } }
  | { type: 'vault_updated'; data: { action: string; itemId?: string } }
  | { type: 'scheduled_task_update'; data: { taskId: string; status: string } }
  | { type: 'ui_control'; data: Record<string, any> }
  | {
      type: 'studio_project_created';
      data: {
        project: {
          id: string;
          title: string;
          runtime: string;
          code: string;
          stdin?: string;
          prompt?: string;
          explanation?: string;
          runResult?: any;
        };
      };
    };

const SESSIONS_DIR = path.resolve(process.cwd(), '.morph-sessions');

export class BrowserEngine {
  private readonly sessionId: string;
  private readonly cookieStorePath: string;
  private tabs: Map<string, TabInternalState> = new Map();
  private activeTabId: string = 'tab_1';
  private cookieJar: Map<string, CookieEntry> = new Map();
  private snapshots: Map<string, BrowserSnapshot> = new Map();
  private lastAction: BrowserObservation['lastAction'] = undefined;
  private chromium: ChromiumSessionManager;
  private backgroundTasks: Map<string, BackgroundTabTask> = new Map();
  private pendingAutofillRequests: Map<
    string,
    { request: AutofillConfirmRequest; usernameOrEmail: string; password: string }
  > = new Map();
  private backgroundListeners: Set<(ev: BrowserEngineBackgroundEvent) => void> = new Set();
  private lastSessionSyncEmitAt: number = 0;

  constructor(sessionId: string = 'default') {
    const safeSid = (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
    this.sessionId = safeSid;
    this.cookieStorePath = path.join(SESSIONS_DIR, `cookies_${safeSid}.json`);
    this.chromium = new ChromiumSessionManager(safeSid);
    this.loadPersistedCookies();
    this.syncShieldFromProPrefs();
    // Initialize first tab with clean browser workspace
    this.createTab('about:blank', 'tab_1');
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public addBackgroundListener(listener: (ev: BrowserEngineBackgroundEvent) => void): () => void {
    this.backgroundListeners.add(listener);
    return () => {
      this.backgroundListeners.delete(listener);
    };
  }

  public emitBackgroundEvent(event: BrowserEngineBackgroundEvent): void {
    for (const fn of Array.from(this.backgroundListeners)) {
      try {
        fn(event);
      } catch {}
    }
  }

  public emitSessionSyncNeeded(reason: string): void {
    const now = Date.now();
    if (now - this.lastSessionSyncEmitAt < 3500) return;
    this.lastSessionSyncEmitAt = now;
    this.emitBackgroundEvent({
      type: 'session_vault_sync_needed',
      data: { reason, updatedAt: now },
    });
  }

  public getBackgroundTasks(): BackgroundTabTask[] {
    return Array.from(this.backgroundTasks.values()).sort((a, b) => b.startedAt - a.startedAt);
  }

  public getActiveBackgroundCount(): number {
    let count = 0;
    for (const t of this.backgroundTasks.values()) {
      if (
        t.status === 'queued' ||
        t.status === 'navigating' ||
        t.status === 'extracting' ||
        t.status === 'waiting_user' ||
        t.status === 'paused'
      ) {
        count++;
      }
    }
    return count;
  }

  private emitBackgroundTasksSnapshot(): void {
    this.emitBackgroundEvent({
      type: 'background_tabs_update',
      data: {
        tasks: this.getBackgroundTasks(),
        activeCount: this.getActiveBackgroundCount(),
      },
    });
  }

  public setLastAction(elementId?: string, elementText?: string, label?: string) {
    this.lastAction = {
      elementId,
      elementText,
      label,
      timestamp: Date.now(),
    };
  }

  public captureSnapshot(highlightElementId?: string, actionLabel?: string): string {
    const tab = this.getActiveTab();
    const id = `snap_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    this.snapshots.set(id, {
      id,
      url: tab.url,
      title: tab.title,
      statusCode: tab.statusCode,
      html: tab.html,
      screenshotBase64: tab.screenshotBase64,
      viewportWidth: tab.viewportWidth,
      viewportHeight: tab.viewportHeight,
      themeColor: tab.themeColor,
      colorScheme: tab.colorScheme,
      iframeBoxes: tab.iframeBoxes,
      capturedMedia: tab.capturedMedia,
      interactiveElements: tab.interactiveElements,
      highlightElementId: highlightElementId || this.lastAction?.elementId,
      actionLabel: actionLabel || this.lastAction?.label,
      timestamp: Date.now(),
    });
    if (this.snapshots.size > 30) {
      const oldestKey = this.snapshots.keys().next().value;
      if (oldestKey) this.snapshots.delete(oldestKey);
    }
    return id;
  }

  public getSnapshot(snapshotId: string): BrowserSnapshot | undefined {
    return this.snapshots.get(snapshotId);
  }

  private loadPersistedCookies() {
    try {
      const legacyPath = path.resolve(process.cwd(), '.morph-cookies.json');
      const targetPath = fs.existsSync(this.cookieStorePath)
        ? this.cookieStorePath
        : this.sessionId === 'default' && fs.existsSync(legacyPath)
        ? legacyPath
        : null;
      if (targetPath) {
        const raw = fs.readFileSync(targetPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((c: CookieEntry) => {
            if (c && c.name && c.domain) {
              const key = `${c.domain.toLowerCase()}:${c.path || '/'}:${c.name}`;
              this.cookieJar.set(key, c);
            }
          });
        }
      }
    } catch (err) {
      console.warn('[BrowserEngine] Could not load persisted cookies:', err);
    }
  }

  private savePersistedCookies() {
    try {
      if (!fs.existsSync(SESSIONS_DIR)) {
        fs.mkdirSync(SESSIONS_DIR, { recursive: true });
      }
      const list: CookieEntry[] = Array.from(this.cookieJar.values()).filter(c => {
        if (c.expires && c.expires < Date.now()) return false;
        return true;
      });
      fs.writeFileSync(this.cookieStorePath, JSON.stringify(list, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[BrowserEngine] Could not persist cookies:', err);
    }
  }

  public getCookieHeader(urlStr: string): string {
    try {
      const u = new URL(urlStr);
      const reqHostname = u.hostname.toLowerCase();
      const reqPath = u.pathname || '/';
      const now = Date.now();
      const matched: string[] = [];
      const keysToDelete: string[] = [];

      this.cookieJar.forEach((cookie, key) => {
        // Expiration check
        if (cookie.expires && cookie.expires < now) {
          keysToDelete.push(key);
          return;
        }

        // Domain matching: host must match cookie domain or be a subdomain
        const cookieDomain = cookie.domain.toLowerCase().replace(/^\./, '');
        const domainMatches = reqHostname === cookieDomain || reqHostname.endsWith('.' + cookieDomain);
        if (!domainMatches) return;

        // Path matching
        const cookiePath = cookie.path || '/';
        if (!reqPath.startsWith(cookiePath)) return;

        matched.push(`${cookie.name}=${cookie.value}`);
      });

      keysToDelete.forEach(k => this.cookieJar.delete(k));
      return matched.join('; ');
    } catch {
      return '';
    }
  }

  public storeCookies(urlStr: string, setCookieHeader: string | string[] | null) {
    if (!setCookieHeader) return;
    try {
      const u = new URL(urlStr);
      const defaultDomain = u.hostname.toLowerCase();
      const rawHeaders: string[] = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];

      for (const header of rawHeaders) {
        if (!header) continue;
        // Split on comma only if it's followed by a cookie name=value pattern, not inside a date
        const parts = header.split(/,(?=\s*[A-Za-z0-9_\-.]+=[^;]+)/g);
        for (const rawCookie of parts) {
          const trimmed = rawCookie.trim();
          if (!trimmed) continue;

          const segments = trimmed.split(';').map(s => s.trim());
          const [first, ...attrs] = segments;
          if (!first || !first.includes('=')) continue;

          const eqIdx = first.indexOf('=');
          const name = first.substring(0, eqIdx).trim();
          const value = first.substring(eqIdx + 1).trim();
          if (!name) continue;

          let domain = defaultDomain;
          let cookiePath = '/';
          let expires: number | undefined;
          let httpOnly = false;
          let secure = false;

          for (const attr of attrs) {
            const attrEq = attr.indexOf('=');
            const key = (attrEq === -1 ? attr : attr.substring(0, attrEq)).trim().toLowerCase();
            const val = attrEq === -1 ? '' : attr.substring(attrEq + 1).trim();

            if (key === 'domain' && val) {
              domain = val.toLowerCase().replace(/^\./, '');
            } else if (key === 'path' && val) {
              cookiePath = val;
            } else if (key === 'max-age' && val) {
              const maxAgeSec = parseInt(val, 10);
              if (!isNaN(maxAgeSec)) {
                expires = Date.now() + maxAgeSec * 1000;
              }
            } else if (key === 'expires' && val && !expires) {
              const parsed = Date.parse(val);
              if (!isNaN(parsed)) {
                expires = parsed;
              }
            } else if (key === 'httponly') {
              httpOnly = true;
            } else if (key === 'secure') {
              secure = true;
            }
          }

          const jarKey = `${domain}:${cookiePath}:${name}`;
          this.cookieJar.set(jarKey, {
            name,
            value,
            domain,
            path: cookiePath,
            expires,
            httpOnly,
            secure,
          });
        }
      }
      this.savePersistedCookies();
    } catch (err) {
      console.warn('[BrowserEngine] Error parsing Set-Cookie:', err);
    }
  }

  private syncShieldFromProPrefs() {
    try {
      const prefs = loadProState(this.sessionId).browserPrefs;
      this.chromium.updateShieldSettings({
        adBlockEnabled: prefs.adBlockEnabled,
        trackerBlockEnabled: prefs.trackerBlockEnabled,
        antiFingerprintEnabled: prefs.antiFingerprintEnabled,
        httpsFirst: prefs.httpsFirst,
        safeBrowsingLevel: prefs.safeBrowsingLevel,
        doNotTrack: prefs.doNotTrack,
        thirdPartyCookies: prefs.thirdPartyCookies,
        jsSecurityMode: prefs.jsSecurityMode,
        javascriptEnabled: prefs.javascriptEnabled,
        blockPopupsAndRedirects: prefs.blockPopupsAndRedirects,
        soundEnabled: prefs.soundEnabled,
        desktopSiteMode: prefs.desktopSiteMode,
        defaultZoomPercent: prefs.defaultZoomPercent,
        simplifiedPageView: prefs.simplifiedPageView,
        showHyperlinksInReader: prefs.showHyperlinksInReader,
        preferredLanguages: prefs.preferredLanguages,
        lightweightSpeedMode: prefs.lightweightSpeedMode,
        sitePermissions: prefs.sitePermissions,
      });
    } catch {}
  }

  private async enforceLowMemoryHibernation(keepTabId: string): Promise<void> {
    try {
      const prefs = loadProState(this.sessionId).browserPrefs;
      if (!prefs.lowMemoryMode) return;
      const maxBg = prefs.lightweightSpeedMode ? 1 : 2;
      const openBackgroundTabs = Array.from(this.tabs.values())
        .filter(
          (t) =>
            t.id !== keepTabId &&
            !t.id.startsWith('bg_task_') &&
            !t.hibernated &&
            this.chromium.isPageOpen(t.id)
        )
        .sort((a, b) => (a.lastActiveAt || 0) - (b.lastActiveAt || 0));

      while (openBackgroundTabs.length > maxBg) {
        const oldest = openBackgroundTabs.shift();
        if (!oldest) break;
        oldest.hibernated = true;
        await this.chromium.hibernateTab(oldest.id).catch(() => {});
      }
    } catch {}
  }

  public createTab(
    initialUrl: string = 'about:blank',
    forcedId?: string,
    options?: { incognito?: boolean }
  ): string {
    const tabId = forcedId || 'tab_' + Math.random().toString(36).substring(2, 8);
    const isIncognito = Boolean(options?.incognito);
    const initialHtml = initialUrl === 'about:blank' ? this.getBrowserWorkspacePage('', []) : '';

    const newTab: TabInternalState = {
      id: tabId,
      url: initialUrl,
      title: initialUrl === 'about:blank' ? (isIncognito ? 'Aba Privada' : 'Nova Aba') : 'Novo Separador',
      html: initialHtml,
      themeColor: '#ffffff',
      colorScheme: 'light',
      statusCode: 200,
      isLoading: false,
      history: [initialUrl],
      historyIndex: 0,
      scrollY: 0,
      maxScrollY: 1000,
      interactiveElements: [],
      cleanedText: '',
      metaDescription: '',
      headings: [],
      captchaDetected: false,
      incognito: isIncognito,
      hibernated: false,
      lastActiveAt: Date.now(),
    };

    this.tabs.set(tabId, newTab);
    this.activeTabId = tabId;
    this.parseTabHtml(newTab);
    return tabId;
  }

  public switchTab(tabId: string): BrowserObservation {
    const target = this.tabs.get(tabId);
    if (target) {
      this.activeTabId = tabId;
      target.lastActiveAt = Date.now();
    }
    return this.getObservation();
  }

  public async hibernateTab(tabId?: string): Promise<BrowserObservation> {
    const targetId = tabId && this.tabs.has(tabId) ? tabId : this.activeTabId;
    const tab = this.tabs.get(targetId);
    if (tab && tab.url !== 'about:blank') {
      tab.hibernated = true;
      await this.chromium.hibernateTab(targetId).catch(() => {});
    }
    return this.getObservation();
  }

  public closeTab(tabId: string): BrowserObservation {
    this.chromium.closeTab(tabId).catch(() => {});
    if (this.tabs.size <= 1) {
      // Don't close last tab, just reset to clean start page
      const tab = this.getActiveTab();
      tab.url = 'about:blank';
      tab.title = 'Nova Aba';
      tab.html = this.getBrowserWorkspacePage('', []);
      tab.screenshotBase64 = undefined;
      tab.isChromiumRendered = false;
      tab.incognito = false;
      tab.hibernated = false;
      tab.lastActiveAt = Date.now();
      tab.themeColor = '#ffffff';
      tab.colorScheme = 'light';
      this.parseTabHtml(tab);
      return this.getObservation();
    }

    this.tabs.delete(tabId);
    if (this.activeTabId === tabId) {
      this.activeTabId = Array.from(this.tabs.keys())[0];
      const nextActive = this.tabs.get(this.activeTabId);
      if (nextActive) nextActive.lastActiveAt = Date.now();
    }
    return this.getObservation();
  }

  public async ensureActiveTabHydrated(viewport?: Partial<ChromiumViewport>): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    tab.lastActiveAt = Date.now();
    const needsWake =
      Boolean(tab.hibernated) ||
      (tab.url &&
        tab.url !== 'about:blank' &&
        !tab.screenshotBase64 &&
        (!tab.html || tab.html.length < 40));

    if (tab.url && tab.url !== 'about:blank' && !tab.url.startsWith('about:') && needsWake) {
      const savedScrollY = tab.scrollY || 0;
      tab.hibernated = false;
      await this.openUrl(tab.url, false, viewport);
      if (savedScrollY > 0) {
        await this.scroll('down', Math.min(20000, savedScrollY), viewport).catch(() => {});
      }
    } else if (tab.hibernated) {
      tab.hibernated = false;
    }
    return this.getObservation();
  }

  public async restoreState(params: {
    tabs?: Array<{ id: string; url: string; title?: string; scrollY?: number }>;
    activeTabId?: string;
    activeUrl?: string;
    scrollY?: number;
    viewport?: Partial<ChromiumViewport>;
    force?: boolean;
  }): Promise<BrowserObservation> {
    const currentActive = this.getActiveTab();
    const serverAlreadyHasLiveTabs =
      this.tabs.size > 1 || (currentActive.url && currentActive.url !== 'about:blank');

    if (serverAlreadyHasLiveTabs && !params.force) {
      return this.getObservation();
    }

    const incomingTabs = Array.isArray(params.tabs)
      ? params.tabs
          .filter((t) => t && typeof t.id === 'string' && typeof t.url === 'string')
          .slice(0, 15)
      : [];

    if (incomingTabs.length === 0) {
      if (params.activeUrl && params.activeUrl !== 'about:blank') {
        await this.openUrl(params.activeUrl, false, params.viewport);
        if (params.scrollY && params.scrollY > 0) {
          await this.scroll('down', Math.min(20000, params.scrollY), params.viewport).catch(() => {});
        }
      }
      return this.getObservation();
    }

    for (const existingId of Array.from(this.tabs.keys())) {
      this.chromium.closeTab(existingId).catch(() => {});
    }
    this.tabs.clear();

    for (const item of incomingTabs) {
      const safeId = item.id.slice(0, 64) || 'tab_1';
      const safeUrl = item.url || 'about:blank';
      const isBlank = safeUrl === 'about:blank';
      const tabState: TabInternalState = {
        id: safeId,
        url: safeUrl,
        title: item.title || (isBlank ? 'Nova Aba' : safeUrl),
        html: isBlank ? this.getBrowserWorkspacePage('', []) : '',
        themeColor: '#ffffff',
        colorScheme: 'light',
        statusCode: 200,
        isLoading: false,
        history: [safeUrl],
        historyIndex: 0,
        scrollY: Math.max(0, Math.min(500000, Number(item.scrollY) || 0)),
        maxScrollY: 1000,
        interactiveElements: [],
        cleanedText: '',
        metaDescription: '',
        headings: [],
        captchaDetected: false,
      };
      this.tabs.set(safeId, tabState);
      if (isBlank) {
        this.parseTabHtml(tabState);
      }
    }

    const targetActiveId =
      params.activeTabId && this.tabs.has(params.activeTabId)
        ? params.activeTabId
        : Array.from(this.tabs.keys())[0];
    this.activeTabId = targetActiveId;

    const activeTab = this.getActiveTab();
    const targetUrl =
      activeTab.url && activeTab.url !== 'about:blank'
        ? activeTab.url
        : params.activeUrl && params.activeUrl !== 'about:blank'
        ? params.activeUrl
        : 'about:blank';

    if (targetUrl !== 'about:blank') {
      const desiredScroll = Math.max(
        0,
        Math.min(20000, Number(params.scrollY ?? activeTab.scrollY) || 0)
      );
      await this.openUrl(targetUrl, false, params.viewport);
      if (desiredScroll > 0) {
        await this.scroll('down', desiredScroll, params.viewport).catch(() => {});
      }
    }

    return this.getObservation();
  }

  public async dispose(): Promise<void> {
    await this.chromium.dispose().catch(() => {});
  }

  private getActiveTab(): TabInternalState {
    const tab = this.tabs.get(this.activeTabId);
    if (!tab) {
      // Fallback
      return this.tabs.values().next().value!;
    }
    return tab;
  }

  private detectVerificationChallengeForTab(tab: TabInternalState) {
    const lowerBody = (tab.cleanedText || '').toLowerCase();
    const hasVerifyKeywords =
      lowerBody.includes('código de verificação') ||
      lowerBody.includes('código de confirmação') ||
      lowerBody.includes('insira o código') ||
      lowerBody.includes('verificação por email') ||
      lowerBody.includes('verificação em duas etapas') ||
      lowerBody.includes('código enviado') ||
      lowerBody.includes('verification code') ||
      lowerBody.includes('enter the code') ||
      lowerBody.includes('enter the 6-digit') ||
      lowerBody.includes('check your email') ||
      lowerBody.includes('we sent a code') ||
      lowerBody.includes('security code') ||
      lowerBody.includes('two-factor') ||
      lowerBody.includes('authenticator code') ||
      lowerBody.includes('one-time password') ||
      lowerBody.includes('otp');

    const verifyInput = tab.interactiveElements.find(el => {
      if (el.tag !== 'input' || el.type === 'hidden') return false;
      const n = (el.name || '').toLowerCase();
      const p = (el.placeholder || '').toLowerCase();
      const a = (el.ariaLabel || '').toLowerCase();
      return (
        n.includes('code') || n.includes('otp') || n.includes('token') || n.includes('pin') || n.includes('verify') ||
        p.includes('code') || p.includes('código') || p.includes('123456') || p.includes('otp') ||
        a.includes('code') || a.includes('código')
      );
    });

    if (hasVerifyKeywords && verifyInput) {
      const isSms = lowerBody.includes('sms') || lowerBody.includes('telemóvel') || lowerBody.includes('telefone') || lowerBody.includes('phone');
      const isEmail = lowerBody.includes('email') || lowerBody.includes('e-mail') || lowerBody.includes('correio');
      tab.verificationChallenge = {
        detected: true,
        type: isSms ? 'sms' : isEmail ? 'email' : '2fa',
        prompt: isSms
          ? 'A plataforma enviou um código de confirmação por SMS para o seu número.'
          : isEmail
          ? 'A plataforma enviou um código de confirmação para o seu endereço de email.'
          : 'Verificação de dois passos (2FA) necessária. Insira o código da sua app de autenticação ou email.',
        fieldId: verifyInput.id,
        fieldName: verifyInput.name || 'code',
      };
    } else {
      tab.verificationChallenge = undefined;
    }
  }

  private applyChromiumSnapshot(tab: TabInternalState, snap: ChromiumRenderSnapshot) {
    tab.url = snap.url || tab.url;
    tab.title = (snap.title || tab.title || 'Página Web').slice(0, 140);
    tab.statusCode = snap.statusCode || 200;
    tab.html = snap.html || tab.html;
    tab.screenshotBase64 = snap.screenshotBase64 || undefined;
    tab.viewportWidth = snap.viewportWidth;
    tab.viewportHeight = snap.viewportHeight;
    tab.themeColor = snap.themeColor || '#ffffff';
    tab.colorScheme = snap.colorScheme || 'light';
    tab.isChromiumRendered = Boolean(snap.screenshotBase64);
    tab.iframeBoxes = snap.iframeBoxes || [];
    tab.capturedMedia = snap.capturedMedia || [];
    tab.scrollY = snap.scrollY;
    tab.maxScrollY = snap.maxScrollY;
    tab.cleanedText = sanitizeUntrustedWebText(snap.cleanedText || '', 15000).text;
    tab.metaDescription = sanitizeUntrustedWebText(snap.metaDescription || '', 500).text;
    tab.headings = (snap.headings || []).map((h) => sanitizeUntrustedWebText(h, 160).text);
    tab.interactiveElements = snap.interactiveElements;
    tab.captchaDetected = this.detectCaptchaChallenge(tab.html, tab.statusCode);
    this.detectVerificationChallengeForTab(tab);
  }

  public async openUrl(
    rawUrl: string,
    inNewTab: boolean = false,
    viewport?: Partial<ChromiumViewport>
  ): Promise<BrowserObservation> {
    if (inNewTab) {
      this.createTab(rawUrl);
    }

    const tab = this.getActiveTab();
    tab.hibernated = false;
    tab.lastActiveAt = Date.now();
    let targetUrl = rawUrl.trim();
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://') && !targetUrl.startsWith('about:')) {
      targetUrl = 'https://' + targetUrl;
    }

    // Enforce HTTPS-First mode (automatic HTTP -> HTTPS upgrade on non-local hosts)
    try {
      const prefs = loadProState(this.sessionId).browserPrefs;
      if (prefs.httpsFirst && targetUrl.startsWith('http://')) {
        const parsedHttp = new URL(targetUrl);
        if (parsedHttp.hostname !== 'localhost' && parsedHttp.hostname !== '127.0.0.1') {
          parsedHttp.protocol = 'https:';
          targetUrl = parsedHttp.toString();
          this.chromium.recordHttpsUpgrade();
        }
      }
    } catch {}

    tab.isLoading = true;
    try {
      if (targetUrl === 'about:blank' || targetUrl === 'https://about:blank') {
        tab.url = 'about:blank';
        tab.title = tab.incognito ? 'Aba Privada' : 'Nova Aba';
        tab.html = this.getBrowserWorkspacePage('', []);
        tab.screenshotBase64 = undefined;
        tab.isChromiumRendered = false;
        tab.themeColor = '#ffffff';
        tab.colorScheme = 'light';
        tab.statusCode = 200;
        tab.captchaDetected = false;
        this.parseTabHtml(tab);
        this.recordHistory(tab, targetUrl);
        return this.getObservation();
      }

      // Enforce SSRF & per-site security policy on external URLs
      if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
        await assertSafePublicUrl(targetUrl);
        const policy = evaluateSitePolicy(this.sessionId, targetUrl);
        if (policy.verdict === 'block') {
          this.chromium.recordBlockedThreat(targetUrl);
          tab.url = targetUrl;
          tab.statusCode = 403;
          tab.title = 'Acesso Bloqueado · Proteção Morph';
          tab.screenshotBase64 = undefined;
          tab.isChromiumRendered = false;
          tab.themeColor = '#09090b';
          tab.colorScheme = 'dark';
          const reasonSafe = (policy.reason || 'Domínio bloqueado pelas tuas regras de segurança.').replace(/</g, '&lt;');
          const urlSafe = targetUrl.replace(/</g, '&lt;');
          tab.html = `<!DOCTYPE html><html lang="pt"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Site Bloqueado</title><style>body{font-family:-apple-system,sans-serif;background:#09090b;color:#f4f4f5;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;margin:0}.card{max-width:520px;width:100%;background:#171717;border:1px solid #27272a;border-radius:16px;padding:28px}.badge{display:inline-block;font-size:12px;font-weight:600;color:#f87171;margin-bottom:10px}.url{font-family:monospace;font-size:12px;color:#a1a1aa;background:#09090b;border:1px solid #27272a;padding:10px 12px;border-radius:8px;word-break:break-all;margin:14px 0}p{font-size:14px;color:#d4d4d8;line-height:1.55}</style></head><body><div class="card"><div class="badge">Proteção de Navegação Morph</div><h2>Ligação bloqueada por segurança</h2><div class="url">${urlSafe}</div><p>${reasonSafe}</p></div></body></html>`;
          this.parseTabHtml(tab);
          return this.getObservation();
        }
      }

      // Check if this is a web search query
      if (targetUrl.startsWith('about:search') || (targetUrl.includes('google.') && targetUrl.includes('/search'))) {
        let q = '';
        try {
          const u = new URL(targetUrl.replace('about:search', 'https://search.local'));
          q = u.searchParams.get('q') || '';
        } catch {
          q = targetUrl;
        }
        tab.url = `about:search?q=${encodeURIComponent(q)}`;
        tab.title = `${q} • Pesquisa Web`;
        const realResults = await SearchEngine.search(q);
        tab.html = this.getBrowserWorkspacePage(q, realResults);
        tab.screenshotBase64 = undefined;
        tab.isChromiumRendered = false;
        tab.themeColor = '#0f1012';
        tab.colorScheme = 'dark';
        tab.statusCode = 200;
        tab.captchaDetected = false;
        this.parseTabHtml(tab);
        this.recordHistory(tab, tab.url);
        return this.getObservation();
      }

      this.syncShieldFromProPrefs();
      await this.enforceLowMemoryHibernation(tab.id);

      // Try real headless Chromium first so dynamic JS SPAs render faithfully in the matching viewport
      try {
        const snap = await this.chromium.navigate(tab.id, targetUrl, viewport, {
          incognito: Boolean(tab.incognito),
        });
        this.applyChromiumSnapshot(tab, snap);
        this.recordHistory(tab, tab.url);

        if (!tab.incognito) {
          const hasPasswordOrInput = snap.interactiveElements.some(
            (el) => el.type === 'password' || (el.tag === 'input' && (el.type === 'email' || (el.name || '').toLowerCase().includes('email') || (el.name || '').toLowerCase().includes('user')))
          );
          if (hasPasswordOrInput) {
            await this.checkAndAutofillTab(tab.id, tab.url).catch(() => {});
          }
          this.emitSessionSyncNeeded('navigation');
        }
        return this.getObservation();
      } catch (chromiumErr: any) {
        console.warn('[BrowserEngine] Chromium navigate fallback to HTTP fetch:', chromiumErr?.message || chromiumErr);
      }

      const result = await this.executeHttpRequest(targetUrl, 'GET');
      tab.statusCode = result.status;
      tab.url = result.url;
      tab.html = result.html;
      tab.screenshotBase64 = undefined;
      tab.isChromiumRendered = false;
      tab.scrollY = 0;

      // Detect Captcha / Cloudflare / Arkose / OctoCaptcha Challenge (PT & EN)
      tab.captchaDetected = this.detectCaptchaChallenge(tab.html, tab.statusCode);

      this.parseTabHtml(tab);
      this.recordHistory(tab, tab.url);
    } catch (err: any) {
      tab.statusCode = 500;
      tab.title = 'Erro ao carregar página';
      tab.screenshotBase64 = undefined;
      tab.isChromiumRendered = false;
      tab.themeColor = '#0f1012';
      tab.colorScheme = 'dark';
      tab.html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Erro de Rede</title><style>body{font-family:-apple-system,sans-serif;padding:32px;background:#0f1012;color:#f87171;line-height:1.6;}</style></head><body><h2>Não foi possível aceder ao site</h2><p>${err.message}</p></body></html>`;
      this.parseTabHtml(tab);
    } finally {
      tab.isLoading = false;
    }

    return this.getObservation();
  }

  private recordHistory(tab: TabInternalState, url: string) {
    if (tab.history[tab.historyIndex] !== url) {
      tab.history = tab.history.slice(0, tab.historyIndex + 1);
      tab.history.push(url);
      tab.historyIndex = tab.history.length - 1;
    }
    if (!tab.incognito && (url.startsWith('http://') || url.startsWith('https://'))) {
      addHistoryEntry(this.sessionId, {
        url,
        title: tab.title,
        incognito: tab.incognito,
      });
    }
  }

  public async goBack(viewport?: Partial<ChromiumViewport>): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    if (tab.isChromiumRendered && tab.historyIndex > 0) {
      try {
        if (viewport) await this.chromium.setViewport(viewport);
        const snap = await this.chromium.goBack(tab.id);
        tab.historyIndex--;
        this.applyChromiumSnapshot(tab, snap);
        return this.getObservation();
      } catch {}
    }
    if (tab.historyIndex > 0) {
      tab.historyIndex--;
      const targetUrl = tab.history[tab.historyIndex];
      return this.openUrl(targetUrl, false, viewport);
    }
    return this.getObservation();
  }

  public async goForward(viewport?: Partial<ChromiumViewport>): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    if (tab.isChromiumRendered && tab.historyIndex < tab.history.length - 1) {
      try {
        if (viewport) await this.chromium.setViewport(viewport);
        const snap = await this.chromium.goForward(tab.id);
        tab.historyIndex++;
        this.applyChromiumSnapshot(tab, snap);
        return this.getObservation();
      } catch {}
    }
    if (tab.historyIndex < tab.history.length - 1) {
      tab.historyIndex++;
      const targetUrl = tab.history[tab.historyIndex];
      return this.openUrl(targetUrl, false, viewport);
    }
    return this.getObservation();
  }

  public async reload(viewport?: Partial<ChromiumViewport>): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    if (tab.isChromiumRendered) {
      try {
        if (viewport) await this.chromium.setViewport(viewport);
        const snap = await this.chromium.reload(tab.id);
        this.applyChromiumSnapshot(tab, snap);
        return this.getObservation();
      } catch {}
    }
    return this.openUrl(tab.url, false, viewport);
  }

  public async scroll(
    direction: 'up' | 'down',
    amount: number = 400,
    viewport?: Partial<ChromiumViewport>
  ): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    if (tab.isChromiumRendered) {
      try {
        const snap = await this.chromium.scroll(tab.id, direction, amount, viewport);
        this.applyChromiumSnapshot(tab, snap);
        return this.getObservation();
      } catch {}
    }
    if (direction === 'down') {
      tab.scrollY = Math.min(tab.maxScrollY, tab.scrollY + amount);
    } else {
      tab.scrollY = Math.max(0, tab.scrollY - amount);
    }
    return this.getObservation();
  }

  public async setViewport(viewport?: Partial<ChromiumViewport>): Promise<void> {
    if (viewport) {
      await this.chromium.setViewport(viewport);
    }
  }

  public async resizeViewport(viewport?: Partial<ChromiumViewport>): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    if (viewport && tab.isChromiumRendered) {
      try {
        const snap = await this.chromium.resizeTabViewport(tab.id, viewport);
        if (snap) {
          this.applyChromiumSnapshot(tab, snap);
        }
      } catch (err) {
        console.warn('[BrowserEngine] resizeViewport error:', err);
      }
    } else if (viewport) {
      await this.chromium.setViewport(viewport);
    }
    return this.getObservation();
  }

  private isInternalBrowserUrl(url?: string): boolean {
    const clean = String(url || '').trim();
    if (!clean || clean === 'about:blank' || clean.startsWith('about:')) {
      return true;
    }
    try {
      const parsed = new URL(clean);
      const host = parsed.hostname.toLowerCase();
      return /^(?:www\.)?google\.[a-z.]+$/i.test(host) && parsed.pathname === '/search';
    } catch {
      return false;
    }
  }

  public isPointInsideIframe(
    x: number,
    y: number,
    sourceViewport?: Partial<ChromiumViewport>
  ): boolean {
    const tab = this.getActiveTab();
    const boxes = tab.iframeBoxes || [];
    if (boxes.length === 0) return false;
    const dstW = tab.viewportWidth || 1180;
    const dstH = tab.viewportHeight || 820;
    const srcW = Number(sourceViewport?.width) > 0 ? Number(sourceViewport?.width) : dstW;
    const srcH = Number(sourceViewport?.height) > 0 ? Number(sourceViewport?.height) : dstH;
    const scaledX = (x / srcW) * dstW;
    const scaledY = (y / srcH) * dstH;
    return boxes.some(
      (b) =>
        scaledX >= b.x - 2 &&
        scaledX <= b.x + b.width + 2 &&
        scaledY >= b.y - 2 &&
        scaledY <= b.y + b.height + 2
    );
  }

  public async clickAtCoordinates(
    x: number,
    y: number,
    viewport?: Partial<ChromiumViewport>,
    sourceViewport?: Partial<ChromiumViewport>
  ): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    if (tab.isChromiumRendered) {
      try {
        const snap = await this.chromium.clickAt(tab.id, x, y, viewport, sourceViewport);
        this.applyChromiumSnapshot(tab, snap);
        this.recordHistory(tab, tab.url);
        this.setLastAction(undefined, undefined, `Clique em (${Math.round(x)}, ${Math.round(y)})`);
      } catch (err) {
        console.warn('[BrowserEngine] clickAtCoordinates error:', err);
      }
    }
    return this.getObservation();
  }

  /**
   * Visits a platform/URL silently inside an isolated background Chromium tab
   * WITHOUT altering the user's active visible tab or exposing it in Visualizar.
   */
  public async runSilentBackgroundVisit(rawUrl: string): Promise<{
    url: string;
    title: string;
    statusCode: number;
    textSnippet: string;
    capturedMedia: CapturedMediaItem[];
    requiresAuth: boolean;
    authHint?: string;
    engine: 'chromium' | 'http';
  }> {
    let targetUrl = rawUrl.trim();
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      targetUrl = 'https://' + targetUrl;
    }
    await assertSafePublicUrl(targetUrl);

    let hostKey = 'site';
    try {
      hostKey = new URL(targetUrl).hostname.replace(/^www\./, '').replace(/[^a-z0-9]/gi, '_').slice(0, 32);
    } catch {}
    const bgTabId = `bg_silent_${hostKey}`;

    try {
      const snap = await this.chromium.navigate(bgTabId, targetUrl, { width: 1280, height: 800 });
      const cleanBgText = sanitizeUntrustedWebText(snap.cleanedText || '', 1200).text;
      const lowerText = `${snap.title} ${cleanBgText}`.toLowerCase();
      const lowerUrl = (snap.url || targetUrl).toLowerCase();

      const requiresAuth =
        lowerUrl.includes('/login') ||
        lowerUrl.includes('/signin') ||
        lowerUrl.includes('checkpoint') ||
        lowerText.includes('log in') ||
        lowerText.includes('iniciar sessão') ||
        lowerText.includes('entrar no facebook') ||
        lowerText.includes('digitalize o código qr') ||
        lowerText.includes('scan qr') ||
        lowerText.includes('verify you are human') ||
        lowerText.includes('sign in to confirm');

      let authHint: string | undefined;
      if (lowerUrl.includes('whatsapp.com') || lowerText.includes('qr')) {
        authHint = 'O WhatsApp Web exige emparelhamento por Código QR no dispositivo móvel ou número de telefone.';
      } else if (requiresAuth) {
        authHint = 'A plataforma apresentou barreira de login, verificação humana ou 2FA para conteúdos privados / publicações.';
      }

      return {
        url: snap.url || targetUrl,
        title: sanitizeUntrustedWebText(snap.title || targetUrl, 180).text,
        statusCode: snap.statusCode || 200,
        textSnippet: cleanBgText,
        capturedMedia: snap.capturedMedia || [],
        requiresAuth,
        authHint,
        engine: 'chromium',
      };
    } catch {
      const res = await this.executeHttpRequest(targetUrl, 'GET');
      const $ = cheerio.load(res.html);
      const title = sanitizeUntrustedWebText(($('title').first().text() || res.url).trim(), 180).text;
      const ogVideo = $('meta[property="og:video"], meta[property="og:video:url"]').attr('content');
      const capturedMedia: CapturedMediaItem[] = ogVideo && ogVideo.startsWith('http')
        ? [{ url: ogVideo, mimeType: 'video/mp4', kind: 'video', title }]
        : [];
      stripHiddenDomNodes($);
      const clean = sanitizeUntrustedWebText($('body').text().replace(/\s+/g, ' ').trim(), 1200).text;
      const low = `${title} ${clean}`.toLowerCase();
      const requiresAuth =
        res.status === 401 ||
        res.status === 403 ||
        low.includes('log in') ||
        low.includes('iniciar sessão') ||
        low.includes('sign in');

      return {
        url: res.url,
        title,
        statusCode: res.status,
        textSnippet: clean,
        capturedMedia,
        requiresAuth,
        authHint: requiresAuth
          ? 'A plataforma exigiu autenticação ou proteção anti-bot nesta ligação direta.'
          : undefined,
        engine: 'http',
      };
    }
  }

  public async fillLiveForm(fields: Record<string, string>, submit: boolean = true): Promise<{ filledCount: number; observation: BrowserObservation }> {
    const tab = this.getActiveTab();
    if (tab.isChromiumRendered) {
      try {
        const res = await this.chromium.fillFormFields(tab.id, fields, submit);
        this.applyChromiumSnapshot(tab, res.snapshot);
        this.recordHistory(tab, tab.url);
        this.setLastAction(undefined, undefined, submit ? 'Formulário preenchido e enviado' : 'Campos preenchidos');

        // Auto-capture credentials into Encrypted Cloud Vault when form contains email/user + password
        if (!tab.incognito && tab.url.startsWith('http')) {
          const emailVal = fields.email || fields.username || fields.user || fields.login || '';
          const passVal = fields.password || fields.senha || fields.pass || '';
          if (emailVal && passVal && loadProState(this.sessionId).browserPrefs.autoSaveCredentials !== false) {
            try {
              const saved = saveCredentialToVault({
                sessionId: this.sessionId,
                ownerId: this.sessionId,
                urlOrDomain: tab.url,
                label: tab.title || extractRootDomain(tab.url),
                usernameOrEmail: String(emailVal),
                password: String(passVal),
                trusted: true,
              });
              this.emitBackgroundEvent({
                type: 'vault_credential_saved',
                data: { envelope: saved.envelope, meta: saved.meta },
              });
            } catch {}
          }
          this.emitSessionSyncNeeded('form_submit');
        }

        return { filledCount: res.filledCount, observation: this.getObservation() };
      } catch (err) {
        console.warn('[BrowserEngine] fillLiveForm Chromium error:', err);
      }
    }

    let filledCount = 0;
    for (const [k, v] of Object.entries(fields)) {
      const target = tab.interactiveElements.find(
        e => e.id === k || e.name === k || (e.placeholder || '').toLowerCase().includes(k.toLowerCase()) || (e.type || '').toLowerCase() === k.toLowerCase()
      );
      if (target) {
        await this.typeText(target.id, String(v), false);
        filledCount++;
      }
    }
    return { filledCount, observation: this.getObservation() };
  }

  public async clickElement(
    elementId: string,
    viewport?: Partial<ChromiumViewport>
  ): Promise<{ success: boolean; message: string; observation: BrowserObservation }> {
    const tab = this.getActiveTab();
    const el = tab.interactiveElements.find(e => e.id === elementId);
    if (!el) {
      return {
        success: false,
        message: `Elemento #${elementId} não encontrado na página atual.`,
        observation: this.getObservation(),
      };
    }

    const label = el.text || el.ariaLabel || el.tag;
    this.setLastAction(elementId, label, `Clique em "${label.slice(0, 40)}"`);

    if (tab.isChromiumRendered) {
      try {
        if (viewport) await this.chromium.setViewport(viewport);
        const res = await this.chromium.clickElement(tab.id, elementId);
        this.applyChromiumSnapshot(tab, res.snapshot);
        this.recordHistory(tab, tab.url);
        if (res.clicked) {
          this.setLastAction(undefined, label, `Clicou em "${label.slice(0, 40)}"`);
          return {
            success: true,
            message: `Clicou em "${label}" (#${elementId}) em ${tab.url}`,
            observation: this.getObservation(),
          };
        }
      } catch {}
    }

    if (el.href) {
      const resolved = this.resolveUrl(el.href, tab.url);
      await this.openUrl(resolved, false, viewport);
      this.setLastAction(undefined, label, `Navegou via "${label.slice(0, 40)}"`);
      return {
        success: true,
        message: `Clicou em "${label}" (#${elementId}) e abriu ${resolved}`,
        observation: this.getObservation(),
      };
    }

    return {
      success: true,
      message: `Elemento "${label}" (#${elementId}) acionado.`,
      observation: this.getObservation(),
    };
  }

  /**
   * Robust HTTP requester that manually follows redirects (301, 302, 303, 307, 308)
   * while saving cookies across hops and maintaining session tokens (avoids 404/202 signup errors).
   */
  private async executeHttpRequest(
    initialUrl: string,
    initialMethod: 'GET' | 'POST' = 'GET',
    initialBody?: string,
    contentType: string = 'application/x-www-form-urlencoded'
  ): Promise<{ url: string; status: number; statusText: string; html: string }> {
    let currentUrl = initialUrl;
    let currentMethod = initialMethod;
    let currentBody = initialBody;
    let redirectsCount = 0;
    const maxRedirects = 8;

    while (redirectsCount < maxRedirects) {
      await assertSafePublicUrl(currentUrl);
      const cookieHeader = this.getCookieHeader(currentUrl);
      const urlObj = new URL(currentUrl);
      const prefs = loadProState(this.sessionId).browserPrefs;
      const acceptLang =
        Array.isArray(prefs.preferredLanguages) && prefs.preferredLanguages.length > 0
          ? prefs.preferredLanguages.slice(0, 4).join(',')
          : 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7';

      const headers: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': acceptLang,
        ...(prefs.doNotTrack ? { 'DNT': '1', 'Sec-GPC': '1' } : {}),
        'Sec-Ch-Ua': '"Chromium";v="134", "Google Chrome";v="134", "Not:A-Brand";v="24"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"Windows"',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': redirectsCount > 0 ? 'same-origin' : 'none',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1',
      };

      if (cookieHeader && !(prefs.thirdPartyCookies === 'block' && redirectsCount > 0 && new URL(initialUrl).hostname !== urlObj.hostname)) {
        headers['Cookie'] = cookieHeader;
      }

      if (currentMethod === 'POST') {
        headers['Content-Type'] = contentType;
        headers['Origin'] = urlObj.origin;
        headers['Referer'] = currentUrl;
      } else if (redirectsCount > 0) {
        headers['Referer'] = initialUrl;
      }

      let response: Response;
      try {
        response = await fetch(currentUrl, {
          method: currentMethod,
          headers,
          body: currentMethod === 'POST' ? currentBody : undefined,
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
        });
      } catch (fetchErr: any) {
        const isTimeout = fetchErr?.name === 'TimeoutError' || String(fetchErr).includes('timeout');
        const errorDesc = isTimeout
          ? 'Tempo limite de resposta excedido (8 segundos). O servidor de destino não respondeu a tempo ou bloqueou a requisição direta.'
          : (fetchErr?.message || 'Falha de conexão com o servidor remoto.');

        return {
          url: currentUrl,
          status: isTimeout ? 408 : 502,
          statusText: isTimeout ? 'Request Timeout' : 'Bad Gateway',
          html: `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Diagnóstico de Conexão • Morph Browser</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f1012;
      color: #f3f4f6;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .diag-card {
      background: #18191c;
      border: 1px solid #27282d;
      border-radius: 16px;
      max-width: 560px;
      width: 100%;
      padding: 32px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.4);
    }
    .badge {
      display: inline-block;
      background: rgba(239, 68, 68, 0.15);
      color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.3);
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      margin-bottom: 16px;
    }
    h2 { font-size: 20px; font-weight: 600; margin-bottom: 8px; color: #fff; }
    .url-box {
      background: #111214;
      border: 1px solid #27282d;
      padding: 10px 14px;
      border-radius: 8px;
      font-family: monospace;
      font-size: 12px;
      color: #10b981;
      word-break: break-all;
      margin: 16px 0;
    }
    .reason {
      font-size: 13.5px;
      color: #9ca3af;
      line-height: 1.6;
      margin-bottom: 24px;
    }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn-reload {
      background: #10b981; color: #fff; border: none; padding: 10px 18px;
      border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer;
    }
    .btn-external {
      background: #27282d; color: #e5e7eb; border: 1px solid #374151; padding: 10px 18px;
      border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="diag-card">
    <div class="badge">Diagnóstico de Acesso</div>
    <h2>Não foi possível carregar a plataforma</h2>
    <div class="url-box">${currentUrl}</div>
    <div class="reason">
      <strong>O que realmente falhou:</strong><br/>
      ${errorDesc}
    </div>
    <div class="actions">
      <button class="btn-reload" onclick="location.reload();">Tentar Novamente</button>
      <button class="btn-external" onclick="window.parent.postMessage({ type: 'MORPH_BACK' }, '*');">Voltar atrás</button>
    </div>
  </div>
</body>
</html>`,
        };
      }

      // Extract and save Set-Cookie headers from this response hop
      const rawSetCookie = (response.headers as any).getSetCookie
        ? (response.headers as any).getSetCookie()
        : response.headers.get('set-cookie');
      this.storeCookies(currentUrl, rawSetCookie);

      const status = response.status;
      const isRedirect = [301, 302, 303, 307, 308].includes(status);

      if (isRedirect) {
        const location = response.headers.get('location');
        if (location) {
          redirectsCount++;
          const nextUrl = new URL(location, currentUrl).href;
          currentUrl = nextUrl;

          // 301, 302, 303 must switch to GET according to HTTP specification
          if ([301, 302, 303].includes(status)) {
            currentMethod = 'GET';
            currentBody = undefined;
          }
          continue;
        }
      }

      // Not a redirect or no location header: return final page body
      const html = await response.text();
      return {
        url: currentUrl,
        status: response.status,
        statusText: response.statusText,
        html,
      };
    }

    throw new Error('Limite de redirecionamentos atingido ao processar pedido.');
  }

  /**
   * Submits a form (POST or GET) through the proxy while preserving cookies, sessions,
   * hidden CSRF tokens, and following redirects.
   */
  public async submitForm(options: {
    action: string;
    method?: 'GET' | 'POST';
    fields: Record<string, string | string[]>;
    targetTabId?: string;
  }): Promise<BrowserObservation> {
    const tab = options.targetTabId ? (this.tabs.get(options.targetTabId) || this.getActiveTab()) : this.getActiveTab();
    tab.isLoading = true;

    try {
      const method = (options.method || 'POST').toUpperCase() as 'GET' | 'POST';
      const resolvedAction = this.resolveUrl(options.action, tab.url);

      if (method === 'GET') {
        const u = new URL(resolvedAction);
        Object.entries(options.fields).forEach(([k, v]) => {
          if (Array.isArray(v)) {
            v.forEach(val => u.searchParams.append(k, String(val)));
          } else {
            u.searchParams.set(k, String(v));
          }
        });
        return await this.openUrl(u.href);
      }

      // Build x-www-form-urlencoded payload
      const params = new URLSearchParams();
      Object.entries(options.fields).forEach(([k, v]) => {
        if (Array.isArray(v)) {
          v.forEach(val => params.append(k, String(val)));
        } else {
          params.append(k, String(v));
        }
      });

      const bodyString = params.toString();
      const result = await this.executeHttpRequest(
        resolvedAction,
        'POST',
        bodyString,
        'application/x-www-form-urlencoded'
      );

      tab.statusCode = result.status;
      tab.url = result.url;
      tab.html = result.html;
      tab.scrollY = 0;

      // Detect Captcha / Arkose / Anti-Bot wall
      tab.captchaDetected = this.detectCaptchaChallenge(tab.html, tab.statusCode);

      this.parseTabHtml(tab);
      this.recordHistory(tab, tab.url);
    } catch (err: any) {
      tab.statusCode = 500;
      tab.title = 'Erro ao submeter formulário';
      tab.html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Erro de Submissão</title><style>body{font-family:-apple-system,sans-serif;padding:32px;color:#c00;line-height:1.6;}</style></head><body><h2>Falha na Submissão</h2><p>${err.message}</p></body></html>`;
      this.parseTabHtml(tab);
    } finally {
      tab.isLoading = false;
    }

    return this.getObservation();
  }

  /**
   * Injects and submits a verification code (SMS/Email OTP) into the active challenge input.
   */
  public async submitVerificationCode(code: string, tabId?: string): Promise<BrowserObservation> {
    const tab = tabId ? (this.tabs.get(tabId) || this.getActiveTab()) : this.getActiveTab();
    if (tab.verificationChallenge?.fieldId) {
      await this.typeText(tab.verificationChallenge.fieldId, code, true);
    } else {
      const codeField = tab.interactiveElements.find(e => {
        if (e.tag !== 'input' || e.type === 'hidden') return false;
        const name = (e.name || '').toLowerCase();
        return name.includes('code') || name.includes('otp') || name.includes('pin') || name.includes('verify');
      });
      if (codeField) {
        await this.typeText(codeField.id, code, true);
      }
    }
    return this.getObservation();
  }

  public async typeText(elementId: string, text: string, submit: boolean = false): Promise<{ success: boolean; message: string; observation: BrowserObservation }> {
    const tab = this.getActiveTab();

    // If typing on a Chromium-rendered live page, drive real Playwright DOM & keyboard
    const isInternalPage = this.isInternalBrowserUrl(tab.url);
    if (tab.isChromiumRendered && !isInternalPage) {
      try {
        const res = await this.chromium.typeText(tab.id, elementId, text, submit);
        const prevUrl = tab.url;
        this.applyChromiumSnapshot(tab, res.snapshot);
        if (tab.url && tab.url !== prevUrl) {
          this.recordHistory(tab, tab.url);
        }
        this.setLastAction(elementId, undefined, submit ? 'Texto inserido e submetido' : 'Texto inserido');
        return {
          success: res.typed,
          message: res.typed
            ? submit
              ? `Digitou no campo #${elementId} e submeteu na página real.`
              : `Digitou no campo #${elementId} na página real.`
            : `Campo #${elementId} não encontrado na página ativa.`,
          observation: this.getObservation(),
        };
      } catch (err) {
        console.warn('[BrowserEngine] Chromium typeText failed:', err);
      }
    }

    const el = tab.interactiveElements.find(e => e.id === elementId);
    if (!el) {
      return {
        success: false,
        message: `Elemento #${elementId} não encontrado.`,
        observation: this.getObservation(),
      };
    }

    // Persist typed value in the tab DOM HTML
    try {
      const $ = cheerio.load(tab.html);
      const targetElem = $(`[data-morph-id="${elementId}"]`);
      if (targetElem.length > 0) {
        targetElem.val(text);
        targetElem.attr('value', text);
        tab.html = $.html();
      }
    } catch {}
    el.value = text;

    // If typing into search bar and submitting on Google or about:blank, navigate to real search results
    const isGooglePage = tab.url.includes('google.') || tab.url === 'about:blank';
    if ((submit || el.name === 'q' || el.role === 'search') && isGooglePage) {
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(text)}`;
      await this.openUrl(searchUrl);
      return {
        success: true,
        message: `Digitou "${text}" e pesquisou na web.`,
        observation: this.getObservation(),
      };
    }

    // If submit is requested on a normal site form (e.g. signup, login, code submission)
    if (submit) {
      try {
        const $ = cheerio.load(tab.html);
        const targetElem = $(`[data-morph-id="${elementId}"]`);
        const form = targetElem.closest('form');
        if (form.length > 0) {
          const action = form.attr('action') || tab.url;
          const method = (form.attr('method') || 'POST').toUpperCase() as 'GET' | 'POST';
          const fields: Record<string, string> = {};

          form.find('input, select, textarea').each((_, inp) => {
            const $inp = $(inp);
            const name = $inp.attr('name');
            if (name) {
              const val = $inp.attr('data-morph-id') === elementId ? text : ($inp.val() || $inp.attr('value') || '');
              fields[name] = String(val);
            }
          });

          await this.submitForm({ action, method, fields });
          return {
            success: true,
            message: `Digitou "${text}" e submeteu o formulário.`,
            observation: this.getObservation(),
          };
        }
      } catch (err: any) {
        console.warn('[typeText] Error auto-submitting form:', err);
      }
    }

    return {
      success: true,
      message: `Digitou "${text}" no campo #${elementId}.`,
      observation: this.getObservation(),
    };
  }

  private detectCaptchaChallenge(html: string, statusCode: number): boolean {
    const raw = html || '';
    const withoutMeta = raw.replace(/<meta[^>]*>/gi, '');
    const lowerNoMeta = withoutMeta.toLowerCase();
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const titleLower = (titleMatch?.[1] || '').toLowerCase();
    const bodyOnlyLower = withoutMeta
      .replace(/<head[\s\S]*?<\/head>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .toLowerCase();

    if (
      titleLower.includes('just a moment') ||
      titleLower.includes('attention required') ||
      titleLower.includes('access denied')
    ) {
      return true;
    }

    const activeWallVendor =
      lowerNoMeta.includes('captcha-delivery.com') ||
      lowerNoMeta.includes('cf-challenge') ||
      lowerNoMeta.includes('cloudflare turnstile') ||
      lowerNoMeta.includes('pardon our interruption') ||
      lowerNoMeta.includes('please enable js and disable any ad blocker') ||
      (lowerNoMeta.includes('datadome') && (statusCode === 403 || statusCode === 429 || bodyOnlyLower.length < 1500)) ||
      (lowerNoMeta.includes('perimeterx') && (statusCode === 403 || statusCode === 429 || bodyOnlyLower.length < 1500));

    if (activeWallVendor) return true;

    const ptOrEnRobotText =
      bodyOnlyLower.includes('não a um robot') ||
      bodyOnlyLower.includes('nao a um robot') ||
      bodyOnlyLower.includes('not a robot') ||
      bodyOnlyLower.includes('deslize para a direita') ||
      bodyOnlyLower.includes('proteger seu acesso') ||
      bodyOnlyLower.includes('protect your access') ||
      bodyOnlyLower.includes('arkoselabs') ||
      bodyOnlyLower.includes('octocaptcha') ||
      bodyOnlyLower.includes('funcaptcha') ||
      bodyOnlyLower.includes('g-recaptcha') ||
      bodyOnlyLower.includes('h-captcha') ||
      bodyOnlyLower.includes('cf-turnstile') ||
      (bodyOnlyLower.includes('verify you are a human') && !bodyOnlyLower.includes('privacy'));

    if (ptOrEnRobotText) return true;

    if (
      (statusCode === 403 || statusCode === 429) &&
      (lowerNoMeta.includes('robot') ||
        lowerNoMeta.includes('captcha') ||
        lowerNoMeta.includes('verificação') ||
        lowerNoMeta.includes('challenge') ||
        lowerNoMeta.includes('enable js'))
    ) {
      return true;
    }

    return false;
  }

  private resolveUrl(relativeOrAbsolute: string, base: string): string {
    try {
      return new URL(relativeOrAbsolute, base).toString();
    } catch {
      return relativeOrAbsolute;
    }
  }

  private parseTabHtml(tab: TabInternalState) {
    const $ = cheerio.load(tab.html);

    tab.title = ($('head title').first().text().trim() || $('title').first().text().trim() || tab.title || 'Página Web').slice(0, 140);
    tab.metaDescription = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';

    tab.headings = [];
    $('h1, h2, h3').each((_, h) => {
      const text = $(h).text().replace(/\s+/g, ' ').trim();
      if (text && text.length < 120 && !tab.headings.includes(text)) {
        tab.headings.push(text);
      }
    });

    const elements: InteractiveElement[] = [];
    let idCounter = 1;

    $('a, button, input, select, textarea, [role="button"], [role="link"], [role="search"]').each((_, elem) => {
      const tag = elem.tagName.toLowerCase();
      const $el = $(elem);
      const morphId = String(idCounter++);
      $el.attr('data-morph-id', morphId);

      const text = $el.text().replace(/\s+/g, ' ').trim().slice(0, 80);
      const role = $el.attr('role');
      const type = $el.attr('type');
      const href = $el.attr('href');
      const placeholder = $el.attr('placeholder');
      const name = $el.attr('name');
      const value = $el.val() || $el.attr('value');
      const ariaLabel = $el.attr('aria-label') || $el.attr('title');

      if (tag === 'a' && !href && !text && !ariaLabel) return;
      if (elements.length < 100) {
        elements.push({
          id: morphId,
          tag,
          text: text || ariaLabel || placeholder || name || `[${tag}]`,
          role,
          type,
          href,
          placeholder,
          name,
          value: value ? String(value) : undefined,
          ariaLabel,
        });
      }
    });

    tab.interactiveElements = elements;
    tab.html = $.html();

    // Clean text clone specifically for agent text processing (strips hidden DOM injection traps)
    const $text = cheerio.load(tab.html);
    stripHiddenDomNodes($text);
    const rawText = $text('body').text().replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
    tab.cleanedText = sanitizeUntrustedWebText(rawText, 15000).text;
    tab.maxScrollY = Math.max(1000, Math.floor(tab.cleanedText.length / 5));

    // Detect Verification Code / SMS / Email OTP / 2FA Challenge
    const lowerHtml = tab.html.toLowerCase();
    const lowerBody = tab.cleanedText.toLowerCase();

    const hasVerifyKeywords =
      lowerBody.includes('código de verificação') ||
      lowerBody.includes('código de confirmação') ||
      lowerBody.includes('insira o código') ||
      lowerBody.includes('verificação por email') ||
      lowerBody.includes('verificação em duas etapas') ||
      lowerBody.includes('código enviado') ||
      lowerBody.includes('verification code') ||
      lowerBody.includes('enter the code') ||
      lowerBody.includes('enter the 6-digit') ||
      lowerBody.includes('check your email') ||
      lowerBody.includes('we sent a code') ||
      lowerBody.includes('security code') ||
      lowerBody.includes('two-factor') ||
      lowerBody.includes('authenticator code') ||
      lowerBody.includes('one-time password') ||
      lowerBody.includes('otp');

    const verifyInput = tab.interactiveElements.find(el => {
      if (el.tag !== 'input' || el.type === 'hidden') return false;
      const n = (el.name || '').toLowerCase();
      const p = (el.placeholder || '').toLowerCase();
      const a = (el.ariaLabel || '').toLowerCase();
      return (
        n.includes('code') || n.includes('otp') || n.includes('token') || n.includes('pin') || n.includes('verify') ||
        p.includes('code') || p.includes('código') || p.includes('123456') || p.includes('otp') ||
        a.includes('code') || a.includes('código')
      );
    });

    if (hasVerifyKeywords && verifyInput) {
      const isSms = lowerBody.includes('sms') || lowerBody.includes('telemóvel') || lowerBody.includes('telefone') || lowerBody.includes('phone');
      const isEmail = lowerBody.includes('email') || lowerBody.includes('e-mail') || lowerBody.includes('correio');
      tab.verificationChallenge = {
        detected: true,
        type: isSms ? 'sms' : isEmail ? 'email' : '2fa',
        prompt: isSms
          ? 'A plataforma enviou um código de confirmação por SMS para o seu número.'
          : isEmail
          ? 'A plataforma enviou um código de confirmação para o seu endereço de email.'
          : 'Verificação de dois passos (2FA) necessária. Insira o código da sua app de autenticação ou email.',
        fieldId: verifyInput.id,
        fieldName: verifyInput.name || 'code',
      };
    } else {
      tab.verificationChallenge = undefined;
    }
  }

  private detectThemeFromHtml(html: string): { themeColor: string; colorScheme: 'light' | 'dark' } {
    const $ = cheerio.load(html);
    const metaTheme = $('meta[name="theme-color"]').attr('content')?.trim();
    const metaScheme = ($('meta[name="color-scheme"]').attr('content') || '').toLowerCase();
    const htmlClass = (($('html').attr('class') || '') + ' ' + ($('body').attr('class') || '')).toLowerCase();
    const bodyStyle = ($('body').attr('style') || '').toLowerCase();

    if (metaTheme && /^#[0-9a-f]{3,8}$/i.test(metaTheme)) {
      const hex = metaTheme.length === 4
        ? '#' + metaTheme[1] + metaTheme[1] + metaTheme[2] + metaTheme[2] + metaTheme[3] + metaTheme[3]
        : metaTheme.slice(0, 7);
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return { themeColor: hex, colorScheme: lum < 0.48 ? 'dark' : 'light' };
    }

    if (
      metaScheme.trim().startsWith('dark') ||
      /\bdark\b/.test(htmlClass) ||
      htmlClass.includes('theme-dark') ||
      bodyStyle.includes('#0') ||
      bodyStyle.includes('#1')
    ) {
      return { themeColor: '#0f1117', colorScheme: 'dark' };
    }

    return { themeColor: '#ffffff', colorScheme: 'light' };
  }

  private computeDetectedForm(tab: TabInternalState): DetectedFormInfo | undefined {
    const isInternal = tab.url === 'about:blank' || tab.url.startsWith('about:');
    if (isInternal) return undefined;

    const ignoredTypes = new Set(['hidden', 'submit', 'button', 'reset', 'checkbox', 'radio', 'file', 'image']);
    const candidates = (tab.interactiveElements || []).filter((el) => {
      if (el.tag !== 'input' && el.tag !== 'textarea' && el.tag !== 'select') return false;
      const t = (el.type || 'text').toLowerCase();
      if (ignoredTypes.has(t)) return false;
      const combo = `${el.name || ''} ${el.placeholder || ''} ${el.ariaLabel || ''} ${el.role || ''}`.toLowerCase();
      if (t === 'search' || el.role === 'search' || el.name === 'q') return false;
      if (combo.includes('search') && !combo.includes('email') && !combo.includes('user')) return false;
      return true;
    });

    if (candidates.length === 0) return undefined;

    const hasAccountOrVerifyField = candidates.some((el) => {
      const t = (el.type || '').toLowerCase();
      const combo = `${el.name || ''} ${el.placeholder || ''} ${el.ariaLabel || ''}`.toLowerCase();
      return (
        t === 'password' ||
        t === 'email' ||
        t === 'tel' ||
        combo.includes('email') ||
        combo.includes('e-mail') ||
        combo.includes('pass') ||
        combo.includes('senha') ||
        combo.includes('code') ||
        combo.includes('código') ||
        combo.includes('otp') ||
        combo.includes('phone') ||
        combo.includes('telem') ||
        combo.includes('nome') ||
        combo.includes('name') ||
        combo.includes('user')
      );
    });

    if (!hasAccountOrVerifyField && candidates.length < 2) {
      return undefined;
    }

    const seenKeys = new Set<string>();
    const fields: DetectedFormInfo['fields'] = [];
    for (const el of candidates) {
      const rawName = el.name || el.id;
      if (!rawName || seenKeys.has(rawName)) continue;
      seenKeys.add(rawName);

      const t = (el.type || (el.tag === 'textarea' ? 'textarea' : 'text')).toLowerCase();
      const combo = `${el.name || ''} ${el.placeholder || ''} ${el.ariaLabel || ''}`.toLowerCase();
      let label = el.ariaLabel || el.placeholder || el.name || 'Campo';
      if (t === 'password' || combo.includes('pass') || combo.includes('senha')) label = 'Palavra-passe';
      else if (t === 'email' || combo.includes('email') || combo.includes('e-mail')) label = 'Email';
      else if (combo.includes('code') || combo.includes('código') || combo.includes('otp')) label = 'Código de verificação';
      else if (t === 'tel' || combo.includes('phone') || combo.includes('telem')) label = 'Telefone';
      else if (combo.includes('first') && combo.includes('name')) label = 'Primeiro nome';
      else if (combo.includes('last') && combo.includes('name')) label = 'Apelido';
      else if (combo.includes('name') || combo.includes('nome')) label = 'Nome';
      else if (combo.includes('user')) label = 'Nome de utilizador';

      fields.push({
        name: rawName,
        label,
        type: t,
        placeholder: el.placeholder,
        required: true,
      });
      if (fields.length >= 6) break;
    }

    if (fields.length === 0) return undefined;

    const cleanUrl = tab.url.split('#')[0].split('?')[0];
    const signature = `${cleanUrl}::${fields.map((f) => `${f.name}:${f.type}`).join('|')}`;
    const hasPass = fields.some((f) => f.type === 'password');
    const hasCode = fields.some((f) => f.label.toLowerCase().includes('código'));

    let host = cleanUrl;
    try {
      host = new URL(tab.url).hostname.replace(/^www\./, '');
    } catch {}

    const title = hasCode
      ? `Código pedido em ${host}`
      : hasPass
      ? `Autenticação em ${host}`
      : `Dados pedidos em ${host}`;
    const prompt = hasCode
      ? `A página ${host} pediu um código de confirmação. Introduz ou dita por voz abaixo:`
      : `A plataforma ${host} está a pedir os teus dados. Preenche ou dita abaixo para enviar automaticamente:`;

    return { signature, title, prompt, fields };
  }

  public getObservation(): BrowserObservation {
    const tab = this.getActiveTab();
    if (!tab.isChromiumRendered && tab.html && tab.url !== 'about:blank') {
      const detectedTheme = this.detectThemeFromHtml(tab.html);
      tab.themeColor = tab.themeColor || detectedTheme.themeColor;
      tab.colorScheme = tab.colorScheme || detectedTheme.colorScheme;
    }

    const scrollPercent = tab.maxScrollY > 0 ? Math.min(100, Math.round((tab.scrollY / tab.maxScrollY) * 100)) : 0;
    const textStart = Math.min(tab.cleanedText.length, Math.floor((tab.scrollY / (tab.maxScrollY || 1)) * tab.cleanedText.length));
    const visibleSnippet = tab.cleanedText.slice(textStart, textStart + 2500);

    const tabsSummary: BrowserTab[] = Array.from(this.tabs.values()).map(t => ({
      id: t.id,
      url: t.url,
      title: t.title,
      statusCode: t.statusCode,
      isLoading: t.isLoading,
      canGoBack: t.historyIndex > 0,
      canGoForward: t.historyIndex < t.history.length - 1,
      incognito: Boolean(t.incognito),
      hibernated: Boolean(t.hibernated),
      lastActiveAt: t.lastActiveAt,
    }));

    let activeSearchEngine: SearchEngineId = 'google';
    try {
      activeSearchEngine = loadProState(this.sessionId).browserPrefs.searchEngine || 'google';
    } catch {}

    return {
      tabs: tabsSummary,
      activeTabId: this.activeTabId,
      url: tab.url,
      title: tab.title,
      statusCode: tab.statusCode,
      isLoading: tab.isLoading,
      canGoBack: tab.historyIndex > 0,
      canGoForward: tab.historyIndex < tab.history.length - 1,
      incognito: Boolean(tab.incognito),
      hibernated: Boolean(tab.hibernated),
      shield: this.chromium.getShieldStatus(),
      searchEngine: activeSearchEngine,
      scrollPosition: {
        y: tab.scrollY,
        maxY: tab.maxScrollY,
        percentage: scrollPercent,
      },
      visibleTextSnippet: visibleSnippet,
      interactiveElements: tab.interactiveElements,
      totalElementsCount: tab.interactiveElements.length,
      extractedHeadings: tab.headings.slice(0, 15),
      metaDescription: tab.metaDescription,
      captchaDetected: tab.captchaDetected,
      verificationChallenge: tab.verificationChallenge,
      themeColor: tab.themeColor || '#ffffff',
      colorScheme: tab.colorScheme || 'light',
      viewportWidth: tab.viewportWidth,
      viewportHeight: tab.viewportHeight,
      iframeBoxes: tab.iframeBoxes,
      capturedMedia: tab.capturedMedia,
      detectedForm: this.computeDetectedForm(tab),
      lastAction: this.lastAction,
      timestamp: Date.now(),
    };
  }

  public getCleanedText(): string {
    return this.getActiveTab().cleanedText;
  }

  public getPageSummary(): {
    url: string;
    title: string;
    statusCode: number;
    metaDescription: string;
    headings: string[];
    keyLines: string[];
    forms: Array<{ action: string; method: string; inputs: Array<{ name: string; type: string; placeholder?: string }> }>;
    actionButtons: Array<{ id: string; text: string; href?: string; tag: string }>;
    isJsOnlyOrBlocked: boolean;
  } {
    const tab = this.getActiveTab();
    const $ = cheerio.load(tab.html);

    const forms: Array<{ action: string; method: string; inputs: Array<{ name: string; type: string; placeholder?: string }> }> = [];
    $('form').each((_, f) => {
      const $f = $(f);
      const action = $f.attr('action') || tab.url;
      const method = ($f.attr('method') || 'GET').toUpperCase();
      const inputs: Array<{ name: string; type: string; placeholder?: string }> = [];
      $f.find('input, select, textarea').each((__, inp) => {
        const $inp = $(inp);
        const type = ($inp.attr('type') || inp.tagName || 'text').toLowerCase();
        if (type === 'hidden') return;
        const name = $inp.attr('name') || $inp.attr('id') || $inp.attr('placeholder') || type;
        inputs.push({
          name,
          type,
          placeholder: $inp.attr('placeholder') || $inp.attr('aria-label'),
        });
      });
      if (inputs.length > 0) {
        forms.push({ action, method, inputs: inputs.slice(0, 8) });
      }
    });

    const keyLines: string[] = [];
    $('p, li, tr, h2, h3, article').each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      if (txt.length >= 28 && txt.length <= 280 && !keyLines.includes(txt)) {
        keyLines.push(txt);
      }
    });

    const actionButtons = tab.interactiveElements
      .filter(e => (e.tag === 'a' || e.tag === 'button') && e.text && e.text.length > 1 && e.text.length < 70)
      .slice(0, 25)
      .map(e => ({ id: e.id, text: e.text, href: e.href, tag: e.tag }));

    const lower = tab.cleanedText.toLowerCase();
    const isJsOnlyOrBlocked =
      tab.statusCode >= 400 ||
      tab.captchaDetected ||
      tab.cleanedText.length < 100 ||
      (tab.cleanedText.length < 600 &&
        (lower.includes('enable javascript') || lower.includes('please turn javascript on')));

    return {
      url: tab.url,
      title: tab.title,
      statusCode: tab.statusCode,
      metaDescription: tab.metaDescription,
      headings: tab.headings.slice(0, 12),
      keyLines: keyLines.slice(0, 18),
      forms: forms.slice(0, 4),
      actionButtons,
      isJsOnlyOrBlocked,
    };
  }

  // Opens a beautifully rendered search result page with real web items
  public async openGoogleSearchResults(query: string, results: any[] = []): Promise<BrowserObservation> {
    return this.openSearchResults(query, results);
  }

  public async openSearchResults(query: string, results: any[] = []): Promise<BrowserObservation> {
    const tab = this.getActiveTab();
    tab.isLoading = false;
    tab.url = `about:search?q=${encodeURIComponent(query)}`;
    tab.title = `${query} • Pesquisa Web Morph`;
    tab.html = this.getBrowserWorkspacePage(query, results);
    tab.statusCode = 200;
    tab.captchaDetected = false;
    this.parseTabHtml(tab);
    this.recordHistory(tab, tab.url);
    return this.getObservation();
  }

  // Opens multiple URLs concurrently in separate tabs for parallel comparison
  public async openUrlsInParallel(urls: string[]): Promise<BrowserObservation[]> {
    const validUrls = urls.filter(u => u && typeof u === 'string').slice(0, 3);
    const observations: BrowserObservation[] = [];

    for (const targetUrl of validUrls) {
      const tabId = this.createTab(targetUrl);
      const tab = this.tabs.get(tabId);
      if (tab) {
        this.activeTabId = tab.id;
        await this.openUrl(targetUrl, false);
        observations.push(this.getObservation());
      }
    }

    return observations;
  }

  // Clears captcha detection for Human-in-the-Loop resolution
  public setCaptchaSolved(tabId?: string): BrowserObservation {
    const tab = tabId ? this.tabs.get(tabId) : this.getActiveTab();
    if (tab) {
      tab.captchaDetected = false;
    }
    return this.getObservation();
  }

  // Generates a completely clean blank start page with ONLY the navigation bar (zero app icons/names)
  private getBrowserWorkspacePage(query: string = '', results: any[] = []): string {
    if (!query) {
      return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Nova Aba</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      min-height: 100vh;
      background: #ffffff;
      color: #111827;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .omnibox-form {
      width: 100%;
      max-width: 620px;
    }
    .omnibox {
      display: flex;
      align-items: center;
      gap: 10px;
      background: #ffffff;
      border: 1.5px solid #d1d5db;
      border-radius: 16px;
      padding: 8px 10px 8px 16px;
      box-shadow: 0 4px 18px rgba(15, 23, 42, 0.06);
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .omnibox:focus-within {
      border-color: #10b981;
      box-shadow: 0 6px 22px rgba(16, 185, 129, 0.14);
    }
    .omnibox-input {
      flex: 1;
      min-width: 0;
      min-height: 40px;
      background: transparent;
      border: none;
      outline: none;
      font-size: 15px;
      color: #111827;
    }
    .omnibox-input::placeholder {
      color: #6b7280;
      font-size: 14px;
    }
    .omnibox-btn {
      background: #10b981;
      color: #ffffff;
      border: none;
      min-height: 40px;
      padding: 0 18px;
      border-radius: 11px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease;
    }
    .omnibox-btn:hover {
      background: #059669;
    }
  </style>
</head>
<body>
  <form class="omnibox-form" onsubmit="event.preventDefault(); var v = document.getElementById('q-in').value.trim(); if(v){ var target = (v.indexOf('.') !== -1 && v.indexOf(' ') === -1) ? (v.startsWith('http') ? v : 'https://' + v) : ('about:search?q=' + encodeURIComponent(v)); window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: target }, '*'); } return false;">
    <div class="omnibox">
      <input id="q-in" type="text" class="omnibox-input" placeholder="Digita um endereço URL ou pesquisa na web..." autofocus />
      <button type="submit" class="omnibox-btn">Navegar</button>
    </div>
  </form>
</body>
</html>`;
    }

    const items = results && results.length > 0 ? results : [];

    const resultCardsHtml = items.length > 0 ? items.map((item, idx) => {
      let host = 'web';
      try {
        host = new URL(item.url).hostname.replace('www.', '');
      } catch {}

      return `
        <div class="result-card" data-morph-id="${idx + 1}">
          <div class="result-meta">
            <span class="site-badge">${host}</span>
            <span class="site-url">${item.url}</span>
          </div>
          <a class="result-title" href="${item.url}" target="_self" data-morph-target="${item.url}" data-morph-id="${idx + 1}" onclick="event.preventDefault(); window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: '${item.url}' }, '*'); return false;">${item.title}</a>
          <div class="result-snippet">${item.snippet}</div>
          <div class="result-actions">
            <button class="btn-direct" onclick="event.preventDefault(); window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: '${item.url}' }, '*'); return false;">Abrir nesta aba</button>
          </div>
        </div>
      `;
    }).join('') : `
      <div class="result-card">
        <div class="result-title" style="color: #fbbf24;">Nenhum resultado retornado para esta pesquisa</div>
        <div class="result-snippet">Os motores externos não devolveram correspondências para "${query}". Experimente termos mais curtos ou introduza um endereço URL direto na barra acima.</div>
      </div>
    `;

    return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${query} • Pesquisa Web Morph</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f1012;
      color: #f3f4f6;
      line-height: 1.5;
    }
    header {
      border-bottom: 1px solid #1f2128;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      gap: 20px;
      background: #14151a;
      position: sticky;
      top: 0;
      z-index: 100;
    }
    .logo {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 14px;
      color: #fff;
      text-decoration: none;
      cursor: pointer;
    }
    .logo-badge {
      width: 26px; height: 26px; border-radius: 6px;
      background: #10b981; color: #fff; display: flex; align-items: center; justify-content: center;
      font-size: 13px; font-weight: bold;
    }
    .search-bar {
      flex: 1;
      max-width: 640px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid #282a32;
      background: #0f1012;
      display: flex;
      align-items: center;
      padding: 0 14px;
      gap: 10px;
    }
    .search-bar input {
      flex: 1;
      border: none;
      outline: none;
      font-size: 14px;
      color: #fff;
      background: transparent;
    }
    .main-layout {
      max-width: 1100px;
      margin: 0 auto;
      padding: 24px;
      display: flex;
      gap: 32px;
    }
    .results-col {
      flex: 1;
      min-width: 0;
    }
    .results-count {
      color: #9ca3af;
      font-size: 12.5px;
      margin-bottom: 20px;
      padding-bottom: 10px;
      border-bottom: 1px solid #1f2128;
    }
    .result-card {
      margin-bottom: 24px;
      padding: 16px;
      border-radius: 12px;
      background: #17181d;
      border: 1px solid #24262e;
      transition: border-color 0.15s ease, transform 0.15s ease;
    }
    .result-card:hover {
      border-color: #3b3f4d;
    }
    .result-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 12px;
    }
    .site-badge {
      background: #24262f;
      color: #10b981;
      padding: 2px 8px;
      border-radius: 6px;
      font-weight: 600;
      font-size: 11px;
    }
    .site-url {
      color: #9ca3af;
      font-family: monospace;
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .result-title {
      font-size: 17px;
      color: #38bdf8;
      text-decoration: none;
      font-weight: 600;
      display: block;
      margin-bottom: 6px;
    }
    .result-title:hover {
      text-decoration: underline;
    }
    .result-snippet {
      font-size: 13.5px;
      color: #d1d5db;
      line-height: 1.55;
      margin-bottom: 12px;
    }
    .result-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .btn-direct {
      background: #10b981;
      color: #fff;
      border: none;
      padding: 6px 14px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-direct:hover { background: #059669; }
    .btn-external {
      color: #9ca3af;
      font-size: 12px;
      text-decoration: none;
      padding: 6px 10px;
      border-radius: 6px;
      border: 1px solid #282a32;
    }
    .btn-external:hover { color: #fff; border-color: #4b5563; }
    .sidebar-panel {
      width: 320px;
      background: #17181d;
      border: 1px solid #24262e;
      border-radius: 12px;
      padding: 20px;
      height: fit-content;
    }
    .sidebar-title {
      font-size: 15px;
      font-weight: 600;
      color: #fff;
      margin-bottom: 8px;
    }
    .sidebar-desc {
      font-size: 13px;
      color: #9ca3af;
      line-height: 1.5;
      margin-bottom: 16px;
    }
    .sidebar-item {
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
      border-top: 1px solid #24262e;
      font-size: 12px;
    }
    .sidebar-item-label { color: #6b7280; }
    .sidebar-item-val { color: #e5e7eb; font-weight: 500; }
  </style>
</head>
<body>
  <header>
    <a class="logo" href="about:blank" onclick="event.preventDefault(); window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: 'about:blank' }, '*'); return false;">
      <div class="logo-badge">M</div>
      <span>Morph Browser</span>
    </a>
    <div class="search-bar">
      <span>🔍</span>
      <input type="text" value="${query}" readonly />
    </div>
  </header>

  <div class="main-layout">
    <div class="results-col">
      <div class="results-count">Resultados em tempo real na Web para: <strong>${query}</strong> (${items.length} fontes verificadas)</div>
      ${resultCardsHtml}
    </div>

    <div class="sidebar-panel">
      <div class="sidebar-title">Pesquisa Web ao Vivo</div>
      <div class="sidebar-desc">Clica em qualquer resultado para abrir a página real no navegador e acompanhar o carregamento de conteúdos, botões e formulários.</div>
      <div class="sidebar-item">
        <span class="sidebar-item-label">Resultados</span>
        <span class="sidebar-item-val">${items.length} links encontrados</span>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  public getProxiedHtml(
    snapshotId?: string,
    highlightIdOverride?: string,
    tabIdOverride?: string
  ): string {
    const snap = snapshotId ? this.snapshots.get(snapshotId) : undefined;
    const requestedTab = tabIdOverride ? this.tabs.get(tabIdOverride) : undefined;
    const tab = requestedTab || this.getActiveTab();
    const targetUrl = snap ? snap.url : tab.url;
    const rawHtml = snap ? snap.html : tab.html;
    const statusCode = snap ? snap.statusCode : tab.statusCode;
    const activeHighlightId = highlightIdOverride || snap?.highlightElementId || this.lastAction?.elementId;
    const activeActionLabel = snap?.actionLabel || this.lastAction?.label;
    const screenshotBase64 = snap ? snap.screenshotBase64 : tab.isChromiumRendered ? tab.screenshotBase64 : undefined;
    const viewportWidth = snap?.viewportWidth || tab.viewportWidth || 1180;
    const viewportHeight = snap?.viewportHeight || tab.viewportHeight || 820;
    const elementsForStage = snap ? snap.interactiveElements : tab.interactiveElements;
    const iframeBoxesForStage = snap?.iframeBoxes || tab.iframeBoxes || [];
    const detectedThemeColor = snap?.themeColor || tab.themeColor || '#ffffff';
    const detectedColorScheme = snap?.colorScheme || tab.colorScheme || 'light';

    const isInternalPage = this.isInternalBrowserUrl(targetUrl);
    const isCaptchaWall = this.detectCaptchaChallenge(rawHtml, statusCode);

    // Real headless Chromium visual viewport for external JS/SPA/web pages
    if (!isInternalPage && screenshotBase64) {
      const stageBg = detectedThemeColor || (detectedColorScheme === 'dark' ? '#0f1117' : '#ffffff');
      const hitboxesHtml = (elementsForStage || [])
        .filter((el: any) => {
          if (!el.bbox || el.bbox.width < 6 || el.bbox.height < 6) return false;
          const cx = el.bbox.x + el.bbox.width / 2;
          const cy = el.bbox.y + el.bbox.height / 2;
          // Exclude any hitbox covered by an interactive iframe (reCAPTCHA / Turnstile / embed)
          const insideIframe = iframeBoxesForStage.some(
            (box) =>
              cx >= box.x - 2 &&
              cx <= box.x + box.width + 2 &&
              cy >= box.y - 2 &&
              cy <= box.y + box.height + 2
          );
          return !insideIframe;
        })
        .slice(0, 260)
        .map((el: any) => {
          const b = el.bbox;
          const leftPct = Math.max(0, Math.min(99, (b.x / viewportWidth) * 100)).toFixed(3);
          const topPct = Math.max(0, Math.min(99, (b.y / viewportHeight) * 100)).toFixed(3);
          const widthPct = Math.max(0.5, Math.min(100, (b.width / viewportWidth) * 100)).toFixed(3);
          const heightPct = Math.max(0.5, Math.min(100, (b.height / viewportHeight) * 100)).toFixed(3);
          const cx = Math.round(b.x + b.width / 2);
          const cy = Math.round(b.y + b.height / 2);
          const isInput =
            el.tag === 'input' ||
            el.tag === 'textarea' ||
            el.role === 'textbox' ||
            el.role === 'search';
          const labelSafe = (el.text || el.placeholder || el.ariaLabel || el.name || el.tag || '')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .slice(0, 60);
          const isHighlighted = activeHighlightId && String(el.id) === String(activeHighlightId);
          return `<div
            class="morph-hitbox ${isHighlighted ? 'morph-active-target' : ''}"
            data-morph-id="${el.id}"
            data-is-input="${isInput ? '1' : '0'}"
            data-cx="${cx}"
            data-cy="${cy}"
            data-field-name="${(el.name || el.placeholder || el.ariaLabel || 'campo').replace(/"/g, '&quot;')}"
            data-field-type="${(el.type || 'text').replace(/"/g, '&quot;')}"
            data-current-value="${(el.value || '').replace(/"/g, '&quot;')}"
            title="${labelSafe}"
            style="left:${leftPct}%;top:${topPct}%;width:${widthPct}%;height:${heightPct}%;"
          ></div>`;
        })
        .join('');

      const badgeHtml = activeActionLabel
        ? `<div class="morph-action-badge">${activeActionLabel.replace(/</g, '&lt;')}</div>`
        : '';

      return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="${detectedColorScheme}">
  <title>${(tab.title || targetUrl).replace(/</g, '&lt;')}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: ${stageBg};
      overflow: auto;
      -webkit-overflow-scrolling: touch;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .morph-stage-wrap {
      width: 100%;
      min-height: 100%;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 0;
      background: ${stageBg};
    }
    .morph-stage {
      position: relative;
      width: 100%;
      max-width: ${viewportWidth}px;
      aspect-ratio: ${viewportWidth} / ${viewportHeight};
      background: ${stageBg};
      overflow: visible;
      cursor: pointer;
      user-select: none;
      -webkit-tap-highlight-color: transparent;
      touch-action: pan-x pan-y;
      box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.08);
    }
    .morph-screen {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: contain;
      object-position: top left;
      pointer-events: none;
      image-rendering: -webkit-optimize-contrast;
    }
    .morph-hitbox {
      position: absolute;
      z-index: 5;
      cursor: pointer;
      border-radius: 4px;
      transition: background-color 0.12s ease, outline 0.12s ease;
    }
    .morph-hitbox:hover {
      background: rgba(16, 185, 129, 0.12);
      outline: 1.5px solid rgba(16, 185, 129, 0.75);
    }
    .morph-hitbox[data-is-input="1"]:hover {
      background: rgba(56, 189, 248, 0.14);
      outline: 1.5px solid rgba(56, 189, 248, 0.85);
      cursor: text;
    }
    .morph-active-target {
      outline: 2.5px solid #10b981 !important;
      background: rgba(16, 185, 129, 0.16) !important;
      box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.22);
    }
    .morph-click-ripple {
      position: absolute;
      width: 24px;
      height: 24px;
      margin-left: -12px;
      margin-top: -12px;
      border-radius: 999px;
      border: 2px solid #10b981;
      background: rgba(16, 185, 129, 0.28);
      pointer-events: none;
      z-index: 20;
      animation: morph-ripple 0.45s ease-out forwards;
    }
    @keyframes morph-ripple {
      from { transform: scale(0.5); opacity: 1; }
      to { transform: scale(1.9); opacity: 0; }
    }
    .morph-action-badge {
      position: fixed;
      bottom: 14px;
      right: 14px;
      z-index: 9999;
      background: rgba(6, 78, 59, 0.94);
      color: #ecfdf5;
      border: 1px solid #10b981;
      padding: 7px 13px;
      border-radius: 10px;
      font-size: 12px;
      font-weight: 600;
      box-shadow: 0 8px 24px rgba(0,0,0,0.45);
      pointer-events: none;
    }
  </style>
</head>
<body>
  <div class="morph-stage-wrap">
    <div id="morph-stage" class="morph-stage">
      <img class="morph-screen" src="data:image/jpeg;base64,${screenshotBase64}" alt="Página ativa" />
      ${hitboxesHtml}
    </div>
  </div>
  ${badgeHtml}
  <script>
    (function() {
      var stage = document.getElementById('morph-stage');
      var vw = ${viewportWidth};
      var vh = ${viewportHeight};
      var lastScrollAt = 0;
      var touchStartX = null;
      var touchStartY = null;
      var didSwipe = false;

      function spawnRipple(clientX, clientY) {
        var rect = stage.getBoundingClientRect();
        var dot = document.createElement('div');
        dot.className = 'morph-click-ripple';
        dot.style.left = (clientX - rect.left) + 'px';
        dot.style.top = (clientY - rect.top) + 'px';
        stage.appendChild(dot);
        setTimeout(function() { if (dot.parentNode) dot.parentNode.removeChild(dot); }, 460);
      }

      stage.addEventListener('touchstart', function(e) {
        if (e.touches && e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
          didSwipe = false;
        }
      }, { passive: true });

      stage.addEventListener('touchend', function(e) {
        if (touchStartY === null || !e.changedTouches || !e.changedTouches.length) return;
        var dx = (touchStartX || 0) - e.changedTouches[0].clientX;
        var dy = touchStartY - e.changedTouches[0].clientY;
        touchStartX = null;
        touchStartY = null;
        if (Math.abs(dy) >= 28 && Math.abs(dy) > Math.abs(dx)) {
          didSwipe = true;
          var now = Date.now();
          if (now - lastScrollAt >= 250) {
            lastScrollAt = now;
            window.parent.postMessage({
              type: 'MORPH_SCROLL',
              direction: dy > 0 ? 'down' : 'up',
              amount: Math.min(700, Math.max(260, Math.round(Math.abs(dy) * 1.6)))
            }, '*');
          }
        }
      }, { passive: true });

      stage.addEventListener('click', function(e) {
        if (didSwipe) {
          didSwipe = false;
          return;
        }
        e.preventDefault();
        spawnRipple(e.clientX, e.clientY);
        var box = e.target && e.target.closest ? e.target.closest('.morph-hitbox') : null;
        var rect = stage.getBoundingClientRect();
        var x = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * vw);
        var y = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * vh);

        if (box && box.getAttribute('data-is-input') === '1') {
          window.parent.postMessage({
            type: 'MORPH_CLICK_AT_AND_INPUT',
            x: Number(box.getAttribute('data-cx')) || x,
            y: Number(box.getAttribute('data-cy')) || y,
            sourceViewport: { width: vw, height: vh },
            elementId: box.getAttribute('data-morph-id'),
            fieldName: box.getAttribute('data-field-name') || 'campo',
            fieldType: box.getAttribute('data-field-type') || 'text',
            currentValue: box.getAttribute('data-current-value') || ''
          }, '*');
          return;
        }

        window.parent.postMessage({
          type: 'MORPH_CLICK_AT',
          x: x,
          y: y,
          sourceViewport: { width: vw, height: vh },
          elementId: box ? box.getAttribute('data-morph-id') : undefined
        }, '*');
      });

      window.addEventListener('wheel', function(e) {
        var now = Date.now();
        if (now - lastScrollAt < 220) return;
        if (Math.abs(e.deltaY) < 16) return;
        lastScrollAt = now;
        window.parent.postMessage({
          type: 'MORPH_SCROLL',
          direction: e.deltaY > 0 ? 'down' : 'up',
          amount: Math.min(680, Math.max(220, Math.round(Math.abs(e.deltaY) * 2)))
        }, '*');
      }, { passive: true });
    })();
  </script>
</body>
</html>`;
    }

    if (!isInternalPage && isCaptchaWall) {
      let host = targetUrl;
      try { host = new URL(targetUrl).hostname.replace(/^www\./, ''); } catch {}
      return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bloqueio Anti-Bot em ${host} • Morph Browser</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f1012;
      color: #f3f4f6;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      padding: 24px;
    }
    .card {
      background: #17181d;
      border: 1px solid #2b2f3a;
      border-radius: 16px;
      max-width: 560px;
      width: 100%;
      padding: 28px;
      box-shadow: 0 12px 32px rgba(0,0,0,0.45);
    }
    .badge {
      display: inline-block;
      background: rgba(245, 158, 11, 0.14);
      color: #fbbf24;
      border: 1px solid rgba(245, 158, 11, 0.3);
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      margin-bottom: 14px;
    }
    h2 { font-size: 19px; font-weight: 700; color: #fff; margin-bottom: 8px; }
    p { font-size: 13.5px; color: #cbd5e1; line-height: 1.6; margin-bottom: 14px; }
    .url-box {
      background: #101115;
      border: 1px solid #262932;
      padding: 10px 12px;
      border-radius: 8px;
      font-family: monospace;
      font-size: 12px;
      color: #34d399;
      word-break: break-all;
      margin-bottom: 16px;
    }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn {
      border: none; padding: 9px 16px; border-radius: 8px;
      font-size: 12.5px; font-weight: 600; cursor: pointer;
    }
    .btn-primary { background: #10b981; color: #fff; }
    .btn-secondary { background: #262932; color: #e5e7eb; border: 1px solid #374151; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Proteção Anti-Bot Externa (HTTP ${statusCode})</div>
    <h2>${host} exigiu verificação JS nativa (CAPTCHA)</h2>
    <div class="url-box">${targetUrl}</div>
    <p>
      Esta página bloqueou a sessão integrada com um desafio JavaScript anti-robot (ex.: Arkose/Turnstile) que exige execução direta de scripts de origem e reinicia em ciclo dentro de um proxy estático.
    </p>
    <p style="color: #9ca3af;">
      Por segurança técnica da própria plataforma, a sessão em proxy não consegue completar verificações JS externas.
    </p>
  </div>
</body>
</html>`;
    }

    if (!isInternalPage && !screenshotBase64 && (!rawHtml || !rawHtml.trim())) {
      let host = targetUrl;
      try { host = new URL(targetUrl).hostname.replace(/^www\./, ''); } catch {}
      return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${host} • Morph Browser AI</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f1012; color: #f3f4f6;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh; padding: 24px;
    }
    .card {
      background: #17181d; border: 1px solid #2b2f3a; border-radius: 16px;
      max-width: 560px; width: 100%; padding: 28px;
    }
    .badge {
      display: inline-block; background: rgba(16, 185, 129, 0.14); color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.3); padding: 4px 10px; border-radius: 6px;
      font-size: 12px; font-weight: 600; margin-bottom: 14px;
    }
    h2 { font-size: 20px; font-weight: 700; color: #fff; margin-bottom: 8px; }
    p { font-size: 14px; color: #cbd5e1; line-height: 1.6; margin-bottom: 12px; }
    .url-box {
      background: #101115; border: 1px solid #262932; padding: 10px 12px; border-radius: 8px;
      font-family: monospace; font-size: 12.5px; color: #34d399; word-break: break-all; margin-bottom: 16px;
    }
    .btn {
      border: none; padding: 10px 18px; border-radius: 10px;
      font-size: 13px; font-weight: 600; cursor: pointer;
      background: #10b981; color: #fff;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Pré-visualização em espera (HTTP ${statusCode})</div>
    <h2>Conteúdo visual de ${host}</h2>
    <div class="url-box">${targetUrl.replace(/</g, '&lt;')}</div>
    <p>O servidor desta página ainda não entregou HTML renderizado para esta aba. Podes recarregar agora para obter a visualização completa.</p>
    <button class="btn" onclick="window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: '${targetUrl.replace(/'/g, '%27')}' }, '*')">Recarregar Página</button>
  </div>
</body>
</html>`;
    }

    const $ = cheerio.load(rawHtml);

    // 1. Remove CSP and X-Frame-Options meta tags from external sites so iframe never blocks
    $('meta[http-equiv="Content-Security-Policy" i]').remove();
    $('meta[http-equiv="X-Frame-Options" i]').remove();
    $('meta[http-equiv="x-frame-options" i]').remove();

    // 2. Strip heavy external scripts & preloads from scraped sites so preview opens in milliseconds
    if (!isInternalPage) {
      $('script[src]').remove();
      $('link[rel="preload"], link[rel="modulepreload"], link[rel="prefetch"]').remove();
      $('script').each((_, s) => {
        const $s = $(s);
        const code = $s.html() || '';
        if (
          code.includes('top.location') ||
          code.includes('top !=') ||
          code.includes('top!==') ||
          code.includes('window.top') ||
          code.includes('self.location')
        ) {
          $s.remove();
        }
      });
    }

    // Inject viewport meta tag for responsiveness
    if ($('meta[name="viewport"]').length === 0) {
      $('head').prepend('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
    }

    // Inject base href & adaptive color-scheme / contrast guard if external
    if (!isInternalPage) {
      $('head').prepend(`<base href="${targetUrl}">`);
      if ($('meta[name="color-scheme"]').length === 0) {
        $('head').prepend(`<meta name="color-scheme" content="${detectedColorScheme}">`);
      }
    }

    const fallbackBg = detectedColorScheme === 'dark' ? (detectedThemeColor || '#0f1117') : (detectedThemeColor || '#ffffff');
    const fallbackFg = detectedColorScheme === 'dark' ? '#f3f4f6' : '#111827';
    let zoomPct = 100;
    let readerOn = false;
    try {
      const prefs = loadProState(this.sessionId).browserPrefs;
      zoomPct = prefs.defaultZoomPercent || 100;
      readerOn = Boolean(prefs.simplifiedPageView);
    } catch {}

    $('head').append(`
      <style>
        ${!isInternalPage ? `
        :where(html, body) {
          background-color: ${fallbackBg};
          color: ${fallbackFg};
          ${zoomPct !== 100 ? `zoom: ${(zoomPct / 100).toFixed(2)};` : ''}
          ${readerOn ? 'max-width: 740px; margin: 0 auto; padding: 20px 16px; line-height: 1.7;' : ''}
        }` : ''}
        [data-morph-id] {
          transition: outline 0.15s ease, background-color 0.15s ease;
        }
        [data-morph-id]:hover {
          outline: 2px solid #10b981 !important;
          outline-offset: 2px !important;
          border-radius: 4px !important;
        }
        .morph-active-target {
          outline: 3px solid #10b981 !important;
          outline-offset: 3px !important;
          box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.28) !important;
          border-radius: 6px !important;
          position: relative !important;
        }
        .morph-action-badge {
          position: fixed;
          bottom: 14px;
          right: 14px;
          z-index: 999999;
          background: #064e3b;
          color: #ecfdf5;
          border: 1px solid #10b981;
          padding: 8px 14px;
          border-radius: 10px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 12px;
          font-weight: 600;
          box-shadow: 0 8px 24px rgba(0,0,0,0.45);
          pointer-events: none;
        }
        img { max-width: 100%; height: auto; }
        table { max-width: 100%; overflow-x: auto; }
      </style>
    `);

    if (!isInternalPage) {
      if (statusCode >= 500 || /\/block(?:\?|$|\/)/i.test(targetUrl)) {
        let host = targetUrl;
        try { host = new URL(targetUrl).hostname.replace(/^www\./, ''); } catch {}
        return `<!DOCTYPE html>
<html lang="pt">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bloqueio Regional ou Erro no Servidor • ${host}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f1012; color: #f3f4f6;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh; padding: 24px;
    }
    .card {
      background: #17181d; border: 1px solid #2b2f3a; border-radius: 16px;
      max-width: 560px; width: 100%; padding: 28px;
    }
    .badge {
      display: inline-block; background: rgba(239, 68, 68, 0.14); color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.3); padding: 4px 10px; border-radius: 6px;
      font-size: 11px; font-weight: 600; margin-bottom: 14px;
    }
    h2 { font-size: 19px; font-weight: 700; color: #fff; margin-bottom: 8px; }
    p { font-size: 13.5px; color: #cbd5e1; line-height: 1.6; margin-bottom: 12px; }
    .url-box {
      background: #101115; border: 1px solid #262932; padding: 10px 12px; border-radius: 8px;
      font-family: monospace; font-size: 12px; color: #34d399; word-break: break-all; margin-bottom: 16px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Restrição Regional / Erro Externo (HTTP ${statusCode})</div>
    <h2>${host} bloqueou ou falhou ao processar este redirecionamento</h2>
    <div class="url-box">${targetUrl}</div>
    <p>
      Este endereço pertence a um redirecionador externo ou servidor com restrição geográfica que devolveu erro HTTP ${statusCode} para a rota solicitada.
    </p>
  </div>
</body>
</html>`;
      }

      const $bodyClone = $('body').clone();
      $bodyClone.find('script, style, noscript, svg').remove();
      const visibleBodyText = $bodyClone.text().replace(/\s+/g, ' ').trim();
      const lowerBody = visibleBodyText.toLowerCase();
      const isPlainAdsTxt = visibleBodyText.includes('google.com, pub-') && visibleBodyText.length < 300;
      const isJsEmpty =
        visibleBodyText.length < 160 ||
        isPlainAdsTxt ||
        lowerBody.includes('enable javascript') ||
        lowerBody.includes('please turn javascript on');

      if (isJsEmpty) {
        let domain = targetUrl;
        try { domain = new URL(targetUrl).hostname; } catch {}
        const pageTitle = $('title').text().trim() || tab.title || domain;
        const pageDesc =
          $('meta[name="description"]').attr('content') ||
          $('meta[property="og:description"]').attr('content') ||
          '';

        const discoveredLinks = $('a[href]')
          .map((_, a) => ({ text: $(a).text().trim(), href: $(a).attr('href') || '' }))
          .get()
          .filter(l => l.text && l.href && !l.href.startsWith('#') && !/ads\.txt/i.test(l.href))
          .slice(0, 8);

        const linksHtml = discoveredLinks.length > 0
          ? `<div style="margin-top: 16px; text-align: left;">
               <div style="font-size: 12px; color: #9ca3af; margin-bottom: 8px; font-weight: 600;">Links detetados na página:</div>
               <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                 ${discoveredLinks.map(l => {
                   let abs = l.href;
                   try { abs = new URL(l.href, targetUrl).href; } catch {}
                   return `<a href="${abs}" style="font-size: 12px; color: #34d399; background: #1f2229; border: 1px solid #303440; padding: 6px 10px; border-radius: 6px; text-decoration: none;">${l.text.slice(0, 40)}</a>`;
                 }).join('')}
               </div>
             </div>`
          : '';

        $('body').prepend(`
          <div style="background: #14161b; border: 1px solid #2b2f3a; border-radius: 12px; margin: 20px auto; max-width: 680px; padding: 20px 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #e5e7eb;">
            <div style="font-size: 12px; font-weight: 600; color: #fbbf24; margin-bottom: 6px;">
              Página renderizada via JavaScript dinâmico (HTTP ${statusCode})
            </div>
            <h2 style="font-size: 18px; font-weight: 700; color: #fff; margin-bottom: 8px;">${pageTitle}</h2>
            ${pageDesc ? `<p style="font-size: 13.5px; color: #d1d5db; line-height: 1.55; margin-bottom: 12px;">${pageDesc}</p>` : ''}
            <p style="font-size: 12.5px; color: #9ca3af; line-height: 1.55; margin-bottom: 14px;">
              O conteúdo visual de ${domain} depende de carregamento dinâmico no cliente e não foi exposto no HTML inicial do servidor.
            </p>
            ${linksHtml}
          </div>
        `);
      }
    }

    // Rewrite all anchor tags to target _self and store absolute target URL
    $('a').each((_, a) => {
      const $a = $(a);
      $a.attr('target', '_self');
      const href = $a.attr('href');
      if (href && !href.startsWith('javascript:') && !href.startsWith('#')) {
        let absoluteUrl = href;
        try {
          absoluteUrl = new URL(href, targetUrl).href;
        } catch {}
        $a.attr('data-morph-target', absoluteUrl);
        $a.attr('onclick', `event.preventDefault(); window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: '${absoluteUrl}' }, '*'); return false;`);
      }
    });

    if (activeHighlightId) {
      const targetEl = $(`[data-morph-id="${activeHighlightId}"]`).first();
      if (targetEl.length > 0) {
        targetEl.addClass('morph-active-target');
      }
    }
    if (activeActionLabel) {
      $('body').append(`<div class="morph-action-badge">${activeActionLabel.replace(/</g, '&lt;')}</div>`);
    }

    // Inject global navigation, contrast guard, input pop-up trigger, highlight scroll, and form submission interceptor script
    $('body').append(`
      <script>
        (function() {
          var isInternal = ${isInternalPage ? 'true' : 'false'};
          if (!isInternal) {
            try {
              var parseRgba = function(c) {
                var m = String(c || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([0-9.]+))?\\)/i);
                if (!m) return null;
                return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
              };
              var lumOf = function(rgb) {
                return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
              };
              var getEffectiveBg = function(node) {
                var cur = node;
                while (cur && cur.nodeType === 1) {
                  var bg = window.getComputedStyle(cur).backgroundColor;
                  var p = parseRgba(bg);
                  if (p && p[3] > 0.35) return p;
                  cur = cur.parentElement;
                }
                var bodyBg = parseRgba(window.getComputedStyle(document.body).backgroundColor);
                return bodyBg && bodyBg[3] > 0.2 ? bodyBg : [255, 255, 255, 1];
              };
              var textNodes = document.querySelectorAll('p, span, a, li, h1, h2, h3, h4, label, button, td, th, div');
              for (var i = 0; i < Math.min(textNodes.length, 450); i++) {
                var el = textNodes[i];
                if (!el.textContent || !el.textContent.trim()) continue;
                var fg = parseRgba(window.getComputedStyle(el).color);
                var bg = getEffectiveBg(el);
                if (fg && bg && fg[3] > 0.25) {
                  var diff = Math.abs(lumOf(fg) - lumOf(bg));
                  if (diff < 0.24) {
                    el.style.color = lumOf(bg) < 0.48 ? '#f3f4f6' : '#111827';
                  }
                }
              }
            } catch (e) {}
          }

          var activeEl = document.querySelector('.morph-active-target');
          if (activeEl && activeEl.scrollIntoView) {
            setTimeout(function() {
              try { activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
            }, 120);
          }

          window.addEventListener('message', function(ev) {
            if (ev.data && ev.data.type === 'MORPH_HIGHLIGHT_ELEMENT') {
              document.querySelectorAll('.morph-active-target').forEach(function(n) { n.classList.remove('morph-active-target'); });
              if (ev.data.elementId) {
                var el = document.querySelector('[data-morph-id="' + ev.data.elementId + '"]');
                if (el) {
                  el.classList.add('morph-active-target');
                  try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
                }
              }
            }
          });

          function getLinkUrl(el) {
            while (el && el.tagName !== 'A') {
              el = el.parentElement;
            }
            if (!el) return null;
            return el.getAttribute('data-morph-target') || el.href || null;
          }

          document.addEventListener('click', function(e) {
            var t = e.target;
            if (!isInternal && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
              var iType = (t.getAttribute('type') || 'text').toLowerCase();
              if (iType !== 'submit' && iType !== 'button' && iType !== 'checkbox' && iType !== 'radio' && iType !== 'hidden') {
                window.parent.postMessage({
                  type: 'MORPH_CLICK_AT_AND_INPUT',
                  x: 0,
                  y: 0,
                  elementId: t.getAttribute('data-morph-id') || undefined,
                  fieldName: t.getAttribute('name') || t.getAttribute('placeholder') || t.getAttribute('aria-label') || 'campo',
                  fieldType: iType,
                  currentValue: t.value || ''
                }, '*');
                return;
              }
            }

            var url = getLinkUrl(e.target);
            if (url && !url.startsWith('javascript:') && !url.startsWith('#')) {
              e.preventDefault();
              e.stopPropagation();
              window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: url }, '*');
              return false;
            }
          }, true);

          document.addEventListener('submit', function(e) {
            var form = e.target;
            if (form) {
              e.preventDefault();
              e.stopPropagation();

              var fields = {};
              var elements = form.querySelectorAll('input, select, textarea');
              for (var i = 0; i < elements.length; i++) {
                var el = elements[i];
                var name = el.getAttribute('name');
                if (name) {
                  if (el.type === 'checkbox' || el.type === 'radio') {
                    if (el.checked) fields[name] = el.value || 'on';
                  } else {
                    fields[name] = el.value !== undefined ? el.value : '';
                  }
                }
              }

              var actionAttr = form.getAttribute('action') || window.location.href;
              var methodAttr = (form.getAttribute('method') || 'POST').toUpperCase();
              var resolvedAction;
              try {
                resolvedAction = new URL(actionAttr, window.location.href).href;
              } catch (err) {
                resolvedAction = actionAttr;
              }

              if (resolvedAction.includes('google.') && (fields['q'] || form.querySelector('input[name="q"]'))) {
                var q = fields['q'] || (form.querySelector('input[name="q"]') ? form.querySelector('input[name="q"]').value : '');
                if (q) {
                  var targetUrl = 'https://www.google.com/search?q=' + encodeURIComponent(q);
                  window.parent.postMessage({ type: 'MORPH_NAVIGATE', href: targetUrl }, '*');
                  return false;
                }
              }

              window.parent.postMessage({
                type: 'MORPH_SUBMIT_FORM',
                action: resolvedAction,
                method: methodAttr,
                fields: fields
              }, '*');
              return false;
            }
          }, true);
        })();
      </script>
    `);

    return $.html();
  }

  public async detectGoogleSsoState(tabId?: string): Promise<{
    hasGoogleButton: boolean;
    isSignupContext: boolean;
    elementId?: string;
    buttonText?: string;
  }> {
    const targetTab = tabId || this.activeTabId;
    return this.chromium.detectGoogleSsoOnPage(targetTab);
  }

  public async attemptDirectSocialMessage(
    platform: 'whatsapp' | 'facebook',
    contact: string,
    messageText: string,
    silentBackground: boolean = true
  ): Promise<{
    ok: boolean;
    requiresPairingOrLogin?: boolean;
    url: string;
    reason: string;
  }> {
    const tabId = silentBackground ? `bg_msg_${platform}` : this.activeTabId;
    return this.chromium.sendDirectSocialMessageInPage(tabId, platform, contact, messageText);
  }

  public getActiveScreenshotBase64(): string | undefined {
    const tab = this.getActiveTab();
    if (!tab.url || tab.url === 'about:blank' || tab.url.startsWith('about:')) {
      return undefined;
    }
    return tab.screenshotBase64 || undefined;
  }

  public getAllTabsSnapshots(): Array<{
    id: string;
    url: string;
    title: string;
    incognito?: boolean;
    hibernated?: boolean;
    text: string;
    headings: string[];
    metaDescription: string;
  }> {
    return Array.from(this.tabs.values())
      .filter((t) => t.url && t.url !== 'about:blank')
      .map((t) => ({
        id: t.id,
        url: t.url,
        title: t.title,
        incognito: Boolean(t.incognito),
        hibernated: Boolean(t.hibernated),
        text: (t.cleanedText || '').slice(0, 2200),
        headings: (t.headings || []).slice(0, 8),
        metaDescription: t.metaDescription || '',
      }));
  }

  public getShieldStatus(): ChromiumShieldStatus {
    this.syncShieldFromProPrefs();
    return this.chromium.getShieldStatus();
  }

  public updateShieldSettings(updates: {
    adBlockEnabled?: boolean;
    trackerBlockEnabled?: boolean;
    antiFingerprintEnabled?: boolean;
    httpsFirst?: boolean;
    safeBrowsingLevel?: 'enhanced' | 'standard' | 'off';
    doNotTrack?: boolean;
    thirdPartyCookies?: 'block' | 'block_incognito' | 'allow';
    jsSecurityMode?: boolean;
    javascriptEnabled?: boolean;
    blockPopupsAndRedirects?: boolean;
    soundEnabled?: boolean;
    desktopSiteMode?: boolean;
    defaultZoomPercent?: number;
    simplifiedPageView?: boolean;
    showHyperlinksInReader?: boolean;
    preferredLanguages?: string[];
    lightweightSpeedMode?: boolean;
    sitePermissions?: Record<string, 'allow' | 'ask' | 'block'>;
  }): ChromiumShieldStatus {
    return this.chromium.updateShieldSettings(updates);
  }

  public async clearBrowsingDataEngine(options: {
    clearCookies?: boolean;
    clearCache?: boolean;
    clearDownloads?: boolean;
    closeIncognito?: boolean;
  }): Promise<{ cookiesRemoved: number; downloadsRemoved: number; incognitoClosed: number }> {
    let cookiesRemoved = 0;
    let downloadsRemoved = 0;
    let incognitoClosed = 0;

    if (options.clearCookies) {
      cookiesRemoved += this.cookieJar.size;
      this.cookieJar.clear();
      this.savePersistedCookies();
      const res = await this.chromium.clearAllBrowsingData({ clearCookies: true, clearCache: options.clearCache });
      cookiesRemoved += res.cookiesRemoved;
    } else if (options.clearCache) {
      await this.chromium.clearAllBrowsingData({ clearCookies: false, clearCache: true });
    }

    if (options.clearCache) {
      this.snapshots.clear();
    }

    if (options.clearDownloads) {
      downloadsRemoved = this.chromium.clearDownloads();
    }

    if (options.closeIncognito) {
      const incTabs = Array.from(this.tabs.values()).filter((t) => t.incognito);
      incognitoClosed = incTabs.length;
      for (const inc of incTabs) {
        this.closeTab(inc.id);
      }
      await this.chromium.closeAllIncognitoTabs().catch(() => {});
    }

    return { cookiesRemoved, downloadsRemoved, incognitoClosed };
  }

  public async getCookies(domainFilter?: string): Promise<CookieEntry[]> {
    const cleanFilter = (domainFilter || '').trim().toLowerCase().replace(/^www\./, '');
    const chromiumCookies = await this.chromium.getCookies(cleanFilter).catch(() => []);
    const merged: CookieEntry[] = chromiumCookies.map((c) => ({
      name: c.name,
      value: '(sessão ativa)',
      domain: c.domain,
      path: c.path,
      expires: c.expires,
      httpOnly: c.httpOnly,
      secure: c.secure,
    }));

    for (const c of this.cookieJar.values()) {
      if (cleanFilter && !c.domain.toLowerCase().includes(cleanFilter)) continue;
      if (!merged.some((m) => m.name === c.name && m.domain === c.domain && m.path === c.path)) {
        merged.push({ ...c, value: '(cookie HTTP)' });
      }
    }
    return merged.slice(0, 120);
  }

  public async clearCookies(domainFilter?: string): Promise<number> {
    const cleanFilter = (domainFilter || '').trim().toLowerCase().replace(/^www\./, '');
    const removedChromium = await this.chromium.clearCookies(cleanFilter).catch(() => 0);
    let removedJar = 0;
    if (!cleanFilter) {
      removedJar = this.cookieJar.size;
      this.cookieJar.clear();
    } else {
      for (const [key, entry] of Array.from(this.cookieJar.entries())) {
        if (entry.domain.toLowerCase().includes(cleanFilter)) {
          this.cookieJar.delete(key);
          removedJar++;
        }
      }
    }
    this.savePersistedCookies();
    return removedChromium + removedJar;
  }

  public getDownloads(): BrowserDownloadItem[] {
    return this.chromium.getDownloads();
  }

  public getDownloadFileById(id: string): { item: BrowserDownloadItem; filePath: string } | null {
    return this.chromium.getDownloadFileById(id);
  }

  public async extractLinksAndProducts(tabId?: string) {
    const targetId = tabId || this.activeTabId;
    return this.chromium.extractLinksAndProducts(targetId);
  }

  public async extractAffiliateOrShortLink(tabId?: string) {
    const targetId = tabId || this.activeTabId;
    return this.chromium.extractAffiliateOrShortLink(targetId);
  }

  public async downloadFile(
    opts: { url?: string; elementId?: string; filename?: string; tabId?: string }
  ) {
    const targetId = opts.tabId || this.activeTabId;
    return this.chromium.downloadFile(targetId, opts);
  }

  // ==================== CONCURRENT MULTI-TAB BACKGROUND ENGINE & ENCRYPTED VAULT ====================

  public async checkAndAutofillTab(
    tabId: string,
    pageUrl: string,
    backgroundTaskId?: string
  ): Promise<{
    status: 'none' | 'filled_submitted' | 'pending_confirm' | 'no_credential' | 'pin_locked';
    request?: AutofillConfirmRequest;
  }> {
    if (!pageUrl || !pageUrl.startsWith('http')) {
      return { status: 'none' };
    }
    const loginCheck = await this.chromium.detectLoginFormOnPage(tabId);
    if (!loginCheck.hasLoginForm) {
      return { status: 'none' };
    }

    const pinStatus = getVaultPinStatus(this.sessionId);
    if (pinStatus.hasPin && !pinStatus.unlocked) {
      return { status: 'pin_locked' };
    }

    let match: ReturnType<typeof decryptCredentialForUrl> = null;
    try {
      match = decryptCredentialForUrl({
        sessionId: this.sessionId,
        ownerId: this.sessionId,
        targetUrl: loginCheck.pageUrl || pageUrl,
      });
    } catch (err: any) {
      if (String(err?.message || '').includes('COFRE_BLOQUEADO_PIN')) {
        return { status: 'pin_locked' };
      }
      throw err;
    }

    if (!match) {
      return { status: 'no_credential' };
    }

    const { entry, secret } = match;
    // Security policy: NEVER inject passwords into the page DOM before explicit user permission!
    // Require per-use screen confirmation ("Sim, Autorizar") before filling & submitting.
    const requestId = `af_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const req: AutofillConfirmRequest = {
      requestId,
      credId: entry.id,
      tabId,
      backgroundTaskId,
      domain: normalizeHostFromInput(loginCheck.pageUrl || pageUrl),
      rootDomain: entry.rootDomain,
      accountHint: entry.accountHint,
      url: loginCheck.pageUrl || pageUrl,
      pageTitle: loginCheck.title || entry.label,
    };

    this.pendingAutofillRequests.set(requestId, {
      request: req,
      usernameOrEmail: secret.usernameOrEmail,
      password: secret.password,
    });

    this.emitBackgroundEvent({
      type: 'autofill_confirm_required',
      data: req,
    });

    return { status: 'pending_confirm', request: req };
  }

  public async confirmAutofillSubmit(
    requestId: string,
    approve: boolean,
    trustDomain: boolean = true
  ): Promise<{ ok: boolean; submitted: boolean; message: string; observation: BrowserObservation }> {
    const pending = this.pendingAutofillRequests.get(requestId);
    if (!pending) {
      return {
        ok: false,
        submitted: false,
        message: 'Pedido de preenchimento expirado ou não encontrado.',
        observation: this.getObservation(),
      };
    }

    this.pendingAutofillRequests.delete(requestId);
    const { request, usernameOrEmail, password } = pending;

    if (!approve) {
      if (request.backgroundTaskId) {
        const bg = this.backgroundTasks.get(request.backgroundTaskId);
        if (bg) {
          bg.status = 'completed';
          bg.autofillStatus = 'none';
          bg.progressText = 'Envio de login cancelado pelo utilizador.';
          bg.updatedAt = Date.now();
          bg.finishedAt = Date.now();
          this.emitBackgroundTasksSnapshot();
        }
      }
      return {
        ok: true,
        submitted: false,
        message: 'Envio cancelado com segurança.',
        observation: this.getObservation(),
      };
    }

    if (trustDomain) {
      setCredentialTrust(this.sessionId, request.credId, true);
    }

    const filled = await this.chromium.fillCredentialsOnPage(
      request.tabId,
      request.rootDomain,
      usernameOrEmail,
      password,
      true
    );

    const activeTab = this.tabs.get(request.tabId);
    if (activeTab && filled.snapshot) {
      this.applyChromiumSnapshot(activeTab, filled.snapshot);
    }

    if (request.backgroundTaskId) {
      const bg = this.backgroundTasks.get(request.backgroundTaskId);
      if (bg) {
        bg.status = 'completed';
        bg.autofillStatus = 'filled_submitted';
        bg.progressText = filled.blockedByOriginMismatch
          ? 'Bloqueado por verificação de domínio.'
          : 'Sessão iniciada com sucesso em segundo plano.';
        if (filled.snapshot?.title) bg.title = filled.snapshot.title;
        if (filled.snapshot?.cleanedText) bg.textSnippet = filled.snapshot.cleanedText.slice(0, 1200);
        bg.updatedAt = Date.now();
        bg.finishedAt = Date.now();
        this.emitBackgroundTasksSnapshot();
      }
    }

    this.emitSessionSyncNeeded('autofill_confirmed');

    return {
      ok: !filled.blockedByOriginMismatch,
      submitted: filled.submitted,
      message: filled.blockedByOriginMismatch
        ? 'Bloqueado: o domínio mudou antes de submeter.'
        : `Login submetido em ${request.domain}.`,
      observation: this.getObservation(),
    };
  }

  public async runMultiBackgroundTabs(
    targets: Array<{ url: string; objective?: string; titleHint?: string }>
  ): Promise<BackgroundTabTask[]> {
    const cleanTargets = (targets || [])
      .filter((t) => t && typeof t.url === 'string' && t.url.trim())
      .slice(0, 6);
    if (cleanTargets.length === 0) return [];

    // Prune older finished tasks so at most 12 entries remain in history
    const sortedExisting = Array.from(this.backgroundTasks.values()).sort(
      (a, b) => a.startedAt - b.startedAt
    );
    while (sortedExisting.length >= 12) {
      const oldest = sortedExisting.shift();
      if (!oldest) break;
      if (oldest.status === 'completed' || oldest.status === 'stopped' || oldest.status === 'error') {
        void this.chromium.hibernateTab(oldest.tabId).catch(() => {});
        this.backgroundTasks.delete(oldest.id);
      } else {
        break;
      }
    }

    const createdTasks: BackgroundTabTask[] = cleanTargets.map((item, idx) => {
      let url = item.url.trim();
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      const domain = normalizeHostFromInput(url) || url;
      const now = Date.now();
      const id = `bgt_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
      const tabId = `bg_task_${id}`;
      const task: BackgroundTabTask = {
        id,
        tabId,
        url,
        domain,
        title: item.titleHint || domain,
        objective: (item.objective || `Aceder e ler ${domain}`).slice(0, 260),
        status: 'queued',
        progressText: 'A iniciar aba isolada em segundo plano...',
        startedAt: now,
        updatedAt: now,
      };
      this.backgroundTasks.set(id, task);
      return task;
    });

    this.emitBackgroundTasksSnapshot();

    await Promise.all(
      createdTasks.map(async (task) => {
        if (task.status === 'stopped' || task.status === 'paused') return;
        try {
          task.status = 'navigating';
          task.progressText = `A abrir ${task.domain} em segundo plano...`;
          task.updatedAt = Date.now();
          this.emitBackgroundTasksSnapshot();

          let snap: ChromiumRenderSnapshot | null = null;
          try {
            snap = await this.chromium.navigate(task.tabId, task.url, { width: 1280, height: 800 });
          } catch {
            // Fallback HTTP fetch if Playwright times out
            const httpRes = await this.executeHttpRequest(task.url, 'GET');
            const $ = cheerio.load(httpRes.html);
            const pageTitle = ($('title').first().text() || task.domain).trim();
            $('script, style, noscript').remove();
            const cleanText = $('body').text().replace(/\s+/g, ' ').trim();
            const headings = $('h1, h2, h3')
              .map((_, h) => $(h).text().replace(/\s+/g, ' ').trim())
              .get()
              .filter(Boolean)
              .slice(0, 8);

            task.url = httpRes.url || task.url;
            task.title = pageTitle || task.domain;
            task.headings = headings;
            task.textSnippet = cleanText.slice(0, 1200);
            task.requiresAuth =
              httpRes.status === 401 ||
              httpRes.status === 403 ||
              /log in|iniciar sessão|sign in|entrar/i.test(cleanText.slice(0, 500));
            task.summary =
              headings.length > 0
                ? headings.slice(0, 4).join(' · ')
                : cleanText.slice(0, 280) || `${pageTitle} carregado via HTTP ${httpRes.status}`;
            task.status = 'completed';
            task.progressText = 'Leitura concluída em segundo plano.';
            task.updatedAt = Date.now();
            task.finishedAt = Date.now();
            this.emitBackgroundTasksSnapshot();
            return;
          }

          if ((task.status as BackgroundTabTask['status']) === 'stopped') {
            await this.chromium.hibernateTab(task.tabId).catch(() => {});
            return;
          }

          task.url = snap.url || task.url;
          task.domain = normalizeHostFromInput(task.url) || task.domain;
          task.title = snap.title || task.domain;
          task.headings = (snap.headings || []).slice(0, 8);
          task.textSnippet = (snap.cleanedText || '').slice(0, 1400);
          task.screenshotThumb = snap.screenshotBase64;
          task.status = 'extracting';
          task.progressText = 'A extrair conteúdo e verificar sessão...';
          task.updatedAt = Date.now();
          this.emitBackgroundTasksSnapshot();

          const autofillResult = await this.checkAndAutofillTab(task.tabId, task.url, task.id);
          task.autofillStatus = autofillResult.status;

          if (autofillResult.status === 'pin_locked') {
            task.status = 'waiting_user';
            task.requiresAuth = true;
            task.progressText = 'Cofre Pessoal bloqueado por PIN.';
            task.summary = `Login detetado em ${task.domain}, mas o Cofre Pessoal está bloqueado por PIN. Desbloqueia nas Definições para autorizar o preenchimento.`;
            task.updatedAt = Date.now();
            this.emitBackgroundTasksSnapshot();
            return;
          }

          if (autofillResult.status === 'pending_confirm') {
            task.status = 'waiting_user';
            task.requiresAuth = true;
            task.progressText = 'Credenciais preenchidas — aguarda clique de confirmação.';
            task.summary = `Formulário de login detetado em ${task.domain}. Preenchemos os teus dados do cofre; confirma com 1 clique para iniciar sessão.`;
            task.updatedAt = Date.now();
            this.emitBackgroundTasksSnapshot();
            return;
          }

          if (autofillResult.status === 'filled_submitted') {
            await new Promise((r) => setTimeout(r, 900));
            const refreshedSnap = await this.chromium
              .navigate(task.tabId, task.url, { width: 1280, height: 800 })
              .catch(() => snap);
            if (refreshedSnap) {
              task.url = refreshedSnap.url || task.url;
              task.title = refreshedSnap.title || task.title;
              task.headings = (refreshedSnap.headings || []).slice(0, 8);
              task.textSnippet = (refreshedSnap.cleanedText || '').slice(0, 1400);
              task.screenshotThumb = refreshedSnap.screenshotBase64;
            }
          }

          const lowSnippet = `${task.title} ${task.textSnippet || ''}`.toLowerCase();
          task.requiresAuth =
            autofillResult.status === 'no_credential' ||
            /iniciar sessão|fazer login|log in|sign in|criar conta/.test(lowSnippet.slice(0, 600));

          const topHeadings = (task.headings || []).filter(Boolean).slice(0, 4);
          task.summary =
            topHeadings.length > 0
              ? `${topHeadings.join(' · ')}${task.textSnippet ? ` — ${task.textSnippet.slice(0, 220)}` : ''}`
              : (task.textSnippet || '').slice(0, 280) || `Página ${task.title} aberta em segundo plano.`;
          task.status = 'completed';
          task.progressText =
            autofillResult.status === 'filled_submitted'
              ? 'Sessão autenticada e leitura concluída.'
              : 'Concluído em segundo plano.';
          task.updatedAt = Date.now();
          task.finishedAt = Date.now();
          this.emitBackgroundTasksSnapshot();
        } catch (err: any) {
          task.status = 'error';
          task.progressText = err?.message || 'Erro ao aceder em segundo plano.';
          task.updatedAt = Date.now();
          task.finishedAt = Date.now();
          this.emitBackgroundTasksSnapshot();
        }
      })
    );

    this.emitSessionSyncNeeded('background_multi_tab');
    return createdTasks;
  }

  public async controlBackgroundTab(
    taskId: string,
    action: 'pause' | 'stop' | 'focus' | 'dismiss'
  ): Promise<{ ok: boolean; tasks: BackgroundTabTask[]; observation?: BrowserObservation }> {
    const task = this.backgroundTasks.get(taskId);
    if (!task) {
      return { ok: false, tasks: this.getBackgroundTasks() };
    }

    if (action === 'pause') {
      task.status = 'paused';
      task.progressText = 'Em pausa pelo utilizador.';
      task.updatedAt = Date.now();
      this.emitBackgroundTasksSnapshot();
      return { ok: true, tasks: this.getBackgroundTasks() };
    }

    if (action === 'stop') {
      task.status = 'stopped';
      task.progressText = 'Interrompido pelo utilizador.';
      task.updatedAt = Date.now();
      task.finishedAt = Date.now();
      await this.chromium.hibernateTab(task.tabId).catch(() => {});
      this.emitBackgroundTasksSnapshot();
      return { ok: true, tasks: this.getBackgroundTasks() };
    }

    if (action === 'dismiss') {
      await this.chromium.hibernateTab(task.tabId).catch(() => {});
      this.backgroundTasks.delete(taskId);
      this.emitBackgroundTasksSnapshot();
      return { ok: true, tasks: this.getBackgroundTasks() };
    }

    // Explicit 'focus': user clicked "Abrir aqui" to bring this background URL into foreground
    const obs = await this.openUrl(task.url, true);
    return { ok: true, tasks: this.getBackgroundTasks(), observation: obs };
  }

  public clearFinishedBackgroundTabs(): BackgroundTabTask[] {
    for (const [id, task] of Array.from(this.backgroundTasks.entries())) {
      if (task.status === 'completed' || task.status === 'stopped' || task.status === 'error') {
        void this.chromium.hibernateTab(task.tabId).catch(() => {});
        this.backgroundTasks.delete(id);
      }
    }
    this.emitBackgroundTasksSnapshot();
    return this.getBackgroundTasks();
  }

  public async exportEncryptedSessionVault(): Promise<EncryptedSessionVaultEnvelope> {
    const state = await this.chromium.exportStorageStateObject();
    return encryptSessionStorageState(this.sessionId, state);
  }

  public async restoreEncryptedSessionVault(envelope: {
    ciphertext: string;
    iv: string;
    authTag: string;
  }): Promise<{ ok: boolean; cookiesLoaded: number; originsLoaded: number }> {
    const decoded = decryptSessionStorageState(this.sessionId, envelope);
    if (!decoded) {
      return { ok: false, cookiesLoaded: 0, originsLoaded: 0 };
    }
    const res = await this.chromium.hydrateFromStorageState(decoded);
    return { ok: true, ...res };
  }
}
