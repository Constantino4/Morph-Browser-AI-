import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import {
  STUDIO_STORAGE_MAX_BYTES,
  isValidStudioProjectId,
  mergeStoredStateSafely,
  sanitizeStorageSnapshot,
  type StudioStorageSnapshot,
} from '../src/utils/studioStorageMerge';

export type AnalyticsEventType = 'pageview' | 'route_change' | 'click' | 'form_submit' | 'error';

export interface PublishedAnalyticsEvent {
  type: AnalyticsEventType;
  ts: number;
  visitorId: string;
  page: string;
  label?: string;
  message?: string;
}

export interface PublishedAppMeta {
  slug: string;
  projectId: string;
  title: string;
  runtime: string;
  version: number;
  ownerSessionId: string;
  publishedAt: number;
  updatedAt: number;
  fileCount: number;
  pageCount: number;
  routes: string[];
  sizeBytes: number;
}

export interface PublishedAnalyticsSummary {
  totalViews: number;
  uniqueVisitors: number;
  totalClicks: number;
  totalFormSubmits: number;
  totalErrors: number;
  topPages: Array<{ page: string; views: number }>;
  topClicks: Array<{ label: string; count: number }>;
  dailyViews: Array<{ date: string; label: string; views: number }>;
  recentErrors: Array<{ message: string; page: string; ts: number }>;
  lastEventAt: number | null;
}

export const PUBLISH_ANALYTICS_MARKER = 'data-morph-analytics';
const MAX_ANALYTICS_EVENTS = 5000;
const MAX_HTML_BYTES = 8 * 1024 * 1024;
const VALID_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
const VALID_EVENT_TYPES = new Set<AnalyticsEventType>([
  'pageview',
  'route_change',
  'click',
  'form_submit',
  'error',
]);

export function slugifyAppTitle(rawTitle: string): string {
  const base = String(rawTitle || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44)
    .replace(/-+$/g, '');

  if (base.length >= 3) {
    return base;
  }
  const suffix = crypto.createHash('sha1').update(String(rawTitle || 'app')).digest('hex').slice(0, 6);
  return base ? `${base}-${suffix}` : `app-${suffix}`;
}

export function isValidPublishedSlug(slug: string): boolean {
  const clean = String(slug || '').trim();
  if (!VALID_SLUG_RE.test(clean)) return false;
  if (clean.includes('..') || clean.includes('/') || clean.includes('\\')) return false;
  return true;
}

export function extractAppRoutesFromFiles(files: Record<string, string>): string[] {
  const routeSet = new Set<string>(['#/']);
  const combined = Object.values(files || {}).join('\n');
  for (const m of combined.matchAll(/#\/[a-z0-9_-]{1,36}(?:\/[a-z0-9:_-]{1,24})?/gi)) {
    const cleaned = m[0].replace(/['"`.,;)>]+$/, '');
    if (cleaned.length >= 2) routeSet.add(cleaned);
    if (routeSet.size >= 16) break;
  }
  for (const m of combined.matchAll(/data-(?:route|view|page)=["']([^"']{1,36})["']/gi)) {
    const raw = m[1].trim().replace(/^#?\/?/, '');
    if (raw) routeSet.add(`#/${raw}`);
    if (routeSet.size >= 16) break;
  }
  return Array.from(routeSet);
}

export function sanitizeAnalyticsEvent(raw: unknown): { slug: string; event: PublishedAnalyticsEvent } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const slug = String(obj.slug || '').trim().toLowerCase();
  if (!isValidPublishedSlug(slug)) return null;

  const type = String(obj.type || '').trim() as AnalyticsEventType;
  if (!VALID_EVENT_TYPES.has(type)) return null;

  const visitorIdRaw = String(obj.visitorId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const visitorId = visitorIdRaw ? visitorIdRaw.slice(0, 48) : 'anon';
  const pageRaw = String(obj.page || '#/').trim() || '#/';
  const page = pageRaw.slice(0, 120);

  const label = typeof obj.label === 'string' && obj.label.trim()
    ? obj.label.trim().replace(/\s+/g, ' ').slice(0, 80)
    : undefined;
  const message = typeof obj.message === 'string' && obj.message.trim()
    ? obj.message.trim().replace(/\s+/g, ' ').slice(0, 240)
    : undefined;

  return {
    slug,
    event: {
      type,
      ts: Date.now(),
      visitorId,
      page,
      ...(label ? { label } : {}),
      ...(message ? { message } : {}),
    },
  };
}

function formatDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function aggregateAnalytics(events: PublishedAnalyticsEvent[], nowTs = Date.now()): PublishedAnalyticsSummary {
  const uniqueSet = new Set<string>();
  const pageCounts = new Map<string, number>();
  const clickCounts = new Map<string, number>();
  const dayCounts = new Map<string, number>();
  const recentErrors: Array<{ message: string; page: string; ts: number }> = [];

  let totalViews = 0;
  let totalClicks = 0;
  let totalFormSubmits = 0;
  let totalErrors = 0;
  let lastEventAt: number | null = null;

  for (let i = 6; i >= 0; i--) {
    const key = formatDayKey(nowTs - i * 86_400_000);
    dayCounts.set(key, 0);
  }

  for (const ev of events) {
    if (!ev || typeof ev.ts !== 'number') continue;
    if (lastEventAt === null || ev.ts > lastEventAt) lastEventAt = ev.ts;
    if (ev.visitorId) uniqueSet.add(ev.visitorId);

    const page = ev.page || '#/';
    if (ev.type === 'pageview' || ev.type === 'route_change') {
      totalViews++;
      pageCounts.set(page, (pageCounts.get(page) || 0) + 1);
      const dk = formatDayKey(ev.ts);
      if (dayCounts.has(dk)) {
        dayCounts.set(dk, (dayCounts.get(dk) || 0) + 1);
      }
    } else if (ev.type === 'click') {
      totalClicks++;
      const lbl = (ev.label || 'Botão').slice(0, 80);
      clickCounts.set(lbl, (clickCounts.get(lbl) || 0) + 1);
    } else if (ev.type === 'form_submit') {
      totalFormSubmits++;
    } else if (ev.type === 'error') {
      totalErrors++;
      recentErrors.push({
        message: ev.message || 'Erro de execução JavaScript',
        page,
        ts: ev.ts,
      });
    }
  }

  const topPages = Array.from(pageCounts.entries())
    .map(([page, views]) => ({ page, views }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 8);

  const topClicks = Array.from(clickCounts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const dailyViews = Array.from(dayCounts.entries()).map(([date, views]) => ({
    date,
    label: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
    views,
  }));

  recentErrors.sort((a, b) => b.ts - a.ts);

  return {
    totalViews,
    uniqueVisitors: uniqueSet.size,
    totalClicks,
    totalFormSubmits,
    totalErrors,
    topPages,
    topClicks,
    dailyViews,
    recentErrors: recentErrors.slice(0, 8),
    lastEventAt,
  };
}

export function buildPublishedAnalyticsBeaconScript(slug: string): string {
  const safeSlugJson = JSON.stringify(slug);
  return `<script ${PUBLISH_ANALYTICS_MARKER}>
(function(){
  if (window.__morphPublishedAnalyticsInstalled) return;
  window.__morphPublishedAnalyticsInstalled = true;
  var SLUG = ${safeSlugJson};
  var ENDPOINT = '/api/studio/analytics/event';
  function getVisitorId(){
    try {
      var k = '__morph_pub_vid__';
      var v = window.localStorage.getItem(k);
      if (!v) {
        v = 'v_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        window.localStorage.setItem(k, v);
      }
      return v;
    } catch (e) {
      return 'v_' + Math.random().toString(36).slice(2, 10);
    }
  }
  var VID = getVisitorId();
  function currentPage(){
    try {
      var h = window.location.hash || '';
      if (h && h.length > 1) return h.slice(0, 120);
      var p = window.location.pathname || '';
      var prefix = '/p/' + SLUG;
      if (p.indexOf(prefix) === 0) {
        var rest = p.slice(prefix.length);
        return rest && rest !== '/' ? ('#' + rest).slice(0, 120) : '#/';
      }
      return '#/';
    } catch (e) {
      return '#/';
    }
  }
  function send(type, extra){
    try {
      var payload = { slug: SLUG, type: type, visitorId: VID, page: currentPage() };
      if (extra && extra.label) payload.label = String(extra.label).slice(0, 80);
      if (extra && extra.message) payload.message = String(extra.message).slice(0, 240);
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon && typeof Blob !== 'undefined') {
        var ok = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
        if (ok) return;
      }
      if (window.fetch) {
        window.fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: body,
          keepalive: true
        }).catch(function(){});
      }
    } catch (e) {}
  }
  var lastPage = currentPage();
  send('pageview');
  function checkRouteChange(){
    var next = currentPage();
    if (next !== lastPage) {
      lastPage = next;
      send('route_change');
    }
  }
  window.addEventListener('hashchange', checkRouteChange);
  window.addEventListener('popstate', checkRouteChange);
  window.addEventListener('click', function(ev){
    try {
      var el = ev.target;
      var depth = 0;
      while (el && depth < 4 && el !== document.body) {
        var tag = el.tagName ? el.tagName.toLowerCase() : '';
        if (tag === 'button' || tag === 'a' || el.getAttribute && el.getAttribute('role') === 'button') {
          var rawLabel = (el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('data-track'))) ||
            (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
          if (rawLabel) send('click', { label: rawLabel.slice(0, 80) });
          break;
        }
        el = el.parentNode;
        depth++;
      }
    } catch (e) {}
  }, true);
  window.addEventListener('submit', function(ev){
    var form = ev.target;
    var label = (form && form.id) ? ('#' + form.id) : 'Formulário';
    send('form_submit', { label: label });
  }, true);
  window.addEventListener('error', function(ev){
    var msg = (ev && (ev.message || (ev.error && ev.error.message))) || 'Erro JS';
    send('error', { message: msg });
  });
  window.addEventListener('unhandledrejection', function(ev){
    var r = ev && ev.reason;
    var msg = (r && (r.message || String(r))) || 'Promise rejeitada';
    send('error', { message: msg });
  });
})();
</script>`;
}

export function injectPublishedRuntimeBridges(html: string, slug: string): string {
  const input = String(html || '');
  if (input.includes(PUBLISH_ANALYTICS_MARKER)) return input;
  const beacon = buildPublishedAnalyticsBeaconScript(slug);
  if (/<\/head>/i.test(input)) {
    return input.replace(/<\/head>/i, `${beacon}\n</head>`);
  }
  if (/<head[^>]*>/i.test(input)) {
    return input.replace(/<head([^>]*)>/i, `<head$1>\n${beacon}`);
  }
  return `${beacon}\n${input}`;
}

export function stripSrcdocOnlyNavGuard(html: string): string {
  return String(html || '').replace(
    /<script\s+data-morph-nav-guard>[\s\S]*?<\/script>\s*/i,
    ''
  );
}

// ============================================================================
// Persistent file-backed publishing & analytics repository (.morph-published/)
// ============================================================================

const STORE_ROOT = path.resolve(process.cwd(), '.morph-published');
const APPS_DIR = path.join(STORE_ROOT, 'apps');
const ANALYTICS_DIR = path.join(STORE_ROOT, 'analytics');
const PROJECT_DATA_DIR = path.join(STORE_ROOT, 'data');

function ensureStoreDirs(): void {
  fs.mkdirSync(APPS_DIR, { recursive: true });
  fs.mkdirSync(ANALYTICS_DIR, { recursive: true });
  fs.mkdirSync(PROJECT_DATA_DIR, { recursive: true });
}

function getAppMetaPath(slug: string): string {
  return path.join(APPS_DIR, `${slug}.json`);
}

function getAppHtmlPath(slug: string): string {
  return path.join(APPS_DIR, `${slug}.html`);
}

function getAnalyticsPath(slug: string): string {
  return path.join(ANALYTICS_DIR, `${slug}.json`);
}

function writeAtomic(filePath: string, content: string): void {
  ensureStoreDirs();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function readPublishedAppMeta(slug: string): PublishedAppMeta | null {
  if (!isValidPublishedSlug(slug)) return null;
  const metaPath = getAppMetaPath(slug);
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as PublishedAppMeta;
  } catch {
    return null;
  }
}

export function readPublishedAppHtml(slug: string): string | null {
  if (!isValidPublishedSlug(slug)) return null;
  const htmlPath = getAppHtmlPath(slug);
  if (!fs.existsSync(htmlPath)) return null;
  try {
    return fs.readFileSync(htmlPath, 'utf8');
  } catch {
    return null;
  }
}

export function readAnalyticsEvents(slug: string): PublishedAnalyticsEvent[] {
  if (!isValidPublishedSlug(slug)) return [];
  const analyticsPath = getAnalyticsPath(slug);
  if (!fs.existsSync(analyticsPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(analyticsPath, 'utf8'));
    return Array.isArray(parsed) ? (parsed as PublishedAnalyticsEvent[]) : [];
  } catch {
    return [];
  }
}

export function publishStudioApp(params: {
  ownerSessionId: string;
  projectId: string;
  title: string;
  runtime: string;
  requestedSlug?: string;
  compiledHtml: string;
  files: Record<string, string>;
}): { ok: true; app: PublishedAppMeta } | { ok: false; status: number; error: string } {
  ensureStoreDirs();
  const ownerSessionId = String(params.ownerSessionId || 'default').trim() || 'default';
  const projectId = String(params.projectId || '').trim().slice(0, 120);
  const title = String(params.title || 'Aplicação Web').trim().slice(0, 120) || 'Aplicação Web';
  if (!projectId) {
    return { ok: false, status: 400, error: 'Identificador de projeto em falta.' };
  }

  let slug = params.requestedSlug
    ? slugifyAppTitle(params.requestedSlug)
    : slugifyAppTitle(title);

  if (!isValidPublishedSlug(slug)) {
    return { ok: false, status: 400, error: 'Endereço (slug) inválido. Usa apenas letras, números e hífenes.' };
  }

  const existing = readPublishedAppMeta(slug);
  if (existing && existing.ownerSessionId !== ownerSessionId) {
    if (!params.requestedSlug) {
      const shortHash = crypto.createHash('sha1').update(`${projectId}:${ownerSessionId}`).digest('hex').slice(0, 5);
      slug = `${slug.slice(0, 52)}-${shortHash}`;
    } else {
      return { ok: false, status: 403, error: 'Este endereço já está a ser utilizado por outro projeto. Escolhe outro nome.' };
    }
  }

  // Strip srcdoc-only iframe guard so real published apps allow normal links if needed, while preserving hash routing + analytics beacon
  const standaloneHtml = injectPublishedRuntimeBridges(
    stripSrcdocOnlyNavGuard(params.compiledHtml),
    slug
  );
  const sizeBytes = Buffer.byteLength(standaloneHtml, 'utf8');
  if (sizeBytes > MAX_HTML_BYTES) {
    return { ok: false, status: 413, error: 'A aplicação excede o limite de tamanho para publicação (8 MB).' };
  }

  const now = Date.now();
  const existingSame = readPublishedAppMeta(slug);
  const routes = extractAppRoutesFromFiles(params.files || {});
  const meta: PublishedAppMeta = {
    slug,
    projectId,
    title,
    runtime: params.runtime || 'web',
    version: existingSame ? existingSame.version + 1 : 1,
    ownerSessionId,
    publishedAt: existingSame ? existingSame.publishedAt : now,
    updatedAt: now,
    fileCount: Object.keys(params.files || {}).length || 1,
    pageCount: Math.max(1, routes.length),
    routes,
    sizeBytes,
  };

  writeAtomic(getAppHtmlPath(slug), standaloneHtml);
  writeAtomic(getAppMetaPath(slug), JSON.stringify(meta, null, 2));
  if (!fs.existsSync(getAnalyticsPath(slug))) {
    writeAtomic(getAnalyticsPath(slug), '[]');
  }
  return { ok: true, app: meta };
}

export function listPublishedAppsForSession(ownerSessionId: string): Array<PublishedAppMeta & { stats: PublishedAnalyticsSummary }> {
  ensureStoreDirs();
  const out: Array<PublishedAppMeta & { stats: PublishedAnalyticsSummary }> = [];
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(APPS_DIR);
  } catch {
    return [];
  }
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const slug = name.slice(0, -5);
    const meta = readPublishedAppMeta(slug);
    if (!meta || meta.ownerSessionId !== ownerSessionId) continue;
    out.push({
      ...meta,
      stats: aggregateAnalytics(readAnalyticsEvents(slug)),
    });
  }
  out.sort((a, b) => b.updatedAt - a.updatedAt);
  return out;
}

export function recordAnalyticsEvent(raw: unknown): { ok: true } | { ok: false; status: number; error: string } {
  const parsed = sanitizeAnalyticsEvent(raw);
  if (!parsed) {
    return { ok: false, status: 400, error: 'Evento de estatística inválido.' };
  }
  const meta = readPublishedAppMeta(parsed.slug);
  if (!meta) {
    return { ok: false, status: 404, error: 'Aplicação publicada não encontrada.' };
  }
  const events = readAnalyticsEvents(parsed.slug);
  events.push(parsed.event);
  const trimmed = events.length > MAX_ANALYTICS_EVENTS ? events.slice(-MAX_ANALYTICS_EVENTS) : events;
  writeAtomic(getAnalyticsPath(parsed.slug), JSON.stringify(trimmed));
  return { ok: true };
}

export function getPublishedAppAnalytics(
  slug: string,
  ownerSessionId: string
): { ok: true; app: PublishedAppMeta; stats: PublishedAnalyticsSummary } | { ok: false; status: number; error: string } {
  const meta = readPublishedAppMeta(slug);
  if (!meta) {
    return { ok: false, status: 404, error: 'Aplicação publicada não encontrada.' };
  }
  if (meta.ownerSessionId !== ownerSessionId) {
    return { ok: false, status: 403, error: 'Sem permissão para ver as estatísticas deste projeto.' };
  }
  return {
    ok: true,
    app: meta,
    stats: aggregateAnalytics(readAnalyticsEvents(slug)),
  };
}

export function unpublishStudioApp(
  slug: string,
  ownerSessionId: string
): { ok: true } | { ok: false; status: number; error: string } {
  const meta = readPublishedAppMeta(slug);
  if (!meta) {
    return { ok: false, status: 404, error: 'Aplicação publicada não encontrada.' };
  }
  if (meta.ownerSessionId !== ownerSessionId) {
    return { ok: false, status: 403, error: 'Sem permissão para despublicar este projeto.' };
  }
  for (const p of [getAppMetaPath(slug), getAppHtmlPath(slug), getAnalyticsPath(slug)]) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // ignore cleanup failures
    }
  }
  return { ok: true };
}

// ============================================================================
// Session-scoped persistent backend data store (.morph-published/data/)
// ============================================================================

interface StoredProjectDataFile {
  projectId: string;
  ownerSessionId: string;
  updatedAt: number;
  storage: StudioStorageSnapshot;
}

function getProjectDataPath(projectId: string): string {
  return path.join(PROJECT_DATA_DIR, `${projectId}.json`);
}

function readRawProjectDataFile(projectId: string): StoredProjectDataFile | null {
  if (!isValidStudioProjectId(projectId)) return null;
  const filePath = getProjectDataPath(projectId);
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<StoredProjectDataFile>;
    if (!parsed || typeof parsed !== 'object') return null;
    const cleanStorage = sanitizeStorageSnapshot(parsed.storage ?? {}, STUDIO_STORAGE_MAX_BYTES) || {};
    return {
      projectId: String(parsed.projectId || projectId),
      ownerSessionId: String(parsed.ownerSessionId || 'default'),
      updatedAt: Number(parsed.updatedAt) || 0,
      storage: cleanStorage,
    };
  } catch {
    return null;
  }
}

export function readStudioProjectData(
  projectId: string,
  ownerSessionId: string
):
  | { ok: true; projectId: string; updatedAt: number; storage: StudioStorageSnapshot }
  | { ok: false; status: number; error: string } {
  const cleanId = String(projectId || '').trim();
  if (!isValidStudioProjectId(cleanId)) {
    return { ok: false, status: 400, error: 'Identificador de projeto inválido.' };
  }
  const cleanOwner = String(ownerSessionId || 'default').trim() || 'default';
  const existing = readRawProjectDataFile(cleanId);
  if (!existing) {
    return { ok: true, projectId: cleanId, updatedAt: 0, storage: {} };
  }
  if (existing.ownerSessionId !== cleanOwner) {
    return { ok: false, status: 403, error: 'Sem permissão para aceder aos dados deste projeto.' };
  }
  return {
    ok: true,
    projectId: cleanId,
    updatedAt: existing.updatedAt,
    storage: existing.storage,
  };
}

export function writeStudioProjectData(params: {
  projectId: string;
  ownerSessionId: string;
  storage: unknown;
  explicitClear?: boolean;
  removedKeys?: unknown;
}):
  | { ok: true; projectId: string; updatedAt: number; storage: StudioStorageSnapshot }
  | { ok: false; status: number; error: string } {
  const cleanId = String(params.projectId || '').trim();
  if (!isValidStudioProjectId(cleanId)) {
    return { ok: false, status: 400, error: 'Identificador de projeto inválido.' };
  }
  const cleanOwner = String(params.ownerSessionId || 'default').trim() || 'default';
  const incoming = sanitizeStorageSnapshot(params.storage, STUDIO_STORAGE_MAX_BYTES);
  if (!incoming) {
    return { ok: false, status: 413, error: 'Os dados da aplicação excedem o limite de 256 KB ou têm formato inválido.' };
  }

  const existing = readRawProjectDataFile(cleanId);
  if (existing && existing.ownerSessionId !== cleanOwner) {
    return { ok: false, status: 403, error: 'Sem permissão para atualizar os dados deste projeto.' };
  }

  const removedKeys = Array.isArray(params.removedKeys)
    ? params.removedKeys.filter((k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 160)
    : [];

  const merged = mergeStoredStateSafely(existing?.storage ?? {}, incoming, {
    explicitClear: Boolean(params.explicitClear),
    removedKeys,
    maxBytes: STUDIO_STORAGE_MAX_BYTES,
  });

  const now = Date.now();
  const payload: StoredProjectDataFile = {
    projectId: cleanId,
    ownerSessionId: cleanOwner,
    updatedAt: now,
    storage: merged,
  };
  writeAtomic(getProjectDataPath(cleanId), JSON.stringify(payload));
  return {
    ok: true,
    projectId: cleanId,
    updatedAt: now,
    storage: merged,
  };
}

export function deleteStudioProjectData(
  projectId: string,
  ownerSessionId: string
): { ok: true } | { ok: false; status: number; error: string } {
  const cleanId = String(projectId || '').trim();
  if (!isValidStudioProjectId(cleanId)) {
    return { ok: false, status: 400, error: 'Identificador de projeto inválido.' };
  }
  const cleanOwner = String(ownerSessionId || 'default').trim() || 'default';
  const existing = readRawProjectDataFile(cleanId);
  if (!existing) return { ok: true };
  if (existing.ownerSessionId !== cleanOwner) {
    return { ok: false, status: 403, error: 'Sem permissão para apagar os dados deste projeto.' };
  }
  try {
    const filePath = getProjectDataPath(cleanId);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup failures
  }
  return { ok: true };
}

