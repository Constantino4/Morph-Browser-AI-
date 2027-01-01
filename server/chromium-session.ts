import * as fs from 'fs';
import * as path from 'path';
import { chromium, type Browser, type BrowserContext, type Download, type Page } from 'playwright';
import type { InteractiveElement } from './browser-engine.js';
import { isBlockedLocalUrl } from './studio-visual-qa.js';

export interface ChromiumViewport {
  width: number;
  height: number;
}

export interface ChromiumIframeBox {
  x: number;
  y: number;
  width: number;
  height: number;
  src?: string;
}

export interface CapturedMediaItem {
  url: string;
  mimeType: string;
  kind: 'video' | 'audio' | 'image';
  title?: string;
}

export interface ChromiumRenderSnapshot {
  url: string;
  title: string;
  statusCode: number;
  html: string;
  screenshotBase64: string;
  viewportWidth: number;
  viewportHeight: number;
  themeColor: string;
  colorScheme: 'light' | 'dark';
  scrollY: number;
  maxScrollY: number;
  cleanedText: string;
  metaDescription: string;
  headings: string[];
  iframeBoxes: ChromiumIframeBox[];
  capturedMedia: CapturedMediaItem[];
  interactiveElements: Array<
    InteractiveElement & {
      bbox?: { x: number; y: number; width: number; height: number };
    }
  >;
}

export interface ChromiumShieldStatus {
  adBlockEnabled: boolean;
  trackerBlockEnabled: boolean;
  antiFingerprintEnabled: boolean;
  httpsFirst: boolean;
  safeBrowsingLevel: 'enhanced' | 'standard' | 'off';
  thirdPartyCookies: 'block' | 'block_incognito' | 'allow';
  desktopSiteMode: boolean;
  defaultZoomPercent: number;
  lightweightSpeedMode: boolean;
  javascriptEnabled: boolean;
  blockPopupsAndRedirects: boolean;
  soundEnabled: boolean;
  sitePermissions?: Record<string, 'allow' | 'ask' | 'block'>;
  blockedAdsCount: number;
  blockedTrackersCount: number;
  blockedThreatsCount: number;
  httpsUpgradesCount: number;
  lastBlockedHosts: string[];
}

export interface BrowserDownloadItem {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  timestamp: number;
  status: 'completed' | 'in_progress' | 'failed';
  sizeBytes?: number;
  downloadUrl?: string;
  error?: string;
}

export interface ExtractedProductItem {
  title: string;
  url: string;
  price?: string;
  rating?: string;
  asin?: string;
  imageUrl?: string;
}

export interface ExtractedPageData {
  pageUrl: string;
  pageTitle: string;
  siteStripeDetected: boolean;
  products: ExtractedProductItem[];
  affiliateLinks: Array<{ text: string; url: string }>;
  downloadLinks: Array<{ text: string; url: string; ext: string }>;
  topLinks: Array<{ text: string; url: string }>;
}

const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024; // 25 MB safety limit

const DEFAULT_VIEWPORT_WIDTH = 1180;
const DEFAULT_VIEWPORT_HEIGHT = 820;

const BLOCKED_TRACKER_PATTERNS = [
  'google-analytics.com',
  'googletagmanager.com',
  'facebook.net/en_US/fbevents',
  'connect.facebook.net',
  'hotjar.com',
  'amplitude.com',
  'segment.io',
  'sentry.io',
  'clarity.ms',
  'mixpanel.com',
  'scorecardresearch.com',
  'quantserve.com',
  'fullstory.com',
  'mouseflow.com',
  'branch.io',
  'appsflyer.com',
  'adjust.com',
];

const BLOCKED_AD_PATTERNS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.',
  'ads-twitter.com',
  'amazon-adsystem.com',
  'adnxs.com',
  'criteo.com',
  'outbrain.com',
  'taboola.com',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'moatads.com',
  'casalemedia.com',
  'advertising.com',
];

const BLOCKED_THREAT_PATTERNS = [
  'coinhive.',
  'cryptoloot.',
  'coin-hive.',
  'evil-tracker.',
  'scam-login.',
  'verify-wallet-seed',
  'paypal-security-update',
  'appleid-unlock',
];

const DANGEROUS_DOWNLOAD_EXT_RE = /\.(exe|bat|cmd|scr|vbs|pif|cpl|hta)(\?|$)/i;

const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const MOBILE_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36';

let sharedBrowserPromise: Promise<Browser> | null = null;
let chromiumUnavailableReason: string | null = null;

function resolveChromiumExecutable(): string | undefined {
  try {
    const defaultExec = chromium.executablePath();
    if (defaultExec && fs.existsSync(defaultExec)) {
      return defaultExec;
    }
  } catch {}

  const directCandidates = [
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const p of directCandidates) {
    if (fs.existsSync(p)) return p;
  }

  for (const baseDir of ['/ms-playwright', path.join(process.env.HOME || '/root', '.cache/ms-playwright')]) {
    try {
      if (!fs.existsSync(baseDir)) continue;
      for (const entry of fs.readdirSync(baseDir)) {
        if (!entry.startsWith('chromium')) continue;
        const shellBin = path.join(baseDir, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (fs.existsSync(shellBin)) return shellBin;
        const chromeBin = path.join(baseDir, entry, 'chrome-linux', 'chrome');
        if (fs.existsSync(chromeBin)) return chromeBin;
      }
    } catch {}
  }

  return undefined;
}

function clampViewport(vp?: Partial<ChromiumViewport>): ChromiumViewport {
  const rawW = Number(vp?.width);
  const rawH = Number(vp?.height);
  const width = !Number.isNaN(rawW) && rawW > 0 ? Math.max(320, Math.min(1920, Math.round(rawW))) : DEFAULT_VIEWPORT_WIDTH;
  const height = !Number.isNaN(rawH) && rawH > 0 ? Math.max(420, Math.min(1440, Math.round(rawH))) : DEFAULT_VIEWPORT_HEIGHT;
  return { width, height };
}

function getRootDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join('.');
}

async function getSharedBrowser(): Promise<Browser> {
  if (chromiumUnavailableReason) {
    throw new Error(chromiumUnavailableReason);
  }
  if (!sharedBrowserPromise) {
    const executablePath = resolveChromiumExecutable();
    sharedBrowserPromise = chromium
      .launch({
        ...(executablePath ? { executablePath } : {}),
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
          '--disable-features=IsolateOrigins,site-per-process',
        ],
      })
      .then((browser) => {
        browser.on('disconnected', () => {
          sharedBrowserPromise = null;
        });
        return browser;
      })
      .catch((err) => {
        sharedBrowserPromise = null;
        chromiumUnavailableReason = err?.message || 'Chromium unavailable';
        throw err;
      });
  }
  return sharedBrowserPromise;
}

export class ChromiumSessionManager {
  private readonly sessionId: string;
  private readonly storageStatePath: string;
  private readonly downloadsDir: string;
  private downloadLocalPaths: Map<string, string> = new Map();
  private inFlightDownloads: WeakMap<Download, Promise<BrowserDownloadItem | null>> = new WeakMap();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private contextPromise: Promise<BrowserContext> | null = null;
  private incognitoContextPromise: Promise<BrowserContext> | null = null;
  private incognitoTabIds: Set<string> = new Set();
  private pages: Map<string, Page> = new Map();
  private cursorPos: Map<string, { x: number; y: number }> = new Map();
  private lastSnapshots: Map<string, ChromiumRenderSnapshot> = new Map();
  private tabCapturedMedia: Map<string, CapturedMediaItem[]> = new Map();
  private downloads: BrowserDownloadItem[] = [];
  private shieldSettings = {
    adBlockEnabled: true,
    trackerBlockEnabled: true,
    antiFingerprintEnabled: true,
    httpsFirst: true,
    safeBrowsingLevel: 'enhanced' as 'enhanced' | 'standard' | 'off',
    doNotTrack: true,
    thirdPartyCookies: 'block' as 'block' | 'block_incognito' | 'allow',
    jsSecurityMode: true,
    javascriptEnabled: true,
    blockPopupsAndRedirects: true,
    soundEnabled: true,
    desktopSiteMode: false,
    defaultZoomPercent: 100,
    simplifiedPageView: false,
    showHyperlinksInReader: true,
    preferredLanguages: ['pt-PT', 'pt', 'en-US', 'en'],
    lightweightSpeedMode: true,
    sitePermissions: {
      location: 'ask',
      camera: 'ask',
      microphone: 'ask',
      notifications: 'ask',
      clipboard: 'ask',
    } as Record<string, 'allow' | 'ask' | 'block'>,
  };
  private blockedAdsCount = 0;
  private blockedTrackersCount = 0;
  private blockedThreatsCount = 0;
  private httpsUpgradesCount = 0;
  private lastBlockedHosts: string[] = [];
  private activeViewport: ChromiumViewport = {
    width: DEFAULT_VIEWPORT_WIDTH,
    height: DEFAULT_VIEWPORT_HEIGHT,
  };

  constructor(sessionId: string = 'default') {
    const safeSid = (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
    this.sessionId = safeSid;
    this.storageStatePath = path.resolve(process.cwd(), '.morph-sessions', `state_${safeSid}.json`);
    this.downloadsDir = path.resolve(process.cwd(), '.morph-downloads', safeSid);
  }

  public getShieldStatus(): ChromiumShieldStatus {
    return {
      adBlockEnabled: this.shieldSettings.adBlockEnabled,
      trackerBlockEnabled: this.shieldSettings.trackerBlockEnabled,
      antiFingerprintEnabled: this.shieldSettings.antiFingerprintEnabled,
      httpsFirst: this.shieldSettings.httpsFirst,
      safeBrowsingLevel: this.shieldSettings.safeBrowsingLevel,
      thirdPartyCookies: this.shieldSettings.thirdPartyCookies,
      desktopSiteMode: this.shieldSettings.desktopSiteMode,
      defaultZoomPercent: this.shieldSettings.defaultZoomPercent,
      lightweightSpeedMode: this.shieldSettings.lightweightSpeedMode,
      javascriptEnabled: this.shieldSettings.javascriptEnabled,
      blockPopupsAndRedirects: this.shieldSettings.blockPopupsAndRedirects,
      soundEnabled: this.shieldSettings.soundEnabled,
      sitePermissions: { ...this.shieldSettings.sitePermissions },
      blockedAdsCount: this.blockedAdsCount,
      blockedTrackersCount: this.blockedTrackersCount,
      blockedThreatsCount: this.blockedThreatsCount,
      httpsUpgradesCount: this.httpsUpgradesCount,
      lastBlockedHosts: [...this.lastBlockedHosts],
    };
  }

  public recordHttpsUpgrade(): void {
    this.httpsUpgradesCount++;
  }

  public recordBlockedThreat(rawUrl: string): void {
    this.recordBlockedHost(rawUrl, 'threat');
  }

  private async resetContexts(): Promise<void> {
    for (const [tabId, p] of Array.from(this.pages.entries())) {
      this.pages.delete(tabId);
      if (!p.isClosed()) await p.close().catch(() => {});
    }
    if (this.incognitoContextPromise) {
      const inc = await this.incognitoContextPromise.catch(() => null);
      this.incognitoContextPromise = null;
      if (inc) await inc.close().catch(() => {});
    }
    if (this.contextPromise) {
      await this.persistStorageNow();
      const ctx = await this.contextPromise.catch(() => null);
      this.contextPromise = null;
      if (ctx) await ctx.close().catch(() => {});
    }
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
    const prevPermsJson = JSON.stringify(this.shieldSettings.sitePermissions || {});
    const nextPermsJson = updates.sitePermissions
      ? JSON.stringify({ ...this.shieldSettings.sitePermissions, ...updates.sitePermissions })
      : prevPermsJson;
    const needsContextRebuild =
      (updates.javascriptEnabled !== undefined &&
        Boolean(updates.javascriptEnabled) !== this.shieldSettings.javascriptEnabled) ||
      (updates.desktopSiteMode !== undefined &&
        Boolean(updates.desktopSiteMode) !== this.shieldSettings.desktopSiteMode) ||
      (updates.soundEnabled !== undefined &&
        Boolean(updates.soundEnabled) !== this.shieldSettings.soundEnabled) ||
      (updates.blockPopupsAndRedirects !== undefined &&
        Boolean(updates.blockPopupsAndRedirects) !== this.shieldSettings.blockPopupsAndRedirects) ||
      nextPermsJson !== prevPermsJson;

    if (updates.adBlockEnabled !== undefined) {
      this.shieldSettings.adBlockEnabled = Boolean(updates.adBlockEnabled);
    }
    if (updates.trackerBlockEnabled !== undefined) {
      this.shieldSettings.trackerBlockEnabled = Boolean(updates.trackerBlockEnabled);
    }
    if (updates.antiFingerprintEnabled !== undefined) {
      this.shieldSettings.antiFingerprintEnabled = Boolean(updates.antiFingerprintEnabled);
    }
    if (updates.httpsFirst !== undefined) {
      this.shieldSettings.httpsFirst = Boolean(updates.httpsFirst);
    }
    if (updates.safeBrowsingLevel !== undefined) {
      this.shieldSettings.safeBrowsingLevel = updates.safeBrowsingLevel;
    }
    if (updates.doNotTrack !== undefined) {
      this.shieldSettings.doNotTrack = Boolean(updates.doNotTrack);
    }
    if (updates.thirdPartyCookies !== undefined) {
      this.shieldSettings.thirdPartyCookies = updates.thirdPartyCookies;
    }
    if (updates.jsSecurityMode !== undefined) {
      this.shieldSettings.jsSecurityMode = Boolean(updates.jsSecurityMode);
    }
    if (updates.javascriptEnabled !== undefined) {
      this.shieldSettings.javascriptEnabled = Boolean(updates.javascriptEnabled);
    }
    if (updates.blockPopupsAndRedirects !== undefined) {
      this.shieldSettings.blockPopupsAndRedirects = Boolean(updates.blockPopupsAndRedirects);
    }
    if (updates.soundEnabled !== undefined) {
      this.shieldSettings.soundEnabled = Boolean(updates.soundEnabled);
    }
    if (updates.desktopSiteMode !== undefined) {
      this.shieldSettings.desktopSiteMode = Boolean(updates.desktopSiteMode);
    }
    if (updates.defaultZoomPercent !== undefined) {
      this.shieldSettings.defaultZoomPercent = Math.max(
        75,
        Math.min(175, Math.round(Number(updates.defaultZoomPercent) || 100))
      );
    }
    if (updates.simplifiedPageView !== undefined) {
      this.shieldSettings.simplifiedPageView = Boolean(updates.simplifiedPageView);
    }
    if (updates.showHyperlinksInReader !== undefined) {
      this.shieldSettings.showHyperlinksInReader = Boolean(updates.showHyperlinksInReader);
    }
    if (Array.isArray(updates.preferredLanguages) && updates.preferredLanguages.length > 0) {
      this.shieldSettings.preferredLanguages = updates.preferredLanguages.slice(0, 10);
    }
    if (updates.lightweightSpeedMode !== undefined) {
      this.shieldSettings.lightweightSpeedMode = Boolean(updates.lightweightSpeedMode);
    }
    if (updates.sitePermissions && typeof updates.sitePermissions === 'object') {
      const merged: Record<string, 'allow' | 'ask' | 'block'> = { ...this.shieldSettings.sitePermissions };
      for (const [k, v] of Object.entries(updates.sitePermissions)) {
        if (v === 'allow' || v === 'ask' || v === 'block') {
          merged[k] = v;
        }
      }
      this.shieldSettings.sitePermissions = merged;
    }

    if (needsContextRebuild) {
      void this.resetContexts();
    }

    return this.getShieldStatus();
  }

  public getDownloads(): BrowserDownloadItem[] {
    return [...this.downloads];
  }

  public getDownloadFileById(id: string): { item: BrowserDownloadItem; filePath: string } | null {
    const cleanId = String(id || '').trim();
    const item = this.downloads.find((d) => d.id === cleanId && d.status === 'completed');
    if (!item) return null;
    const localPath = this.downloadLocalPaths.get(cleanId);
    if (!localPath) return null;
    const resolvedRoot = path.resolve(this.downloadsDir);
    const resolvedFile = path.resolve(localPath);
    if (!resolvedFile.startsWith(resolvedRoot + path.sep)) return null;
    if (!fs.existsSync(resolvedFile)) return null;
    return { item, filePath: resolvedFile };
  }

  public clearDownloads(): number {
    const count = this.downloads.length;
    for (const filePath of this.downloadLocalPaths.values()) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {}
    }
    this.downloadLocalPaths.clear();
    this.downloads = [];
    return count;
  }

  private sanitizeDownloadFilename(rawName: string): string {
    const base = path.basename(String(rawName || 'ficheiro')).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
    return base && base !== '.' && base !== '..' ? base : 'ficheiro';
  }

  private persistPlaywrightDownload(download: Download): Promise<BrowserDownloadItem | null> {
    const existingPromise = this.inFlightDownloads.get(download);
    if (existingPromise) return existingPromise;

    const task = (async (): Promise<BrowserDownloadItem | null> => {
      const dlUrl = download.url();
      const suggested = this.sanitizeDownloadFilename(download.suggestedFilename() || 'ficheiro');
      if (this.shieldSettings.safeBrowsingLevel === 'enhanced' && DANGEROUS_DOWNLOAD_EXT_RE.test(suggested || dlUrl)) {
        this.recordBlockedHost(dlUrl, 'threat');
        await download.cancel().catch(() => {});
        return null;
      }
      const existing = this.downloads.find((d) => d.url === dlUrl && Date.now() - d.timestamp < 5000);
      if (existing) return existing;

      const dlId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const dl: BrowserDownloadItem = {
        id: dlId,
        filename: suggested,
        url: dlUrl,
        mimeType: 'application/octet-stream',
        timestamp: Date.now(),
        status: 'in_progress',
      };
      this.downloads.unshift(dl);
      this.downloads = this.downloads.slice(0, 40);

      try {
        fs.mkdirSync(this.downloadsDir, { recursive: true });
        const targetPath = path.join(this.downloadsDir, `${dlId}_${suggested}`);
        await download.saveAs(targetPath);
        const stat = fs.statSync(targetPath);
        if (stat.size > MAX_DOWNLOAD_BYTES) {
          fs.unlinkSync(targetPath);
          dl.status = 'failed';
          dl.error = 'Ficheiro excede o limite de 25 MB.';
          return dl;
        }
        this.downloadLocalPaths.set(dlId, targetPath);
        dl.sizeBytes = stat.size;
        dl.status = 'completed';
        dl.downloadUrl = `/api/browser/downloads/${dlId}/file`;
        return dl;
      } catch (err: any) {
        dl.status = 'failed';
        dl.error = err?.message || 'Falha ao guardar ficheiro descarregado.';
        return dl;
      }
    })();

    this.inFlightDownloads.set(download, task);
    return task;
  }

  public async clearAllBrowsingData(options: { clearCookies?: boolean; clearCache?: boolean }): Promise<{ cookiesRemoved: number }> {
    let cookiesRemoved = 0;
    if (options.clearCookies) {
      cookiesRemoved = await this.clearCookies();
      try {
        if (fs.existsSync(this.storageStatePath)) {
          fs.unlinkSync(this.storageStatePath);
        }
      } catch {}
    }
    if (options.clearCache) {
      this.lastSnapshots.clear();
      this.tabCapturedMedia.clear();
      for (const page of this.pages.values()) {
        if (!page.isClosed()) {
          await page
            .evaluate(() => {
              try { localStorage.clear(); } catch {}
              try { sessionStorage.clear(); } catch {}
            })
            .catch(() => {});
        }
      }
    }
    return { cookiesRemoved };
  }

  public async closeAllIncognitoTabs(): Promise<number> {
    const incIds = Array.from(this.incognitoTabIds);
    for (const tabId of incIds) {
      await this.closeTab(tabId);
    }
    return incIds.length;
  }

  public isPageOpen(tabId: string): boolean {
    const p = this.pages.get(tabId);
    return Boolean(p && !p.isClosed());
  }

  private async humanDelay(minMs: number, maxMs: number): Promise<void> {
    const wait = Math.round(minMs + Math.random() * Math.max(0, maxMs - minMs));
    await new Promise((resolve) => setTimeout(resolve, wait));
  }

  private pickHumanPoint(bbox: { x: number; y: number; width: number; height: number }): { x: number; y: number } {
    const padX = Math.max(2, bbox.width * 0.22);
    const padY = Math.max(2, bbox.height * 0.22);
    const usableW = Math.max(2, bbox.width - padX * 2);
    const usableH = Math.max(2, bbox.height - padY * 2);
    return {
      x: Math.round(bbox.x + padX + Math.random() * usableW),
      y: Math.round(bbox.y + padY + Math.random() * usableH),
    };
  }

  private async humanMoveMouse(tabId: string, page: Page, targetX: number, targetY: number): Promise<void> {
    const vp = page.viewportSize() || this.activeViewport;
    const clampedX = Math.max(1, Math.min(vp.width - 1, Math.round(targetX)));
    const clampedY = Math.max(1, Math.min(vp.height - 1, Math.round(targetY)));
    const start = this.cursorPos.get(tabId) || {
      x: Math.round(vp.width * (0.35 + Math.random() * 0.3)),
      y: Math.round(vp.height * (0.35 + Math.random() * 0.3)),
    };
    const dx = clampedX - start.x;
    const dy = clampedY - start.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 4) {
      await page.mouse.move(clampedX, clampedY, { steps: 2 }).catch(() => {});
      this.cursorPos.set(tabId, { x: clampedX, y: clampedY });
      return;
    }

    const perpLen = Math.max(1, dist);
    const arcScale = Math.min(48, Math.max(8, dist * 0.14)) * (Math.random() > 0.5 ? 1 : -1);
    const normX = -dy / perpLen;
    const normY = dx / perpLen;

    const cp1 = {
      x: start.x + dx * 0.3 + normX * arcScale,
      y: start.y + dy * 0.3 + normY * arcScale,
    };
    const cp2 = {
      x: start.x + dx * 0.72 + normX * arcScale * 0.55,
      y: start.y + dy * 0.72 + normY * arcScale * 0.55,
    };

    const steps = Math.max(8, Math.min(22, Math.round(dist / 28)));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const u = 1 - eased;
      const bx = u * u * u * start.x + 3 * u * u * eased * cp1.x + 3 * u * eased * eased * cp2.x + eased * eased * eased * clampedX;
      const by = u * u * u * start.y + 3 * u * u * eased * cp1.y + 3 * u * eased * eased * cp2.y + eased * eased * eased * clampedY;
      const jitterX = i < steps ? (Math.random() - 0.5) * 1.6 : 0;
      const jitterY = i < steps ? (Math.random() - 0.5) * 1.6 : 0;
      const px = Math.max(1, Math.min(vp.width - 1, Math.round(bx + jitterX)));
      const py = Math.max(1, Math.min(vp.height - 1, Math.round(by + jitterY)));
      await page.mouse.move(px, py).catch(() => {});
      await this.humanDelay(7, 16);
    }
    this.cursorPos.set(tabId, { x: clampedX, y: clampedY });
  }

  private async humanClickCoordinates(tabId: string, page: Page, targetX: number, targetY: number): Promise<void> {
    await this.humanMoveMouse(tabId, page, targetX, targetY);
    await this.humanDelay(65, 145);
    await page.mouse.down().catch(() => {});
    await this.humanDelay(48, 112);
    await page.mouse.up().catch(() => {});
  }

  private async humanTypeText(page: Page, text: string, submit: boolean = false): Promise<void> {
    const content = String(text || '');
    if (content.length > 180) {
      const mid = Math.floor(content.length * 0.6);
      await page.keyboard.insertText(content.slice(0, mid)).catch(() => {});
      await this.humanDelay(90, 170);
      await page.keyboard.insertText(content.slice(mid)).catch(() => {});
    } else {
      for (let i = 0; i < content.length; i++) {
        const ch = content[i];
        await page.keyboard.type(ch, { delay: Math.round(28 + Math.random() * 52) }).catch(() => {});
        if (ch === ' ' || ch === '.' || ch === '@' || i % 14 === 13) {
          await this.humanDelay(35, 95);
        }
      }
    }
    if (submit) {
      await this.humanDelay(120, 240);
      await page.keyboard.press('Enter').catch(() => {});
    }
  }

  private recordBlockedHost(rawUrl: string, kind: 'ad' | 'tracker' | 'threat'): void {
    if (kind === 'ad') this.blockedAdsCount++;
    else if (kind === 'tracker') this.blockedTrackersCount++;
    else this.blockedThreatsCount++;
    try {
      const host = new URL(rawUrl).hostname.replace(/^www\./, '');
      if (host && !this.lastBlockedHosts.includes(host)) {
        this.lastBlockedHosts.unshift(host);
        this.lastBlockedHosts = this.lastBlockedHosts.slice(0, 12);
      }
    } catch {}
  }

  private schedulePersistStorage(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.persistStorageNow();
    }, 650);
  }

  private async persistStorageNow(): Promise<void> {
    if (!this.contextPromise) return;
    try {
      const ctx = await this.contextPromise.catch(() => null);
      if (!ctx) return;
      const dir = path.dirname(this.storageStatePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      await ctx.storageState({ path: this.storageStatePath });
    } catch {}
  }

  public getViewport(): ChromiumViewport {
    return { ...this.activeViewport };
  }

  public async setViewport(vp?: Partial<ChromiumViewport>): Promise<void> {
    if (!vp || (!vp.width && !vp.height)) return;
    const next = clampViewport(vp);
    const deltaW = Math.abs(next.width - this.activeViewport.width);
    const deltaH = Math.abs(next.height - this.activeViewport.height);
    if (deltaW < 18 && deltaH < 18) return;

    this.activeViewport = next;
    for (const page of this.pages.values()) {
      if (!page.isClosed()) {
        await page.setViewportSize(next).catch(() => {});
      }
    }
  }

  public async resizeTabViewport(tabId: string, vp?: Partial<ChromiumViewport>): Promise<ChromiumRenderSnapshot | null> {
    if (!vp || (!vp.width && !vp.height)) return null;
    const next = clampViewport(vp);
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) return null;
    const cur = page.viewportSize() || this.activeViewport;
    if (Math.abs(cur.width - next.width) < 12 && Math.abs(cur.height - next.height) < 12) {
      return this.lastSnapshots.get(tabId) || null;
    }
    this.activeViewport = next;
    await page.setViewportSize(next).catch(() => {});
    await page.waitForTimeout(260);
    return this.captureState(tabId, page, 200);
  }

  private async configureContext(context: BrowserContext, isIncognitoContext: boolean = false): Promise<void> {
    const perms = this.shieldSettings.sitePermissions || {};
    const grantedPerms: string[] = [];
    if (perms.microphone === 'allow') grantedPerms.push('microphone');
    if (perms.camera === 'allow') grantedPerms.push('camera');
    if (perms.location === 'allow') grantedPerms.push('geolocation');
    if (perms.notifications === 'allow') grantedPerms.push('notifications');
    if (perms.clipboard === 'allow') grantedPerms.push('clipboard-read', 'clipboard-write');
    try {
      await context.clearPermissions();
      if (grantedPerms.length > 0) {
        await context.grantPermissions(grantedPerms);
      }
    } catch {}

    const initOpts = {
      enableAntiFp: this.shieldSettings.antiFingerprintEnabled,
      doNotTrack: this.shieldSettings.doNotTrack,
      jsSecurity: this.shieldSettings.jsSecurityMode,
      blockPopups: this.shieldSettings.blockPopupsAndRedirects,
      soundEnabled: this.shieldSettings.soundEnabled,
      languages: this.shieldSettings.preferredLanguages,
      blockMic: perms.microphone === 'block',
      blockCam: perms.camera === 'block',
      blockGeo: perms.location === 'block',
      blockNotif: perms.notifications === 'block',
      blockClipboard: perms.clipboard === 'block',
    };

    await context.addInitScript((opts) => {
      try {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        const langs = Array.isArray(opts.languages) && opts.languages.length > 0
          ? opts.languages
          : ['pt-PT', 'pt', 'en-US', 'en'];
        Object.defineProperty(navigator, 'languages', { get: () => langs });
        Object.defineProperty(navigator, 'language', { get: () => langs[0] || 'pt-PT' });
        Object.defineProperty(navigator, 'plugins', {
          get: () => [
            { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
            { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
          ],
        });

        if (opts.doNotTrack) {
          Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' });
        }

        if (opts.enableAntiFp) {
          Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
          Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
          if ('getBattery' in navigator) {
            (navigator as any).getBattery = () =>
              Promise.resolve({ charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1.0 });
          }

          // Neutralize Canvas fingerprinting with imperceptible noise
          const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
          CanvasRenderingContext2D.prototype.getImageData = function (sx: number, sy: number, sw: number, sh: number) {
            const img = origGetImageData.apply(this, [sx, sy, sw, sh]);
            if (img?.data?.length > 4) {
              img.data[0] = img.data[0] ^ 1;
            }
            return img;
          };

          // Normalize WebGL vendor/renderer strings
          if (typeof WebGLRenderingContext !== 'undefined') {
            const origGetParam = WebGLRenderingContext.prototype.getParameter;
            WebGLRenderingContext.prototype.getParameter = function (param: number) {
              if (param === 37445) return 'Google Inc. (Morph Privacy)';
              if (param === 37446) return 'ANGLE (Morph Secure GPU)';
              return origGetParam.call(this, param);
            };
          }

          // WebRTC local IP leak protection
          const OrigRTC = (window as any).RTCPeerConnection;
          if (typeof OrigRTC === 'function') {
            (window as any).RTCPeerConnection = function (config?: RTCConfiguration) {
              const safeConfig = config ? { ...config, iceTransportPolicy: 'relay' as const } : { iceTransportPolicy: 'relay' as const };
              return new OrigRTC(safeConfig);
            };
          }
        }

        if (opts.jsSecurity) {
          // Mitigate high-precision Spectre-style timing side channels
          try {
            const origNow = performance.now.bind(performance);
            performance.now = () => Math.round(origNow() * 10) / 10;
          } catch {}
        }

        if (opts.blockPopups) {
          window.open = () => null;
        }

        if (!opts.soundEnabled) {
          const muteAll = () => {
            document.querySelectorAll('video, audio').forEach((node) => {
              const m = node as HTMLMediaElement;
              m.muted = true;
              m.volume = 0;
            });
          };
          document.addEventListener('DOMContentLoaded', muteAll);
          setInterval(muteAll, 1500);
        }

        // Enforce blocked device permissions from Morph Settings immediately on every page
        if ((opts.blockMic || opts.blockCam) && navigator.mediaDevices?.getUserMedia) {
          const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = (constraints?: MediaStreamConstraints) => {
            if (opts.blockMic && constraints?.audio) {
              return Promise.reject(new DOMException('Microfone bloqueado nas Definições.', 'NotAllowedError'));
            }
            if (opts.blockCam && constraints?.video) {
              return Promise.reject(new DOMException('Câmara bloqueada nas Definições.', 'NotAllowedError'));
            }
            return origGetUserMedia(constraints);
          };
        }
        if (opts.blockGeo && navigator.geolocation) {
          const denyGeo = (_ok: any, err?: any) => {
            if (typeof err === 'function') {
              err({ code: 1, message: 'Localização bloqueada nas Definições.', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
            }
          };
          navigator.geolocation.getCurrentPosition = denyGeo as any;
          navigator.geolocation.watchPosition = ((ok: any, err?: any) => {
            denyGeo(ok, err);
            return -1;
          }) as any;
        }
        if (opts.blockNotif && typeof Notification !== 'undefined') {
          try {
            Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
            Notification.requestPermission = () => Promise.resolve('denied' as NotificationPermission);
          } catch {}
        }
        if (opts.blockClipboard && navigator.clipboard) {
          navigator.clipboard.readText = () => Promise.reject(new DOMException('Área de transferência bloqueada nas Definições.', 'NotAllowedError'));
          navigator.clipboard.writeText = () => Promise.reject(new DOMException('Área de transferência bloqueada nas Definições.', 'NotAllowedError'));
        }

        if (!(window as any).chrome) {
          (window as any).chrome = { runtime: {} };
        }
      } catch {}
    }, initOpts);

    await context.route('**/*', (route) => {
      const req = route.request();
      const url = req.url();
      const resType = req.resourceType();

      if (this.shieldSettings.safeBrowsingLevel !== 'off') {
        if (BLOCKED_THREAT_PATTERNS.some((p) => url.includes(p))) {
          this.recordBlockedHost(url, 'threat');
          return route.abort().catch(() => {});
        }
        if (this.shieldSettings.safeBrowsingLevel === 'enhanced' && DANGEROUS_DOWNLOAD_EXT_RE.test(url)) {
          this.recordBlockedHost(url, 'threat');
          return route.abort().catch(() => {});
        }
      }

      if (this.shieldSettings.adBlockEnabled && BLOCKED_AD_PATTERNS.some((p) => url.includes(p))) {
        this.recordBlockedHost(url, 'ad');
        return route.abort().catch(() => {});
      }

      if (this.shieldSettings.trackerBlockEnabled && BLOCKED_TRACKER_PATTERNS.some((p) => url.includes(p))) {
        this.recordBlockedHost(url, 'tracker');
        return route.abort().catch(() => {});
      }

      if (this.shieldSettings.lightweightSpeedMode && (resType === 'ping' || resType === 'cspviolationreport')) {
        return route.abort().catch(() => {});
      }

      // Inject privacy headers (DNT, GPC, Accept-Language) and block cross-site third-party cookies when configured
      const enforce3pCookieBlock =
        this.shieldSettings.thirdPartyCookies === 'block' ||
        (this.shieldSettings.thirdPartyCookies === 'block_incognito' && isIncognitoContext);

      const headers = { ...req.headers() };
      let modifiedHeaders = false;

      if (this.shieldSettings.doNotTrack) {
        headers['dnt'] = '1';
        headers['sec-gpc'] = '1';
        modifiedHeaders = true;
      }
      if (this.shieldSettings.preferredLanguages.length > 0) {
        headers['accept-language'] = this.shieldSettings.preferredLanguages.slice(0, 4).join(',');
        modifiedHeaders = true;
      }
      if (enforce3pCookieBlock && headers['cookie']) {
        try {
          const reqHost = getRootDomain(new URL(url).hostname);
          const pageHost = getRootDomain(new URL(req.frame()?.url() || url).hostname);
          if (reqHost && pageHost && reqHost !== pageHost) {
            delete headers['cookie'];
            modifiedHeaders = true;
          }
        } catch {}
      }

      if (modifiedHeaders) {
        return route.continue({ headers }).catch(() => route.continue().catch(() => {}));
      }
      return route.continue().catch(() => {});
    });
  }

  private async getContext(incognito: boolean = false): Promise<BrowserContext> {
    const primaryLocale = this.shieldSettings.preferredLanguages[0] || 'pt-PT';
    const userAgent =
      this.shieldSettings.desktopSiteMode || this.activeViewport.width >= 768
        ? DESKTOP_CHROME_UA
        : MOBILE_CHROME_UA;

    if (incognito) {
      if (!this.incognitoContextPromise) {
        this.incognitoContextPromise = (async () => {
          const browser = await getSharedBrowser();
          const context = await browser.newContext({
            viewport: this.activeViewport,
            deviceScaleFactor: 2,
            locale: primaryLocale,
            javaScriptEnabled: this.shieldSettings.javascriptEnabled,
            userAgent,
          });
          await this.configureContext(context, true);
          return context;
        })().catch((err) => {
          this.incognitoContextPromise = null;
          throw err;
        });
      }
      return this.incognitoContextPromise;
    }

    if (!this.contextPromise) {
      this.contextPromise = (async () => {
        const browser = await getSharedBrowser();
        const hasPersistedState = fs.existsSync(this.storageStatePath);
        const context = await browser.newContext({
          viewport: this.activeViewport,
          deviceScaleFactor: 2,
          locale: primaryLocale,
          javaScriptEnabled: this.shieldSettings.javascriptEnabled,
          userAgent,
          ...(hasPersistedState ? { storageState: this.storageStatePath } : {}),
        });
        await this.configureContext(context, false);
        return context;
      })().catch((err) => {
        this.contextPromise = null;
        throw err;
      });
    }
    return this.contextPromise;
  }

  private async getOrCreatePage(tabId: string, incognitoOverride?: boolean): Promise<Page> {
    const isIncog = incognitoOverride ?? this.incognitoTabIds.has(tabId);
    if (incognitoOverride) {
      this.incognitoTabIds.add(tabId);
    }
    const existing = this.pages.get(tabId);
    if (existing && !existing.isClosed()) {
      const curSize = existing.viewportSize();
      if (
        !curSize ||
        Math.abs(curSize.width - this.activeViewport.width) >= 18 ||
        Math.abs(curSize.height - this.activeViewport.height) >= 18
      ) {
        await existing.setViewportSize(this.activeViewport).catch(() => {});
      }
      return existing;
    }
    const ctx = await this.getContext(isIncog);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    await page.setViewportSize(this.activeViewport).catch(() => {});
    this.tabCapturedMedia.set(tabId, []);

    page.on('popup', (popup) => {
      if (this.shieldSettings.blockPopupsAndRedirects) {
        this.recordBlockedHost(popup.url() || 'popup', 'threat');
        void popup.close().catch(() => {});
      }
    });

    page.on('download', (download) => {
      void this.persistPlaywrightDownload(download).catch(() => {});
    });
    page.on('response', (res) => {
      try {
        const resUrl = res.url();
        const ct = (res.headers()['content-type'] || '').toLowerCase();
        const isVideo = ct.includes('video/mp4') || /\.mp4(\?|$)/i.test(resUrl);
        const isAudio = ct.includes('audio/mpeg') || ct.includes('audio/mp4') || /\.mp3(\?|$)/i.test(resUrl);
        if ((isVideo || isAudio) && resUrl.startsWith('http') && !resUrl.includes('doubleclick')) {
          const list = this.tabCapturedMedia.get(tabId) || [];
          if (!list.some((m) => m.url === resUrl) && list.length < 15) {
            list.push({
              url: resUrl,
              mimeType: ct || (isVideo ? 'video/mp4' : 'audio/mpeg'),
              kind: isVideo ? 'video' : 'audio',
            });
            this.tabCapturedMedia.set(tabId, list);
          }
        }
      } catch {}
    });
    page.on('close', () => {
      this.pages.delete(tabId);
      this.cursorPos.delete(tabId);
      this.tabCapturedMedia.delete(tabId);
    });
    this.pages.set(tabId, page);
    return page;
  }

  public getCachedSnapshot(tabId: string): ChromiumRenderSnapshot | undefined {
    return this.lastSnapshots.get(tabId);
  }

  private async applyVisualPresentationPreferences(page: Page): Promise<void> {
    if (!this.shieldSettings.javascriptEnabled) return;
    const zoom = this.shieldSettings.defaultZoomPercent;
    const simplified = this.shieldSettings.simplifiedPageView;
    const showLinks = this.shieldSettings.showHyperlinksInReader;
    if (zoom === 100 && !simplified) return;

    await page
      .evaluate(
        ({ z, simp, links }) => {
          try {
            if (z !== 100 && document.documentElement) {
              (document.documentElement.style as any).zoom = String(z / 100);
            }
            if (simp && document.head) {
              const existing = document.getElementById('morph-reader-css');
              if (!existing) {
                const st = document.createElement('style');
                st.id = 'morph-reader-css';
                st.textContent = `
                  aside, nav, [role="complementary"], [class*="sidebar"], [class*="banner"] { display: none !important; }
                  body { max-width: 740px !important; margin: 0 auto !important; padding: 24px 18px !important; line-height: 1.7 !important; }
                  ${links ? '' : 'a { text-decoration: none !important; color: inherit !important; pointer-events: none !important; }'}
                `;
                document.head.appendChild(st);
              }
            }
          } catch {}
        },
        { z: zoom, simp: simplified, links: showLinks }
      )
      .catch(() => {});
  }

  public async navigate(
    tabId: string,
    url: string,
    viewport?: Partial<ChromiumViewport>,
    options?: { incognito?: boolean }
  ): Promise<ChromiumRenderSnapshot> {
    if (viewport) {
      await this.setViewport(viewport);
    }
    this.tabCapturedMedia.set(tabId, []);
    const page = await this.getOrCreatePage(tabId, options?.incognito);
    let statusCode = 200;
    try {
      const response = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: 11500,
      });
      if (response) {
        statusCode = response.status();
      }
    } catch (err: any) {
      const current = page.url();
      if (!current || current === 'about:blank') {
        throw err;
      }
    }

    const fast = this.shieldSettings.lightweightSpeedMode;
    await page.waitForLoadState('networkidle', { timeout: fast ? 650 : 1100 }).catch(() => {});
    if (this.shieldSettings.javascriptEnabled) {
      await page
        .waitForFunction(
          () =>
            (document.body?.innerText || '').trim().length > 24 ||
            document.querySelectorAll('a[href], button, input, textarea, [role="button"], img, svg').length >= 2,
          { timeout: fast ? 1400 : 2200 }
        )
        .catch(() => {});
    }
    await page.waitForTimeout(fast ? 150 : 280);
    await this.applyVisualPresentationPreferences(page);

    let snapshot = await this.captureState(tabId, page, statusCode);

    if (snapshot.cleanedText.length < 18 && snapshot.interactiveElements.length === 0) {
      await page.waitForTimeout(fast ? 450 : 900);
      snapshot = await this.captureState(tabId, page, statusCode);
    }

    return snapshot;
  }

  public async clickAt(
    tabId: string,
    x: number,
    y: number,
    _viewport?: Partial<ChromiumViewport>,
    sourceViewport?: Partial<ChromiumViewport>
  ): Promise<ChromiumRenderSnapshot> {
    const existing = this.pages.get(tabId);
    const page = existing && !existing.isClosed() ? existing : await this.getOrCreatePage(tabId);
    const actualVp = page.viewportSize() || this.activeViewport;
    const srcW = Number(sourceViewport?.width) > 0 ? Number(sourceViewport?.width) : actualVp.width;
    const srcH = Number(sourceViewport?.height) > 0 ? Number(sourceViewport?.height) : actualVp.height;

    const scaledX = Math.round((x / srcW) * actualVp.width);
    const scaledY = Math.round((y / srcH) * actualVp.height);
    const clampedX = Math.max(1, Math.min(actualVp.width - 1, scaledX));
    const clampedY = Math.max(1, Math.min(actualVp.height - 1, scaledY));

    const cached = this.lastSnapshots.get(tabId);
    const hitsCachedIframe = Boolean(
      cached?.iframeBoxes?.some(
        (box) =>
          clampedX >= box.x &&
          clampedX <= box.x + box.width &&
          clampedY >= box.y &&
          clampedY <= box.y + box.height
      )
    );
    const hitsLiveIframe =
      hitsCachedIframe ||
      (await page
        .evaluate(
          ({ px, py }) => {
            const hit = document.elementFromPoint(px, py);
            return Boolean(hit && hit.tagName === 'IFRAME');
          },
          { px: clampedX, py: clampedY }
        )
        .catch(() => false));

    // Natural curved cursor movement, hover dwell, and randomized click-hold timing
    await this.humanClickCoordinates(tabId, page, clampedX, clampedY);

    if (hitsLiveIframe) {
      // CAPTCHA image tiles fade/replace asynchronously over ~750-1100ms
      await page.waitForLoadState('networkidle', { timeout: 1200 }).catch(() => {});
      await page.waitForTimeout(900);
    } else {
      await page.waitForLoadState('networkidle', { timeout: 1100 }).catch(() => {});
      await this.humanDelay(340, 480);
    }

    return this.captureState(tabId, page, 200);
  }

  public async clickElement(tabId: string, elementId: string): Promise<{ clicked: boolean; snapshot: ChromiumRenderSnapshot }> {
    const page = await this.getOrCreatePage(tabId);
    const cached = this.lastSnapshots.get(tabId);
    const elMeta = cached?.interactiveElements.find((e) => e.id === elementId);

    let clicked = false;
    try {
      const locator = page.locator(`[data-morph-id="${elementId}"]`).first();
      if ((await locator.count()) > 0) {
        await locator.scrollIntoViewIfNeeded({ timeout: 1800 }).catch(() => {});
        await this.humanDelay(80, 160);
        const liveBox = await locator.boundingBox().catch(() => null);
        if (liveBox && liveBox.width >= 4 && liveBox.height >= 4) {
          const pt = this.pickHumanPoint(liveBox);
          await this.humanClickCoordinates(tabId, page, pt.x, pt.y);
          clicked = true;
        } else {
          await locator.click({ timeout: 3500 });
          clicked = true;
        }
      }
    } catch {}

    if (!clicked && elMeta?.bbox) {
      const pt = this.pickHumanPoint(elMeta.bbox);
      if (pt.x > 0 && pt.y > 0) {
        await this.humanClickCoordinates(tabId, page, pt.x, pt.y);
        clicked = true;
      }
    }

    if (clicked) {
      await page.waitForLoadState('networkidle', { timeout: 1100 }).catch(() => {});
      await this.humanDelay(320, 460);
    }

    const snapshot = await this.captureState(tabId, page, 200);
    return { clicked, snapshot };
  }

  public async typeText(
    tabId: string,
    elementId: string,
    text: string,
    submit: boolean = false
  ): Promise<{ typed: boolean; snapshot: ChromiumRenderSnapshot }> {
    const page = await this.getOrCreatePage(tabId);
    let typed = false;

    try {
      const locator = page.locator(`[data-morph-id="${elementId}"]`).first();
      if ((await locator.count()) > 0) {
        await locator.scrollIntoViewIfNeeded({ timeout: 1800 }).catch(() => {});
        const liveBox = await locator.boundingBox().catch(() => null);
        if (liveBox && liveBox.width >= 4 && liveBox.height >= 4) {
          const pt = this.pickHumanPoint(liveBox);
          await this.humanClickCoordinates(tabId, page, pt.x, pt.y);
        } else {
          await locator.click({ timeout: 2500 }).catch(() => {});
        }
        await page.keyboard.press('ControlOrMeta+A').catch(() => {});
        await page.keyboard.press('Backspace').catch(() => {});
        await this.humanDelay(55, 115);
        await this.humanTypeText(page, text, submit);
        typed = true;
      }
    } catch {}

    if (!typed) {
      const cached = this.lastSnapshots.get(tabId);
      const elMeta = cached?.interactiveElements.find((e) => e.id === elementId);
      if (elMeta?.bbox) {
        const pt = this.pickHumanPoint(elMeta.bbox);
        await this.humanClickCoordinates(tabId, page, pt.x, pt.y);
        await page.keyboard.press('ControlOrMeta+A').catch(() => {});
        await page.keyboard.press('Backspace').catch(() => {});
        await this.humanTypeText(page, text, submit);
        typed = true;
      }
    }

    if (typed) {
      await page.waitForLoadState('networkidle', { timeout: 1100 }).catch(() => {});
      await this.humanDelay(320, 460);
    }

    const snapshot = await this.captureState(tabId, page, 200);
    return { typed, snapshot };
  }

  public async fillFormFields(
    tabId: string,
    fields: Record<string, string>,
    submit: boolean = true
  ): Promise<{ filledCount: number; snapshot: ChromiumRenderSnapshot }> {
    const page = await this.getOrCreatePage(tabId);
    let filledCount = 0;

    for (const [rawKey, rawValue] of Object.entries(fields)) {
      if (rawValue === undefined || rawValue === null) continue;
      const val = String(rawValue);
      const key = rawKey.toLowerCase();

      const selectors = [
        `[data-morph-id="${rawKey}"]`,
        `input[name="${rawKey}"], textarea[name="${rawKey}"]`,
        `input[id="${rawKey}"], textarea[id="${rawKey}"]`,
        key.includes('email') || key.includes('e-mail')
          ? 'input[type="email"], input[name*="email" i], input[placeholder*="email" i]'
          : '',
        key.includes('pass') || key.includes('senha') || key.includes('palavra')
          ? 'input[type="password"], input[name*="pass" i]'
          : '',
        key.includes('code') || key.includes('otp') || key.includes('codigo') || key.includes('código') || key.includes('token')
          ? 'input[autocomplete="one-time-code"], input[name*="code" i], input[name*="otp" i], input[placeholder*="code" i], input[placeholder*="código" i]'
          : '',
        key.includes('tel') || key.includes('phone') || key.includes('numero') || key.includes('telem')
          ? 'input[type="tel"], input[name*="phone" i], input[name*="tel" i]'
          : '',
        key.includes('name') || key.includes('nome') || key.includes('user')
          ? 'input[name*="name" i], input[autocomplete="name"], input[placeholder*="name" i], input[placeholder*="nome" i], input[type="text"]'
          : '',
      ].filter(Boolean);

      for (const sel of selectors) {
        try {
          const loc = page.locator(sel).first();
          if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => true))) {
            await loc.scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
            const liveBox = await loc.boundingBox().catch(() => null);
            if (liveBox && liveBox.width >= 4 && liveBox.height >= 4) {
              const pt = this.pickHumanPoint(liveBox);
              await this.humanClickCoordinates(tabId, page, pt.x, pt.y);
            } else {
              await loc.click({ timeout: 1800 }).catch(() => {});
            }
            await page.keyboard.press('ControlOrMeta+A').catch(() => {});
            await page.keyboard.press('Backspace').catch(() => {});
            await this.humanDelay(55, 115);
            await this.humanTypeText(page, val, false);
            await this.humanDelay(140, 260);
            filledCount++;
            break;
          }
        } catch {}
      }
    }

    if (submit && filledCount > 0) {
      let submitted = false;
      const submitSelectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Continue")',
        'button:has-text("Continuar")',
        'button:has-text("Sign up")',
        'button:has-text("Criar")',
        'button:has-text("Entrar")',
        'button:has-text("Sign in")',
        'button:has-text("Next")',
        'button:has-text("Avançar")',
        'button:has-text("Verify")',
      ];
      for (const sel of submitSelectors) {
        try {
          const btn = page.locator(sel).first();
          if ((await btn.count()) > 0 && (await btn.isVisible().catch(() => false))) {
            const box = await btn.boundingBox().catch(() => null);
            if (box && box.width >= 4 && box.height >= 4) {
              const pt = this.pickHumanPoint(box);
              await this.humanClickCoordinates(tabId, page, pt.x, pt.y);
            } else {
              await btn.click({ timeout: 2800 });
            }
            submitted = true;
            break;
          }
        } catch {}
      }
      if (!submitted) {
        await this.humanDelay(120, 220);
        await page.keyboard.press('Enter').catch(() => {});
      }
      await page.waitForLoadState('networkidle', { timeout: 1500 }).catch(() => {});
      await this.humanDelay(420, 620);
    }

    const snapshot = await this.captureState(tabId, page, 200);
    return { filledCount, snapshot };
  }

  public async scroll(
    tabId: string,
    direction: 'up' | 'down',
    amount: number = 420,
    viewport?: Partial<ChromiumViewport>
  ): Promise<ChromiumRenderSnapshot> {
    if (viewport) {
      await this.setViewport(viewport);
    }
    const page = await this.getOrCreatePage(tabId);
    const delta = direction === 'down' ? amount : -amount;

    // Move cursor naturally into the content area and scroll in organic wheel increments
    const focusX = Math.round(this.activeViewport.width * (0.44 + Math.random() * 0.14));
    const focusY = Math.round(this.activeViewport.height * (0.42 + Math.random() * 0.18));
    await this.humanMoveMouse(tabId, page, focusX, focusY);

    const chunks = Math.abs(delta) > 280 ? 3 : 2;
    let remaining = delta;
    for (let i = 0; i < chunks; i++) {
      const part = i === chunks - 1 ? remaining : Math.round(remaining / (chunks - i));
      remaining -= part;
      await page.mouse.wheel(0, part).catch(() => {});
      await this.humanDelay(55, 115);
    }

    await page
      .evaluate((dy) => {
        const prevY = window.scrollY || 0;
        window.scrollBy({ top: dy, behavior: 'smooth' });
        if ((window.scrollY || 0) === prevY) {
          const candidates = Array.from(document.querySelectorAll('main, [role="main"], div')) as HTMLElement[];
          for (const el of candidates) {
            if (el.scrollHeight > el.clientHeight + 40) {
              const style = window.getComputedStyle(el);
              if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                el.scrollBy({ top: dy, behavior: 'smooth' });
                break;
              }
            }
          }
        }
      }, Math.round(delta * 0.15))
      .catch(() => {});

    await this.humanDelay(180, 290);
    return this.captureState(tabId, page, 200);
  }

  public async goBack(tabId: string): Promise<ChromiumRenderSnapshot> {
    const page = await this.getOrCreatePage(tabId);
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 8500 }).catch(() => {});
    await page.waitForTimeout(320);
    return this.captureState(tabId, page, 200);
  }

  public async goForward(tabId: string): Promise<ChromiumRenderSnapshot> {
    const page = await this.getOrCreatePage(tabId);
    await page.goForward({ waitUntil: 'domcontentloaded', timeout: 8500 }).catch(() => {});
    await page.waitForTimeout(320);
    return this.captureState(tabId, page, 200);
  }

  public async reload(tabId: string): Promise<ChromiumRenderSnapshot> {
    const page = await this.getOrCreatePage(tabId);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(380);
    return this.captureState(tabId, page, 200);
  }

  public async hibernateTab(tabId: string): Promise<boolean> {
    const page = this.pages.get(tabId);
    this.pages.delete(tabId);
    if (page && !page.isClosed()) {
      await page.close().catch(() => {});
      return true;
    }
    return false;
  }

  public async getCookies(domainFilter?: string): Promise<Array<{ name: string; domain: string; path: string; expires: number; httpOnly: boolean; secure: boolean }>> {
    if (!this.contextPromise) return [];
    const ctx = await this.contextPromise.catch(() => null);
    if (!ctx) return [];
    const cookies = await ctx.cookies().catch(() => []);
    const cleanFilter = (domainFilter || '').trim().toLowerCase().replace(/^www\./, '');
    return cookies
      .filter((c) => !cleanFilter || c.domain.toLowerCase().includes(cleanFilter))
      .slice(0, 100)
      .map((c) => ({
        name: c.name,
        domain: c.domain,
        path: c.path,
        expires: c.expires,
        httpOnly: c.httpOnly,
        secure: c.secure,
      }));
  }

  public async clearCookies(domainFilter?: string): Promise<number> {
    if (!this.contextPromise) return 0;
    const ctx = await this.contextPromise.catch(() => null);
    if (!ctx) return 0;
    const cleanFilter = (domainFilter || '').trim().toLowerCase().replace(/^www\./, '');
    if (!cleanFilter) {
      const before = (await ctx.cookies().catch(() => [])).length;
      await ctx.clearCookies().catch(() => {});
      await this.persistStorageNow();
      return before;
    }
    const existing = await ctx.cookies().catch(() => []);
    const kept = existing.filter((c) => !c.domain.toLowerCase().includes(cleanFilter));
    const removed = existing.length - kept.length;
    if (removed > 0) {
      await ctx.clearCookies().catch(() => {});
      if (kept.length > 0) {
        await ctx.addCookies(kept).catch(() => {});
      }
      await this.persistStorageNow();
    }
    return removed;
  }

  public async closeTab(tabId: string): Promise<void> {
    const page = this.pages.get(tabId);
    this.pages.delete(tabId);
    this.cursorPos.delete(tabId);
    this.lastSnapshots.delete(tabId);
    const wasIncognito = this.incognitoTabIds.delete(tabId);
    if (page && !page.isClosed()) {
      await page.close().catch(() => {});
    }
    if (wasIncognito && this.incognitoTabIds.size === 0 && this.incognitoContextPromise) {
      const incCtx = await this.incognitoContextPromise.catch(() => null);
      this.incognitoContextPromise = null;
      if (incCtx) {
        await incCtx.close().catch(() => {});
      }
    }
  }

  public async dispose(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    await this.persistStorageNow();
    for (const tabId of Array.from(this.pages.keys())) {
      await this.closeTab(tabId);
    }
    if (this.incognitoContextPromise) {
      const incCtx = await this.incognitoContextPromise.catch(() => null);
      this.incognitoContextPromise = null;
      if (incCtx) {
        await incCtx.close().catch(() => {});
      }
    }
    if (this.contextPromise) {
      const ctx = await this.contextPromise.catch(() => null);
      this.contextPromise = null;
      if (ctx) {
        await ctx.close().catch(() => {});
      }
    }
  }

  private async captureState(tabId: string, page: Page, fallbackStatus: number): Promise<ChromiumRenderSnapshot> {
    const currentViewport = page.viewportSize() || this.activeViewport;
    const [url, title, html, screenshotBuf, domData] = await Promise.all([
      Promise.resolve(page.url()),
      page.title().catch(() => 'Página Web'),
      page.content().catch(() => ''),
      page.screenshot({ type: 'jpeg', quality: 88 }).catch(() => Buffer.alloc(0)),
      page
        .evaluate(() => {
          let themeColor = '#ffffff';
          let colorScheme: 'light' | 'dark' = 'light';
          const candidates = [
            document.body,
            document.documentElement,
            document.querySelector('main'),
            document.querySelector('#__next'),
            document.querySelector('#root'),
            document.querySelector('#app'),
          ].filter(Boolean) as Element[];

          for (let i = 0; i < candidates.length; i++) {
            const el = candidates[i];
            const bg = window.getComputedStyle(el).backgroundColor || '';
            const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/i);
            if (m) {
              const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
              if (alpha > 0.25) {
                const r = Math.max(0, Math.min(255, parseInt(m[1], 10)));
                const g = Math.max(0, Math.min(255, parseInt(m[2], 10)));
                const b = Math.max(0, Math.min(255, parseInt(m[3], 10)));
                themeColor =
                  '#' +
                  r.toString(16).padStart(2, '0') +
                  g.toString(16).padStart(2, '0') +
                  b.toString(16).padStart(2, '0');
                const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                colorScheme = lum < 0.48 ? 'dark' : 'light';
                break;
              }
            }
          }

          if (themeColor === '#ffffff') {
            const fg = document.body ? window.getComputedStyle(document.body).color || '' : '';
            const fgMatch = fg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
            const fgLum = fgMatch
              ? (0.299 * parseInt(fgMatch[1], 10) + 0.587 * parseInt(fgMatch[2], 10) + 0.114 * parseInt(fgMatch[3], 10)) / 255
              : 0;
            const metaScheme = (document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') || '').trim().toLowerCase();
            if ((metaScheme.startsWith('dark') && fgLum > 0.45) || fgLum > 0.68) {
              themeColor = '#0f1117';
              colorScheme = 'dark';
            }
          }

          const scrollY = Math.round(window.scrollY || 0);
          const maxScrollY = Math.max(800, Math.round(document.documentElement?.scrollHeight || 1000));
          const cleanedText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
          const metaDesc =
            document.querySelector('meta[name="description"]')?.getAttribute('content') ||
            document.querySelector('meta[property="og:description"]')?.getAttribute('content') ||
            '';
          const headings: string[] = [];
          const hNodes = document.querySelectorAll('h1, h2, h3');
          for (let i = 0; i < hNodes.length && headings.length < 15; i++) {
            const ht = (hNodes[i].textContent || '').replace(/\s+/g, ' ').trim();
            if (ht) headings.push(ht);
          }

          // Capture visible iframes (e.g. reCAPTCHA / Turnstile / embeds) so underlying hitboxes never hijack taps
          const iframeBoxes: Array<{ x: number; y: number; width: number; height: number; src?: string }> = [];
          const iframeNodes = document.querySelectorAll('iframe');
          for (let i = 0; i < iframeNodes.length; i++) {
            const ifr = iframeNodes[i] as HTMLIFrameElement;
            const r = ifr.getBoundingClientRect();
            const st = window.getComputedStyle(ifr);
            if (
              st.display === 'none' ||
              st.visibility === 'hidden' ||
              parseFloat(st.opacity || '1') === 0 ||
              st.pointerEvents === 'none'
            ) {
              continue;
            }
            if (r.width >= 20 && r.height >= 20 && r.bottom > 0 && r.top < window.innerHeight) {
              iframeBoxes.push({
                x: Math.round(r.left),
                y: Math.round(r.top),
                width: Math.round(r.width),
                height: Math.round(r.height),
                src: (ifr.getAttribute('src') || '').slice(0, 180) || undefined,
              });
            }
          }

          // Collect visible page media tags (public <video>, <source>, og:video)
          const domMedia: Array<{ url: string; mimeType: string; kind: 'video' | 'audio' | 'image'; title?: string }> = [];
          const videoEls = document.querySelectorAll('video, video source');
          for (let i = 0; i < videoEls.length && domMedia.length < 10; i++) {
            const src = (videoEls[i] as HTMLVideoElement).currentSrc || videoEls[i].getAttribute('src') || '';
            if (src && src.startsWith('http') && !domMedia.some((m) => m.url === src)) {
              domMedia.push({ url: src, mimeType: 'video/mp4', kind: 'video' });
            }
          }
          const ogVideo = document.querySelector('meta[property="og:video"], meta[property="og:video:url"]')?.getAttribute('content') || '';
          if (ogVideo && ogVideo.startsWith('http') && !domMedia.some((m) => m.url === ogVideo)) {
            domMedia.push({ url: ogVideo, mimeType: 'video/mp4', kind: 'video' });
          }

          const interactiveElements: any[] = [];
          let counter = 1;
          const nodes = document.querySelectorAll(
            'a[href], button, input, select, textarea, [role="button"], [role="link"], [role="textbox"], [contenteditable="true"]'
          );

          for (let i = 0; i < nodes.length && interactiveElements.length < 110; i++) {
            const el = nodes[i] as HTMLElement;
            if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') continue;
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            if (
              style.display === 'none' ||
              style.visibility === 'hidden' ||
              parseFloat(style.opacity || '1') === 0 ||
              style.pointerEvents === 'none'
            ) {
              continue;
            }
            if (rect.width < 4 || rect.height < 4) continue;
            if (rect.bottom < 0 || rect.top > window.innerHeight + 60) continue;

            // Occlusion & iframe check: skip buttons/links hidden underneath a cookie banner, modal backdrop, or CAPTCHA iframe!
            const cx = Math.max(1, Math.min(window.innerWidth - 1, rect.left + rect.width / 2));
            const cy = Math.max(1, Math.min(window.innerHeight - 1, rect.top + rect.height / 2));
            const coveredByIframe = iframeBoxes.some(
              (box) => cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height
            );
            if (coveredByIframe) continue;

            if (cy >= 0 && cy <= window.innerHeight) {
              const hit = document.elementFromPoint(cx, cy);
              if (hit && hit.tagName === 'IFRAME') continue;
              if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
                // Check left-quarter point in case center sits over an inner badge
                const qx = Math.max(1, Math.min(window.innerWidth - 1, rect.left + rect.width * 0.2));
                const hitAlt = document.elementFromPoint(qx, cy);
                if (!hitAlt || (hitAlt !== el && !el.contains(hitAlt) && !hitAlt.contains(el))) {
                  continue;
                }
              }
            }

            const tag = el.tagName.toLowerCase();
            if (tag === 'input' && (el as HTMLInputElement).type === 'hidden') continue;
            if (tag === 'input' && String((el as HTMLInputElement).name || '').startsWith('required_field_')) continue;

            const id = String(counter++);
            el.setAttribute('data-morph-id', id);

            let assocLabel = '';
            if (el.id) {
              const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
              if (lbl) assocLabel = (lbl.textContent || '').replace(/\s+/g, ' ').trim();
            }
            if (!assocLabel) {
              const parentLabel = el.closest('label');
              if (parentLabel) assocLabel = (parentLabel.textContent || '').replace(/\s+/g, ' ').trim();
            }

            const text = (el.innerText || el.textContent || (el as HTMLInputElement).value || assocLabel || '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 120);

            interactiveElements.push({
              id,
              tag,
              text,
              role: el.getAttribute('role') || undefined,
              type: (el as HTMLInputElement).type || undefined,
              href: (el as HTMLAnchorElement).getAttribute('href') || undefined,
              placeholder: (el as HTMLInputElement).placeholder || undefined,
              name: (el as HTMLInputElement).name || assocLabel || undefined,
              value: tag === 'input' || tag === 'textarea' ? (el as HTMLInputElement).value || undefined : undefined,
              ariaLabel: el.getAttribute('aria-label') || assocLabel || undefined,
              bbox: {
                x: Math.round(rect.left),
                y: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              },
            });
          }

          return {
            themeColor,
            colorScheme,
            scrollY,
            maxScrollY,
            cleanedText,
            metaDesc,
            headings,
            iframeBoxes,
            domMedia,
            interactiveElements,
          };
        })
        .catch((err) => {
          console.warn('[ChromiumSession] captureState evaluate warning:', err?.message || err);
          return {
            themeColor: '#ffffff',
            colorScheme: 'light' as const,
            scrollY: 0,
            maxScrollY: 1000,
            cleanedText: '',
            metaDesc: '',
            headings: [],
            iframeBoxes: [],
            domMedia: [],
            interactiveElements: [],
          };
        }),
    ]);

    const sniffed = this.tabCapturedMedia.get(tabId) || [];
    const mergedMedia: CapturedMediaItem[] = [...sniffed];
    for (const item of domData.domMedia || []) {
      if (!mergedMedia.some((m) => m.url === item.url) && mergedMedia.length < 18) {
        mergedMedia.push(item);
      }
    }

    const snapshot: ChromiumRenderSnapshot = {
      url,
      title: title || url,
      statusCode: fallbackStatus,
      html,
      screenshotBase64: screenshotBuf.length > 0 ? screenshotBuf.toString('base64') : '',
      viewportWidth: currentViewport.width,
      viewportHeight: currentViewport.height,
      themeColor: domData.themeColor,
      colorScheme: domData.colorScheme,
      scrollY: domData.scrollY,
      maxScrollY: domData.maxScrollY,
      cleanedText: domData.cleanedText,
      metaDescription: domData.metaDesc,
      headings: domData.headings,
      iframeBoxes: domData.iframeBoxes || [],
      capturedMedia: mergedMedia,
      interactiveElements: domData.interactiveElements,
    };

    this.lastSnapshots.set(tabId, snapshot);
    if (url && url.startsWith('http') && !this.incognitoTabIds.has(tabId)) {
      this.schedulePersistStorage();
    }
    return snapshot;
  }

  public async detectGoogleSsoOnPage(tabId: string): Promise<{
    hasGoogleButton: boolean;
    isSignupContext: boolean;
    elementId?: string;
    buttonText?: string;
  }> {
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return { hasGoogleButton: false, isSignupContext: false };
    }
    try {
      return await page.evaluate(() => {
        const urlLower = (window.location.href || '').toLowerCase();
        const titleLower = (document.title || '').toLowerCase();
        const hText = Array.from(document.querySelectorAll('h1, h2, h3'))
          .slice(0, 6)
          .map((h) => (h.textContent || '').toLowerCase())
          .join(' ');

        const isSignupContext =
          urlLower.includes('signup') ||
          urlLower.includes('register') ||
          urlLower.includes('join') ||
          urlLower.includes('create') ||
          titleLower.includes('sign up') ||
          titleLower.includes('criar conta') ||
          titleLower.includes('regist') ||
          hText.includes('sign up') ||
          hText.includes('create account') ||
          hText.includes('create your account') ||
          hText.includes('criar conta') ||
          hText.includes('get started');

        const nodes = document.querySelectorAll('a, button, [role="button"], div[tabindex], span[role="button"]');
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i] as HTMLElement;
          const rect = el.getBoundingClientRect();
          if (rect.width < 12 || rect.height < 12) continue;
          const st = window.getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') continue;

          const text = (el.innerText || el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
          const low = text.toLowerCase();
          const href = (el.getAttribute('href') || '').toLowerCase();
          const dataProvider = (el.getAttribute('data-provider') || el.getAttribute('data-testid') || '').toLowerCase();

          const isGoogleBtn =
            href.includes('accounts.google.com') ||
            dataProvider.includes('google') ||
            ((low.includes('google')) &&
              (low.includes('continue') ||
                low.includes('continuar') ||
                low.includes('sign in') ||
                low.includes('sign up') ||
                low.includes('entrar') ||
                low.includes('iniciar') ||
                low.includes('use') ||
                low.includes('criar') ||
                low === 'google'));

          if (isGoogleBtn) {
            let morphId = el.getAttribute('data-morph-id') || '';
            if (!morphId) {
              morphId = `sso_${Date.now()}`;
              el.setAttribute('data-morph-id', morphId);
            }
            return {
              hasGoogleButton: true,
              isSignupContext: isSignupContext || low.includes('sign up') || low.includes('criar'),
              elementId: morphId,
              buttonText: text.slice(0, 80) || 'Continuar com Google',
            };
          }
        }
        return { hasGoogleButton: false, isSignupContext };
      });
    } catch {
      return { hasGoogleButton: false, isSignupContext: false };
    }
  }

  public async sendDirectSocialMessageInPage(
    tabId: string,
    platform: 'whatsapp' | 'facebook',
    contact: string,
    messageText: string
  ): Promise<{
    ok: boolean;
    requiresPairingOrLogin?: boolean;
    url: string;
    reason: string;
  }> {
    const targetUrl =
      platform === 'whatsapp'
        ? 'https://web.whatsapp.com/'
        : 'https://www.facebook.com/messages/';

    const snap = await this.navigate(tabId, targetUrl, { width: 1280, height: 820 });
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return {
        ok: false,
        requiresPairingOrLogin: true,
        url: snap.url || targetUrl,
        reason: 'Sessão Chromium fechada antes de abrir a plataforma.',
      };
    }

    await page.waitForTimeout(2200);
    const bodyText = await page.evaluate(() => (document.body?.innerText || '').toLowerCase()).catch(() => '');
    const curUrl = page.url();

    if (platform === 'whatsapp') {
      const needsQr =
        bodyText.includes('scan the qr') ||
        bodyText.includes('digitalize o código qr') ||
        bodyText.includes('use whatsapp on your computer') ||
        bodyText.includes('log in with phone number') ||
        bodyText.includes('steps to log in');

      if (needsQr) {
        return {
          ok: false,
          requiresPairingOrLogin: true,
          url: curUrl,
          reason: 'O WhatsApp Web nesta sessão ainda precisa de emparelhamento único por Código QR em Sessões Web.',
        };
      }

      try {
        const searchBox = page
          .locator('[contenteditable="true"][data-tab="3"], [role="textbox"][aria-label*="Pesquisar"], [role="textbox"][aria-label*="Search"]')
          .first();
        await searchBox.waitFor({ timeout: 5000 });
        await searchBox.click();
        await this.humanTypeText(page, contact, false);
        await this.humanDelay(1300, 1800);

        const chatMatch = page.locator(`span[title*="${contact.replace(/"/g, '')}" i]`).first();
        if ((await chatMatch.count()) > 0) {
          await chatMatch.click();
        } else {
          await page.keyboard.press('Enter');
        }
        await this.humanDelay(750, 1050);

        const composer = page
          .locator('footer [contenteditable="true"], [contenteditable="true"][data-tab="10"], [role="textbox"][aria-label*="Escreva" i], [role="textbox"][aria-label*="Type a message" i]')
          .first();
        await composer.waitFor({ timeout: 5000 });
        await composer.click();
        await this.humanTypeText(page, messageText, true);
        await this.humanDelay(700, 950);

        return {
          ok: true,
          url: page.url(),
          reason: `Mensagem enviada diretamente no WhatsApp Web para "${contact}".`,
        };
      } catch (err: any) {
        return {
          ok: false,
          requiresPairingOrLogin: false,
          url: page.url(),
          reason: `Não foi possível localizar o contacto "${contact}" ou a caixa de mensagem no WhatsApp Web (${err?.message || 'elemento indisponível'}).`,
        };
      }
    }

    // Facebook Messenger
    const needsFbLogin =
      curUrl.includes('/login') ||
      curUrl.includes('checkpoint') ||
      bodyText.includes('entrar no facebook') ||
      bodyText.includes('log into facebook') ||
      bodyText.includes('create new account');

    if (needsFbLogin) {
      return {
        ok: false,
        requiresPairingOrLogin: true,
        url: curUrl,
        reason: 'O Facebook Web nesta sessão ainda precisa de início de sessão único em Sessões Web.',
      };
    }

    try {
      const searchInp = page
        .locator('input[placeholder*="Pesquisar no Messenger" i], input[placeholder*="Search Messenger" i], input[type="search"]')
        .first();
      await searchInp.waitFor({ timeout: 4500 });
      await searchInp.click();
      await this.humanTypeText(page, contact, true);
      await this.humanDelay(1300, 1750);

      const composer = page
        .locator('[role="textbox"][aria-label*="Mensagem" i], [role="textbox"][aria-label*="Message" i], [contenteditable="true"][role="textbox"]')
        .last();
      await composer.waitFor({ timeout: 4500 });
      await composer.click();
      await this.humanTypeText(page, messageText, true);
      await this.humanDelay(700, 950);

      return {
        ok: true,
        url: page.url(),
        reason: `Mensagem enviada diretamente pelo Facebook Messenger para "${contact}".`,
      };
    } catch (err: any) {
      return {
        ok: false,
        requiresPairingOrLogin: false,
        url: page.url(),
        reason: `Não foi possível enviar diretamente no Facebook Web para "${contact}" (${err?.message || 'elemento indisponível'}).`,
      };
    }
  }

  public async exportStorageStateObject(): Promise<{ cookies: any[]; origins: any[] }> {
    if (this.contextPromise) {
      try {
        const ctx = await this.contextPromise;
        const state = await ctx.storageState();
        await this.persistStorageNow();
        return {
          cookies: Array.isArray(state?.cookies) ? state.cookies : [],
          origins: Array.isArray(state?.origins) ? state.origins : [],
        };
      } catch {}
    }
    try {
      if (fs.existsSync(this.storageStatePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storageStatePath, 'utf-8'));
        return {
          cookies: Array.isArray(parsed?.cookies) ? parsed.cookies : [],
          origins: Array.isArray(parsed?.origins) ? parsed.origins : [],
        };
      }
    } catch {}
    return { cookies: [], origins: [] };
  }

  public async hydrateFromStorageState(stateObj: { cookies?: any[]; origins?: any[] }): Promise<{ cookiesLoaded: number; originsLoaded: number }> {
    const safeState = {
      cookies: Array.isArray(stateObj?.cookies) ? stateObj.cookies.slice(0, 600) : [],
      origins: Array.isArray(stateObj?.origins) ? stateObj.origins.slice(0, 200) : [],
    };
    try {
      const dir = path.dirname(this.storageStatePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.storageStatePath, JSON.stringify(safeState), 'utf-8');
    } catch {}

    if (this.contextPromise && safeState.cookies.length > 0) {
      try {
        const ctx = await this.contextPromise;
        await ctx.addCookies(safeState.cookies);
      } catch {}
    }

    return {
      cookiesLoaded: safeState.cookies.length,
      originsLoaded: safeState.origins.length,
    };
  }

  public async detectLoginFormOnPage(tabId: string): Promise<{
    hasLoginForm: boolean;
    hasUserField: boolean;
    hasPasswordField: boolean;
    pageUrl: string;
    title: string;
  }> {
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return { hasLoginForm: false, hasUserField: false, hasPasswordField: false, pageUrl: '', title: '' };
    }
    try {
      const res = await page.evaluate(() => {
        const isVisible = (el: Element) => {
          const r = el.getBoundingClientRect();
          const st = window.getComputedStyle(el);
          return r.width >= 8 && r.height >= 8 && st.display !== 'none' && st.visibility !== 'hidden';
        };
        const inputs = Array.from(document.querySelectorAll('input')).filter((el) => isVisible(el));
        const hasPasswordField = inputs.some((el) => (el.type || '').toLowerCase() === 'password');
        const hasUserField = inputs.some((el) => {
          const t = (el.type || '').toLowerCase();
          const meta = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${el.getAttribute('autocomplete') || ''}`.toLowerCase();
          return (
            t === 'email' ||
            meta.includes('email') ||
            meta.includes('user') ||
            meta.includes('login') ||
            meta.includes('cpf') ||
            meta.includes('account')
          );
        });
        const pageUrl = window.location.href || '';
        const title = document.title || '';
        const looksLikeAuthUrl = /login|signin|sign-in|auth|entrar|conta|sso|oauth/i.test(pageUrl);
        return {
          hasLoginForm: hasPasswordField || (hasUserField && looksLikeAuthUrl),
          hasUserField,
          hasPasswordField,
          pageUrl,
          title,
        };
      });
      return res;
    } catch {
      return { hasLoginForm: false, hasUserField: false, hasPasswordField: false, pageUrl: page.url(), title: '' };
    }
  }

  public async fillCredentialsOnPage(
    tabId: string,
    expectedRootDomain: string,
    usernameOrEmail: string,
    password: string,
    autoSubmit: boolean
  ): Promise<{ filledCount: number; submitted: boolean; blockedByOriginMismatch?: boolean; snapshot?: ChromiumRenderSnapshot }> {
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return { filledCount: 0, submitted: false };
    }

    // Security check: verify current host matches expectedRootDomain before typing any secret
    try {
      const currentHost = new URL(page.url()).hostname.toLowerCase().replace(/^www\./, '');
      const cleanExpected = expectedRootDomain.toLowerCase().replace(/^www\./, '');
      const sameOriginTree = currentHost === cleanExpected || currentHost.endsWith(`.${cleanExpected}`);
      if (!sameOriginTree) {
        return { filledCount: 0, submitted: false, blockedByOriginMismatch: true };
      }
    } catch {
      return { filledCount: 0, submitted: false, blockedByOriginMismatch: true };
    }

    const fields: Record<string, string> = {};
    if (usernameOrEmail) fields.email = usernameOrEmail;
    if (password) fields.password = password;

    const result = await this.fillFormFields(tabId, fields, autoSubmit);
    await this.persistStorageNow();
    return {
      filledCount: result.filledCount,
      submitted: Boolean(autoSubmit && result.filledCount > 0),
      snapshot: result.snapshot,
    };
  }

  public async extractLinksAndProducts(tabId: string): Promise<ExtractedPageData> {
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return {
        pageUrl: '',
        pageTitle: '',
        siteStripeDetected: false,
        products: [],
        affiliateLinks: [],
        downloadLinks: [],
        topLinks: [],
      };
    }

    const raw = await page.evaluate(() => {
      const origin = window.location.origin;
      const baseHref = window.location.href;
      const siteStripeDetected = Boolean(
        document.querySelector('#amzn-ss-wrap, #amzn-ss-text-link, #amzn-ss-text-shortlink-textarea, [id*="amzn-ss"], .amzn-ss-wrap')
      );

      const products: Array<{ title: string; url: string; price?: string; rating?: string; asin?: string; imageUrl?: string }> = [];
      const seenProductUrls = new Set<string>();

      const cards = Array.from(
        document.querySelectorAll('[data-asin], .s-result-item, .zg-grid-general-faceout, [data-component-type="s-search-result"], article, [class*="product-card"], [class*="product-item"]')
      ).slice(0, 45);

      for (const card of cards) {
        const asin = (card.getAttribute('data-asin') || '').trim();
        const anchor = (card.querySelector('a[href*="/dp/"], a[href*="/gp/product/"], h2 a, h3 a, a[href]') as HTMLAnchorElement | null);
        const rawHref = anchor ? (anchor.getAttribute('href') || anchor.href || '') : '';
        let href = '';
        if (rawHref && !rawHref.startsWith('javascript:') && !rawHref.startsWith('mailto:') && !rawHref.startsWith('tel:') && rawHref !== '#') {
          try { href = new URL(rawHref, baseHref).href; } catch {}
        }
        if (!href || (!href.startsWith('http://') && !href.startsWith('https://'))) continue;

        const cleanUrl = asin && /amazon\./i.test(origin)
          ? `${origin}/dp/${asin}`
          : href.split('#')[0];
        if (seenProductUrls.has(cleanUrl)) continue;

        const titleEl = card.querySelector('h2, h3, [class*="title"], [class*="p13n-sc-truncate"], [class*="line-clamp"]');
        const title = String(titleEl?.textContent || anchor?.getAttribute('aria-label') || anchor?.textContent || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140);
        if (title.length < 4) continue;

        const priceEl = card.querySelector('.a-price .a-offscreen, .p13n-sc-price, [class*="price"], [data-testid*="price"]');
        const price = String(priceEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32) || undefined;

        const ratingEl = card.querySelector('.a-icon-alt, [aria-label*="estrela"], [aria-label*="out of 5"], [class*="rating"]');
        const rating = String(ratingEl?.getAttribute('aria-label') || ratingEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 36) || undefined;

        const imgEl = card.querySelector('img') as HTMLImageElement | null;
        const imageUrl = imgEl?.src && /^https?:\/\//i.test(imgEl.src) ? imgEl.src : undefined;

        seenProductUrls.add(cleanUrl);
        products.push({ title, url: cleanUrl, price, rating, asin: asin || undefined, imageUrl });
        if (products.length >= 12) break;
      }

      const affiliateLinks: Array<{ text: string; url: string }> = [];
      const downloadLinks: Array<{ text: string; url: string; ext: string }> = [];
      const topLinks: Array<{ text: string; url: string }> = [];
      const seenLinks = new Set<string>();
      const dlExtRe = /\.(pdf|zip|rar|7z|csv|xlsx?|docx?|pptx?|txt|png|jpe?g|webp|gif|mp4|mp3|wav)(?:\?|$)/i;

      const anchors = Array.from(document.querySelectorAll('a[href]')).slice(0, 180);
      for (const a of anchors) {
        const rawHref = a.getAttribute('href') || '';
        let abs = '';
        if (rawHref && !rawHref.startsWith('javascript:') && !rawHref.startsWith('mailto:') && !rawHref.startsWith('tel:') && rawHref !== '#') {
          try { abs = new URL(rawHref, baseHref).href; } catch {}
        }
        if (!abs || (!abs.startsWith('http://') && !abs.startsWith('https://'))) continue;
        if (seenLinks.has(abs)) continue;
        seenLinks.add(abs);
        const text = String(a.textContent || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 90);

        if (/amzn\.to\/|[?&]tag=/i.test(abs)) {
          affiliateLinks.push({ text: text || 'Link de afiliado', url: abs });
        }
        const extM = abs.match(dlExtRe);
        if (extM && downloadLinks.length < 15) {
          downloadLinks.push({ text: text || abs.split('/').pop() || 'Ficheiro', url: abs, ext: extM[1].toLowerCase() });
        } else if (a.hasAttribute('download') && downloadLinks.length < 15) {
          downloadLinks.push({ text: text || 'Download', url: abs, ext: 'file' });
        }
        if (text.length >= 3 && topLinks.length < 20) {
          topLinks.push({ text, url: abs });
        }
      }

      return {
        pageUrl: baseHref,
        pageTitle: document.title || '',
        siteStripeDetected,
        products,
        affiliateLinks: affiliateLinks.slice(0, 10),
        downloadLinks,
        topLinks,
      };
    }).catch(() => ({
      pageUrl: page.url(),
      pageTitle: '',
      siteStripeDetected: false,
      products: [],
      affiliateLinks: [],
      downloadLinks: [],
      topLinks: [],
    }));

    return raw;
  }

  public async extractAffiliateOrShortLink(tabId: string): Promise<{
    ok: boolean;
    affiliateUrl?: string;
    productUrl?: string;
    source?: 'sitestripe_short' | 'sitestripe_full' | 'page_tag' | 'product_canonical';
    siteStripeDetected: boolean;
    note: string;
  }> {
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return { ok: false, siteStripeDetected: false, note: 'Nenhuma aba ativa no navegador.' };
    }

    const currentUrl = page.url();
    const clickAttempt = await page.evaluate(() => {
      const btn = (
        document.querySelector('#amzn-ss-text-link a, #amzn-ss-text-link button, [data-amzn-ss-action="text"], a[title*="Obter link"], button[title*="Obter link"], a[aria-label*="Obter link"], a[title*="Get Link"], a[title*="Texto"]') ||
        document.querySelector('#amzn-ss-text-link')
      ) as HTMLElement | null;
      if (!btn) return false;
      btn.click();
      return true;
    }).catch(() => false);

    if (clickAttempt) {
      await page.waitForTimeout(1400);
    }

    const result = await page.evaluate(() => {
      const siteStripeDetected = Boolean(
        document.querySelector('#amzn-ss-wrap, #amzn-ss-text-link, #amzn-ss-text-shortlink-textarea, #amzn-ss-text-fulllink-textarea, [id*="amzn-ss"]')
      );
      const shortTa = document.querySelector('#amzn-ss-text-shortlink-textarea') as HTMLTextAreaElement | HTMLInputElement | null;
      const fullTa = document.querySelector('#amzn-ss-text-fulllink-textarea') as HTMLTextAreaElement | HTMLInputElement | null;
      const shortVal = (shortTa?.value || shortTa?.textContent || '').trim();
      const fullVal = (fullTa?.value || fullTa?.textContent || '').trim();
      const taggedAnchor = Array.from(document.querySelectorAll('a[href]')).find((a) => {
        const h = a.getAttribute('href') || '';
        return /amzn\.to\/|[?&]tag=[^&]+/i.test(h);
      }) as HTMLAnchorElement | undefined;
      const canonical = (document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null)?.href || '';

      return {
        siteStripeDetected,
        shortVal,
        fullVal,
        taggedHref: taggedAnchor?.href || '',
        canonical,
        href: window.location.href,
      };
    }).catch(() => ({
      siteStripeDetected: false,
      shortVal: '',
      fullVal: '',
      taggedHref: '',
      canonical: '',
      href: currentUrl,
    }));

    if (result.shortVal && /^https?:\/\//i.test(result.shortVal)) {
      return {
        ok: true,
        affiliateUrl: result.shortVal,
        productUrl: result.canonical || result.href,
        source: 'sitestripe_short',
        siteStripeDetected: true,
        note: 'Link curto de afiliado obtido diretamente da barra SiteStripe.',
      };
    }
    if (result.fullVal && /^https?:\/\//i.test(result.fullVal)) {
      return {
        ok: true,
        affiliateUrl: result.fullVal,
        productUrl: result.canonical || result.href,
        source: 'sitestripe_full',
        siteStripeDetected: true,
        note: 'Link completo de afiliado obtido diretamente da barra SiteStripe.',
      };
    }
    if (result.taggedHref && /^https?:\/\//i.test(result.taggedHref)) {
      return {
        ok: true,
        affiliateUrl: result.taggedHref,
        productUrl: result.canonical || result.href,
        source: 'page_tag',
        siteStripeDetected: result.siteStripeDetected,
        note: 'Link com tag de afiliado extraído diretamente da página atual.',
      };
    }
    return {
      ok: false,
      productUrl: result.canonical || result.href,
      source: 'product_canonical',
      siteStripeDetected: result.siteStripeDetected,
      note: result.siteStripeDetected
        ? 'A barra SiteStripe foi detetada, mas o campo de link ainda não abriu. Abre uma página individual de produto (ex.: /dp/...) e tenta novamente.'
        : 'A barra de afiliado SiteStripe não apareceu nesta página — é necessário estar com sessão iniciada na conta de Associados e numa página de produto.',
    };
  }

  public async downloadFile(
    tabId: string,
    opts: { url?: string; elementId?: string; filename?: string }
  ): Promise<{ ok: boolean; download?: BrowserDownloadItem; error?: string }> {
    const page = this.pages.get(tabId);
    if (!page || page.isClosed()) {
      return { ok: false, error: 'Nenhuma aba ativa no navegador.' };
    }

    if (opts.url) {
      const targetUrl = String(opts.url).trim();
      if (!/^https?:\/\//i.test(targetUrl) || isBlockedLocalUrl(targetUrl)) {
        return { ok: false, error: 'URL inválido ou bloqueado por segurança.' };
      }
      try {
        const res = await page.context().request.get(targetUrl, { timeout: 20000 });
        if (!res.ok()) {
          return { ok: false, error: `Falha ao descarregar (HTTP ${res.status()}).` };
        }
        const body = await res.body();
        if (body.byteLength > MAX_DOWNLOAD_BYTES) {
          return { ok: false, error: 'Ficheiro excede o limite de 25 MB.' };
        }
        const ct = (res.headers()['content-type'] || 'application/octet-stream').split(';')[0].trim();
        const urlPathName = (() => {
          try {
            return path.basename(new URL(targetUrl).pathname) || 'ficheiro';
          } catch {
            return 'ficheiro';
          }
        })();
        const rawName = opts.filename || urlPathName;
        const safeName = this.sanitizeDownloadFilename(rawName);
        if (this.shieldSettings.safeBrowsingLevel === 'enhanced' && DANGEROUS_DOWNLOAD_EXT_RE.test(safeName)) {
          return { ok: false, error: 'Tipo de ficheiro bloqueado pela Proteção Reforçada.' };
        }
        const dlId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        fs.mkdirSync(this.downloadsDir, { recursive: true });
        const targetPath = path.join(this.downloadsDir, `${dlId}_${safeName}`);
        fs.writeFileSync(targetPath, body);
        this.downloadLocalPaths.set(dlId, targetPath);
        const dl: BrowserDownloadItem = {
          id: dlId,
          filename: safeName,
          url: targetUrl,
          mimeType: ct,
          timestamp: Date.now(),
          status: 'completed',
          sizeBytes: body.byteLength,
          downloadUrl: `/api/browser/downloads/${dlId}/file`,
        };
        this.downloads.unshift(dl);
        this.downloads = this.downloads.slice(0, 40);
        return { ok: true, download: dl };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'Erro ao transferir o ficheiro.' };
      }
    }

    if (opts.elementId) {
      try {
        const downloadPromise = page.waitForEvent('download', { timeout: 12000 });
        await this.clickElement(tabId, opts.elementId);
        const dlObj = await downloadPromise;
        const saved = await this.persistPlaywrightDownload(dlObj);
        if (!saved || saved.status !== 'completed') {
          return { ok: false, error: saved?.error || 'Download cancelado ou falhou.' };
        }
        return { ok: true, download: saved };
      } catch (err: any) {
        return { ok: false, error: err?.message || 'O botão clicado não iniciou nenhuma transferência de ficheiro.' };
      }
    }

    return { ok: false, error: 'Indica um URL direto ou um element_id de download.' };
  }
}


