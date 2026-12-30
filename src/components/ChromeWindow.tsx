import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Globe,
  Loader2,
  X,
  Plus,
  EyeOff,
  Star,
  Sparkles,
  BookOpen,
  History,
  Download,
  Moon,
  PauseCircle,
  Search,
  Trash2,
  MoreVertical,
  Settings,
  Monitor,
  HelpCircle,
  Pencil,
  ShieldCheck,
  PlusSquare,
  Check,
  Maximize2,
  Minimize2,
  ChevronUp,
  ChevronDown,
  ExternalLink,
} from 'lucide-react';
import {
  AgentState,
  BookmarkItem,
  BrowserDownloadItem,
  BrowserObservation,
  BrowserPrefs,
  HistoryEntry,
  NavigationTimelineStep,
  SearchEngineId,
} from '../types/agent';
import type { SettingsSectionId } from './SettingsModal';

interface ChromeWindowProps {
  observation: BrowserObservation | null;
  timelineSteps: NavigationTimelineStep[];
  agentState: AgentState;
  objective?: string;
  sessionId?: string;
  bookmarks?: BookmarkItem[];
  history?: HistoryEntry[];
  downloads?: BrowserDownloadItem[];
  browserPrefs?: BrowserPrefs;
  onNavigate?: (url: string) => void;
  onBack?: () => void;
  onForward?: () => void;
  onReload?: () => void;
  onScroll?: (direction: 'up' | 'down') => void;
  onClickElement?: (elementId: string) => void;
  onTypeElement?: (elementId: string, text: string, submit: boolean) => void;
  onSwitchTab?: (tabId: string) => void;
  onCreateTab?: (incognito?: boolean) => void;
  onCloseTab?: (tabId: string) => void;
  onHibernateTab?: (tabId: string) => void;
  onToggleBookmark?: (url: string, title: string) => void;
  onDeleteBookmark?: (id: string) => void;
  onClearHistory?: () => void;
  onAskAiAboutPage?: (prompt: string) => void;
  onOpenSettings?: (section?: SettingsSectionId) => void;
  onUpdateBrowserPrefs?: (patch: Partial<BrowserPrefs>) => Promise<void> | void;
  onClose?: () => void;
  onSolveCaptcha?: () => void;
  onOpenVerificationModal?: () => void;
  onViewportResize?: (viewport: { width: number; height: number }) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  isOpen?: boolean;
  initialLibrarySection?: 'bookmarks' | 'history' | 'downloads' | null;
  liveFocusTick?: number;
}

const SEARCH_ENGINE_URLS: Record<SearchEngineId, { label: string; build: (q: string) => string }> = {
  google: { label: 'Google', build: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  duckduckgo: { label: 'DuckDuckGo', build: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  bing: { label: 'Bing', build: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  brave: { label: 'Brave', build: (q) => `https://search.brave.com/search?q=${encodeURIComponent(q)}` },
};

function resolveOmniboxTarget(raw: string, engine: SearchEngineId): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'about:blank';
  if (trimmed === 'about:blank') return 'about:blank';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (!trimmed.includes(' ') && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  const builder = SEARCH_ENGINE_URLS[engine] || SEARCH_ENGINE_URLS.google;
  return builder.build(trimmed);
}

export const ChromeWindow: React.FC<ChromeWindowProps> = ({
  observation,
  timelineSteps,
  agentState,
  sessionId = 'default',
  bookmarks = [],
  history = [],
  downloads = [],
  browserPrefs,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onScroll,
  onSwitchTab,
  onCreateTab,
  onCloseTab,
  onHibernateTab,
  onToggleBookmark,
  onDeleteBookmark,
  onClearHistory,
  onAskAiAboutPage,
  onOpenSettings,
  onUpdateBrowserPrefs,
  onClose,
  onViewportResize,
  isExpanded = false,
  onToggleExpand,
  isOpen = true,
  initialLibrarySection = null,
  liveFocusTick = 0,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const [addressInput, setAddressInput] = useState('');
  const [startSearchInput, setStartSearchInput] = useState('');
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [librarySection, setLibrarySection] = useState<'bookmarks' | 'history' | 'downloads' | null>(
    initialLibrarySection
  );

  useEffect(() => {
    if (!isQuickMenuOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(ev.target as Node)) {
        setIsQuickMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isQuickMenuOpen]);

  useEffect(() => {
    if (initialLibrarySection) setLibrarySection(initialLibrarySection);
  }, [initialLibrarySection]);

  useEffect(() => {
    if (liveFocusTick > 0) {
      setLibrarySection(null);
      setIsQuickMenuOpen(false);
    }
  }, [liveFocusTick]);

  useEffect(() => {
    const url = observation?.url || '';
    setAddressInput(url === 'about:blank' ? '' : url);
  }, [observation?.url, observation?.activeTabId]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !onViewportResize || !isOpen) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const reportSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w >= 200 && h >= 200) {
        onViewportResize({ width: w, height: h });
      }
    };

    const observer = new ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(reportSize, 120);
    });
    observer.observe(el);
    const rafId = requestAnimationFrame(reportSize);

    return () => {
      cancelAnimationFrame(rafId);
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, [onViewportResize, isOpen]);

  const isRunning =
    agentState !== 'IDLE' && agentState !== 'COMPLETED' && agentState !== 'FAILED';

  const latestActiveStep =
    timelineSteps.find((s) => s.status === 'in_progress') ||
    timelineSteps[timelineSteps.length - 1];

  const activeHighlightId =
    latestActiveStep?.highlightElementId || observation?.lastAction?.elementId;

  const tabs = observation?.tabs || [];
  const activeTab = tabs.find((t) => t.id === observation?.activeTabId) || tabs[0];

  const displayTitle = activeTab?.title || observation?.title || 'Nova Aba';
  const displayUrl = observation?.url || activeTab?.url || 'about:blank';
  const isStartPage = !displayUrl || displayUrl === 'about:blank';
  const isIncognito = Boolean(activeTab?.incognito || observation?.incognito);

  const searchEngine: SearchEngineId = browserPrefs?.searchEngine || 'google';
  const tabLayout = browserPrefs?.tabLayout || 'list';
  const defaultZoomPercent = browserPrefs?.defaultZoomPercent ?? 100;
  const desktopSiteMode = Boolean(browserPrefs?.desktopSiteMode);
  const showZoomInMenu = browserPrefs?.showZoomInMenu !== false;
  const homePageEnabled = browserPrefs?.homePageEnabled !== false;
  const homeShortcuts =
    browserPrefs?.homeShortcuts && browserPrefs.homeShortcuts.length > 0
      ? browserPrefs.homeShortcuts
      : [
          { id: 's1', label: 'Google', url: 'https://www.google.com' },
          { id: 's2', label: 'Wikipedia', url: 'https://pt.wikipedia.org' },
          { id: 's3', label: 'YouTube', url: 'https://www.youtube.com' },
          { id: 's4', label: 'GitHub', url: 'https://github.com' },
        ];
  const isBookmarked =
    !isStartPage && bookmarks.some((b) => b.url.replace(/\/$/, '') === displayUrl.replace(/\/$/, ''));

  const iframeSrc = (() => {
    const params = new URLSearchParams();
    params.set('sessionId', sessionId);
    if (activeTab?.id) params.set('tabId', activeTab.id);
    if (activeHighlightId) params.set('highlightId', activeHighlightId);
    const liveTs = Math.max(
      observation?.timestamp || 0,
      observation?.lastAction?.timestamp || 0,
      latestActiveStep?.timestamp || 0
    );
    params.set('t', String(liveTs));
    return `/api/browser/render?${params.toString()}`;
  })();

  return (
    <div className="flex flex-col h-full w-full overflow-hidden border-l border-slate-200 dark:border-[#2a2a30] bg-white dark:bg-[#121215] text-slate-900 dark:text-[#ececec] font-sans">
      {/* 1. Tab Strip (List or Grid) */}
      <div className="px-2.5 pt-2 pb-1.5 border-b border-slate-200 dark:border-[#26262d] bg-slate-100/90 dark:bg-[#16161a] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-600 dark:text-neutral-300 tabular-nums">
            <span>
              {tabs.length} {tabs.length === 1 ? 'aba' : 'abas'}
            </span>
            {isIncognito && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-semibold">
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Privada</span>
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onCreateTab && (
              <>
                <button
                  type="button"
                  onClick={() => onCreateTab(false)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] font-semibold bg-white dark:bg-[#212127] hover:bg-slate-200 dark:hover:bg-[#2c2c34] border border-slate-200 dark:border-[#32323a] cursor-pointer"
                  title="Nova aba normal"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Nova Aba</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCreateTab(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] font-semibold bg-white dark:bg-[#212127] hover:bg-slate-200 dark:hover:bg-[#2c2c34] border border-slate-200 dark:border-[#32323a] cursor-pointer"
                  title="Nova aba privada / incógnito (sem guardar histórico nem cookies)"
                >
                  <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                  <span>Privada</span>
                </button>
              </>
            )}

            {onToggleExpand && (
              <button
                type="button"
                onClick={onToggleExpand}
                className="hidden md:inline-flex items-center justify-center p-1.5 rounded-lg text-slate-500 dark:text-neutral-400 hover:bg-slate-200 dark:hover:bg-[#25252c] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                title={isExpanded ? 'Reduzir navegador' : 'Expandir navegador em toda a largura'}
                aria-label={isExpanded ? 'Reduzir navegador' : 'Expandir navegador'}
              >
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-500 dark:text-neutral-400 hover:bg-slate-200 dark:hover:bg-[#25252c] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                title="Fechar navegador"
                aria-label="Fechar navegador"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Tabs List or Grid */}
        {tabs.length > 0 && (
          <div
            className={
              tabLayout === 'grid' && tabs.length > 1
                ? 'grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pb-0.5'
                : 'flex items-center gap-1.5 overflow-x-auto pb-0.5'
            }
          >
            {tabs.map((tab) => {
              const active = tab.id === activeTab?.id;
              return (
                <div
                  key={tab.id}
                  onClick={() => onSwitchTab?.(tab.id)}
                  className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer border transition-colors min-w-0 ${
                    tabLayout === 'grid' && tabs.length > 1 ? 'w-full' : 'max-w-[180px] shrink-0'
                  } ${
                    active
                      ? tab.incognito
                        ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-400/60 text-amber-950 dark:text-amber-100 font-semibold'
                        : 'bg-white dark:bg-[#24242b] border-emerald-500/60 text-slate-900 dark:text-white font-semibold'
                      : 'bg-slate-50/70 dark:bg-[#1a1a20] border-slate-200 dark:border-[#2a2a32] text-slate-600 dark:text-neutral-300 hover:bg-white dark:hover:bg-[#212127]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {tab.incognito ? (
                      <EyeOff className="w-3 h-3 text-amber-500 shrink-0" />
                    ) : tab.hibernated ? (
                      <PauseCircle className="w-3 h-3 text-sky-400 shrink-0" />
                    ) : tab.isLoading ? (
                      <Loader2 className="w-3 h-3 text-emerald-500 animate-spin shrink-0" />
                    ) : (
                      <Globe className="w-3 h-3 text-emerald-500 shrink-0" />
                    )}
                    <span className="truncate text-[13px] font-medium">
                      {tab.hibernated ? `[Suspensa] ${tab.title || 'Aba'}` : tab.title || 'Nova Aba'}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {!active && !tab.hibernated && onHibernateTab && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onHibernateTab(tab.id);
                        }}
                        className="p-0.5 rounded opacity-60 hover:opacity-100 hover:text-sky-400 cursor-pointer"
                        title="Poupar RAM (suspender aba)"
                        aria-label={`Suspender ${tab.title}`}
                      >
                        <Moon className="w-3 h-3" />
                      </button>
                    )}
                    {tabs.length > 1 && onCloseTab && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCloseTab(tab.id);
                        }}
                        className="p-0.5 rounded opacity-60 hover:opacity-100 hover:text-rose-500 cursor-pointer"
                        title="Fechar aba"
                        aria-label={`Fechar ${tab.title}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Navigation Bar & Omnibox */}
      <div className="px-2.5 py-2 border-b border-slate-200 dark:border-[#26262d] bg-white dark:bg-[#131317] flex items-center gap-1.5 shrink-0 relative">
        <button
          type="button"
          onClick={onBack}
          disabled={!observation?.canGoBack}
          className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#222228] disabled:opacity-35 cursor-pointer"
          title="Voltar atrás"
          aria-label="Voltar atrás"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onForward}
          disabled={!observation?.canGoForward}
          className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#222228] disabled:opacity-35 cursor-pointer"
          title="Avançar"
          aria-label="Avançar"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onReload}
          className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#222228] cursor-pointer"
          title="Recarregar página"
          aria-label="Recarregar página"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRunning || activeTab?.isLoading ? 'animate-spin text-emerald-500' : ''}`} />
        </button>

        {/* Omnibox */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const target = resolveOmniboxTarget(addressInput, searchEngine);
            onNavigate?.(target);
          }}
          className="flex-1 min-w-0 flex items-center bg-slate-100 dark:bg-[#1c1c22] border border-slate-200 dark:border-[#2e2e36] focus-within:border-emerald-500 rounded-xl px-2.5 py-1.5 gap-2"
        >
          <Globe className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder={`Escreve URL ou pesquisa no ${SEARCH_ENGINE_URLS[searchEngine].label}...`}
            className="flex-1 min-w-0 bg-transparent text-[13.5px] font-medium outline-none text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500"
          />
          {!isStartPage && displayUrl.startsWith('http') && (
            <a
              href={displayUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-0.5 text-slate-400 dark:text-neutral-400 hover:text-emerald-500 dark:hover:text-emerald-400 shrink-0"
              title="Abrir página real num separador externo"
              aria-label="Abrir página real"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {!isStartPage && onToggleBookmark && (
            <button
              type="button"
              onClick={() => onToggleBookmark(displayUrl, displayTitle)}
              className="p-0.5 cursor-pointer shrink-0"
              title={isBookmarked ? 'Remover dos favoritos' : 'Guardar nos favoritos'}
              aria-label="Favorito"
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  isBookmarked
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-slate-400 dark:text-neutral-400 hover:text-amber-400'
                }`}
              />
            </button>
          )}
        </form>

        {/* Ask AI Quick Button */}
        {!isStartPage && onAskAiAboutPage && (
          <button
            type="button"
            onClick={() =>
              onAskAiAboutPage(
                `Analisa e resume a página aberta neste momento (${displayTitle} - ${displayUrl}).`
              )
            }
            className="min-h-[38px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
            title="Pedir à IA para resumir ou explicar esta página"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">IA</span>
          </button>
        )}

        {/* Library Menu (Bookmarks / History / Downloads) */}
        <button
          type="button"
          onClick={() => {
            setLibrarySection((prev) => (prev ? null : 'bookmarks'));
          }}
          className={`min-h-[38px] px-2 rounded-lg flex items-center justify-center border cursor-pointer ${
            librarySection
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-slate-100 dark:bg-[#1e1e24] border-slate-200 dark:border-[#2e2e36] text-slate-700 dark:text-neutral-200'
          }`}
          title="Favoritos, Histórico e Downloads"
          aria-label="Biblioteca do Navegador"
        >
          <BookOpen className="w-4 h-4" />
        </button>

        {/* 3-Dot Browser Quick Menu */}
        <div ref={menuContainerRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setIsQuickMenuOpen((v) => !v)}
            className={`min-h-[38px] min-w-[36px] rounded-lg flex items-center justify-center border cursor-pointer transition-colors ${
              isQuickMenuOpen
                ? 'bg-[#2B2C2F] text-[#A8C7FA] border-[#A8C7FA]/50'
                : 'bg-slate-100 dark:bg-[#1e1e24] border-slate-200 dark:border-[#2e2e36] text-slate-700 dark:text-neutral-200 hover:bg-slate-200 dark:hover:bg-[#26262f]'
            }`}
            title="Mais opções"
            aria-label="Menu do navegador"
            aria-expanded={isQuickMenuOpen}
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {isQuickMenuOpen && (
            <div
              role="menu"
              aria-label="Menu rápido do navegador"
              className="absolute right-0 top-[calc(100%+6px)] z-50 w-[280px] max-w-[calc(100vw-24px)] rounded-[20px] bg-[#2B2C2F] text-[#E3E3E3] border border-white/10 shadow-2xl py-2 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  onOpenSettings?.('security_check');
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[#A8C7FA] leading-tight">
                    Verificação de segurança
                  </div>
                  <div className="text-[12px] text-[#9AA0A6] truncate mt-0.5">
                    Proteção máxima · Morph Browser
                  </div>
                </div>
                <ShieldCheck className="w-5 h-5 text-[#A8C7FA] shrink-0" />
              </button>

              <div className="border-t border-white/10 my-1" />

              {onCreateTab && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsQuickMenuOpen(false);
                      onCreateTab(false);
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
                  >
                    <PlusSquare className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                    <span>Novo separador</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsQuickMenuOpen(false);
                      onCreateTab(true);
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
                  >
                    <EyeOff className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                    <span>Novo separador anónimo</span>
                  </button>
                </>
              )}

              <div className="border-t border-white/10 my-1" />

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setLibrarySection('history');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <History className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span>Histórico</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  onOpenSettings?.('clear_browsing_data');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <Trash2 className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span>Eliminar dados de navegação</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setLibrarySection('downloads');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <Download className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span>Transferências</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  setLibrarySection('bookmarks');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <Star className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span>Marcadores</span>
              </button>

              <div className="border-t border-white/10 my-1" />

              <button
                type="button"
                onClick={async () => {
                  await onUpdateBrowserPrefs?.({ desktopSiteMode: !desktopSiteMode });
                  setIsQuickMenuOpen(false);
                  if (!isStartPage) {
                    onReload?.();
                  }
                }}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Monitor className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                  <span>Site para computador</span>
                </div>
                <span
                  className={`w-[18px] h-[18px] rounded-[4px] border flex items-center justify-center shrink-0 ${
                    desktopSiteMode
                      ? 'bg-[#A8C7FA] border-[#A8C7FA] text-[#062E6F]'
                      : 'border-[#9AA0A6]'
                  }`}
                >
                  {desktopSiteMode && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
              </button>

              {showZoomInMenu && (
                <div className="px-4 py-2 flex items-center justify-between gap-2 text-[14px]">
                  <span className="text-[#E3E3E3]">Zoom</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(75, defaultZoomPercent - 10);
                        void onUpdateBrowserPrefs?.({ defaultZoomPercent: next });
                      }}
                      className="w-7 h-7 rounded-full bg-[#3A3C40] hover:bg-[#4A4C52] text-[#E3E3E3] font-bold flex items-center justify-center cursor-pointer"
                      aria-label="Diminuir zoom"
                    >
                      −
                    </button>
                    <span className="w-11 text-center text-[13px] font-medium tabular-nums">
                      {defaultZoomPercent}%
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(175, defaultZoomPercent + 10);
                        void onUpdateBrowserPrefs?.({ defaultZoomPercent: next });
                      }}
                      className="w-7 h-7 rounded-full bg-[#3A3C40] hover:bg-[#4A4C52] text-[#E3E3E3] font-bold flex items-center justify-center cursor-pointer"
                      aria-label="Aumentar zoom"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              <div className="border-t border-white/10 my-1" />

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  onOpenSettings?.('main');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <Settings className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span>Definições</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  onOpenSettings?.('homepage');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <Pencil className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span className="truncate">Person. pág. Novo separador</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen(false);
                  onOpenSettings?.('security_check');
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[14px] hover:bg-[#34363A] transition-colors cursor-pointer"
              >
                <HelpCircle className="w-[18px] h-[18px] text-[#C4C7C5] shrink-0" />
                <span>Ajuda e segurança</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 3. Library Drawer (Bookmarks / History / Downloads) OR Active Page Viewport */}
      {librarySection ? (
        <div className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-[#121215] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#26262d] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5">
              {[
                { id: 'bookmarks' as const, label: `Favoritos (${bookmarks.length})`, Icon: Star },
                { id: 'history' as const, label: `Histórico (${history.length})`, Icon: History },
                { id: 'downloads' as const, label: `Downloads (${downloads.length})`, Icon: Download },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLibrarySection(id)}
                  className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                    librarySection === id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#1d1d22] border border-slate-200 dark:border-[#2e2e36]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setLibrarySection(null)}
              className="px-3 py-1.5 rounded-lg text-[13px] font-medium text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Voltar à Página
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {librarySection === 'bookmarks' &&
              (bookmarks.length === 0 ? (
                <div className="text-[13.5px] text-slate-500 dark:text-neutral-400 py-8 text-center">
                  Nenhum favorito guardado. Clica na estrela da barra de endereço em qualquer site.
                </div>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="p-3.5 rounded-xl bg-white dark:bg-[#1a1a20] border border-slate-200 dark:border-[#2c2c34] flex items-center justify-between gap-2 text-[13px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setLibrarySection(null);
                        onNavigate?.(bm.url);
                      }}
                      className="min-w-0 text-left flex-1 cursor-pointer"
                    >
                      <div className="font-semibold text-sm truncate">{bm.title}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                        {bm.folder ? `${bm.folder} · ` : ''}
                        {bm.url}
                      </div>
                    </button>
                    {onDeleteBookmark && (
                      <button
                        type="button"
                        onClick={() => onDeleteBookmark(bm.id)}
                        className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                        aria-label={`Remover ${bm.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              ))}

            {librarySection === 'history' && (
              <>
                {history.length > 0 && onClearHistory && (
                  <div className="flex justify-end pb-1">
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[13px] font-semibold cursor-pointer"
                    >
                      Limpar Histórico
                    </button>
                  </div>
                )}
                {history.length === 0 ? (
                  <div className="text-[13.5px] text-slate-500 dark:text-neutral-400 py-8 text-center">
                    Histórico vazio (abas privadas nunca são registadas).
                  </div>
                ) : (
                  history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setLibrarySection(null);
                        onNavigate?.(h.url);
                      }}
                      className="w-full p-3.5 rounded-xl bg-white dark:bg-[#1a1a20] border border-slate-200 dark:border-[#2c2c34] text-left text-[13px] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">{h.title}</div>
                        <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                          {h.url}
                        </div>
                      </div>
                      <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                        {new Date(h.visitedAt).toLocaleTimeString('pt-PT', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </button>
                  ))
                )}
              </>
            )}

            {librarySection === 'downloads' &&
              (downloads.length === 0 ? (
                <div className="text-[13.5px] text-slate-500 dark:text-neutral-400 py-8 text-center">
                  Nenhum download registado nesta sessão.
                </div>
              ) : (
                downloads.map((dl) => (
                  <div
                    key={dl.id}
                    className="p-3.5 rounded-xl bg-white dark:bg-[#1a1a20] border border-slate-200 dark:border-[#2c2c34] flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{dl.filename}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                        {dl.mimeType} · {dl.status === 'completed' ? 'Concluído' : dl.status}
                      </div>
                    </div>
                  </div>
                ))
              ))}
          </div>
        </div>
      ) : isStartPage ? (
        /* 4. Browser Start Page */
        <div
          ref={viewportRef}
          className={`flex-1 min-h-0 overflow-y-auto p-6 flex flex-col items-center justify-center relative text-slate-900 dark:text-[#ececec] ${
            browserPrefs?.wallpaper === 'aurora'
              ? 'bg-gradient-to-br from-slate-50 via-emerald-50 to-sky-50 dark:from-[#0b1318] dark:via-[#0d1c1e] dark:to-[#0f172a]'
              : browserPrefs?.wallpaper === 'nebula'
              ? 'bg-gradient-to-br from-slate-50 via-indigo-50 to-purple-50 dark:from-[#0d0d18] dark:via-[#171228] dark:to-[#0f1629]'
              : browserPrefs?.wallpaper === 'forest'
              ? 'bg-gradient-to-br from-slate-50 via-teal-50 to-emerald-50 dark:from-[#0a1410] dark:via-[#0d1f18] dark:to-[#111917]'
              : 'bg-slate-50 dark:bg-[#0d0d10]'
          }`}
        >
          {browserPrefs?.wallpaper &&
            (/^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(browserPrefs.wallpaper)) && (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-cover bg-center opacity-25 pointer-events-none"
                style={{ backgroundImage: `url("${browserPrefs.wallpaper.replace(/"/g, '')}")` }}
              />
            )}

          <div className="w-full max-w-lg space-y-6 relative z-10">
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-2 text-[13px] font-mono uppercase tracking-wider text-emerald-500 font-bold">
                {isIncognito ? (
                  <>
                    <EyeOff className="w-4 h-4 text-amber-400" />
                    <span className="text-amber-400">Navegação Privada Ativa</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-4 h-4" />
                    <span>Morph Browser AI</span>
                  </>
                )}
              </div>
              <h3 className="text-2xl font-extrabold tracking-tight">
                {isIncognito ? 'Sessão Isolada Sem Rastos' : 'Página Inicial Inteligente'}
              </h3>
              <p className="text-[13.5px] opacity-80">
                Pesquisa com {SEARCH_ENGINE_URLS[searchEngine].label}, abre qualquer site ou pede uma tarefa à IA.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!startSearchInput.trim()) return;
                const target = resolveOmniboxTarget(startSearchInput, searchEngine);
                setStartSearchInput('');
                onNavigate?.(target);
              }}
              className="flex items-center gap-2 bg-white/95 dark:bg-[#19191f]/95 border border-slate-200 dark:border-[#2f2f38] rounded-2xl p-2 shadow-xl text-slate-900 dark:text-white"
            >
              <Search className="w-4 h-4 text-emerald-500 ml-2 shrink-0" />
              <input
                type="text"
                value={startSearchInput}
                onChange={(e) => setStartSearchInput(e.target.value)}
                placeholder={`Pesquisar no ${SEARCH_ENGINE_URLS[searchEngine].label} ou introduzir URL...`}
                className="flex-1 min-w-0 bg-transparent text-[15px] outline-none placeholder:text-slate-400 dark:placeholder:text-neutral-500"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[13px] font-bold cursor-pointer"
              >
                Ir
              </button>
            </form>

            {/* Quick Home Shortcuts Grid */}
            {homePageEnabled && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-slate-500 dark:text-neutral-400">
                    Atalhos rápidos
                  </span>
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => onOpenSettings('homepage')}
                      className="text-xs font-medium text-emerald-600 dark:text-[#A8C7FA] hover:underline cursor-pointer"
                    >
                      Personalizar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {homeShortcuts.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => onNavigate?.(sc.url)}
                      className="p-3.5 rounded-xl bg-white/85 dark:bg-[#1a1a20]/90 hover:bg-white dark:hover:bg-[#23232b] border border-slate-200/80 dark:border-[#2e2e36] text-left transition-colors cursor-pointer text-slate-900 dark:text-white"
                    >
                      <div className="text-[13.5px] font-bold truncate">{sc.label}</div>
                      <div className="text-xs font-mono opacity-65 truncate mt-0.5">
                        {sc.url.replace(/^https?:\/\//, '')}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* 5. Live Chromium Rendered Page Viewport */
        <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#0f1117]">
          <div
            ref={viewportRef}
            className="flex-1 min-h-0 relative overflow-hidden bg-white dark:bg-[#0f1117]"
          >
            <iframe
              src={iframeSrc}
              title="Visualização da Aba Ativa"
              className="w-full h-full border-0 block"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
          </div>
          <div className="shrink-0 px-3 py-1.5 border-t border-slate-200 dark:border-[#26262d] bg-slate-50 dark:bg-[#141418] flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-neutral-300">
            <span className="truncate font-medium">
              {displayTitle}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] tabular-nums opacity-75">
                {observation?.scrollPosition?.percentage ?? 0}%
              </span>
              {onScroll && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onScroll('up')}
                    className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-[#26262f] cursor-pointer"
                    title="Rolar para cima"
                    aria-label="Rolar página para cima"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onScroll('down')}
                    className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-[#26262f] cursor-pointer"
                    title="Rolar para baixo"
                    aria-label="Rolar página para baixo"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {onToggleExpand && (
                <button
                  type="button"
                  onClick={onToggleExpand}
                  className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#202026] border border-slate-200 dark:border-[#2f2f38] hover:border-emerald-500 text-[11px] font-medium cursor-pointer"
                  title={isExpanded ? 'Reduzir largura do navegador' : 'Expandir largura do navegador'}
                >
                  {isExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                  <span>{isExpanded ? 'Reduzir' : 'Expandir'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
