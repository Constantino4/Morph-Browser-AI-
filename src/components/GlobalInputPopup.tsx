import React, { useState } from 'react';
import { Eye, EyeOff, Globe, KeyRound, Mic, Send, X } from 'lucide-react';

export interface GlobalPopupField {
  name: string;
  label?: string;
  type: string;
  placeholder?: string;
  required?: boolean;
}

export interface GlobalPopupRequest {
  id: string;
  kind?: string;
  title: string;
  prompt: string;
  url?: string;
  fields: GlobalPopupField[];
  source: 'voice' | 'agent' | 'browser_field' | 'browser_form';
  elementId?: string;
  clickX?: number;
  clickY?: number;
  sourceViewport?: { width: number; height: number };
}

interface GlobalInputPopupProps {
  request: GlobalPopupRequest | null;
  values: Record<string, string>;
  isVoiceActive: boolean;
  isBrowserOpen: boolean;
  isSubmitting?: boolean;
  onChangeField: (name: string, value: string) => void;
  onSubmit: (values: Record<string, string>) => void;
  onCancel: () => void;
  onOpenBrowser?: () => void;
}

export const GlobalInputPopup: React.FC<GlobalInputPopupProps> = ({
  request,
  values,
  isVoiceActive,
  isBrowserOpen,
  isSubmitting = false,
  onChangeField,
  onSubmit,
  onCancel,
  onOpenBrowser,
}) => {
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});

  if (!request) return null;

  let hostLabel = '';
  if (request.url && request.url.startsWith('http')) {
    try {
      hostLabel = new URL(request.url).hostname.replace(/^www\./, '');
    } catch {
      hostLabel = request.url;
    }
  }

  const toggleReveal = (fieldName: string) => {
    setRevealedPasswords((prev) => ({ ...prev, [fieldName]: !prev[fieldName] }));
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(values);
  };

  const fields =
    request.fields && request.fields.length > 0
      ? request.fields
      : [{ name: 'input', label: 'Informação', type: 'text', required: true }];

  return (
    <div
      className="fixed inset-0 z-[9990] flex items-start sm:items-center justify-center pt-14 sm:pt-4 px-3.5 pb-28 sm:pb-6 bg-black/55 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
    >
      <div className="w-full max-w-[92vw] sm:max-w-md rounded-2xl bg-[#14161b] border border-[#2d323d] shadow-2xl shadow-black/75 overflow-hidden text-[#ececec]">
        {/* Header */}
        <div className="px-4 py-3 bg-[#1a1d24] border-b border-[#282c36] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white truncate">{request.title}</h3>
              {hostLabel && (
                <p className="text-[11px] text-neutral-400 truncate font-mono">{hostLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-[#262a34] transition-colors cursor-pointer shrink-0"
            title="Fechar pop-up"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleFormSubmit} className="p-4 space-y-3.5">
          <p className="text-xs sm:text-[13px] text-neutral-300 leading-relaxed">
            {request.prompt}
          </p>

          <div className="space-y-3">
            {fields.map((field, idx) => {
              const isPassword = (field.type || '').toLowerCase() === 'password';
              const isRevealed = Boolean(revealedPasswords[field.name]);
              const inputType = isPassword ? (isRevealed ? 'text' : 'password') : field.type || 'text';
              const displayLabel = field.label || field.name;

              return (
                <div key={`${field.name}_${idx}`} className="space-y-1">
                  <label className="block text-[11.5px] font-medium text-neutral-300">
                    {displayLabel}
                    {field.required && <span className="text-emerald-400 ml-1">*</span>}
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type={inputType}
                      name={field.name}
                      value={values[field.name] ?? ''}
                      onChange={(e) => onChangeField(field.name, e.target.value)}
                      placeholder={
                        field.placeholder ||
                        (isPassword
                          ? '••••••••'
                          : field.type === 'email'
                          ? 'nome@exemplo.com'
                          : `Introduz ${displayLabel.toLowerCase()}...`)
                      }
                      required={field.required !== false}
                      autoFocus={idx === 0}
                      className="w-full rounded-xl bg-[#0e1014] border border-[#2b303b] focus:border-emerald-500/80 focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 pr-10"
                    />
                    {isPassword && (
                      <button
                        type="button"
                        onClick={() => toggleReveal(field.name)}
                        className="absolute right-2.5 p-1 text-neutral-400 hover:text-white cursor-pointer"
                        title={isRevealed ? 'Ocultar' : 'Mostrar'}
                      >
                        {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {isVoiceActive && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-950/35 border border-emerald-500/25 text-[11.5px] text-emerald-200">
              <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Podes digitar acima ou ditar os dados diretamente em voz alta.</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {!isBrowserOpen && onOpenBrowser && (
              <button
                type="button"
                onClick={onOpenBrowser}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1f232c] hover:bg-[#282d38] border border-[#2f3442] text-xs font-medium text-neutral-200 transition-colors cursor-pointer mr-auto"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                <span>Ver página</span>
              </button>
            )}

            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 rounded-xl bg-[#21252e] hover:bg-[#2b303b] text-xs font-medium text-neutral-300 transition-colors cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'A enviar...' : 'Enviar e Continuar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
