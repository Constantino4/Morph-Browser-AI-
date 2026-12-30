export interface TabLike {
  id: string;
  url?: string;
  title?: string;
  hibernated?: boolean;
}

export interface ChatBrowsingLike {
  waitingForUser?: { url?: string } | null;
  steps?: Array<{ url?: string; status?: string }> | null;
  sources?: Array<{ url?: string }> | null;
  quotes?: Array<{ sourceUrl?: string }> | null;
}

export function isRealWebUrl(url?: string | null): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  return /^https?:\/\/[^\s/]+/i.test(trimmed);
}

function normalizeUrlForCompare(url: string): string {
  return url.trim().replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();
}

function extractHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function resolveTargetTabForVisualizar(params: {
  tabs: TabLike[];
  activeTabId?: string | null;
  preferredTabId?: string | null;
  preferredUrl?: string | null;
}): string | null {
  const tabs = Array.isArray(params.tabs) ? params.tabs : [];
  if (tabs.length === 0) return params.preferredTabId || params.activeTabId || null;

  // 1. Exact preferredTabId if it exists
  if (params.preferredTabId) {
    const byId = tabs.find((t) => t.id === params.preferredTabId);
    if (byId) return byId.id;
  }

  // 2. Match preferredUrl (exact normalized URL first, then same hostname)
  if (isRealWebUrl(params.preferredUrl)) {
    const targetNorm = normalizeUrlForCompare(params.preferredUrl!);
    const exactMatch = tabs.find(
      (t) => isRealWebUrl(t.url) && normalizeUrlForCompare(t.url!) === targetNorm
    );
    if (exactMatch) return exactMatch.id;

    const targetHost = extractHost(params.preferredUrl!);
    if (targetHost) {
      const hostMatch = [...tabs]
        .reverse()
        .find((t) => isRealWebUrl(t.url) && extractHost(t.url!) === targetHost);
      if (hostMatch) return hostMatch.id;
    }
  }

  // 3. Keep activeTabId if it already holds a real web URL
  if (params.activeTabId) {
    const active = tabs.find((t) => t.id === params.activeTabId);
    if (active && isRealWebUrl(active.url)) {
      return active.id;
    }
  }

  // 4. Most recent tab that actually has a real web URL (never strand user on about:blank)
  const latestRealTab = [...tabs].reverse().find((t) => isRealWebUrl(t.url));
  if (latestRealTab) return latestRealTab.id;

  return params.activeTabId || tabs[0]?.id || null;
}

export function extractPreferredUrlFromBrowsing(browsing?: ChatBrowsingLike | null): string | undefined {
  if (!browsing) return undefined;
  if (isRealWebUrl(browsing.waitingForUser?.url)) {
    return browsing.waitingForUser!.url!.trim();
  }
  const steps = Array.isArray(browsing.steps) ? browsing.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    if (isRealWebUrl(steps[i]?.url)) {
      return steps[i]!.url!.trim();
    }
  }
  const sources = Array.isArray(browsing.sources) ? browsing.sources : [];
  for (let i = sources.length - 1; i >= 0; i--) {
    if (isRealWebUrl(sources[i]?.url)) {
      return sources[i]!.url!.trim();
    }
  }
  const quotes = Array.isArray(browsing.quotes) ? browsing.quotes : [];
  for (let i = quotes.length - 1; i >= 0; i--) {
    if (isRealWebUrl(quotes[i]?.sourceUrl)) {
      return quotes[i]!.sourceUrl!.trim();
    }
  }
  return undefined;
}
