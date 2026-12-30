import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { CodeProject } from '../types/agent';

export interface PublishedAppInfo {
  slug: string;
  projectId: string;
  title: string;
  runtime: string;
  version: number;
  publishedAt: number;
  updatedAt: number;
  fileCount: number;
  pageCount: number;
  routes: string[];
  sizeBytes: number;
  relativeUrl?: string;
  publicUrl?: string;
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

interface StudioPublishModalProps {
  project: CodeProject;
  resolvedFiles: Record<string, string>;
  entryFile: string;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onExportHtml: () => void;
  onPublishedChange?: (projectId: string, meta: PublishedAppInfo | null) => void;
  onClose: () => void;
}

function toPreviewSlug(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const StudioPublishModal: React.FC<StudioPublishModalProps> = ({
  project,
  resolvedFiles,
  entryFile,
  apiFetch,
  onExportHtml,
  onPublishedChange,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'publish' | 'analytics'>('publish');
  const [slugInput, setSlugInput] = useState<string>(() => toPreviewSlug(project.title));
  const [publishedApp, setPublishedApp] = useState<PublishedAppInfo | null>(null);
  const [publicUrl, setPublicUrl] = useState<string>('');
  const [stats, setStats] = useState<PublishedAnalyticsSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isRefreshingStats, setIsRefreshingStats] = useState<boolean>(false);
  const [isUnpublishing, setIsUnpublishing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const loadExistingForProject = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/studio/published');
      if (!res.ok) throw new Error('Falha ao consultar aplicações publicadas.');
      const data = await res.json();
      const apps = Array.isArray(data?.apps) ? data.apps : [];
      const match = apps.find((a: any) => a?.projectId === project.id);
      if (match) {
        setPublishedApp(match);
        setSlugInput(match.slug);
        setPublicUrl(match.publicUrl || `${window.location.origin}/p/${match.slug}`);
        setStats(match.stats || null);
        onPublishedChange?.(project.id, match);
      } else {
        setPublishedApp(null);
        setPublicUrl('');
        setStats(null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível verificar o estado de publicação.');
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch, project.id, onPublishedChange]);

  useEffect(() => {
    void loadExistingForProject();
  }, [loadExistingForProject]);

  const refreshStats = useCallback(
    async (slugOverride?: string) => {
      const targetSlug = slugOverride || publishedApp?.slug;
      if (!targetSlug) return;
      setIsRefreshingStats(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch(`/api/studio/analytics/${encodeURIComponent(targetSlug)}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error || 'Falha ao carregar estatísticas.');
        }
        const data = await res.json();
        if (data?.app) setPublishedApp(data.app);
        if (data?.stats) setStats(data.stats);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Não foi possível atualizar as estatísticas.');
      } finally {
        setIsRefreshingStats(false);
      }
    },
    [apiFetch, publishedApp?.slug]
  );

  const handlePublish = async () => {
    setIsPublishing(true);
    setErrorMsg(null);
    try {
      const cleanSlug = toPreviewSlug(slugInput) || toPreviewSlug(project.title);
      const res = await apiFetch('/api/studio/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          title: project.title,
          runtime: project.runtime,
          slug: cleanSlug || undefined,
          code: project.code,
          files: resolvedFiles,
          entryFile,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Falha ao publicar a aplicação.');
      }
      setPublishedApp(data.app);
      setSlugInput(data.app.slug);
      setPublicUrl(data.publicUrl || `${window.location.origin}/p/${data.app.slug}`);
      onPublishedChange?.(project.id, data.app);
      await refreshStats(data.app.slug);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível publicar agora.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    if (!publishedApp) return;
    setIsUnpublishing(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/studio/published/${encodeURIComponent(publishedApp.slug)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Falha ao remover publicação.');
      }
      setPublishedApp(null);
      setPublicUrl('');
      setStats(null);
      onPublishedChange?.(project.id, null);
      setActiveTab('publish');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível despublicar.');
    } finally {
      setIsUnpublishing(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Fallback: keep link visible for manual copy
    }
  };

  const maxDailyView = Math.max(
    1,
    ...(stats?.dailyViews?.map((d) => d.views) || [1])
  );

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Publicar aplicação e ver estatísticas"
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#10151f] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-semibold text-slate-900 dark:text-white truncate">
                {project.title}
              </h2>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                {publishedApp
                  ? `Publicada · versão ${publishedApp.version} · ${publishedApp.pageCount} página(s)`
                  : 'Publica o site num endereço real com estatísticas'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer"
            aria-label="Fechar janela de publicação"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 sm:px-5 border-b border-slate-200 dark:border-white/10 flex items-center gap-5">
          <button
            type="button"
            onClick={() => setActiveTab('publish')}
            className={`py-2.5 text-[12.5px] font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'publish'
                ? 'border-emerald-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Publicar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('analytics');
              if (publishedApp) void refreshStats(publishedApp.slug);
            }}
            className={`py-2.5 text-[12.5px] font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'analytics'
                ? 'border-emerald-500 text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Estatísticas</span>
            {stats && stats.totalViews > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {stats.totalViews}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-[12.5px] text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400 text-[12.5px]">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
              <span>A verificar estado de publicação...</span>
            </div>
          ) : activeTab === 'publish' ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="studio-publish-slug"
                  className="block text-[12px] font-medium text-slate-700 dark:text-slate-300"
                >
                  Endereço público da aplicação
                </label>
                <div className="flex items-center rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#090d14] overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/40">
                  <span className="px-3 py-2 text-[12px] font-mono text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-white/10 shrink-0">
                    /p/
                  </span>
                  <input
                    id="studio-publish-slug"
                    type="text"
                    value={slugInput}
                    onChange={(e) => setSlugInput(toPreviewSlug(e.target.value))}
                    placeholder="minha-app"
                    className="flex-1 min-w-0 px-3 py-2 bg-transparent text-[13px] font-mono text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              {publishedApp && publicUrl && (
                <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/8 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Aplicação online e a registar estatísticas reais
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-emerald-700/80 dark:text-emerald-300/80">
                      v{publishedApp.version} · {formatBytes(publishedApp.sizeBytes)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={publicUrl}
                      aria-label="URL público publicado"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0b1018] border border-slate-200 dark:border-white/10 text-[12px] font-mono text-slate-800 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#171d29] hover:bg-slate-100 dark:hover:bg-white/10 text-[12px] font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUrl ? 'Copiado' : 'Copiar'}</span>
                    </button>
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir</span>
                    </a>
                  </div>
                  {publishedApp.routes.length > 0 && (
                    <div className="text-[11.5px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500 dark:text-slate-400">Rotas ligadas:</span>
                      {publishedApp.routes.slice(0, 8).map((r) => (
                        <code
                          key={r}
                          className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-white/10 font-mono text-[11px]"
                        >
                          {r}
                        </code>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handlePublish()}
                    disabled={isPublishing}
                    className="min-h-[38px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isPublishing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                    <span>
                      {isPublishing
                        ? 'A publicar...'
                        : publishedApp
                          ? 'Atualizar publicação'
                          : 'Publicar agora'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportHtml}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar HTML</span>
                  </button>
                </div>

                {publishedApp && (
                  <button
                    type="button"
                    onClick={() => void handleUnpublish()}
                    disabled={isUnpublishing}
                    className="min-h-[36px] px-2.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {isUnpublishing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>Despublicar</span>
                  </button>
                )}
              </div>

              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-200 dark:border-white/10 pt-3">
                Ao publicar, a aplicação ganha um endereço real (<code className="font-mono">/p/{slugInput || 'minha-app'}</code>) acessível diretamente no navegador, com recolha automática de visitas, visitantes únicos, páginas mais vistas, cliques em botões e erros JavaScript. Para alojar num domínio próprio externo, usa <strong>Exportar HTML</strong>.
              </p>
            </>
          ) : !publishedApp ? (
            <div className="py-10 text-center space-y-3">
              <BarChart3 className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500" />
              <div className="space-y-1">
                <p className="text-[13.5px] font-medium text-slate-800 dark:text-slate-200">
                  Ainda não publicaste este projeto
                </p>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">
                  Publica primeiro na aba <strong>Publicar</strong> para começar a registar visitas, cliques e erros reais.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('publish')}
                className="min-h-[36px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Ir para Publicar
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-slate-500 dark:text-slate-400">
                  Dados reais recolhidos de <code className="font-mono">/p/{publishedApp.slug}</code>
                </span>
                <button
                  type="button"
                  onClick={() => void refreshStats(publishedApp.slug)}
                  disabled={isRefreshingStats}
                  className="min-h-[30px] px-2.5 rounded-lg border border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-[12px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingStats ? 'animate-spin' : ''}`} />
                  <span>Atualizar</span>
                </button>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018]">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Globe className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Visitas</span>
                  </div>
                  <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {stats?.totalViews ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018]">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <Users className="w-3.5 h-3.5 text-blue-500" />
                    <span>Únicos</span>
                  </div>
                  <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {stats?.uniqueVisitors ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018]">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <MousePointerClick className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Cliques</span>
                  </div>
                  <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {stats?.totalClicks ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018]">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <AlertTriangle className={`w-3.5 h-3.5 ${(stats?.totalErrors ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`} />
                    <span>Erros JS</span>
                  </div>
                  <div className="mt-1 text-[20px] font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                    {stats?.totalErrors ?? 0}
                  </div>
                </div>
              </div>

              {/* 7-day Visits Chart */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018] space-y-2.5">
                <div className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">
                  Visitas nos últimos 7 dias
                </div>
                <div className="h-24 flex items-end gap-2">
                  {(stats?.dailyViews || []).map((day) => (
                    <div key={day.date} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {day.views > 0 ? day.views : ''}
                      </span>
                      <div
                        className="w-full max-w-[28px] rounded-t bg-emerald-500/80 transition-all"
                        style={{ height: `${Math.max(4, Math.round((day.views / maxDailyView) * 68))}%` }}
                      />
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {day.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Pages & Top Clicks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018] space-y-2">
                  <div className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">
                    Páginas mais vistas
                  </div>
                  {(stats?.topPages || []).length === 0 ? (
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">Sem visitas ainda.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {stats!.topPages.slice(0, 5).map((p) => (
                        <div key={p.page} className="flex items-center justify-between gap-2 text-[12px]">
                          <code className="font-mono text-slate-700 dark:text-slate-300 truncate">{p.page}</code>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">{p.views}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018] space-y-2">
                  <div className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">
                    Ações mais clicadas
                  </div>
                  {(stats?.topClicks || []).length === 0 ? (
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">Sem cliques ainda.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {stats!.topClicks.slice(0, 5).map((c) => (
                        <div key={c.label} className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="text-slate-700 dark:text-slate-300 truncate">{c.label}</span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">{c.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent Errors */}
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b1018] space-y-2">
                <div className="text-[12px] font-semibold text-slate-800 dark:text-slate-200">
                  Erros recentes
                </div>
                {(stats?.recentErrors || []).length === 0 ? (
                  <p className="text-[11.5px] text-emerald-600 dark:text-emerald-400">
                    Sem erros JavaScript registados.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {stats!.recentErrors.slice(0, 4).map((er, idx) => (
                      <div key={idx} className="text-[11.5px] text-rose-600 dark:text-rose-300 flex items-start justify-between gap-2">
                        <span className="truncate">{er.message}</span>
                        <code className="font-mono text-[10.5px] text-slate-500 shrink-0">{er.page}</code>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
