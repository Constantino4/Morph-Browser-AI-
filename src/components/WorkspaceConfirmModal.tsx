import React, { useState, useEffect } from 'react';
import {
  Mail,
  Calendar,
  FolderPlus,
  CheckSquare,
  ShieldAlert,
  X,
  Check,
  Loader2,
  Trash2,
  FileText,
} from 'lucide-react';
import type { WorkspaceConfirmPayload } from '../types/agent';

interface WorkspaceConfirmModalProps {
  request: WorkspaceConfirmPayload | null;
  isSubmitting?: boolean;
  error?: string | null;
  onConfirm: (editedParams: Record<string, any>) => void;
  onCancel: () => void;
}

export const WorkspaceConfirmModal: React.FC<WorkspaceConfirmModalProps> = ({
  request,
  isSubmitting = false,
  error = null,
  onConfirm,
  onCancel,
}) => {
  const [params, setParams] = useState<Record<string, any>>({});

  useEffect(() => {
    if (request) {
      setParams({ ...(request.params || {}) });
    }
  }, [request]);

  if (!request) return null;

  const isGmail = request.kind === 'gmail_send';
  const isCalendarCreate = request.kind === 'calendar_create';
  const isDriveCreate = request.kind === 'drive_create';
  const isDocsCreate = request.kind === 'docs_create';
  const isDocsAppend = request.kind === 'docs_append';
  const isTaskCreate = request.kind === 'tasks_create';
  const isDelete =
    request.kind === 'calendar_delete' ||
    request.kind === 'drive_delete' ||
    request.kind === 'tasks_delete';

  const Icon = isDelete
    ? Trash2
    : isGmail
    ? Mail
    : request.kind.startsWith('calendar')
    ? Calendar
    : request.kind.startsWith('docs')
    ? FileText
    : request.kind.startsWith('drive')
    ? FolderPlus
    : CheckSquare;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#18181b] border border-[#2f2f35] rounded-2xl shadow-2xl overflow-hidden text-[#ececec]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#2a2a30] flex items-center justify-between gap-3 bg-[#1e1e22]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                isDelete
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              }`}
            >
              <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-amber-400">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Confirmação Google Workspace</span>
              </div>
              <h3 className="text-sm font-semibold text-white truncate mt-0.5">
                {request.title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-[#2a2a30] cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <p className="text-xs text-neutral-300 leading-relaxed">{request.description}</p>

          {error && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-700/50 text-rose-200 text-xs leading-relaxed">
              {error}
            </div>
          )}

          {isGmail && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Para (Email do destinatário)
                </label>
                <input
                  type="email"
                  value={params.to || ''}
                  onChange={(e) => setParams((p) => ({ ...p, to: e.target.value }))}
                  placeholder="destinatario@exemplo.com"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Assunto
                </label>
                <input
                  type="text"
                  value={params.subject || ''}
                  onChange={(e) => setParams((p) => ({ ...p, subject: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Mensagem
                </label>
                <textarea
                  rows={4}
                  value={params.body || ''}
                  onChange={(e) => setParams((p) => ({ ...p, body: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white resize-y"
                />
              </div>
            </div>
          )}

          {isCalendarCreate && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Título do Evento
                </label>
                <input
                  type="text"
                  value={params.summary || ''}
                  onChange={(e) => setParams((p) => ({ ...p, summary: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Início (ISO / Data e Hora)
                </label>
                <input
                  type="text"
                  value={params.startIso || ''}
                  onChange={(e) => setParams((p) => ({ ...p, startIso: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  value={params.description || ''}
                  onChange={(e) => setParams((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
            </div>
          )}

          {isDriveCreate && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Nome do Ficheiro no Google Drive
                </label>
                <input
                  type="text"
                  value={params.name || ''}
                  onChange={(e) => setParams((p) => ({ ...p, name: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Conteúdo
                </label>
                <textarea
                  rows={4}
                  value={params.content || ''}
                  onChange={(e) => setParams((p) => ({ ...p, content: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
            </div>
          )}

          {isDocsCreate && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Título do Google Doc
                </label>
                <input
                  type="text"
                  value={params.title || ''}
                  onChange={(e) => setParams((p) => ({ ...p, title: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Conteúdo Inicial
                </label>
                <textarea
                  rows={4}
                  value={params.content || ''}
                  onChange={(e) => setParams((p) => ({ ...p, content: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
            </div>
          )}

          {isDocsAppend && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-[#111113] border border-[#2a2a30] text-xs text-neutral-300">
                <span className="text-neutral-500">Documento: </span>
                <span className="font-semibold text-white">{params.label || params.documentId}</span>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Texto a adicionar no final do documento
                </label>
                <textarea
                  rows={4}
                  value={params.text || ''}
                  onChange={(e) => setParams((p) => ({ ...p, text: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
            </div>
          )}

          {isTaskCreate && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Título da Tarefa
                </label>
                <input
                  type="text"
                  value={params.title || ''}
                  onChange={(e) => setParams((p) => ({ ...p, title: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 mb-1">
                  Notas
                </label>
                <textarea
                  rows={2}
                  value={params.notes || ''}
                  onChange={(e) => setParams((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-[#111113] border border-[#2f2f35] focus:border-emerald-500 outline-none text-sm text-white"
                />
              </div>
            </div>
          )}

          {(request.kind === 'tasks_complete' || isDelete) && (
            <div className="p-3 rounded-xl bg-[#111113] border border-[#2a2a30] text-xs text-neutral-300 space-y-1">
              {params.label && (
                <div>
                  <span className="text-neutral-500">Item: </span>
                  <span className="text-white font-medium">{params.label}</span>
                </div>
              )}
              {(params.eventId || params.fileId || params.taskId) && (
                <div className="font-mono text-[11px] text-neutral-500 truncate">
                  ID: {params.eventId || params.fileId || params.taskId}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancel}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#26262b] hover:bg-[#323238] border border-[#36363d] text-neutral-200 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isSubmitting || (isGmail && (!params.to?.trim() || !params.body?.trim()))}
              onClick={() => onConfirm(params)}
              className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                isDelete
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{isDelete ? 'Confirmar Eliminação' : 'Confirmar e Executar'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
