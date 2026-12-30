import React, { useState } from 'react';
import {
  Plug,
  HardDrive,
  FileText,
  Calendar,
  Mail,
  CheckCircle2,
  RefreshCw,
  X,
  Plus,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import type { WorkspaceConnectorPrefs } from '../types/agent';

interface ChatConnectorsPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  connectors: WorkspaceConnectorPrefs;
  hasLiveToken: boolean;
  isConnecting: boolean;
  onConnectGoogle: (preferredEmail?: string) => void;
  onToggleConnector: (service: 'drive' | 'docs' | 'calendar' | 'gmail', enabled: boolean) => void;
  onQuickPrompt: (prompt: string) => void;
  onCreateNewDoc: () => void;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

interface PreviewData {
  driveFiles?: Array<{ id: string; name: string; webViewLink?: string }>;
  docsList?: Array<{ id: string; title: string; webViewLink?: string }>;
  calendarEvents?: Array<{ id: string; summary: string; start: string }>;
  gmailMessages?: Array<{ id: string; subject: string; from: string }>;
}

export const ChatConnectorsPopover: React.FC<ChatConnectorsPopoverProps> = ({
  isOpen,
  onClose,
  connectors,
  hasLiveToken,
  isConnecting,
  onConnectGoogle,
  onToggleConnector,
  onQuickPrompt,
  onCreateNewDoc,
  apiFetch,
}) => {
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);

  if (!isOpen) return null;

  const services: Array<{
    key: 'drive' | 'docs' | 'calendar' | 'gmail';
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    quickPrompt: string;
    quickLabel: string;
  }> = [
    {
      key: 'drive',
      label: 'Google Drive',
      desc: 'Ler, pesquisar e guardar ficheiros',
      icon: HardDrive,
      quickPrompt: 'Lista os meus ficheiros mais recentes no Google Drive.',
      quickLabel: 'Ver Drive',
    },
    {
      key: 'docs',
      label: 'Google Docs',
      desc: 'Ler, criar e atualizar documentos',
      icon: FileText,
      quickPrompt: 'Lista os meus documentos recentes no Google Docs.',
      quickLabel: 'Ver Docs',
    },
    {
      key: 'calendar',
      label: 'Google Calendar',
      desc: 'Consultar agenda e marcar reuniões',
      icon: Calendar,
      quickPrompt: 'O que tenho agendado na minha Google Agenda nos próximos dias?',
      quickLabel: 'Agenda',
    },
    {
      key: 'gmail',
      label: 'Gmail',
      desc: 'Ler caixa de entrada e enviar e-mails',
      icon: Mail,
      quickPrompt: 'Mostra os meus e-mails mais recentes no Gmail.',
      quickLabel: 'Ler Gmail',
    },
  ];

  const handleFetchPreview = async () => {
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await apiFetch('/api/workspace/connectors/preview?service=all');
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.requiresAuth) {
        setPreviewError('Autoriza a sessão Google acima para veres os dados em direto.');
        return;
      }
      if (!res.ok) {
        setPreviewError(data.error || 'Não foi possível carregar os dados.');
        return;
      }
      setPreviewData(data);
    } catch (err: any) {
      setPreviewError(err?.message || 'Erro de ligação.');
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div
      className="absolute bottom-full left-0 mb-2.5 w-[min(94vw,430px)] rounded-2xl bg-white dark:bg-[#1c1d21] border border-slate-200 dark:border-[#32343c] shadow-2xl z-40 overflow-hidden"
      role="dialog"
      aria-label="Conectores Google Workspace"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2c2e36] flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#222329]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Plug className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white truncate">
              Conectores Google Workspace
            </h3>
            <p className="text-[11.5px] text-slate-500 dark:text-neutral-400 truncate">
              {connectors.email
                ? `Conta guardada: ${connectors.email}`
                : 'Ligação permanente na tua conta'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-[#2d2f38] cursor-pointer"
          aria-label="Fechar conectores"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* OAuth Status Banner */}
      <div className="p-3.5 border-b border-slate-200 dark:border-[#2c2e36] bg-white dark:bg-[#17181c] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                hasLiveToken
                  ? 'bg-emerald-500'
                  : connectors.email
                  ? 'bg-amber-400'
                  : 'bg-slate-400'
              }`}
            />
            <span className="text-xs font-medium text-slate-700 dark:text-neutral-200 truncate">
              {hasLiveToken
                ? 'Sessão OAuth ativa neste ecrã'
                : connectors.email
                ? 'Sessão aguardando renovação de 1 clique'
                : 'Nenhuma conta Google ligada ainda'}
            </span>
          </div>

          <button
            type="button"
            disabled={isConnecting}
            onClick={() => onConnectGoogle(connectors.email || undefined)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer"
          >
            {isConnecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : hasLiveToken ? (
              <RefreshCw className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>
              {hasLiveToken
                ? 'Trocar Conta'
                : connectors.email
                ? 'Ativar Sessão'
                : 'Ligar Conta Google'}
            </span>
          </button>
        </div>

        {hasLiveToken && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingPreview}
              onClick={handleFetchPreview}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#25262d] hover:bg-slate-200 dark:hover:bg-[#2f313a] text-xs font-semibold text-slate-800 dark:text-neutral-100 cursor-pointer"
            >
              {loadingPreview ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-emerald-500" />
              )}
              <span>Ver Dados em Direto</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onCreateNewDoc();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Google Doc</span>
            </button>
          </div>
        )}
      </div>

      {/* Permanent Toggle List */}
      <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
        {services.map((svc) => {
          const Icon = svc.icon;
          const active = connectors[svc.key];
          return (
            <div
              key={svc.key}
              className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#23242b] border border-slate-200 dark:border-[#30323b] flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-200 dark:bg-[#2d2f38] text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                    {svc.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                    {svc.desc}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {active && (
                  <button
                    type="button"
                    onClick={() => {
                      onQuickPrompt(svc.quickPrompt);
                      onClose();
                    }}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-[#2d2f37] hover:bg-slate-200 dark:hover:bg-[#383a44] border border-slate-200 dark:border-[#3c3e48] text-[11px] font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer"
                  >
                    {svc.quickLabel}
                  </button>
                )}

                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label={`Alternar ${svc.label}`}
                  onClick={() => onToggleConnector(svc.key, !active)}
                  className={`w-10 h-5.5 rounded-full transition-colors relative cursor-pointer ${
                    active ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-[#3a3c46]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform absolute top-[3px] ${
                      active ? 'translate-x-[21px]' : 'translate-x-[3px]'
                    }`}
                  />
                </button>
              </div>
            </div>
          );
        })}

        {previewError && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
            {previewError}
          </div>
        )}

        {previewData && (
          <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#17181c] border border-slate-200 dark:border-[#2c2e36] space-y-2.5 text-xs">
            {previewData.docsList && previewData.docsList.length > 0 && (
              <div>
                <div className="font-semibold text-slate-800 dark:text-neutral-200 mb-1">
                  Google Docs Recentes
                </div>
                <div className="space-y-1">
                  {previewData.docsList.slice(0, 3).map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-neutral-400">
                      <span className="truncate">{d.title}</span>
                      {d.webViewLink && (
                        <a
                          href={d.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5 shrink-0"
                        >
                          Abrir <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewData.driveFiles && previewData.driveFiles.length > 0 && (
              <div>
                <div className="font-semibold text-slate-800 dark:text-neutral-200 mb-1">
                  Google Drive
                </div>
                <div className="space-y-1">
                  {previewData.driveFiles.slice(0, 3).map((f) => (
                    <div key={f.id} className="truncate text-slate-600 dark:text-neutral-400">
                      • {f.name}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewData.calendarEvents && previewData.calendarEvents.length > 0 && (
              <div>
                <div className="font-semibold text-slate-800 dark:text-neutral-200 mb-1">
                  Agenda (Próximos 7 dias)
                </div>
                <div className="space-y-1">
                  {previewData.calendarEvents.slice(0, 3).map((ev) => (
                    <div key={ev.id} className="truncate text-slate-600 dark:text-neutral-400">
                      • {ev.summary} ({ev.start.slice(0, 16).replace('T', ' ')})
                    </div>
                  ))}
                </div>
              </div>
            )}

            {previewData.gmailMessages && previewData.gmailMessages.length > 0 && (
              <div>
                <div className="font-semibold text-slate-800 dark:text-neutral-200 mb-1">
                  Gmail Recente
                </div>
                <div className="space-y-1">
                  {previewData.gmailMessages.slice(0, 3).map((m) => (
                    <div key={m.id} className="truncate text-slate-600 dark:text-neutral-400">
                      • {m.subject}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
