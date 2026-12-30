import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as dns from 'dns/promises';
import * as net from 'net';
import * as zlib from 'zlib';
import * as cheerio from 'cheerio';
import QRCode from 'qrcode';
import { upsertServerJob } from './cloud-jobs.js';
import { getVaultPinStatus } from './vault-service.js';

export interface GoogleIdentityPrefs {
  email: string;
  savedEmail?: string;
  autoSignInWithGoogle: boolean;
  confirmNewAccountSignup: boolean;
  socialDirectSend: boolean;
  updatedAt: number;
}

export interface PhoneNotificationRecord {
  id: string;
  appName: string;
  title: string;
  text: string;
  timestamp: number;
  read: boolean;
}

export type DeviceCommandAction =
  | 'open_app'
  | 'send_sms'
  | 'send_whatsapp'
  | 'call_number'
  | 'toast'
  | 'custom_trigger';

export interface DeviceCommandRecord {
  id: string;
  action: DeviceCommandAction;
  target?: string;
  message?: string;
  status: 'pending' | 'dispatched' | 'acked' | 'failed';
  createdAt: number;
  ackedAt?: number;
  note?: string;
}

export interface MemoryNoteRecord {
  id: string;
  title: string;
  content: string;
  category: 'preferencia' | 'contacto' | 'credencial_ref' | 'nota';
  createdAt: number;
  updatedAt: number;
}

export interface RoutineRecord {
  id: string;
  title: string;
  objective: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt?: number;
  lastSummary?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RssFeedConfig {
  id: string;
  label: string;
  url: string;
}

export interface RssFeedArticle {
  title: string;
  link: string;
  pubDate?: string;
  source: string;
  snippet?: string;
}

export type BrowserTheme = 'dark' | 'light';
export type TabLayoutMode = 'list' | 'grid';
export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave';
export type SitePolicyVerdict = 'allow' | 'ask' | 'block';

export interface HomeShortcutItem {
  id: string;
  label: string;
  url: string;
}

export type SafeBrowsingLevel = 'enhanced' | 'standard' | 'off';
export type ThirdPartyCookiesMode = 'block' | 'block_incognito' | 'allow';
export type PreloadPagesMode = 'none' | 'standard' | 'extended';
export type SecureDnsMode = 'auto' | 'cloudflare' | 'quad9' | 'off';
export type SitePermissionSetting = 'ask' | 'allow' | 'block';
export type VoiceProfileId = 'Aoede' | 'Puck' | 'Kore' | 'Zephyr' | 'Fenrir';

export interface BrowserPrefsConfig {
  theme: BrowserTheme;
  wallpaper: string;
  tabLayout: TabLayoutMode;
  searchEngine: SearchEngineId;
  adBlockEnabled: boolean;
  trackerBlockEnabled: boolean;
  antiFingerprintEnabled: boolean;
  lowMemoryMode: boolean;
  lightweightSpeedMode: boolean;
  httpsFirst: boolean;
  safeBrowsingLevel: SafeBrowsingLevel;
  doNotTrack: boolean;
  thirdPartyCookies: ThirdPartyCookiesMode;
  preloadPages: PreloadPagesMode;
  secureDnsMode: SecureDnsMode;
  jsSecurityMode: boolean;
  breachAlerts: boolean;
  lockIncognitoOnExit: boolean;
  siteIsolationEnabled: boolean;
  allowPaymentMethodsCheck: boolean;
  homePageEnabled: boolean;
  notificationsEnabled: boolean;
  tabGroupMode: boolean;
  javascriptEnabled: boolean;
  blockPopupsAndRedirects: boolean;
  soundEnabled: boolean;
  desktopSiteMode: boolean;
  autoRevokePermissions: boolean;
  sitePermissions: Record<string, SitePermissionSetting>;
  defaultZoomPercent: number;
  showZoomInMenu: boolean;
  forceEnableZoom: boolean;
  simplifiedPageView: boolean;
  showHyperlinksInReader: boolean;
  caretBrowsing: boolean;
  swipeNavigation: boolean;
  preferredLanguages: string[];
  translateOfferEnabled: boolean;
  translateTargetLang: string;
  enabledExtensions: string[];
  homeShortcuts: HomeShortcutItem[];
  voiceProfile: VoiceProfileId;
  autoSaveCredentials: boolean;
  updatedAt: number;
}

export interface BrowserExtensionItem {
  id: string;
  name: string;
  description: string;
  category: 'ai' | 'privacy' | 'productivity' | 'integration';
  installed: boolean;
  enabled: boolean;
  permissions: string[];
  version: string;
}

export interface ShortcutPlaybook {
  id: string;
  slash: string;
  title: string;
  promptTemplate: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SiteRule {
  id: string;
  hostPattern: string;
  policy: SitePolicyVerdict;
  reason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkRecord {
  id: string;
  url: string;
  title: string;
  folder?: string;
  createdAt: number;
}

export interface HistoryRecord {
  id: string;
  url: string;
  title: string;
  visitedAt: number;
}

export interface DesktopTabRecord {
  tabId: number;
  windowId?: number;
  url: string;
  title: string;
  active?: boolean;
  excerpt?: string;
  updatedAt: number;
}

export interface DesktopExtensionCommand {
  id: string;
  action: 'open_tab' | 'focus_tab' | 'close_tab' | 'extract_tabs' | 'notify';
  targetUrl?: string;
  tabId?: number;
  note?: string;
  status: 'pending' | 'acked' | 'failed';
  createdAt: number;
  ackedAt?: number;
}

export interface WorkspaceConnectorPrefs {
  email: string;
  drive: boolean;
  docs: boolean;
  calendar: boolean;
  gmail: boolean;
  connectedAt?: number;
}

export interface ProSessionData {
  sessionId: string;
  googleIdentity: GoogleIdentityPrefs;
  bridge: {
    secretToken: string;
    connected: boolean;
    outboundWebhookUrl: string;
    lastInboundAt?: number;
  };
  plugins: {
    telegramBotToken: string;
    telegramDefaultChatId: string;
    customWebhookUrl: string;
    customWebhookLabel: string;
    rssFeeds: RssFeedConfig[];
    workspaceConnectors: WorkspaceConnectorPrefs;
  };
  browserPrefs: BrowserPrefsConfig;
  extensions: BrowserExtensionItem[];
  shortcuts: ShortcutPlaybook[];
  siteRules: SiteRule[];
  bookmarks: BookmarkRecord[];
  history: HistoryRecord[];
  desktopTabs: DesktopTabRecord[];
  desktopCommands: DesktopExtensionCommand[];
  notifications: PhoneNotificationRecord[];
  commands: DeviceCommandRecord[];
  memoryNotes: MemoryNoteRecord[];
  routines: RoutineRecord[];
}

export interface PublicProState {
  sessionId: string;
  googleIdentity: GoogleIdentityPrefs;
  bridge: {
    secretToken: string;
    connected: boolean;
    outboundWebhookUrl: string;
    lastInboundAt?: number;
  };
  plugins: {
    telegramConfigured: boolean;
    telegramTokenPreview: string;
    telegramDefaultChatId: string;
    customWebhookUrl: string;
    customWebhookLabel: string;
    rssFeeds: RssFeedConfig[];
    workspaceConnectors: WorkspaceConnectorPrefs;
  };
  browserPrefs: BrowserPrefsConfig;
  extensions: BrowserExtensionItem[];
  shortcuts: ShortcutPlaybook[];
  siteRules: SiteRule[];
  bookmarks: BookmarkRecord[];
  history: HistoryRecord[];
  desktopTabs: DesktopTabRecord[];
  desktopCommands: DesktopExtensionCommand[];
  notifications: PhoneNotificationRecord[];
  commands: DeviceCommandRecord[];
  memoryNotes: MemoryNoteRecord[];
  notes: MemoryNoteRecord[];
  routines: RoutineRecord[];
}

const SESSIONS_DIR = path.resolve(process.cwd(), '.morph-sessions');
const MAX_NOTIFICATIONS = 50;
const MAX_COMMANDS = 40;
const MAX_NOTES = 60;
const MAX_ROUTINES = 25;
const MAX_RSS_FEEDS = 15;
const MAX_EXTENSIONS = 20;
const MAX_SHORTCUTS = 25;
const MAX_SITE_RULES = 40;
const MAX_BOOKMARKS = 120;
const MAX_HISTORY = 200;
const MAX_DESKTOP_TABS = 40;
const MAX_DESKTOP_COMMANDS = 30;

function getSafeSid(sessionId: string): string {
  return (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'default';
}

function getProFilePath(sessionId: string): string {
  return path.join(SESSIONS_DIR, `pro_${getSafeSid(sessionId)}.json`);
}

function ensureDir(): void {
  try {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('[pro-hub] Failed creating sessions dir:', err);
  }
}

export function generateBridgeToken(): string {
  return 'mph_' + crypto.randomBytes(24).toString('hex');
}

function createDefaultExtensionsCatalog(): BrowserExtensionItem[] {
  return [
    {
      id: 'ext_shield_plus',
      name: 'Escudo Anti-Anúncios & Rastreadores',
      description: 'Bloqueia scripts de publicidade, telemetria invasiva e protege contra fingerprinting.',
      category: 'privacy',
      installed: true,
      enabled: true,
      permissions: ['webRequestBlocking', 'privacy'],
      version: '2.1.0',
    },
    {
      id: 'ext_page_summary',
      name: 'Resumo de Páginas & Artigos IA',
      description: 'Extrai pontos-chave, tabelas comparativas e explicações de qualquer página aberta.',
      category: 'ai',
      installed: true,
      enabled: true,
      permissions: ['activeTab', 'scripting'],
      version: '1.8.0',
    },
    {
      id: 'ext_translator',
      name: 'Tradutor Contextual Instantâneo',
      description: 'Traduz páginas, artigos técnicos e termos mantendo estrutura e clareza em Português.',
      category: 'ai',
      installed: true,
      enabled: true,
      permissions: ['activeTab'],
      version: '1.4.2',
    },
    {
      id: 'ext_video_summary',
      name: 'Resumo de Vídeos & Multimédia',
      description: 'Analisa capítulos, descrições e transcrições públicas de vídeos no YouTube e web.',
      category: 'ai',
      installed: true,
      enabled: true,
      permissions: ['activeTab', 'mediaMetadata'],
      version: '1.3.0',
    },
    {
      id: 'ext_doc_reader',
      name: 'Leitor de PDFs & Documentos',
      description: 'Lê e resume documentos PDF, texto e links web diretamente sem autenticação.',
      category: 'productivity',
      installed: true,
      enabled: true,
      permissions: ['tabs', 'downloads'],
      version: '1.2.5',
    },
    {
      id: 'ext_telegram',
      name: 'Telegram Bot Messenger',
      description: 'Envia resumos, alertas e mensagens programadas através do teu Bot Telegram.',
      category: 'integration',
      installed: true,
      enabled: false,
      permissions: ['notifications', 'externalWebhook'],
      version: '1.1.0',
    },
    {
      id: 'ext_rss',
      name: 'Monitor RSS & Feeds',
      description: 'Acompanha blogs, notícias e atualizações em tempo real com resumo automático.',
      category: 'productivity',
      installed: true,
      enabled: true,
      permissions: ['alarms', 'network'],
      version: '1.0.4',
    },
    {
      id: 'ext_webhook',
      name: 'Automação Webhook (n8n / Make)',
      description: 'Dispara fluxos externos no n8n, Make ou Home Assistant com payload estruturado.',
      category: 'integration',
      installed: false,
      enabled: false,
      permissions: ['externalWebhook'],
      version: '1.0.0',
    },
    {
      id: 'ext_android',
      name: 'Ponte Android 24h',
      description: 'Recebe notificações do telemóvel e envia comandos remotos em tempo real.',
      category: 'integration',
      installed: true,
      enabled: true,
      permissions: ['notifications', 'deviceBridge'],
      version: '2.0.0',
    },
  ];
}

function createDefaultShortcuts(): ShortcutPlaybook[] {
  const now = Date.now();
  return [
    {
      id: 'sc_resumir_aba',
      slash: '/resumir-aba',
      title: 'Resumir Página Ativa',
      description: 'Sintetiza os pontos principais e dados importantes da aba aberta.',
      promptTemplate: 'Analisa a página atualmente aberta, lê o conteúdo visível e faz um resumo executivo estruturado em português com os pontos principais e factos verificados.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sc_traduzir_pt',
      slash: '/traduzir-pt',
      title: 'Traduzir para Português',
      description: 'Traduz o conteúdo principal da aba aberta para Português claro.',
      promptTemplate: 'Traduz integralmente e de forma natural para Português os títulos e o conteúdo principal da página atualmente aberta, preservando termos técnicos importantes.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sc_comparar_abas',
      slash: '/comparar-abas',
      title: 'Comparar Abas Abertas',
      description: 'Cruza dados de todos os separadores abertos numa tabela comparativa.',
      promptTemplate: 'Lê todos os separadores atualmente abertos no navegador, cruza as informações, preços, especificações ou pontos-chave de cada aba e apresenta uma tabela Markdown comparativa com recomendação.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sc_auditar_privacidade',
      slash: '/auditar-privacidade',
      title: 'Auditar Privacidade da Página',
      description: 'Verifica anúncios/rastreadores bloqueados, cookies ativos e regras do domínio.',
      promptTemplate: 'Faz uma auditoria completa de privacidade, rastreadores, cookies ativos e reputação de segurança da página aberta e resume as medidas de proteção recomendadas.',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createDefaultHomeShortcuts(): HomeShortcutItem[] {
  return [
    { id: 'hs_google', label: 'Google', url: 'https://www.google.com' },
    { id: 'hs_wiki', label: 'Wikipédia', url: 'https://pt.wikipedia.org' },
    { id: 'hs_youtube', label: 'YouTube', url: 'https://www.youtube.com' },
    { id: 'hs_github', label: 'GitHub', url: 'https://github.com' },
  ];
}

function createDefaultSitePermissions(): Record<string, SitePermissionSetting> {
  return {
    location: 'ask',
    camera: 'ask',
    microphone: 'ask',
    notifications: 'ask',
    vr: 'ask',
    ar: 'ask',
    sensors: 'ask',
    localNetwork: 'ask',
    deviceApps: 'ask',
    protectedContent: 'allow',
    thirdPartySignIn: 'allow',
    autoVerify: 'allow',
    siteData: 'allow',
    backgroundSync: 'allow',
    autoDownloads: 'ask',
  };
}

function createDefaultBrowserPrefs(): BrowserPrefsConfig {
  return {
    theme: 'dark',
    wallpaper: 'graphite-minimal',
    tabLayout: 'list',
    searchEngine: 'google',
    adBlockEnabled: true,
    trackerBlockEnabled: true,
    antiFingerprintEnabled: true,
    lowMemoryMode: true,
    lightweightSpeedMode: true,
    httpsFirst: true,
    safeBrowsingLevel: 'enhanced',
    doNotTrack: true,
    thirdPartyCookies: 'block',
    preloadPages: 'standard',
    secureDnsMode: 'cloudflare',
    jsSecurityMode: true,
    breachAlerts: true,
    lockIncognitoOnExit: true,
    siteIsolationEnabled: true,
    allowPaymentMethodsCheck: true,
    homePageEnabled: true,
    notificationsEnabled: true,
    tabGroupMode: true,
    javascriptEnabled: true,
    blockPopupsAndRedirects: true,
    soundEnabled: true,
    desktopSiteMode: false,
    autoRevokePermissions: true,
    sitePermissions: createDefaultSitePermissions(),
    defaultZoomPercent: 100,
    showZoomInMenu: true,
    forceEnableZoom: false,
    simplifiedPageView: false,
    showHyperlinksInReader: true,
    caretBrowsing: false,
    swipeNavigation: true,
    preferredLanguages: ['pt-PT', 'pt', 'en-US', 'en'],
    translateOfferEnabled: true,
    translateTargetLang: 'pt',
    enabledExtensions: createDefaultExtensionsCatalog()
      .filter((e) => e.installed && e.enabled)
      .map((e) => e.id),
    homeShortcuts: createDefaultHomeShortcuts(),
    voiceProfile: 'Aoede',
    autoSaveCredentials: true,
    updatedAt: Date.now(),
  };
}

function createDefaultProData(sessionId: string): ProSessionData {
  return {
    sessionId: sessionId || 'default',
    googleIdentity: {
      email: '',
      autoSignInWithGoogle: true,
      confirmNewAccountSignup: true,
      socialDirectSend: true,
      updatedAt: Date.now(),
    },
    bridge: {
      secretToken: generateBridgeToken(),
      connected: false,
      outboundWebhookUrl: '',
    },
    plugins: {
      telegramBotToken: '',
      telegramDefaultChatId: '',
      customWebhookUrl: '',
      customWebhookLabel: 'Automação n8n / Make',
      rssFeeds: [],
      workspaceConnectors: {
        email: '',
        drive: true,
        docs: true,
        calendar: true,
        gmail: true,
      },
    },
    browserPrefs: createDefaultBrowserPrefs(),
    extensions: createDefaultExtensionsCatalog(),
    shortcuts: createDefaultShortcuts(),
    siteRules: [],
    bookmarks: [],
    history: [],
    desktopTabs: [],
    desktopCommands: [],
    notifications: [],
    commands: [],
    memoryNotes: [],
    routines: [],
  };
}

export function loadProState(sessionId: string): ProSessionData {
  const sid = sessionId && sessionId.trim() ? sessionId.trim() : 'default';
  const file = getProFilePath(sid);
  try {
    if (!fs.existsSync(file)) {
      const fresh = createDefaultProData(sid);
      saveProState(fresh);
      return fresh;
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<ProSessionData>;
    const base = createDefaultProData(sid);
    const rawPrefs: Partial<BrowserPrefsConfig> = parsed.browserPrefs || {};
    const parsedExtensions =
      Array.isArray(parsed.extensions) && parsed.extensions.length > 0
        ? parsed.extensions.slice(0, MAX_EXTENSIONS)
        : base.extensions;

    return {
      sessionId: parsed.sessionId || sid,
      googleIdentity: {
        email: String(parsed.googleIdentity?.email || '').slice(0, 320),
        autoSignInWithGoogle: parsed.googleIdentity?.autoSignInWithGoogle ?? true,
        confirmNewAccountSignup: parsed.googleIdentity?.confirmNewAccountSignup ?? true,
        socialDirectSend: parsed.googleIdentity?.socialDirectSend ?? true,
        updatedAt: Number(parsed.googleIdentity?.updatedAt) || Date.now(),
      },
      bridge: {
        secretToken:
          typeof parsed.bridge?.secretToken === 'string' && parsed.bridge.secretToken.length >= 16
            ? parsed.bridge.secretToken
            : base.bridge.secretToken,
        connected: Boolean(parsed.bridge?.connected),
        outboundWebhookUrl: String(parsed.bridge?.outboundWebhookUrl || '').slice(0, 2048),
        lastInboundAt: parsed.bridge?.lastInboundAt ? Number(parsed.bridge.lastInboundAt) : undefined,
      },
      plugins: {
        telegramBotToken: String(parsed.plugins?.telegramBotToken || '').slice(0, 256),
        telegramDefaultChatId: String(parsed.plugins?.telegramDefaultChatId || '').slice(0, 128),
        customWebhookUrl: String(parsed.plugins?.customWebhookUrl || '').slice(0, 2048),
        customWebhookLabel: String(parsed.plugins?.customWebhookLabel || 'Automação Externa').slice(0, 120),
        rssFeeds: Array.isArray(parsed.plugins?.rssFeeds) ? parsed.plugins!.rssFeeds.slice(0, MAX_RSS_FEEDS) : [],
        workspaceConnectors: {
          email: String(
            parsed.plugins?.workspaceConnectors?.email || parsed.googleIdentity?.email || ''
          ).slice(0, 320),
          drive: parsed.plugins?.workspaceConnectors?.drive ?? true,
          docs: parsed.plugins?.workspaceConnectors?.docs ?? true,
          calendar: parsed.plugins?.workspaceConnectors?.calendar ?? true,
          gmail: parsed.plugins?.workspaceConnectors?.gmail ?? true,
          connectedAt:
            typeof parsed.plugins?.workspaceConnectors?.connectedAt === 'number'
              ? parsed.plugins.workspaceConnectors.connectedAt
              : undefined,
        },
      },
      browserPrefs: {
        theme: rawPrefs.theme === 'light' ? 'light' : 'dark',
        wallpaper: String(rawPrefs.wallpaper || 'graphite-minimal').slice(0, 150000),
        tabLayout: rawPrefs.tabLayout === 'grid' ? 'grid' : 'list',
        searchEngine:
          rawPrefs.searchEngine === 'duckduckgo' ||
          rawPrefs.searchEngine === 'bing' ||
          rawPrefs.searchEngine === 'brave'
            ? rawPrefs.searchEngine
            : 'google',
        adBlockEnabled: rawPrefs.adBlockEnabled ?? true,
        trackerBlockEnabled: rawPrefs.trackerBlockEnabled ?? true,
        antiFingerprintEnabled: rawPrefs.antiFingerprintEnabled ?? true,
        lowMemoryMode: rawPrefs.lowMemoryMode ?? true,
        lightweightSpeedMode: rawPrefs.lightweightSpeedMode ?? true,
        httpsFirst: rawPrefs.httpsFirst ?? true,
        safeBrowsingLevel:
          rawPrefs.safeBrowsingLevel === 'standard' || rawPrefs.safeBrowsingLevel === 'off'
            ? rawPrefs.safeBrowsingLevel
            : 'enhanced',
        doNotTrack: rawPrefs.doNotTrack ?? true,
        thirdPartyCookies:
          rawPrefs.thirdPartyCookies === 'block_incognito' || rawPrefs.thirdPartyCookies === 'allow'
            ? rawPrefs.thirdPartyCookies
            : 'block',
        preloadPages:
          rawPrefs.preloadPages === 'none' || rawPrefs.preloadPages === 'extended'
            ? rawPrefs.preloadPages
            : 'standard',
        secureDnsMode:
          rawPrefs.secureDnsMode === 'auto' ||
          rawPrefs.secureDnsMode === 'quad9' ||
          rawPrefs.secureDnsMode === 'off'
            ? rawPrefs.secureDnsMode
            : 'cloudflare',
        jsSecurityMode: rawPrefs.jsSecurityMode ?? true,
        breachAlerts: rawPrefs.breachAlerts ?? true,
        lockIncognitoOnExit: rawPrefs.lockIncognitoOnExit ?? true,
        siteIsolationEnabled: rawPrefs.siteIsolationEnabled ?? true,
        allowPaymentMethodsCheck: rawPrefs.allowPaymentMethodsCheck ?? true,
        homePageEnabled: rawPrefs.homePageEnabled ?? true,
        notificationsEnabled: rawPrefs.notificationsEnabled ?? true,
        tabGroupMode: rawPrefs.tabGroupMode ?? true,
        javascriptEnabled: rawPrefs.javascriptEnabled ?? true,
        blockPopupsAndRedirects: rawPrefs.blockPopupsAndRedirects ?? true,
        soundEnabled: rawPrefs.soundEnabled ?? true,
        desktopSiteMode: rawPrefs.desktopSiteMode ?? false,
        autoRevokePermissions: rawPrefs.autoRevokePermissions ?? true,
        sitePermissions: {
          ...createDefaultSitePermissions(),
          ...(rawPrefs.sitePermissions && typeof rawPrefs.sitePermissions === 'object'
            ? rawPrefs.sitePermissions
            : {}),
        },
        defaultZoomPercent: Math.max(
          75,
          Math.min(175, Math.round(Number(rawPrefs.defaultZoomPercent) || 100))
        ),
        showZoomInMenu: rawPrefs.showZoomInMenu ?? true,
        forceEnableZoom: rawPrefs.forceEnableZoom ?? false,
        simplifiedPageView: rawPrefs.simplifiedPageView ?? false,
        showHyperlinksInReader: rawPrefs.showHyperlinksInReader ?? true,
        caretBrowsing: rawPrefs.caretBrowsing ?? false,
        swipeNavigation: rawPrefs.swipeNavigation ?? true,
        preferredLanguages:
          Array.isArray(rawPrefs.preferredLanguages) && rawPrefs.preferredLanguages.length > 0
            ? rawPrefs.preferredLanguages.map((l) => String(l).slice(0, 16)).slice(0, 12)
            : ['pt-PT', 'pt', 'en-US', 'en'],
        translateOfferEnabled: rawPrefs.translateOfferEnabled ?? true,
        translateTargetLang: String(rawPrefs.translateTargetLang || 'pt').slice(0, 12),
        enabledExtensions: Array.isArray(rawPrefs.enabledExtensions)
          ? rawPrefs.enabledExtensions.slice(0, MAX_EXTENSIONS)
          : parsedExtensions.filter((e) => e.installed && e.enabled).map((e) => e.id),
        homeShortcuts: Array.isArray(rawPrefs.homeShortcuts)
          ? rawPrefs.homeShortcuts.slice(0, 20)
          : base.browserPrefs.homeShortcuts,
        voiceProfile:
          rawPrefs.voiceProfile === 'Aoede' ||
          rawPrefs.voiceProfile === 'Puck' ||
          rawPrefs.voiceProfile === 'Kore' ||
          rawPrefs.voiceProfile === 'Zephyr' ||
          rawPrefs.voiceProfile === 'Fenrir'
            ? rawPrefs.voiceProfile
            : 'Aoede',
        autoSaveCredentials: rawPrefs.autoSaveCredentials ?? true,
        updatedAt: Number(rawPrefs.updatedAt) || Date.now(),
      },
      extensions: parsedExtensions,
      shortcuts:
        Array.isArray(parsed.shortcuts) && parsed.shortcuts.length > 0
          ? parsed.shortcuts.slice(0, MAX_SHORTCUTS)
          : base.shortcuts,
      siteRules: Array.isArray(parsed.siteRules) ? parsed.siteRules.slice(0, MAX_SITE_RULES) : [],
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.slice(0, MAX_BOOKMARKS) : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
      desktopTabs: Array.isArray(parsed.desktopTabs) ? parsed.desktopTabs.slice(0, MAX_DESKTOP_TABS) : [],
      desktopCommands: Array.isArray(parsed.desktopCommands) ? parsed.desktopCommands.slice(0, MAX_DESKTOP_COMMANDS) : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications.slice(0, MAX_NOTIFICATIONS) : [],
      commands: Array.isArray(parsed.commands) ? parsed.commands.slice(0, MAX_COMMANDS) : [],
      memoryNotes: Array.isArray(parsed.memoryNotes) ? parsed.memoryNotes.slice(0, MAX_NOTES) : [],
      routines: Array.isArray(parsed.routines) ? parsed.routines.slice(0, MAX_ROUTINES) : [],
    };
  } catch {
    const fresh = createDefaultProData(sid);
    saveProState(fresh);
    return fresh;
  }
}

export function saveProState(data: ProSessionData): void {
  try {
    ensureDir();
    const bounded: ProSessionData = {
      ...data,
      extensions: (data.extensions || []).slice(0, MAX_EXTENSIONS),
      shortcuts: (data.shortcuts || []).slice(0, MAX_SHORTCUTS),
      siteRules: (data.siteRules || []).slice(0, MAX_SITE_RULES),
      bookmarks: (data.bookmarks || []).slice(0, MAX_BOOKMARKS),
      history: (data.history || []).slice(0, MAX_HISTORY),
      desktopTabs: (data.desktopTabs || []).slice(0, MAX_DESKTOP_TABS),
      desktopCommands: (data.desktopCommands || []).slice(0, MAX_DESKTOP_COMMANDS),
      notifications: data.notifications.slice(0, MAX_NOTIFICATIONS),
      commands: data.commands.slice(0, MAX_COMMANDS),
      memoryNotes: data.memoryNotes.slice(0, MAX_NOTES),
      routines: data.routines.slice(0, MAX_ROUTINES),
      plugins: {
        ...data.plugins,
        rssFeeds: data.plugins.rssFeeds.slice(0, MAX_RSS_FEEDS),
      },
      browserPrefs: {
        ...data.browserPrefs,
        wallpaper: String(data.browserPrefs?.wallpaper || 'graphite-minimal').slice(0, 150000),
        enabledExtensions: (data.browserPrefs?.enabledExtensions || []).slice(0, MAX_EXTENSIONS),
        homeShortcuts: (data.browserPrefs?.homeShortcuts || []).slice(0, 20),
      },
    };
    fs.writeFileSync(getProFilePath(bounded.sessionId), JSON.stringify(bounded, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[pro-hub] Failed saving pro state:', err);
  }
}

export function toPublicProState(data: ProSessionData): PublicProState {
  const tok = data.plugins.telegramBotToken || '';
  const maskedTelegram =
    tok.length > 10 ? `${tok.slice(0, 6)}...${tok.slice(-4)}` : tok ? '••••' : '';

  return {
    sessionId: data.sessionId,
    googleIdentity: {
      ...data.googleIdentity,
      savedEmail: data.googleIdentity.email || '',
    },
    bridge: {
      secretToken: data.bridge.secretToken,
      connected: data.bridge.connected,
      outboundWebhookUrl: data.bridge.outboundWebhookUrl,
      lastInboundAt: data.bridge.lastInboundAt,
    },
    plugins: {
      telegramConfigured: Boolean(tok),
      telegramTokenPreview: maskedTelegram,
      telegramDefaultChatId: data.plugins.telegramDefaultChatId,
      customWebhookUrl: data.plugins.customWebhookUrl,
      customWebhookLabel: data.plugins.customWebhookLabel,
      rssFeeds: data.plugins.rssFeeds,
      workspaceConnectors: data.plugins.workspaceConnectors,
    },
    browserPrefs: data.browserPrefs,
    extensions: data.extensions,
    shortcuts: data.shortcuts,
    siteRules: data.siteRules,
    bookmarks: data.bookmarks,
    history: data.history,
    desktopTabs: data.desktopTabs,
    desktopCommands: data.desktopCommands,
    notifications: data.notifications,
    commands: data.commands,
    memoryNotes: data.memoryNotes,
    notes: data.memoryNotes,
    routines: data.routines,
  };
}

function constantTimeTokenEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function listAllProSessions(): ProSessionData[] {
  ensureDir();
  try {
    const files = fs.readdirSync(SESSIONS_DIR).filter((f) => f.startsWith('pro_') && f.endsWith('.json'));
    const result: ProSessionData[] = [];
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(SESSIONS_DIR, file), 'utf-8');
        const parsed = JSON.parse(raw) as ProSessionData;
        if (parsed && parsed.sessionId) {
          result.push(loadProState(parsed.sessionId));
        }
      } catch {}
    }
    return result;
  } catch {
    return [];
  }
}

export function resolveSessionIdByBridgeToken(token: string): string | null {
  const clean = String(token || '').trim();
  if (!clean || clean.length < 16) return null;
  ensureDir();
  try {
    const files = fs.readdirSync(SESSIONS_DIR).filter((f) => f.startsWith('pro_') && f.endsWith('.json'));
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(SESSIONS_DIR, file), 'utf-8');
        const parsed = JSON.parse(raw) as Partial<ProSessionData>;
        const candidateToken = parsed?.bridge?.secretToken;
        if (typeof candidateToken === 'string' && constantTimeTokenEquals(clean, candidateToken)) {
          return parsed.sessionId || null;
        }
      } catch {}
    }
  } catch {}
  return null;
}

// Strict SSRF protection for any external URL fetch or webhook
function isPrivateOrBlockedIp(ipRaw: string): boolean {
  let ip = ipRaw.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // link-local & cloud metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true;
    return false;
  }
  return true;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const clean = String(rawUrl || '').trim();
  if (!clean) {
    throw new Error('URL vazio.');
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('URL inválido. Inclui o protocolo https://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Apenas protocolos HTTP ou HTTPS são permitidos.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Endereços locais ou internos não são permitidos por segurança.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Endereços IP privados ou reservados não são permitidos.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error(`Não foi possível resolver o domínio "${host}".`);
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('O domínio resolve para uma rede privada bloqueada por segurança.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('bloqueada') || err?.message?.includes('resolver')) {
      throw err;
    }
    throw new Error(`Falha ao validar domínio externo "${host}".`);
  }

  return parsed;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: 'manual',
    });
  } finally {
    clearTimeout(timer);
  }
}

// 1. Google Identity & Preferences
export function updateGoogleIdentityPrefs(
  sessionId: string,
  updates: Partial<GoogleIdentityPrefs>
): ProSessionData {
  const state = loadProState(sessionId);
  const incomingEmail = updates.email !== undefined ? updates.email : updates.savedEmail;
  state.googleIdentity = {
    email: incomingEmail !== undefined ? String(incomingEmail).trim().slice(0, 320) : state.googleIdentity.email,
    autoSignInWithGoogle:
      updates.autoSignInWithGoogle !== undefined
        ? Boolean(updates.autoSignInWithGoogle)
        : state.googleIdentity.autoSignInWithGoogle,
    confirmNewAccountSignup:
      updates.confirmNewAccountSignup !== undefined
        ? Boolean(updates.confirmNewAccountSignup)
        : state.googleIdentity.confirmNewAccountSignup,
    socialDirectSend:
      updates.socialDirectSend !== undefined
        ? Boolean(updates.socialDirectSend)
        : state.googleIdentity.socialDirectSend,
    updatedAt: Date.now(),
  };
  saveProState(state);
  return state;
}

// 2. Android Bridge (Inbound notifications + Outbound commands + Token rotation)
export function rotateBridgeToken(sessionId: string): ProSessionData {
  const state = loadProState(sessionId);
  state.bridge.secretToken = generateBridgeToken();
  saveProState(state);
  return state;
}

export async function updateBridgeOutboundWebhook(
  sessionId: string,
  outboundWebhookUrl: string
): Promise<ProSessionData> {
  const clean = String(outboundWebhookUrl || '').trim().slice(0, 2048);
  if (clean) {
    await assertSafeExternalUrl(clean);
  }
  const state = loadProState(sessionId);
  state.bridge.outboundWebhookUrl = clean;
  saveProState(state);
  return state;
}

export function ingestPhoneNotification(
  sessionId: string,
  payload: { appName?: string; title?: string; text?: string; timestamp?: number }
): { notification: PhoneNotificationRecord; state: ProSessionData } {
  const state = loadProState(sessionId);
  const notification: PhoneNotificationRecord = {
    id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    appName: String(payload.appName || 'Android').trim().slice(0, 80) || 'Android',
    title: String(payload.title || 'Notificação').trim().slice(0, 240) || 'Notificação',
    text: String(payload.text || '').trim().slice(0, 4000),
    timestamp:
      typeof payload.timestamp === 'number' && payload.timestamp > 0 ? payload.timestamp : Date.now(),
    read: false,
  };
  state.notifications.unshift(notification);
  state.notifications = state.notifications.slice(0, MAX_NOTIFICATIONS);
  state.bridge.connected = true;
  state.bridge.lastInboundAt = Date.now();
  saveProState(state);
  return { notification, state };
}

export function markPhoneNotificationRead(
  sessionId: string,
  notifId: string
): PhoneNotificationRecord | null {
  const state = loadProState(sessionId);
  if (notifId === 'all') {
    state.notifications = state.notifications.map((n) => ({ ...n, read: true }));
    saveProState(state);
    return state.notifications[0] || null;
  }
  const idx = state.notifications.findIndex((n) => n.id === notifId);
  if (idx < 0) return null;
  state.notifications[idx] = { ...state.notifications[idx], read: true };
  saveProState(state);
  return state.notifications[idx];
}

export function listPhoneNotifications(
  sessionId: string,
  options?: { appFilter?: string; unreadOnly?: boolean; limit?: number }
): PhoneNotificationRecord[] {
  const state = loadProState(sessionId);
  let list = state.notifications;
  if (options?.unreadOnly) {
    list = list.filter((n) => !n.read);
  }
  if (options?.appFilter) {
    const f = options.appFilter.toLowerCase();
    list = list.filter((n) => n.appName.toLowerCase().includes(f));
  }
  return list.slice(0, Math.max(1, Math.min(50, options?.limit || 20)));
}

export async function enqueueDeviceCommand(
  sessionId: string,
  input: { action: DeviceCommandAction; target?: string; message?: string; note?: string }
): Promise<{ command: DeviceCommandRecord; webhookDispatched: boolean; webhookError?: string }> {
  const state = loadProState(sessionId);
  const cmd: DeviceCommandRecord = {
    id: `cmd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    action: input.action,
    target: input.target ? String(input.target).trim().slice(0, 240) : undefined,
    message: input.message ? String(input.message).trim().slice(0, 2000) : undefined,
    status: 'pending',
    createdAt: Date.now(),
    note: input.note ? String(input.note).trim().slice(0, 300) : undefined,
  };

  let webhookDispatched = false;
  let webhookError: string | undefined;

  if (state.bridge.outboundWebhookUrl) {
    try {
      await assertSafeExternalUrl(state.bridge.outboundWebhookUrl);
      const res = await fetchWithTimeout(
        state.bridge.outboundWebhookUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'morph-ai-pro',
            command: cmd,
          }),
        },
        7000
      );
      if (res.ok) {
        cmd.status = 'dispatched';
        webhookDispatched = true;
      } else {
        webhookError = `Webhook Android devolveu HTTP ${res.status}`;
      }
    } catch (err: any) {
      webhookError = err?.message || 'Erro ao contactar Webhook Android';
    }
  }

  state.commands.unshift(cmd);
  state.commands = state.commands.slice(0, MAX_COMMANDS);
  saveProState(state);
  return { command: cmd, webhookDispatched, webhookError };
}

export function getPendingDeviceCommands(sessionId: string): DeviceCommandRecord[] {
  const state = loadProState(sessionId);
  return state.commands.filter((c) => c.status === 'pending' || c.status === 'dispatched');
}

export function ackDeviceCommand(
  sessionId: string,
  cmdId: string,
  status: 'acked' | 'failed' = 'acked',
  note?: string
): DeviceCommandRecord | null {
  const state = loadProState(sessionId);
  const idx = state.commands.findIndex((c) => c.id === cmdId);
  if (idx < 0) return null;
  state.commands[idx] = {
    ...state.commands[idx],
    status,
    ackedAt: Date.now(),
    ...(note ? { note: String(note).slice(0, 300) } : {}),
  };
  saveProState(state);
  return state.commands[idx];
}

// 3. Plugins (Telegram Bot, Custom Webhook, RSS Feeds)
export async function updatePluginsConfig(
  sessionId: string,
  updates: {
    telegramBotToken?: string;
    telegramDefaultChatId?: string;
    customWebhookUrl?: string;
    customWebhookLabel?: string;
    rssFeeds?: Array<{ id?: string; label?: string; url: string }>;
  }
): Promise<ProSessionData> {
  if (updates.customWebhookUrl !== undefined && updates.customWebhookUrl.trim()) {
    await assertSafeExternalUrl(updates.customWebhookUrl.trim());
  }
  const validatedFeeds: RssFeedConfig[] = [];
  if (Array.isArray(updates.rssFeeds)) {
    for (const f of updates.rssFeeds.slice(0, MAX_RSS_FEEDS)) {
      const cleanUrl = String(f.url || '').trim().slice(0, 2048);
      if (!cleanUrl) continue;
      await assertSafeExternalUrl(cleanUrl);
      validatedFeeds.push({
        id:
          typeof f.id === 'string' && f.id.trim()
            ? f.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
            : `rss_${crypto.randomBytes(4).toString('hex')}`,
        label: String(f.label || new URL(cleanUrl).hostname).trim().slice(0, 100),
        url: cleanUrl,
      });
    }
  }

  const state = loadProState(sessionId);
  if (updates.telegramBotToken !== undefined) {
    // Pass '__CLEAR__' to remove token explicitly, empty string preserves existing if unchanged
    const rawTok = String(updates.telegramBotToken).trim();
    if (rawTok === '__CLEAR__') {
      state.plugins.telegramBotToken = '';
    } else if (rawTok) {
      state.plugins.telegramBotToken = rawTok.slice(0, 256);
    }
  }
  if (updates.telegramDefaultChatId !== undefined) {
    state.plugins.telegramDefaultChatId = String(updates.telegramDefaultChatId).trim().slice(0, 128);
  }
  if (updates.customWebhookUrl !== undefined) {
    state.plugins.customWebhookUrl = String(updates.customWebhookUrl).trim().slice(0, 2048);
  }
  if (updates.customWebhookLabel !== undefined) {
    state.plugins.customWebhookLabel = String(updates.customWebhookLabel).trim().slice(0, 120);
  }
  if (updates.rssFeeds !== undefined) {
    state.plugins.rssFeeds = validatedFeeds;
  }
  saveProState(state);
  return state;
}

export function updateWorkspaceConnectors(
  sessionId: string,
  updates: Partial<WorkspaceConnectorPrefs>
): ProSessionData {
  const state = loadProState(sessionId);
  const cur = state.plugins.workspaceConnectors || {
    email: state.googleIdentity.email || '',
    drive: true,
    docs: true,
    calendar: true,
    gmail: true,
  };
  const nextEmail =
    updates.email !== undefined ? String(updates.email || '').trim().slice(0, 320) : cur.email;
  state.plugins.workspaceConnectors = {
    email: nextEmail,
    drive: updates.drive !== undefined ? Boolean(updates.drive) : cur.drive,
    docs: updates.docs !== undefined ? Boolean(updates.docs) : cur.docs,
    calendar: updates.calendar !== undefined ? Boolean(updates.calendar) : cur.calendar,
    gmail: updates.gmail !== undefined ? Boolean(updates.gmail) : cur.gmail,
    connectedAt:
      typeof updates.connectedAt === 'number'
        ? updates.connectedAt
        : nextEmail && !cur.connectedAt
        ? Date.now()
        : cur.connectedAt,
  };
  if (nextEmail && !state.googleIdentity.email) {
    state.googleIdentity.email = nextEmail;
    state.googleIdentity.updatedAt = Date.now();
  }
  saveProState(state);
  return state;
}

export async function sendTelegramMessage(
  sessionId: string,
  text: string,
  chatIdOverride?: string
): Promise<{ ok: boolean; messageId?: number; error?: string }> {
  const state = loadProState(sessionId);
  const token = state.plugins.telegramBotToken;
  const chatId = (chatIdOverride || state.plugins.telegramDefaultChatId || '').trim();
  if (!token) {
    return { ok: false, error: 'Token do Bot Telegram ainda não configurado em Plugins.' };
  }
  if (!chatId) {
    return { ok: false, error: 'Chat ID do Telegram não configurado.' };
  }
  const cleanText = String(text || '').trim().slice(0, 4000);
  if (!cleanText) {
    return { ok: false, error: 'Mensagem Telegram vazia.' };
  }
  try {
    const res = await fetchWithTimeout(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: cleanText }),
      },
      9000
    );
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.description || `Erro Telegram HTTP ${res.status}` };
    }
    return { ok: true, messageId: data?.result?.message_id };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Falha ao enviar mensagem pelo Telegram.' };
  }
}

export async function triggerCustomWebhook(
  sessionId: string,
  eventName: string,
  payload: Record<string, any> = {}
): Promise<{ ok: boolean; status?: number; responseText?: string; error?: string }> {
  const state = loadProState(sessionId);
  const url = state.plugins.customWebhookUrl;
  if (!url) {
    return { ok: false, error: 'Webhook personalizado (n8n/Make/Home Assistant) ainda não configurado.' };
  }
  try {
    await assertSafeExternalUrl(url);
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'morph-ai-pro',
          event: eventName || 'manual_trigger',
          timestamp: Date.now(),
          payload,
        }),
      },
      9000
    );
    const txt = (await res.text().catch(() => '')).slice(0, 500);
    return { ok: res.ok, status: res.status, responseText: txt };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Falha ao disparar Webhook personalizado.' };
  }
}

export async function fetchRssFeeds(
  sessionId: string,
  feedUrlOverride?: string
): Promise<{ articles: RssFeedArticle[]; errors: string[] }> {
  const state = loadProState(sessionId);
  const targets: RssFeedConfig[] = feedUrlOverride
    ? [{ id: 'ad_hoc', label: feedUrlOverride, url: feedUrlOverride }]
    : state.plugins.rssFeeds;

  const articles: RssFeedArticle[] = [];
  const errors: string[] = [];

  for (const feed of targets.slice(0, 8)) {
    try {
      await assertSafeExternalUrl(feed.url);
      const res = await fetchWithTimeout(
        feed.url,
        {
          headers: {
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
            'User-Agent': 'MorphAIPro/1.0',
          },
        },
        9000
      );
      if (!res.ok) {
        errors.push(`${feed.label}: HTTP ${res.status}`);
        continue;
      }
      const xml = (await res.text()).slice(0, 600_000);
      const $ = cheerio.load(xml, { xmlMode: true });
      const channelTitle = $('channel > title').first().text().trim() || $('feed > title').first().text().trim() || feed.label;

      $('item')
        .slice(0, 6)
        .each((_, el) => {
          const title = $(el).find('title').first().text().trim();
          const link = $(el).find('link').first().text().trim();
          const pubDate = $(el).find('pubDate').first().text().trim();
          const descRaw = $(el).find('description').first().text().trim();
          const snippet = cheerio.load(descRaw).text().replace(/\s+/g, ' ').trim().slice(0, 180);
          if (title) {
            articles.push({ title, link, pubDate, source: channelTitle, snippet });
          }
        });

      $('entry')
        .slice(0, 6)
        .each((_, el) => {
          const title = $(el).find('title').first().text().trim();
          const link = $(el).find('link').first().attr('href') || $(el).find('link').first().text().trim();
          const pubDate = $(el).find('updated').first().text().trim() || $(el).find('published').first().text().trim();
          const summaryRaw = $(el).find('summary, content').first().text().trim();
          const snippet = cheerio.load(summaryRaw).text().replace(/\s+/g, ' ').trim().slice(0, 180);
          if (title) {
            articles.push({ title, link, pubDate, source: channelTitle, snippet });
          }
        });
    } catch (err: any) {
      errors.push(`${feed.label}: ${err?.message || 'erro ao ler feed'}`);
    }
  }

  return { articles: articles.slice(0, 25), errors };
}

// 4. Zero-Auth Built-in Utilities: Document/URL Reader & QR Code SVG
function extractTextFromPdfBuffer(buf: Buffer): string {
  // Pure JS text extraction from PDF content streams without external binaries or eval
  const raw = buf.toString('latin1');
  const chunks: string[] = [];
  const parenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*T[jJ]/g;
  let match: RegExpExecArray | null;
  while ((match = parenRegex.exec(raw)) !== null && chunks.length < 4000) {
    const decoded = match[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    const clean = decoded.replace(/[^\x20-\x7E\u00C0-\u024F\n]/g, '').trim();
    if (clean.length >= 2) chunks.push(clean);
  }
  if (chunks.length >= 5) {
    return chunks.join(' ').replace(/\s+/g, ' ').trim();
  }
  // Fallback: extract printable text runs when uncompressed
  const readableRuns = buf
    .toString('utf8')
    .replace(/[^\x20-\x7E\u00C0-\u024F\n]/g, ' ')
    .split(/\s{2,}/)
    .filter((s) => s.trim().length > 4 && !/^(obj|endobj|stream|endstream|xref|trailer)$/i.test(s.trim()));
  return readableRuns.join(' ').replace(/\s+/g, ' ').trim();
}

export async function readWebOrDocumentContent(input: {
  url?: string;
  textContent?: string;
  base64Pdf?: string;
  filename?: string;
}): Promise<{
  title: string;
  sourceType: 'url' | 'pdf' | 'text';
  charCount: number;
  wordCount: number;
  headings: string[];
  excerpt: string;
  keyPoints: string[];
}> {
  let title = input.filename || 'Documento';
  let extractedText = '';
  let headings: string[] = [];
  let sourceType: 'url' | 'pdf' | 'text' = 'text';

  if (input.url && input.url.trim()) {
    sourceType = 'url';
    const parsedUrl = await assertSafeExternalUrl(input.url.trim());
    const res = await fetchWithTimeout(
      parsedUrl.href,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      },
      12000
    );
    if (!res.ok) {
      throw new Error(`O site respondeu com HTTP ${res.status}`);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 2 * 1024 * 1024) {
      throw new Error('Conteúdo excede o limite de 2 MB para análise rápida.');
    }
    if (contentType.includes('pdf')) {
      sourceType = 'pdf';
      title = parsedUrl.hostname;
      extractedText = extractTextFromPdfBuffer(buf);
    } else if (contentType.includes('html') || contentType.includes('xml')) {
      const html = buf.toString('utf-8');
      const $ = cheerio.load(html);
      $('script, style, noscript, nav, footer, header, svg').remove();
      title = $('title').text().trim() || parsedUrl.hostname;
      headings = $('h1, h2, h3')
        .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
        .get()
        .filter(Boolean)
        .slice(0, 12);
      extractedText = $('body').text().replace(/\s+/g, ' ').trim();
    } else {
      title = parsedUrl.hostname;
      extractedText = buf.toString('utf-8').replace(/\s+/g, ' ').trim();
    }
  } else if (input.base64Pdf && input.base64Pdf.trim()) {
    sourceType = 'pdf';
    const b64 = input.base64Pdf.includes(',') ? input.base64Pdf.split(',')[1] : input.base64Pdf;
    const buf = Buffer.from(b64, 'base64');
    if (buf.length > 2 * 1024 * 1024) {
      throw new Error('O ficheiro PDF ultrapassa o limite de 2 MB.');
    }
    extractedText = extractTextFromPdfBuffer(buf);
    if (!extractedText) {
      extractedText =
        'Este PDF parece ser baseado em imagem digitalizada (sem camada de texto extraível diretamente).';
    }
  } else if (input.textContent !== undefined) {
    sourceType = 'text';
    if (Buffer.byteLength(input.textContent, 'utf-8') > 2 * 1024 * 1024) {
      throw new Error('O texto ultrapassa o limite de 2 MB.');
    }
    const rawLines = input.textContent.split(/\r?\n/);
    headings = rawLines
      .filter((l) => /^#{1,3}\s+/.test(l.trim()))
      .map((l) => l.replace(/^#{1,3}\s+/, '').trim())
      .slice(0, 12);
    extractedText = input.textContent.replace(/\s+/g, ' ').trim();
  } else {
    throw new Error('Fornece um URL, texto ou ficheiro (.txt/.md/.csv/.pdf) para leitura.');
  }

  const cleanText = extractedText.slice(0, 40000);
  const words = cleanText ? cleanText.split(/\s+/).filter(Boolean) : [];
  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24 && s.length <= 240);

  return {
    title,
    sourceType,
    charCount: cleanText.length,
    wordCount: words.length,
    headings,
    excerpt: cleanText.slice(0, 2800),
    keyPoints: sentences.slice(0, 6),
  };
}

export async function generateQrCodeSvg(content: string): Promise<string> {
  const clean = String(content || '').trim();
  if (!clean) {
    throw new Error('Texto ou URL para o código QR está vazio.');
  }
  if (clean.length > 2000) {
    throw new Error('Conteúdo demasiado longo para código QR (máximo 2000 caracteres).');
  }
  return QRCode.toString(clean, {
    type: 'svg',
    width: 240,
    margin: 2,
    color: {
      dark: '#09090b',
      light: '#ffffff',
    },
  });
}

// 5. Personal Memory Vault
export function addMemoryNote(
  sessionId: string,
  input: { title: string; content: string; category?: MemoryNoteRecord['category'] }
): MemoryNoteRecord {
  const state = loadProState(sessionId);
  const now = Date.now();
  const cat =
    input.category === 'preferencia' ||
    input.category === 'contacto' ||
    input.category === 'credencial_ref' ||
    input.category === 'nota'
      ? input.category
      : 'nota';
  const note: MemoryNoteRecord = {
    id: `note_${now}_${crypto.randomBytes(3).toString('hex')}`,
    title: String(input.title || 'Nota').trim().slice(0, 160) || 'Nota',
    content: String(input.content || '').trim().slice(0, 8000),
    category: cat,
    createdAt: now,
    updatedAt: now,
  };
  state.memoryNotes.unshift(note);
  state.memoryNotes = state.memoryNotes.slice(0, MAX_NOTES);
  saveProState(state);
  return note;
}

export function deleteMemoryNote(sessionId: string, noteId: string): boolean {
  const state = loadProState(sessionId);
  const before = state.memoryNotes.length;
  state.memoryNotes = state.memoryNotes.filter((n) => n.id !== noteId);
  if (state.memoryNotes.length === before) return false;
  saveProState(state);
  return true;
}

export function formatMemoryAndNotificationsForPrompt(sessionId: string): string {
  const state = loadProState(sessionId);
  const parts: string[] = [];

  if (state.googleIdentity.email) {
    parts.push(
      `CONTA GOOGLE GUARDADA DO UTILIZADOR: ${state.googleIdentity.email} | Login automático SSO=${state.googleIdentity.autoSignInWithGoogle ? 'ATIVO' : 'INATIVO'} | Confirmar antes de criar nova conta=${state.googleIdentity.confirmNewAccountSignup ? 'SIM' : 'NÃO'} | Envio direto social sob comando direto=${state.googleIdentity.socialDirectSend ? 'SIM' : 'NÃO'}.`
    );
  }

  const activeExts = (state.extensions || []).filter((e) => e.installed && e.enabled);
  if (activeExts.length > 0) {
    parts.push(
      `EXTENSÕES ATIVAS: ${activeExts
        .map((e) => `${e.name}${e.permissions.length > 0 ? ` [${e.permissions.join(', ')}]` : ''}`)
        .join('; ')} | Motor de pesquisa preferido: ${state.browserPrefs.searchEngine}.`
    );
  }

  if (state.siteRules.length > 0) {
    const ruleSummary = state.siteRules
      .slice(0, 12)
      .map((r) => `${r.hostPattern} => ${r.policy.toUpperCase()}`)
      .join('; ');
    parts.push(`REGRAS DE PERMISSÃO POR SITE: ${ruleSummary}`);
  }

  if (state.desktopTabs.length > 0) {
    const dTabs = state.desktopTabs
      .slice(0, 6)
      .map((t) => `- [PC Chrome] ${t.title} (${t.url})`)
      .join('\n');
    parts.push(`ABAS SINCRONIZADAS NO CHROME DO COMPUTADOR:\n${dTabs}`);
  }

  if (state.memoryNotes.length > 0) {
    const notesStr = state.memoryNotes
      .slice(0, 10)
      .map((n) => `- [${n.category}] ${n.title}: ${n.content.slice(0, 220)}`)
      .join('\n');
    parts.push(`COFRE DE MEMÓRIA PESSOAL DO UTILIZADOR:\n${notesStr}`);
  }

  const recentNotifs = state.notifications.slice(0, 5);
  if (recentNotifs.length > 0) {
    const notifStr = recentNotifs
      .map((n) => `- [${n.appName}] ${n.title}: ${n.text.slice(0, 160)}${n.read ? '' : ' (não lida)'}`)
      .join('\n');
    parts.push(`NOTIFICAÇÕES RECENTES DO TELEMÓVEL (Ponte Android):\n${notifStr}`);
  }

  return parts.join('\n\n');
}

// 6. Recurring Automated Routines & Scheduler
export function upsertRoutine(
  sessionId: string,
  input: {
    id?: string;
    title: string;
    objective: string;
    intervalMinutes: number;
    enabled?: boolean;
  }
): RoutineRecord {
  const state = loadProState(sessionId);
  const now = Date.now();
  const intervalMinutes = Math.max(5, Math.min(10080, Math.round(Number(input.intervalMinutes) || 60)));

  if (input.id) {
    const idx = state.routines.findIndex((r) => r.id === input.id);
    if (idx >= 0) {
      state.routines[idx] = {
        ...state.routines[idx],
        title: String(input.title || state.routines[idx].title).trim().slice(0, 160),
        objective: String(input.objective || state.routines[idx].objective).trim().slice(0, 500),
        intervalMinutes,
        enabled: input.enabled !== undefined ? Boolean(input.enabled) : state.routines[idx].enabled,
        updatedAt: now,
      };
      saveProState(state);
      return state.routines[idx];
    }
  }

  const created: RoutineRecord = {
    id: `rtn_${now}_${crypto.randomBytes(3).toString('hex')}`,
    title: String(input.title || 'Rotina Automática').trim().slice(0, 160) || 'Rotina Automática',
    objective: String(input.objective || '').trim().slice(0, 500),
    intervalMinutes,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : true,
    createdAt: now,
    updatedAt: now,
  };
  state.routines.unshift(created);
  state.routines = state.routines.slice(0, MAX_ROUTINES);
  saveProState(state);
  return created;
}

export function toggleRoutine(sessionId: string, routineId: string, enabled: boolean): RoutineRecord | null {
  const state = loadProState(sessionId);
  const idx = state.routines.findIndex((r) => r.id === routineId);
  if (idx < 0) return null;
  state.routines[idx] = {
    ...state.routines[idx],
    enabled: Boolean(enabled),
    updatedAt: Date.now(),
  };
  saveProState(state);
  return state.routines[idx];
}

export function deleteRoutine(sessionId: string, routineId: string): boolean {
  const state = loadProState(sessionId);
  const before = state.routines.length;
  state.routines = state.routines.filter((r) => r.id !== routineId);
  if (state.routines.length === before) return false;
  saveProState(state);
  return true;
}

export type RoutineExecutor = (sessionId: string, routine: RoutineRecord) => Promise<string>;

export async function runRoutineNow(
  sessionId: string,
  routineId: string,
  executor?: RoutineExecutor
): Promise<{ ok: boolean; routine?: RoutineRecord; summary?: string; error?: string }> {
  const state = loadProState(sessionId);
  const idx = state.routines.findIndex((r) => r.id === routineId);
  if (idx < 0) {
    return { ok: false, error: 'Rotina não encontrada.' };
  }
  const routine = state.routines[idx];
  const now = Date.now();
  let summary = '';

  try {
    if (executor) {
      summary = await executor(sessionId, routine);
    } else {
      const unread = state.notifications.filter((n) => !n.read).length;
      const rss = state.plugins.rssFeeds.length > 0 ? await fetchRssFeeds(sessionId).catch(() => null) : null;
      summary = `Rotina "${routine.title}" executada às ${new Date(now).toLocaleTimeString('pt-PT')}. Notificações por ler: ${unread}.${
        rss && rss.articles.length > 0 ? ` Última notícia RSS: ${rss.articles[0].title}` : ''
      }`;
    }
    const latestState = loadProState(sessionId);
    const rIdx = latestState.routines.findIndex((r) => r.id === routineId);
    if (rIdx >= 0) {
      latestState.routines[rIdx] = {
        ...latestState.routines[rIdx],
        lastRunAt: now,
        lastSummary: summary.slice(0, 4000),
        updatedAt: now,
      };
      saveProState(latestState);
    }
    upsertServerJob(sessionId, {
      id: `routine_${routine.id}_${now}`,
      objective: `[Rotina] ${routine.title}: ${routine.objective}`,
      status: 'completed',
      summary: summary.slice(0, 320),
      alertRead: false,
      startedAt: now - 500,
      finishedAt: now,
    });
    return { ok: true, routine: latestState.routines[rIdx] || routine, summary };
  } catch (err: any) {
    const errMsg = err?.message || 'Erro ao executar rotina agendada.';
    upsertServerJob(sessionId, {
      id: `routine_${routine.id}_${now}`,
      objective: `[Rotina] ${routine.title}`,
      status: 'failed',
      summary: errMsg.slice(0, 320),
      alertRead: false,
      startedAt: now - 500,
      finishedAt: now,
    });
    return { ok: false, error: errMsg };
  }
}

let routineSchedulerTimer: ReturnType<typeof setInterval> | null = null;
const activeRoutineRuns = new Set<string>();

export function startRoutineScheduler(executor?: RoutineExecutor): () => void {
  if (routineSchedulerTimer) {
    clearInterval(routineSchedulerTimer);
  }
  const tick = async () => {
    const now = Date.now();
    const sessions = listAllProSessions();
    for (const s of sessions) {
      for (const r of s.routines) {
        if (!r.enabled) continue;
        const intervalMs = Math.max(5, r.intervalMinutes) * 60_000;
        const lastRun = r.lastRunAt || 0;
        if (lastRun === 0) {
          // Initialize lastRunAt on first scheduler pass or if overdue since creation by interval
          if (now - r.createdAt < intervalMs) continue;
        } else if (now - lastRun < intervalMs) {
          continue;
        }
        const runKey = `${s.sessionId}:${r.id}`;
        if (activeRoutineRuns.has(runKey)) continue;
        activeRoutineRuns.add(runKey);
        runRoutineNow(s.sessionId, r.id, executor)
          .catch((err) => console.warn('[pro-hub] Scheduled routine error:', err))
          .finally(() => activeRoutineRuns.delete(runKey));
      }
    }
  };

  routineSchedulerTimer = setInterval(() => {
    void tick();
  }, 60_000);
  routineSchedulerTimer.unref?.();

  return () => {
    if (routineSchedulerTimer) {
      clearInterval(routineSchedulerTimer);
      routineSchedulerTimer = null;
    }
  };
}

// 7. Browser Customization, Extensions, Slash Playbooks, Per-Site Rules, Bookmarks & Incognito-Aware History
export function updateBrowserPrefs(
  sessionId: string,
  updates: Partial<BrowserPrefsConfig>
): ProSessionData {
  const state = loadProState(sessionId);
  const prev = state.browserPrefs;
  const cleanWallpaper =
    updates.wallpaper !== undefined
      ? String(updates.wallpaper || 'graphite-minimal').slice(0, 150000)
      : prev.wallpaper;
  const cleanShortcuts = Array.isArray(updates.homeShortcuts)
    ? updates.homeShortcuts
        .filter((s: any) => s && (s.label || s.title) && s.url)
        .slice(0, 20)
        .map((s: any) => ({
          id: String(s.id || `hs_${crypto.randomBytes(3).toString('hex')}`).slice(0, 64),
          label: String(s.label || s.title).trim().slice(0, 80),
          url: String(s.url).trim().slice(0, 2048),
        }))
    : prev.homeShortcuts;

  const mergedSitePermissions: Record<string, SitePermissionSetting> = {
    ...prev.sitePermissions,
  };
  if (updates.sitePermissions && typeof updates.sitePermissions === 'object') {
    for (const [k, v] of Object.entries(updates.sitePermissions)) {
      if (v === 'allow' || v === 'ask' || v === 'block') {
        mergedSitePermissions[k.slice(0, 40)] = v;
      }
    }
  }

  state.browserPrefs = {
    theme: updates.theme === 'light' ? 'light' : updates.theme === 'dark' ? 'dark' : prev.theme,
    wallpaper: cleanWallpaper,
    tabLayout: updates.tabLayout === 'grid' ? 'grid' : updates.tabLayout === 'list' ? 'list' : prev.tabLayout,
    searchEngine:
      updates.searchEngine === 'duckduckgo' ||
      updates.searchEngine === 'bing' ||
      updates.searchEngine === 'brave' ||
      updates.searchEngine === 'google'
        ? updates.searchEngine
        : prev.searchEngine,
    adBlockEnabled: updates.adBlockEnabled !== undefined ? Boolean(updates.adBlockEnabled) : prev.adBlockEnabled,
    trackerBlockEnabled:
      updates.trackerBlockEnabled !== undefined ? Boolean(updates.trackerBlockEnabled) : prev.trackerBlockEnabled,
    antiFingerprintEnabled:
      updates.antiFingerprintEnabled !== undefined ? Boolean(updates.antiFingerprintEnabled) : prev.antiFingerprintEnabled,
    lowMemoryMode: updates.lowMemoryMode !== undefined ? Boolean(updates.lowMemoryMode) : prev.lowMemoryMode,
    lightweightSpeedMode:
      updates.lightweightSpeedMode !== undefined ? Boolean(updates.lightweightSpeedMode) : prev.lightweightSpeedMode,
    httpsFirst: updates.httpsFirst !== undefined ? Boolean(updates.httpsFirst) : prev.httpsFirst,
    safeBrowsingLevel:
      updates.safeBrowsingLevel === 'enhanced' ||
      updates.safeBrowsingLevel === 'standard' ||
      updates.safeBrowsingLevel === 'off'
        ? updates.safeBrowsingLevel
        : prev.safeBrowsingLevel,
    doNotTrack: updates.doNotTrack !== undefined ? Boolean(updates.doNotTrack) : prev.doNotTrack,
    thirdPartyCookies:
      updates.thirdPartyCookies === 'block' ||
      updates.thirdPartyCookies === 'block_incognito' ||
      updates.thirdPartyCookies === 'allow'
        ? updates.thirdPartyCookies
        : prev.thirdPartyCookies,
    preloadPages:
      updates.preloadPages === 'none' ||
      updates.preloadPages === 'standard' ||
      updates.preloadPages === 'extended'
        ? updates.preloadPages
        : prev.preloadPages,
    secureDnsMode:
      updates.secureDnsMode === 'auto' ||
      updates.secureDnsMode === 'cloudflare' ||
      updates.secureDnsMode === 'quad9' ||
      updates.secureDnsMode === 'off'
        ? updates.secureDnsMode
        : prev.secureDnsMode,
    jsSecurityMode: updates.jsSecurityMode !== undefined ? Boolean(updates.jsSecurityMode) : prev.jsSecurityMode,
    breachAlerts: updates.breachAlerts !== undefined ? Boolean(updates.breachAlerts) : prev.breachAlerts,
    lockIncognitoOnExit:
      updates.lockIncognitoOnExit !== undefined ? Boolean(updates.lockIncognitoOnExit) : prev.lockIncognitoOnExit,
    siteIsolationEnabled:
      updates.siteIsolationEnabled !== undefined ? Boolean(updates.siteIsolationEnabled) : prev.siteIsolationEnabled,
    allowPaymentMethodsCheck:
      updates.allowPaymentMethodsCheck !== undefined
        ? Boolean(updates.allowPaymentMethodsCheck)
        : prev.allowPaymentMethodsCheck,
    homePageEnabled: updates.homePageEnabled !== undefined ? Boolean(updates.homePageEnabled) : prev.homePageEnabled,
    notificationsEnabled:
      updates.notificationsEnabled !== undefined ? Boolean(updates.notificationsEnabled) : prev.notificationsEnabled,
    tabGroupMode: updates.tabGroupMode !== undefined ? Boolean(updates.tabGroupMode) : prev.tabGroupMode,
    javascriptEnabled:
      updates.javascriptEnabled !== undefined ? Boolean(updates.javascriptEnabled) : prev.javascriptEnabled,
    blockPopupsAndRedirects:
      updates.blockPopupsAndRedirects !== undefined
        ? Boolean(updates.blockPopupsAndRedirects)
        : prev.blockPopupsAndRedirects,
    soundEnabled: updates.soundEnabled !== undefined ? Boolean(updates.soundEnabled) : prev.soundEnabled,
    desktopSiteMode: updates.desktopSiteMode !== undefined ? Boolean(updates.desktopSiteMode) : prev.desktopSiteMode,
    autoRevokePermissions:
      updates.autoRevokePermissions !== undefined ? Boolean(updates.autoRevokePermissions) : prev.autoRevokePermissions,
    sitePermissions: mergedSitePermissions,
    defaultZoomPercent:
      updates.defaultZoomPercent !== undefined
        ? Math.max(75, Math.min(175, Math.round(Number(updates.defaultZoomPercent) || 100)))
        : prev.defaultZoomPercent,
    showZoomInMenu: updates.showZoomInMenu !== undefined ? Boolean(updates.showZoomInMenu) : prev.showZoomInMenu,
    forceEnableZoom:
      updates.forceEnableZoom !== undefined ? Boolean(updates.forceEnableZoom) : prev.forceEnableZoom,
    simplifiedPageView:
      updates.simplifiedPageView !== undefined ? Boolean(updates.simplifiedPageView) : prev.simplifiedPageView,
    showHyperlinksInReader:
      updates.showHyperlinksInReader !== undefined
        ? Boolean(updates.showHyperlinksInReader)
        : prev.showHyperlinksInReader,
    caretBrowsing: updates.caretBrowsing !== undefined ? Boolean(updates.caretBrowsing) : prev.caretBrowsing,
    swipeNavigation:
      updates.swipeNavigation !== undefined ? Boolean(updates.swipeNavigation) : prev.swipeNavigation,
    preferredLanguages: Array.isArray(updates.preferredLanguages) && updates.preferredLanguages.length > 0
      ? updates.preferredLanguages.map((l) => String(l).trim().slice(0, 16)).filter(Boolean).slice(0, 12)
      : prev.preferredLanguages,
    translateOfferEnabled:
      updates.translateOfferEnabled !== undefined ? Boolean(updates.translateOfferEnabled) : prev.translateOfferEnabled,
    translateTargetLang:
      updates.translateTargetLang !== undefined
        ? String(updates.translateTargetLang || 'pt').slice(0, 12)
        : prev.translateTargetLang,
    enabledExtensions: Array.isArray(updates.enabledExtensions)
      ? updates.enabledExtensions.map((x) => String(x)).slice(0, MAX_EXTENSIONS)
      : prev.enabledExtensions,
    homeShortcuts: cleanShortcuts,
    voiceProfile:
      updates.voiceProfile === 'Aoede' ||
      updates.voiceProfile === 'Puck' ||
      updates.voiceProfile === 'Kore' ||
      updates.voiceProfile === 'Zephyr' ||
      updates.voiceProfile === 'Fenrir'
        ? updates.voiceProfile
        : prev.voiceProfile,
    autoSaveCredentials:
      updates.autoSaveCredentials !== undefined
        ? Boolean(updates.autoSaveCredentials)
        : prev.autoSaveCredentials,
    updatedAt: Date.now(),
  };

  if (updates.adBlockEnabled !== undefined || updates.trackerBlockEnabled !== undefined) {
    const shieldActive = state.browserPrefs.adBlockEnabled || state.browserPrefs.trackerBlockEnabled;
    state.extensions = state.extensions.map((ext) =>
      ext.id === 'ext_shield_plus'
        ? { ...ext, installed: shieldActive ? true : ext.installed, enabled: shieldActive }
        : ext
    );
    state.browserPrefs.enabledExtensions = state.extensions
      .filter((e) => e.installed && e.enabled)
      .map((e) => e.id);
  }

  saveProState(state);
  return state;
}

export interface SecurityCheckItem {
  id: string;
  title: string;
  subtitle: string;
  status: 'ok' | 'warning' | 'info';
  targetSection?: string;
}

export interface SecurityCheckReport {
  timestamp: number;
  overallStatus: 'maximum' | 'protected' | 'attention';
  headline: string;
  subline: string;
  scorePercent: number;
  items: SecurityCheckItem[];
}

export function runSecurityAudit(
  sessionId: string,
  shieldStats?: {
    blockedAdsCount: number;
    blockedTrackersCount: number;
    blockedThreatsCount?: number;
    httpsUpgradesCount?: number;
  }
): SecurityCheckReport {
  const state = loadProState(sessionId);
  const prefs = state.browserPrefs;

  let passed = 0;
  const total = 8;
  const items: SecurityCheckItem[] = [];

  const isMaxSafe = prefs.safeBrowsingLevel === 'enhanced';
  if (isMaxSafe) passed++;
  items.push({
    id: 'safe_browsing',
    title: isMaxSafe
      ? 'A Navegação segura melhorada está ativada'
      : prefs.safeBrowsingLevel === 'standard'
      ? 'Proteção padrão ativa (recomendado reforçar)'
      : 'Navegação segura desativada',
    subtitle: isMaxSafe
      ? `Proteção em tempo real contra phishing, downloads perigosos e sites maliciosos.${
          shieldStats?.blockedThreatsCount ? ` (${shieldStats.blockedThreatsCount} ameaças bloqueadas)` : ''
        }`
      : 'Ativa a Proteção melhorada para bloquear phishing e scripts maliciosos em tempo real.',
    status: isMaxSafe ? 'ok' : 'warning',
    targetSection: 'privacy',
  });

  const httpsAndPrivacyOk =
    prefs.httpsFirst &&
    prefs.antiFingerprintEnabled &&
    prefs.thirdPartyCookies !== 'allow' &&
    prefs.secureDnsMode !== 'off';
  if (httpsAndPrivacyOk) passed++;
  items.push({
    id: 'https_privacy',
    title: httpsAndPrivacyOk
      ? 'Ligações HTTPS, DNS seguro e anti-impressão digital ativos'
      : 'Algumas proteções de rede ou cookies estão relaxadas',
    subtitle: httpsAndPrivacyOk
      ? `Ligações cifradas automaticamente, ${
          shieldStats?.httpsUpgradesCount || 0
        } melhorias HTTPS e proteção contra rastreio de dispositivo.`
      : 'Ativa "Usar sempre ligações seguras", DNS seguro e bloqueio de cookies de terceiros.',
    status: httpsAndPrivacyOk ? 'ok' : 'warning',
    targetSection: 'privacy',
  });

  const blockAdsTrackers = prefs.adBlockEnabled && prefs.trackerBlockEnabled;
  if (blockAdsTrackers) passed++;
  items.push({
    id: 'ads_trackers',
    title: blockAdsTrackers
      ? 'Bloqueador de anúncios e rastreadores ativo'
      : 'Bloqueio de rastreadores parcialmente desativado',
    subtitle: `${shieldStats?.blockedAdsCount || 0} anúncios e ${
      shieldStats?.blockedTrackersCount || 0
    } rastreadores bloqueados nesta sessão.`,
    status: blockAdsTrackers ? 'ok' : 'warning',
    targetSection: 'privacy',
  });

  const isolationOk = prefs.siteIsolationEnabled && prefs.blockPopupsAndRedirects && prefs.jsSecurityMode;
  if (isolationOk) passed++;
  items.push({
    id: 'isolation_popups',
    title: isolationOk
      ? 'Isolamento de sites e proteção contra pop-ups ativos'
      : 'Recomenda-se ativar o isolamento de sites e proteção JS',
    subtitle: isolationOk
      ? 'Pop-ups, redirecionamentos forçados e vetores avançados de JavaScript estão restringidos.'
      : 'Ativa a otimização segura de JavaScript e bloqueio de pop-ups.',
    status: isolationOk ? 'ok' : 'warning',
    targetSection: 'site_settings',
  });

  if (prefs.autoRevokePermissions) passed++;
  const blockedSitesCount = state.siteRules.filter((r) => r.policy === 'block').length;
  items.push({
    id: 'permissions_cleanup',
    title:
      blockedSitesCount > 0
        ? `Autorizações protegidas (${blockedSitesCount} ${blockedSitesCount === 1 ? 'site bloqueado' : 'sites bloqueados'})`
        : prefs.autoRevokePermissions
        ? 'Remoção automática de autorizações inativas ativa'
        : 'Remoção automática de autorizações desativada',
    subtitle: prefs.autoRevokePermissions
      ? 'Câmara, microfone e localização nunca são concedidos automaticamente sem o teu pedido.'
      : 'Ativa a limpeza automática de permissões para sites que não visitas recentemente.',
    status: prefs.autoRevokePermissions ? 'info' : 'warning',
    targetSection: 'site_settings',
  });

  if (prefs.breachAlerts) passed++;
  items.push({
    id: 'passwords_vault',
    title: prefs.breachAlerts
      ? 'Alertas de violação de palavras-passe ativos'
      : 'Verificação automática de credenciais desativada',
    subtitle: `${state.memoryNotes.length} notas/referências guardadas localmente com isolamento por sessão.`,
    status: prefs.breachAlerts ? 'ok' : 'warning',
    targetSection: 'privacy',
  });

  const pinStatus = getVaultPinStatus(sessionId);
  if (pinStatus.hasPin) passed++;
  items.push({
    id: 'vault_pin_lock',
    title: pinStatus.hasPin
      ? 'Cofre Pessoal protegido com PIN encriptado (scrypt + AES-256-GCM)'
      : 'PIN do Cofre Pessoal ainda não configurado',
    subtitle: pinStatus.hasPin
      ? 'Contas, palavras-passe e dados bancários exigem PIN e aprovação direta no ecrã antes de cada utilização.'
      : 'Define um PIN em Definições → Preenchimento e Cofre Pessoal para bloquear acessos não autorizados.',
    status: pinStatus.hasPin ? 'ok' : 'warning',
    targetSection: 'autofill',
  });

  passed++;
  items.push({
    id: 'ai_injection_ssrf_guard',
    title: 'Blindagem Anti-Injeção de Prompts, Anti-SSRF e Bloqueio de Voz Sensível ativa',
    subtitle:
      'Páginas externas são limpas contra comandos ocultos, redes internas são bloqueadas e contas/pagamentos nunca podem ser aprovados apenas por voz exterior.',
    status: 'ok',
    targetSection: 'privacy',
  });

  const scorePercent = Math.round((passed / total) * 100);
  const overallStatus: SecurityCheckReport['overallStatus'] =
    scorePercent >= 95 ? 'maximum' : scorePercent >= 70 ? 'protected' : 'attention';

  return {
    timestamp: Date.now(),
    overallStatus,
    headline:
      overallStatus === 'maximum'
        ? 'O Morph Browser está com proteção máxima'
        : overallStatus === 'protected'
        ? 'Proteção ativa com melhorias recomendadas'
        : 'A sua privacidade precisa de reforço',
    subline:
      overallStatus === 'maximum'
        ? 'Todas as camadas de isolamento, encriptação HTTPS, DNS seguro e anti-rastreio estão ativas.'
        : 'Podes ativar todas as proteções recomendadas com um toque abaixo.',
    scorePercent,
    items,
  };
}

export function listExtensions(sessionId: string): BrowserExtensionItem[] {
  return loadProState(sessionId).extensions;
}

export function installCustomExtension(
  sessionId: string,
  input: { name: string; description?: string; category?: BrowserExtensionItem['category']; permissions?: string[] }
): BrowserExtensionItem {
  const state = loadProState(sessionId);
  const ext: BrowserExtensionItem = {
    id: `ext_custom_${crypto.randomBytes(4).toString('hex')}`,
    name: String(input.name || 'Extensão Personalizada').trim().slice(0, 80),
    description: String(input.description || 'Extensão adicionada pelo utilizador no Morph Browser AI.').trim().slice(0, 280),
    category:
      input.category === 'ai' || input.category === 'privacy' || input.category === 'integration'
        ? input.category
        : 'productivity',
    installed: true,
    enabled: true,
    permissions: Array.isArray(input.permissions)
      ? input.permissions.map((p) => String(p).slice(0, 48)).slice(0, 8)
      : ['activeTab'],
    version: '1.0.0',
  };
  state.extensions = [ext, ...state.extensions].slice(0, MAX_EXTENSIONS);
  state.browserPrefs.enabledExtensions = state.extensions
    .filter((e) => e.installed && e.enabled)
    .map((e) => e.id);
  saveProState(state);
  return ext;
}

export function toggleInstallExtension(
  sessionId: string,
  extId: string,
  installed?: boolean
): BrowserExtensionItem | null {
  const state = loadProState(sessionId);
  const idx = state.extensions.findIndex((e) => e.id === extId);
  if (idx < 0) return null;
  const nextInstalled = installed !== undefined ? Boolean(installed) : !state.extensions[idx].installed;
  const nextEnabled = nextInstalled ? true : false;
  state.extensions[idx] = {
    ...state.extensions[idx],
    installed: nextInstalled,
    enabled: nextEnabled,
  };
  if (extId === 'ext_shield_plus') {
    state.browserPrefs.adBlockEnabled = nextEnabled;
    state.browserPrefs.trackerBlockEnabled = nextEnabled;
    state.browserPrefs.updatedAt = Date.now();
  }
  state.browserPrefs.enabledExtensions = state.extensions
    .filter((e) => e.installed && e.enabled)
    .map((e) => e.id);
  saveProState(state);
  return state.extensions[idx];
}

export function toggleExtensionEnabled(
  sessionId: string,
  extId: string,
  enabled?: boolean
): BrowserExtensionItem | null {
  const state = loadProState(sessionId);
  const idx = state.extensions.findIndex((e) => e.id === extId);
  if (idx < 0) return null;
  const nextEnabled = enabled !== undefined ? Boolean(enabled) : !state.extensions[idx].enabled;
  state.extensions[idx] = {
    ...state.extensions[idx],
    installed: nextEnabled ? true : state.extensions[idx].installed,
    enabled: nextEnabled,
  };
  if (extId === 'ext_shield_plus') {
    state.browserPrefs.adBlockEnabled = nextEnabled;
    state.browserPrefs.trackerBlockEnabled = nextEnabled;
    state.browserPrefs.updatedAt = Date.now();
  }
  state.browserPrefs.enabledExtensions = state.extensions
    .filter((e) => e.installed && e.enabled)
    .map((e) => e.id);
  saveProState(state);
  return state.extensions[idx];
}

export function updateExtensionPermissions(
  sessionId: string,
  extId: string,
  permissions: string[]
): BrowserExtensionItem | null {
  const state = loadProState(sessionId);
  const idx = state.extensions.findIndex((e) => e.id === extId);
  if (idx < 0) return null;
  state.extensions[idx] = {
    ...state.extensions[idx],
    permissions: Array.isArray(permissions)
      ? permissions.map((p) => String(p).trim().slice(0, 48)).filter(Boolean).slice(0, 10)
      : state.extensions[idx].permissions,
  };
  saveProState(state);
  return state.extensions[idx];
}

export function upsertShortcut(
  sessionId: string,
  input: { id?: string; slash: string; title: string; promptTemplate: string; description?: string }
): ShortcutPlaybook {
  const state = loadProState(sessionId);
  const now = Date.now();
  let cleanSlash = String(input.slash || '').trim().toLowerCase().replace(/\s+/g, '-');
  if (!cleanSlash.startsWith('/')) cleanSlash = `/${cleanSlash}`;
  cleanSlash = cleanSlash.slice(0, 48);

  if (input.id) {
    const idx = state.shortcuts.findIndex((s) => s.id === input.id);
    if (idx >= 0) {
      state.shortcuts[idx] = {
        ...state.shortcuts[idx],
        slash: cleanSlash,
        title: String(input.title || cleanSlash).trim().slice(0, 100),
        promptTemplate: String(input.promptTemplate || '').trim().slice(0, 3000),
        description: input.description ? String(input.description).trim().slice(0, 240) : state.shortcuts[idx].description,
        updatedAt: now,
      };
      saveProState(state);
      return state.shortcuts[idx];
    }
  }

  const existingBySlash = state.shortcuts.findIndex((s) => s.slash === cleanSlash);
  if (existingBySlash >= 0) {
    state.shortcuts[existingBySlash] = {
      ...state.shortcuts[existingBySlash],
      title: String(input.title || cleanSlash).trim().slice(0, 100),
      promptTemplate: String(input.promptTemplate || '').trim().slice(0, 3000),
      description: input.description ? String(input.description).trim().slice(0, 240) : state.shortcuts[existingBySlash].description,
      updatedAt: now,
    };
    saveProState(state);
    return state.shortcuts[existingBySlash];
  }

  const created: ShortcutPlaybook = {
    id: `sc_${now}_${crypto.randomBytes(3).toString('hex')}`,
    slash: cleanSlash,
    title: String(input.title || cleanSlash).trim().slice(0, 100),
    promptTemplate: String(input.promptTemplate || '').trim().slice(0, 3000),
    description: input.description ? String(input.description).trim().slice(0, 240) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  state.shortcuts.unshift(created);
  state.shortcuts = state.shortcuts.slice(0, MAX_SHORTCUTS);
  saveProState(state);
  return created;
}

export function deleteShortcut(sessionId: string, shortcutId: string): boolean {
  const state = loadProState(sessionId);
  const before = state.shortcuts.length;
  state.shortcuts = state.shortcuts.filter((s) => s.id !== shortcutId);
  if (state.shortcuts.length === before) return false;
  saveProState(state);
  return true;
}

export function resolveShortcutPrompt(
  sessionId: string,
  rawPrompt: string
): { resolvedPrompt: string; matchedShortcut?: ShortcutPlaybook } {
  const clean = String(rawPrompt || '').trim();
  if (!clean.startsWith('/')) {
    return { resolvedPrompt: clean };
  }
  const spaceIdx = clean.indexOf(' ');
  const cmdToken = (spaceIdx === -1 ? clean : clean.slice(0, spaceIdx)).toLowerCase();
  const extraContext = spaceIdx === -1 ? '' : clean.slice(spaceIdx + 1).trim();

  const state = loadProState(sessionId);
  const matched = state.shortcuts.find((s) => s.slash.toLowerCase() === cmdToken);
  if (!matched) {
    return { resolvedPrompt: clean };
  }
  const expanded = extraContext
    ? `${matched.promptTemplate}\n\nContexto adicional do utilizador: ${extraContext}`
    : matched.promptTemplate;
  return { resolvedPrompt: expanded, matchedShortcut: matched };
}

export function upsertSiteRule(
  sessionId: string,
  input: { id?: string; hostPattern: string; policy: SitePolicyVerdict; reason?: string }
): SiteRule {
  const state = loadProState(sessionId);
  const now = Date.now();
  let cleanHost = String(input.hostPattern || '').trim().toLowerCase();
  cleanHost = cleanHost.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '').slice(0, 180);

  const policy: SitePolicyVerdict =
    input.policy === 'block' || input.policy === 'ask' ? input.policy : 'allow';

  const existingIdx = state.siteRules.findIndex(
    (r) => (input.id && r.id === input.id) || r.hostPattern.toLowerCase() === cleanHost
  );
  if (existingIdx >= 0) {
    state.siteRules[existingIdx] = {
      ...state.siteRules[existingIdx],
      hostPattern: cleanHost,
      policy,
      reason: input.reason ? String(input.reason).trim().slice(0, 240) : state.siteRules[existingIdx].reason,
      updatedAt: now,
    };
    saveProState(state);
    return state.siteRules[existingIdx];
  }

  const rule: SiteRule = {
    id: `sr_${now}_${crypto.randomBytes(3).toString('hex')}`,
    hostPattern: cleanHost,
    policy,
    reason: input.reason ? String(input.reason).trim().slice(0, 240) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  state.siteRules.unshift(rule);
  state.siteRules = state.siteRules.slice(0, MAX_SITE_RULES);
  saveProState(state);
  return rule;
}

export function deleteSiteRule(sessionId: string, ruleId: string): boolean {
  const state = loadProState(sessionId);
  const before = state.siteRules.length;
  state.siteRules = state.siteRules.filter((r) => r.id !== ruleId);
  if (state.siteRules.length === before) return false;
  saveProState(state);
  return true;
}

const KNOWN_DANGEROUS_HOST_RE = /\b(phish|malware|ransomware|scam-login|verify-wallet-seed|paypal-security-update|appleid-unlock|coinhive|cryptoloot|keylogger|trojan|stealer|evil-tracker)\b/i;
const SENSITIVE_FINANCIAL_HOST_RE = /\b(bank|banco|mbway|paypal|stripe|checkout|billing|binance|coinbase|kraken|metamask|revolut|wise)\b/i;

export function evaluateSitePolicy(
  sessionId: string,
  rawUrl: string
): {
  verdict: SitePolicyVerdict;
  host: string;
  reason: string;
  dangerousDetected?: boolean;
  rule?: SiteRule;
} {
  if (!rawUrl || rawUrl === 'about:blank' || rawUrl.startsWith('about:')) {
    return { verdict: 'allow', host: 'about:blank', reason: 'Página interna segura' };
  }
  let host = rawUrl.trim().toLowerCase();
  try {
    const u = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    host = u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {}

  const state = loadProState(sessionId);
  const safeBrowsing = state.browserPrefs.safeBrowsingLevel || 'enhanced';
  const matched = state.siteRules.find(
    (r) => host === r.hostPattern || host.endsWith(`.${r.hostPattern}`)
  );

  if (matched) {
    return {
      verdict: matched.policy,
      host,
      rule: matched,
      reason:
        matched.reason ||
        (matched.policy === 'block'
          ? `Acesso bloqueado pela tua regra para ${matched.hostPattern}.`
          : matched.policy === 'ask'
          ? `O domínio ${matched.hostPattern} requer a tua aprovação explícita antes de continuar.`
          : `Domínio permitido (${matched.hostPattern}).`),
    };
  }

  if (
    safeBrowsing !== 'off' &&
    (KNOWN_DANGEROUS_HOST_RE.test(host) ||
      (rawUrl.includes('xn--') && (rawUrl.includes('login') || rawUrl.includes('bank') || rawUrl.includes('auth'))))
  ) {
    return {
      verdict: 'block',
      host,
      dangerousDetected: true,
      reason: `Navegação Segura (${safeBrowsing === 'enhanced' ? 'Proteção melhorada' : 'Padrão'}): domínio suspeito de phishing, fraude ou código malicioso (${host}).`,
    };
  }

  if (SENSITIVE_FINANCIAL_HOST_RE.test(host)) {
    return {
      verdict: 'allow',
      host,
      reason: `Site financeiro/sensível (${host}) aberto para visualização — ações sensíveis (pagamentos, login, transferências, criação de conta) continuam a exigir confirmação explícita.`,
    };
  }

  return {
    verdict: 'allow',
    host,
    reason: 'Navegação permitida com proteção ativa contra rastreadores e injeção de prompts.',
  };
}

export function listBookmarks(sessionId: string): BookmarkRecord[] {
  return loadProState(sessionId).bookmarks;
}

export function addBookmark(
  sessionId: string,
  input: { url: string; title?: string; folder?: string }
): BookmarkRecord {
  const state = loadProState(sessionId);
  const cleanUrl = String(input.url || '').trim().slice(0, 2048);
  const existing = state.bookmarks.find((b) => b.url === cleanUrl);
  if (existing) {
    existing.title = String(input.title || existing.title).trim().slice(0, 200) || existing.title;
    if (input.folder !== undefined) existing.folder = String(input.folder).trim().slice(0, 64);
    saveProState(state);
    return existing;
  }
  const bm: BookmarkRecord = {
    id: `bm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    url: cleanUrl,
    title: String(input.title || cleanUrl).trim().slice(0, 200) || cleanUrl,
    folder: input.folder ? String(input.folder).trim().slice(0, 64) : 'Geral',
    createdAt: Date.now(),
  };
  state.bookmarks.unshift(bm);
  state.bookmarks = state.bookmarks.slice(0, MAX_BOOKMARKS);
  saveProState(state);
  return bm;
}

export function deleteBookmark(sessionId: string, bookmarkId: string): boolean {
  const state = loadProState(sessionId);
  const before = state.bookmarks.length;
  state.bookmarks = state.bookmarks.filter((b) => b.id !== bookmarkId && b.url !== bookmarkId);
  if (state.bookmarks.length === before) return false;
  saveProState(state);
  return true;
}

export function listHistory(sessionId: string): HistoryRecord[] {
  return loadProState(sessionId).history;
}

export function addHistoryEntry(
  sessionId: string,
  input: { url: string; title?: string; incognito?: boolean }
): HistoryRecord | null {
  if (input.incognito) {
    return null; // Privacy invariant: incognito visits never enter persistent history
  }
  const cleanUrl = String(input.url || '').trim();
  if (!cleanUrl || cleanUrl === 'about:blank' || cleanUrl.startsWith('about:')) {
    return null;
  }
  const state = loadProState(sessionId);
  const now = Date.now();
  // Deduplicate immediate same-URL refreshes
  if (state.history[0]?.url === cleanUrl && now - state.history[0].visitedAt < 10_000) {
    state.history[0].title = String(input.title || state.history[0].title).trim().slice(0, 200);
    state.history[0].visitedAt = now;
    saveProState(state);
    return state.history[0];
  }
  const entry: HistoryRecord = {
    id: `hist_${now}_${crypto.randomBytes(3).toString('hex')}`,
    url: cleanUrl.slice(0, 2048),
    title: String(input.title || cleanUrl).trim().slice(0, 200) || cleanUrl,
    visitedAt: now,
  };
  state.history.unshift(entry);
  state.history = state.history.slice(0, MAX_HISTORY);
  saveProState(state);
  return entry;
}

export function clearHistory(sessionId: string): void {
  const state = loadProState(sessionId);
  state.history = [];
  saveProState(state);
}

// Desktop Chrome MV3 Companion Extension Bridge
export function syncDesktopExtensionTabs(
  sessionId: string,
  tabs: Array<{ tabId?: number; windowId?: number; url?: string; title?: string; active?: boolean; excerpt?: string }>
): DesktopTabRecord[] {
  const state = loadProState(sessionId);
  const now = Date.now();
  const normalized: DesktopTabRecord[] = (Array.isArray(tabs) ? tabs : [])
    .filter((t) => t && t.url)
    .slice(0, MAX_DESKTOP_TABS)
    .map((t, idx) => ({
      tabId: Number(t.tabId) || idx + 1,
      windowId: t.windowId ? Number(t.windowId) : undefined,
      url: String(t.url || '').slice(0, 2048),
      title: String(t.title || t.url || 'Aba Chrome').slice(0, 200),
      active: Boolean(t.active),
      excerpt: t.excerpt ? String(t.excerpt).slice(0, 2000) : undefined,
      updatedAt: now,
    }));
  state.desktopTabs = normalized;
  state.bridge.connected = true;
  state.bridge.lastInboundAt = now;
  saveProState(state);
  return normalized;
}

export function getDesktopExtensionTabs(sessionId: string): DesktopTabRecord[] {
  return loadProState(sessionId).desktopTabs;
}

export function enqueueDesktopCommand(
  sessionId: string,
  input: { action: DesktopExtensionCommand['action']; targetUrl?: string; tabId?: number; note?: string }
): DesktopExtensionCommand {
  const state = loadProState(sessionId);
  const cmd: DesktopExtensionCommand = {
    id: `dcmd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    action: input.action,
    targetUrl: input.targetUrl ? String(input.targetUrl).slice(0, 2048) : undefined,
    tabId: input.tabId ? Number(input.tabId) : undefined,
    note: input.note ? String(input.note).slice(0, 300) : undefined,
    status: 'pending',
    createdAt: Date.now(),
  };
  state.desktopCommands.unshift(cmd);
  state.desktopCommands = state.desktopCommands.slice(0, MAX_DESKTOP_COMMANDS);
  saveProState(state);
  return cmd;
}

export function getPendingDesktopCommands(sessionId: string): DesktopExtensionCommand[] {
  return loadProState(sessionId).desktopCommands.filter((c) => c.status === 'pending');
}

export function ackDesktopCommand(
  sessionId: string,
  cmdId: string,
  status: 'acked' | 'failed' = 'acked'
): DesktopExtensionCommand | null {
  const state = loadProState(sessionId);
  const idx = state.desktopCommands.findIndex((c) => c.id === cmdId);
  if (idx < 0) return null;
  state.desktopCommands[idx] = {
    ...state.desktopCommands[idx],
    status,
    ackedAt: Date.now(),
  };
  saveProState(state);
  return state.desktopCommands[idx];
}

// 8. Pure-Node CRC32 + Deflate ZIP Builder for Chrome MV3 Companion Extension
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.from(entry.content, 'utf8');
    const compressedBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    // Local File Header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // Deflate compression
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressedBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressedBuf);

    // Central Directory Header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12); // mod time
    centralHeader.writeUInt16LE(0x5421, 14); // mod date
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressedBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressedBuf.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
}

export function buildChromeExtensionZipBuffer(): Buffer {
  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'Morph Browser AI Companion',
      version: '1.0.0',
      description: 'Sincroniza abas abertas do Google Chrome no PC com o Morph Browser AI, extrai textos e executa atalhos / com segurança.',
      permissions: ['tabs', 'activeTab', 'storage', 'sidePanel'],
      host_permissions: ['https://*/*', 'http://*/*'],
      background: {
        service_worker: 'background.js',
      },
      side_panel: {
        default_path: 'sidepanel.html',
      },
      action: {
        default_title: 'Abrir Painel Morph AI',
      },
      content_scripts: [
        {
          matches: ['<all_urls>'],
          js: ['content.js'],
          run_at: 'document_idle',
        },
      ],
    },
    null,
    2
  );

  const backgroundJs = `const DEFAULT_POLL_MS = 12000;

chrome.action.onClicked.addListener(async (tab) => {
  if (chrome.sidePanel && tab.windowId) {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  }
});

async function getConfig() {
  return await chrome.storage.local.get(['morphServerUrl', 'morphBridgeToken']);
}

async function syncTabsWithMorph() {
  const { morphServerUrl, morphBridgeToken } = await getConfig();
  if (!morphServerUrl || !morphBridgeToken) return;
  const cleanBase = morphServerUrl.replace(/\\/+$/, '');
  const tabs = await chrome.tabs.query({});
  const payload = tabs.slice(0, 30).map((t) => ({
    tabId: t.id,
    windowId: t.windowId,
    url: t.url || '',
    title: t.title || 'Aba',
    active: Boolean(t.active),
  }));

  try {
    await fetch(cleanBase + '/api/bridge/extension/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': morphBridgeToken,
      },
      body: JSON.stringify({ tabs: payload }),
    });

    const cmdRes = await fetch(cleanBase + '/api/bridge/extension/commands', {
      headers: { 'X-Bridge-Token': morphBridgeToken },
    });
    if (cmdRes.ok) {
      const data = await cmdRes.json();
      for (const cmd of data.commands || []) {
        let ok = true;
        if (cmd.action === 'open_tab' && cmd.targetUrl) {
          await chrome.tabs.create({ url: cmd.targetUrl });
        } else if (cmd.action === 'focus_tab' && cmd.tabId) {
          await chrome.tabs.update(cmd.tabId, { active: true });
        } else if (cmd.action === 'close_tab' && cmd.tabId) {
          await chrome.tabs.remove(cmd.tabId);
        }
        await fetch(cleanBase + '/api/bridge/extension/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Bridge-Token': morphBridgeToken,
          },
          body: JSON.stringify({ commandId: cmd.id, status: ok ? 'acked' : 'failed' }),
        });
      }
    }
  } catch (err) {
    console.warn('[Morph Companion] Sync error:', err);
  }
}

setInterval(() => {
  void syncTabsWithMorph();
}, DEFAULT_POLL_MS);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'MORPH_SYNC_NOW') {
    syncTabsWithMorph()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
});
`;

  const contentJs = `chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'MORPH_EXTRACT_PAGE') {
    const text = (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 6000);
    const headings = Array.from(document.querySelectorAll('h1,h2,h3'))
      .slice(0, 12)
      .map((el) => (el.textContent || '').trim())
      .filter(Boolean);
    sendResponse({
      url: window.location.href,
      title: document.title,
      headings,
      excerpt: text,
    });
    return true;
  }
});
`;

  const sidepanelHtml = `<!doctype html>
<html lang="pt">
<head>
  <meta charset="utf-8" />
  <title>Morph Browser AI Companion</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 16px; background: #09090b; color: #f4f4f5; }
    h1 { font-size: 16px; margin: 0 0 6px; color: #10b981; }
    p { font-size: 12px; color: #a1a1aa; margin: 0 0 14px; line-height: 1.45; }
    label { display: block; font-size: 11px; color: #d4d4d8; margin-bottom: 4px; font-weight: 600; }
    input, textarea { width: 100%; box-sizing: border-box; background: #18181b; border: 1px solid #27272a; color: #f4f4f5; border-radius: 8px; padding: 8px 10px; font-size: 12px; margin-bottom: 10px; }
    button { width: 100%; background: #10b981; color: #042f2e; font-weight: 700; border: none; border-radius: 8px; padding: 9px 12px; cursor: pointer; font-size: 12.5px; margin-bottom: 8px; }
    button.secondary { background: #27272a; color: #f4f4f5; font-weight: 600; }
    .status { font-size: 11.5px; padding: 8px; border-radius: 8px; background: #18181b; border: 1px solid #27272a; margin-top: 8px; color: #a1a1aa; word-break: break-word; }
  </style>
</head>
<body>
  <h1>Morph Browser AI · Extensão</h1>
  <p>Liga o teu navegador externo ao Morph para sincronizar abas abertas e enviar comandos seguros.</p>
  <label for="serverUrl">URL do Servidor Morph</label>
  <input id="serverUrl" type="url" placeholder="https://seu-app-morph.run.app" />
  <label for="bridgeToken">Token da Ponte (gerado nas Extensões)</label>
  <input id="bridgeToken" type="password" placeholder="mph_..." />
  <button id="saveBtn">Guardar e Sincronizar Abas</button>
  <button id="extractBtn" class="secondary">Enviar Aba Ativa para Análise</button>
  <div id="statusBox" class="status">A aguardar configuração...</div>
  <script src="sidepanel.js"></script>
</body>
</html>
`;

  const sidepanelJs = `const serverEl = document.getElementById('serverUrl');
const tokenEl = document.getElementById('bridgeToken');
const statusEl = document.getElementById('statusBox');

chrome.storage.local.get(['morphServerUrl', 'morphBridgeToken'], (res) => {
  if (res.morphServerUrl) serverEl.value = res.morphServerUrl;
  if (res.morphBridgeToken) tokenEl.value = res.morphBridgeToken;
  if (res.morphServerUrl && res.morphBridgeToken) {
    statusEl.textContent = 'Configuração carregada. Pronta para sincronizar.';
  }
});

document.getElementById('saveBtn').addEventListener('click', async () => {
  const url = serverEl.value.trim().replace(/\\/+$/, '');
  const tok = tokenEl.value.trim();
  if (!url || !tok) {
    statusEl.textContent = 'Preenche o URL do servidor e o Token da Ponte.';
    return;
  }
  await chrome.storage.local.set({ morphServerUrl: url, morphBridgeToken: tok });
  statusEl.textContent = 'A sincronizar abas abertas...';
  chrome.runtime.sendMessage({ type: 'MORPH_SYNC_NOW' }, (resp) => {
    statusEl.textContent = resp && resp.ok ? 'Abas sincronizadas com sucesso!' : 'Falha na sincronização: ' + (resp?.error || '');
  });
});

document.getElementById('extractBtn').addEventListener('click', async () => {
  const { morphServerUrl, morphBridgeToken } = await chrome.storage.local.get(['morphServerUrl', 'morphBridgeToken']);
  if (!morphServerUrl || !morphBridgeToken) {
    statusEl.textContent = 'Configura primeiro o URL e o Token acima.';
    return;
  }
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab || !activeTab.id) {
    statusEl.textContent = 'Nenhuma aba ativa detetada.';
    return;
  }
  chrome.tabs.sendMessage(activeTab.id, { type: 'MORPH_EXTRACT_PAGE' }, async (pageData) => {
    const payloadTab = {
      tabId: activeTab.id,
      windowId: activeTab.windowId,
      url: pageData?.url || activeTab.url,
      title: pageData?.title || activeTab.title,
      active: true,
      excerpt: pageData?.excerpt || '',
    };
    const r = await fetch(morphServerUrl + '/api/bridge/extension/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': morphBridgeToken,
      },
      body: JSON.stringify({ tabs: [payloadTab] }),
    });
    statusEl.textContent = r.ok ? 'Aba enviada ao Morph Browser AI!' : 'Erro HTTP ' + r.status;
  });
});
`;

  const readmeTxt = `MORPH BROWSER AI - EXTENSAO CHROME PARA COMPUTADOR (MV3)
========================================================

Como instalar no Google Chrome / Edge / Brave do teu PC:
1. Extrai este ficheiro ZIP para uma pasta no teu computador.
2. Abre o navegador e vai a chrome://extensions/
3. Ativa o "Modo de programador" (Developer mode) no canto superior direito.
4. Clica em "Carregar expandida" (Load unpacked) e seleciona a pasta extraída.
5. Clica no ícone da extensão "Morph Browser AI Companion" para abrir o painel lateral.
6. Cola o URL do teu servidor Morph e o Token da Ponte copiado na secção Extensões & Definições.

Segurança:
- Nenhum token é pré-gravado dentro dos ficheiros.
- O token fica guardado apenas no storage local da extensão no teu computador.
`;

  return buildZipArchive([
    { name: 'manifest.json', content: manifestJson },
    { name: 'background.js', content: backgroundJs },
    { name: 'content.js', content: contentJs },
    { name: 'sidepanel.html', content: sidepanelHtml },
    { name: 'sidepanel.js', content: sidepanelJs },
    { name: 'README_PT.txt', content: readmeTxt },
  ]);
}
