export type AgentState =
  | 'IDLE'
  | 'UNDERSTANDING'
  | 'PLANNING'
  | 'EXECUTING'
  | 'OBSERVING'
  | 'VERIFYING'
  | 'WAITING_FOR_USER'
  | 'COMPLETED'
  | 'FAILED';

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

export interface ShieldStatus {
  adBlockEnabled: boolean;
  trackerBlockEnabled: boolean;
  antiFingerprintEnabled: boolean;
  httpsFirst?: boolean;
  safeBrowsingLevel?: SafeBrowsingLevel;
  thirdPartyCookies?: ThirdPartyCookiesMode;
  desktopSiteMode?: boolean;
  defaultZoomPercent?: number;
  lightweightSpeedMode?: boolean;
  javascriptEnabled?: boolean;
  blockPopupsAndRedirects?: boolean;
  soundEnabled?: boolean;
  blockedAdsCount: number;
  blockedTrackersCount: number;
  blockedThreatsCount?: number;
  httpsUpgradesCount?: number;
  lastBlockedHosts: string[];
}

export interface BrowserDownloadItem {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  timestamp: number;
  status: 'completed' | 'in_progress' | 'failed';
}

export interface VerificationChallenge {
  detected: boolean;
  type: 'email' | 'sms' | '2fa' | 'generic';
  prompt: string;
  fieldId?: string;
  fieldName?: string;
}

export interface GeneratedImageData {
  id: string;
  url: string;
  svgUrl?: string;
  title: string;
  prompt: string;
  width: number;
  height: number;
  aspectRatio: string;
  modeNote?: string;
}

export interface CapturedMediaItem {
  url: string;
  kind: 'video' | 'audio' | 'image';
  title?: string;
  mimeType?: string;
  source?: string;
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
  incognito?: boolean;
  hibernated?: boolean;
  shield?: ShieldStatus;
  searchEngine?: SearchEngineId;
  scrollPosition: { y: number; maxY: number; percentage: number };
  visibleTextSnippet: string;
  interactiveElements: InteractiveElement[];
  totalElementsCount: number;
  extractedHeadings: string[];
  metaDescription: string;
  captchaDetected?: boolean;
  verificationChallenge?: VerificationChallenge;
  themeColor?: string;
  colorScheme?: 'light' | 'dark';
  viewportWidth?: number;
  viewportHeight?: number;
  iframeBoxes?: Array<{ x: number; y: number; width: number; height: number; src?: string }>;
  capturedMedia?: CapturedMediaItem[];
  detectedForm?: {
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
  };
  lastAction?: {
    elementId?: string;
    elementText?: string;
    label?: string;
    timestamp: number;
  };
  timestamp: number;
}

export interface PlanStep {
  id: number;
  description: string;
  status: 'pending' | 'in_progress' | 'completed' | 'revised' | 'failed';
}

export interface PendingUserInputRequest {
  id: string;
  runId: string;
  type: 'login' | 'signup' | 'captcha' | 'form' | 'action';
  title: string;
  prompt: string;
  url: string;
  snapshotId?: string;
  highlightElementId?: string;
  fields?: Array<{ name: string; type: string; placeholder?: string; required?: boolean }>;
  actionLabel?: string;
}

export type WorkspaceActionKind =
  | 'gmail_send'
  | 'calendar_create'
  | 'calendar_delete'
  | 'drive_create'
  | 'drive_delete'
  | 'docs_create'
  | 'docs_append'
  | 'tasks_create'
  | 'tasks_complete'
  | 'tasks_delete';

export interface WorkspaceConnectorPrefs {
  email: string;
  drive: boolean;
  docs: boolean;
  calendar: boolean;
  gmail: boolean;
  connectedAt?: number;
}

export interface WorkspaceConfirmPayload {
  id: string;
  kind: WorkspaceActionKind;
  title: string;
  description: string;
  params: Record<string, any>;
}

export interface CloudJobItem {
  id: string;
  objective: string;
  status: 'running' | 'completed' | 'failed';
  summary: string;
  alertRead: boolean;
  startedAt: number;
  finishedAt?: number;
}

export interface AgentEvent {
  id: string;
  runId?: string;
  timestamp: number;
  type:
    | 'state'
    | 'thought'
    | 'plan'
    | 'tool_call'
    | 'tool_result'
    | 'observation'
    | 'confirmation_request'
    | 'user_input_request'
    | 'workspace_auth_required'
    | 'workspace_confirm_request'
    | 'background_tabs_update'
    | 'autofill_confirm_required'
    | 'vault_credential_saved'
    | 'session_vault_sync_needed'
    | 'studio_project_created'
    | 'ui_control'
    | 'finish'
    | 'error';
  state?: AgentState;
  message?: string;
  data?: any;
}

export interface GroundingWebSource {
  uri: string;
  title: string;
  domain?: string;
}

export interface GroundingMapSource {
  uri: string;
  title: string;
  placeId?: string;
  reviewSnippets?: string[];
}

export interface TaskFindings {
  summary: string;
  findings: string[];
  sources: string[];
  verificationEvidence: string;
  primaryActionUrl?: string;
  primaryActionLabel?: string;
  platformName?: string;
  groundingWebSources?: GroundingWebSource[];
  groundingMapSources?: GroundingMapSource[];
  webSearchQueries?: string[];
  generatedImage?: GeneratedImageData;
  mediaLinks?: CapturedMediaItem[];
  prospects?: ProspectContactRecord[];
}

export interface SensitiveActionRequest {
  id: string;
  actionType: string;
  description: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'PENDING' | 'APPROVED' | 'DENIED';
}

export interface DiagnosticsReport {
  timestamp: number;
  components: {
    geminiApi: { status: 'CONNECTED' | 'ERROR' | 'UNCONFIGURED'; latencyMs?: number; details?: string };
    functionCalling: { status: 'CONNECTED' | 'ERROR'; details?: string };
    agentController: { status: 'CONNECTED' | 'ERROR'; details?: string };
    browserController: { status: 'CONNECTED' | 'ERROR'; details?: string };
    browserEngine: { status: 'CONNECTED' | 'ERROR'; details?: string };
    internet: { status: 'CONNECTED' | 'DISCONNECTED'; latencyMs?: number; details?: string };
  };
  overallStatus: 'OPERATIONAL' | 'DEGRADED' | 'OFFLINE';
  architecturePipeline: string[];
}

export interface ExtractedQuote {
  sourceTitle: string;
  sourceUrl: string;
  text: string;
}

export interface BusinessPlace {
  id: string;
  name: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  rating?: number;
  userRatingsTotal?: number;
  priceLevel?: number;
  category?: string;
  phoneNumber?: string;
  website?: string;
  openNow?: boolean;
  weekdayHours?: string[];
  directionsUrl?: string;
  osmUrl?: string;
  topReviews?: {
    author: string;
    rating: number;
    text: string;
    relativeTime: string;
  }[];
}

export interface MapSearchResult {
  query: string;
  places: BusinessPlace[];
  center: { lat: number; lng: number };
  quotaExceeded?: boolean;
}

export interface ProspectContactRecord {
  id?: string;
  name: string;
  category?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  mapsUri?: string;
  rating?: number;
  userRatingsTotal?: number;
  socialLinks?: string[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time?: string;
  description?: string;
  location?: string;
  status: string;
  googleCalendarUrl?: string;
  outlookUrl?: string;
  icsContent?: string;
  createdAt?: string;
}

export type GroundingMode = 'auto' | 'search_grounding' | 'maps_grounding';

export interface ChatMessage {
  id: string;
  runId?: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  placesResult?: MapSearchResult;
  calendarEvent?: CalendarEvent;
  groundingWebSources?: GroundingWebSource[];
  groundingMapSources?: GroundingMapSource[];
  webSearchQueries?: string[];
  platformAction?: {
    name: string;
    url: string;
    label?: string;
    verified?: boolean;
    description?: string;
  };
  generatedImage?: GeneratedImageData;
  mediaLinks?: CapturedMediaItem[];
  prospects?: ProspectContactRecord[];
  workspaceAuthRequired?: boolean;
  browsing?: {
    state: AgentState;
    statusText: string;
    activeUrl?: string;
    activeTitle?: string;
    steps: PlanStep[];
    extractedQuotes: ExtractedQuote[];
    findings?: TaskFindings;
    waitingForUser?: PendingUserInputRequest | null;
  };
}

export interface NavigationTimelineStep {
  id: string;
  order: number;
  title: string;
  detail: string;
  status: 'in_progress' | 'completed' | 'warning';
  timestamp: number;
  kind?: 'navigation' | 'search_grounding' | 'maps_grounding' | 'places' | 'calendar' | 'summary';
  url?: string;
  pageTitle?: string;
  statusCode?: number;
  resultsCount?: number;
  highlights?: string[];
  groundingSources?: { title: string; uri: string; type: 'web' | 'maps' }[];
  snapshotId?: string;
  highlightElementId?: string;
  actionLabel?: string;
  targetElementText?: string;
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

export interface BrowserPrefs {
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
  voiceProfile?: VoiceProfileId;
  autoSaveCredentials?: boolean;
  updatedAt: number;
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

export interface BookmarkItem {
  id: string;
  url: string;
  title: string;
  folder?: string;
  createdAt: number;
}

export interface HistoryEntry {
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

export interface PhoneNotificationItem {
  id: string;
  appName: string;
  title: string;
  text: string;
  timestamp: number;
  read: boolean;
}

export interface DeviceCommandItem {
  id: string;
  action:
    | 'call'
    | 'sms'
    | 'whatsapp'
    | 'open_app'
    | 'notify'
    | 'custom'
    | 'call_number'
    | 'send_sms'
    | 'send_whatsapp'
    | 'toast'
    | 'custom_trigger';
  target?: string;
  message?: string;
  status: 'pending' | 'dispatched' | 'acked' | 'failed';
  createdAt: number;
  ackedAt?: number;
  note?: string;
}

export interface MemoryNoteItem {
  id: string;
  title: string;
  content: string;
  category: 'preferencia' | 'contacto' | 'credencial_ref' | 'nota';
  createdAt: number;
  updatedAt: number;
}

export interface RoutineItem {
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

export interface RssFeedItem {
  id: string;
  label: string;
  url: string;
}

export interface PublicProState {
  sessionId: string;
  googleIdentity: {
    email?: string;
    savedEmail: string;
    autoSignInWithGoogle: boolean;
    confirmNewAccountSignup: boolean;
    socialDirectSend: boolean;
    updatedAt: number;
  };
  bridge: {
    connected: boolean;
    secretToken: string;
    outboundWebhookUrl: string;
    lastInboundAt?: number;
  };
  plugins: {
    telegramConfigured: boolean;
    telegramDefaultChatId: string;
    customWebhookUrl: string;
    customWebhookLabel: string;
    rssFeeds: RssFeedItem[];
    workspaceConnectors?: WorkspaceConnectorPrefs;
  };
  browserPrefs: BrowserPrefs;
  extensions: BrowserExtensionItem[];
  shortcuts: ShortcutPlaybook[];
  siteRules: SiteRule[];
  bookmarks: BookmarkItem[];
  history: HistoryEntry[];
  desktopTabs: DesktopTabRecord[];
  desktopCommands: DesktopExtensionCommand[];
  notifications: PhoneNotificationItem[];
  commands: DeviceCommandItem[];
  notes: MemoryNoteItem[];
  memoryNotes?: MemoryNoteItem[];
  routines: RoutineItem[];
}

export type BackgroundTabStatus =
  | 'queued'
  | 'navigating'
  | 'extracting'
  | 'waiting_user'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';

export interface BackgroundTabTask {
  id: string;
  tabId: string;
  url: string;
  domain: string;
  title: string;
  objective: string;
  status: BackgroundTabStatus;
  progressText: string;
  summary?: string;
  textSnippet?: string;
  headings?: string[];
  screenshotThumb?: string;
  requiresAuth?: boolean;
  autofillStatus?: 'none' | 'filled_submitted' | 'pending_confirm' | 'no_credential' | 'pin_locked';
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

export type VaultEntryType = 'credential' | 'bank_account' | 'card' | 'identity';

export interface VaultPinStatus {
  hasPin: boolean;
  unlocked: boolean;
  unlockedUntilMs?: number;
  lockedUntilMs?: number;
  failedAttempts: number;
}

export interface UiControlPayload {
  action:
    | 'switch_view'
    | 'open_settings'
    | 'open_alerts'
    | 'open_auth'
    | 'toggle_fullscreen'
    | 'toggle_sidebar'
    | 'toggle_map'
    | 'toggle_bg_tabs'
    | 'open_vault_note'
    | 'set_theme'
    | 'run_security_check';
  view?: 'chat' | 'notes' | 'studio' | 'browser';
  section?: string;
  theme?: 'dark' | 'light';
  tab?: 'alerts' | 'schedule';
  open?: boolean;
  noteId?: string;
}

export interface VaultCredentialMeta {
  id: string;
  entryType?: VaultEntryType;
  domain: string;
  rootDomain: string;
  label: string;
  accountHint: string;
  trusted: boolean;
  lastUsedAt?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface EncryptedCredentialRecord extends VaultCredentialMeta {
  ciphertext: string;
  iv: string;
  authTag: string;
}

export interface EncryptedSessionVaultRecord {
  id: string;
  ciphertext: string;
  iv: string;
  authTag: string;
  cookiesCount: number;
  originsCount: number;
  updatedAtMs: number;
}

export type StudioRuntime =
  | 'game3d'
  | 'game2d'
  | 'web'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'c'
  | 'cpp'
  | 'bash';

export interface StudioCapabilities {
  browserRuntimes: Array<'game3d' | 'game2d' | 'web'>;
  serverRuntimes: Record<'python' | 'javascript' | 'typescript' | 'c' | 'cpp' | 'bash', { available: boolean; version?: string }>;
}

export interface StudioRunResult {
  ok: boolean;
  runtime: StudioRuntime;
  mode: 'server' | 'preview';
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  compiledHtml?: string;
  timedOut?: boolean;
  compileError?: string;
}

export interface StudioRepairStep {
  attempt: number;
  errorSummary: string;
  fixed: boolean;
}

export interface StudioVisualDefect {
  severity: 'high' | 'medium' | 'low';
  source: 'runtime' | 'layout' | 'media' | 'design';
  area: string;
  description: string;
  fix: string;
}

export interface StudioVisualQaMetrics {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  brokenImages: number;
  totalImages: number;
  desktopOverflow: boolean;
  desktopOverflowPx: number;
  mobileOverflow: boolean;
  mobileOverflowPx: number;
  isBlankPage: boolean;
  bodyTextLength: number;
  unstyledLinks: number;
  tinyFonts: number;
  missingH1: boolean;
  clippedElements: number;
  buttonCount: number;
  sectionCount: number;
  hasCustomStyling: boolean;
  largeSvgPlaceholders: number;
  rawRangeInputs: number;
  rawButtons: number;
  darkHeaderLowContrast: number;
  duplicateImages: number;
}

export interface StudioVisualQaReport {
  score: number;
  initialScore?: number;
  passes: boolean;
  desktopChecked: boolean;
  mobileChecked: boolean;
  polished: boolean;
  critiqueUsed: boolean;
  summary: string;
  metrics: StudioVisualQaMetrics;
  defects: StudioVisualDefect[];
  checkedAt: number;
}

export interface StudioFunctionalEntitySpec {
  name: string;
  fields: string[];
  relationships?: string[];
}

export interface StudioFunctionalActionSpec {
  trigger: string;
  handler: string;
  effect: string;
  persists: boolean;
}

export interface StudioFunctionalContract {
  objective: string;
  audience: string;
  entities: StudioFunctionalEntitySpec[];
  apiOperations: string[];
  requiredActions: StudioFunctionalActionSpec[];
  backendMode: 'local_api_persisted';
}

export interface StudioFunctionalQaDefect {
  severity: 'high' | 'medium' | 'low';
  area: 'buttons' | 'search' | 'forms' | 'persistence' | 'runtime';
  element: string;
  description: string;
  fix: string;
}

export interface StudioFunctionalCheckItem {
  id: 'buttons' | 'search' | 'forms' | 'persistence' | 'runtime';
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'skipped';
  detail: string;
}

export interface StudioFunctionalQaMetrics {
  testedButtons: number;
  workingButtons: number;
  deadButtons: string[];
  searchTested: boolean;
  searchWorks: boolean;
  searchDetail: string;
  formTested: boolean;
  formWorks: boolean;
  formDetail: string;
  persistenceTested: boolean;
  persistenceWorks: boolean;
  persistenceDetail: string;
  mutatedStorageKeys: string[];
  pageErrors: string[];
  consoleErrors: string[];
}

export interface StudioFunctionalQaReport {
  score: number;
  initialScore?: number;
  passes: boolean;
  repaired: boolean;
  summary: string;
  checks: StudioFunctionalCheckItem[];
  metrics: StudioFunctionalQaMetrics;
  defects: StudioFunctionalQaDefect[];
  checkedAt: number;
}

export type StudioFileMap = Record<string, string>;

export interface StudioTemplate {
  id: string;
  title: string;
  runtime: StudioRuntime;
  description: string;
  code: string;
  entryFile?: string;
  files?: StudioFileMap;
  stdin?: string;
}

export interface EngineModuleDescriptor {
  id: string;
  filePath: string;
  title: string;
  category: 'core' | 'graphics' | 'physics' | 'gameplay' | 'audio_input';
  summary: string;
  usedFor: string;
  exportsList: string[];
  snippet: string;
  code?: string;
}

export interface CodeProject {
  id: string;
  title: string;
  runtime: StudioRuntime;
  code: string;
  entryFile?: string;
  files?: StudioFileMap;
  stdin?: string;
  lastOutput?: string;
  lastExitCode?: number | null;
  lastDurationMs?: number;
  prompt?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CodeProjectVersion {
  id: string;
  projectId: string;
  title: string;
  runtime: StudioRuntime;
  code: string;
  entryFile?: string;
  files?: StudioFileMap;
  stdin?: string;
  prompt?: string;
  label: string;
  createdAt: number;
}

export interface StudioSelectedElement {
  tagName: string;
  id?: string;
  className?: string;
  selector: string;
  textSnippet: string;
  outerHtmlSnippet: string;
  styles?: {
    color?: string;
    backgroundColor?: string;
    fontSize?: string;
  };
}

export interface VaultNoteItem {
  id: string;
  title: string;
  folder: string;
  content: string;
  tags: string[];
  links: string[];
  pinned: boolean;
  source?: 'manual' | 'chat' | 'scheduler' | 'workspace';
  createdAtMs: number;
  updatedAtMs: number;
}

export type VaultTaskPriority = 'low' | 'medium' | 'high';

export interface VaultTaskItem {
  id: string;
  title: string;
  completed: boolean;
  priority: VaultTaskPriority;
  noteId?: string;
  dueAt?: number;
  scheduledJobId?: string;
  tags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type ScheduledTaskMode = 'once' | 'recurring';
export type ScheduledTaskStatus = 'scheduled' | 'running' | 'completed' | 'paused' | 'failed';

export interface ScheduledTaskItem {
  id: string;
  title: string;
  objective: string;
  mode: ScheduledTaskMode;
  runAtMs: number;
  intervalMinutes: number;
  status: ScheduledTaskStatus;
  saveToVault: boolean;
  lastRunAtMs?: number;
  lastSummary?: string;
  resultNoteId?: string;
  runCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

