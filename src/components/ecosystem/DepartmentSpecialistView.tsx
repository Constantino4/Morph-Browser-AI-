import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Mail,
  Sparkles,
} from 'lucide-react';
import { DEPARTMENT_SPECS } from '../../data/superhubCatalog';
import type { EcosystemExecutionResult } from '../../types/ecosystem';
import type { SpecialistDepartmentId } from '../../types/superhub';
import { EcosystemIcon } from './EcosystemIcon';
import { ExecutionResultPanel } from './ExecutionResultPanel';

interface DepartmentSpecialistViewProps {
  departmentId: SpecialistDepartmentId;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  memoryContext: string;
  hasWorkspaceLiveToken: boolean;
  onConnectGoogleWorkspace: () => void;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
  onNotify: (msg: string) => void;
}

export const DepartmentSpecialistView: React.FC<DepartmentSpecialistViewProps> = ({
  departmentId,
  apiFetch,
  memoryContext,
  hasWorkspaceLiveToken,
  onConnectGoogleWorkspace,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
  onNotify,
}) => {
  const spec = DEPARTMENT_SPECS[departmentId];
  const [modeId, setModeId] = useState(spec.modes[0]?.id || '');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [extraPrompt, setExtraPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EcosystemExecutionResult | null>(null);

  useEffect(() => {
    setModeId(spec.modes[0]?.id || '');
    setFieldValues({});
    setExtraPrompt('');
    setError(null);
    setResult(null);
  }, [departmentId, spec.modes]);

  const activeMode = spec.modes.find((m) => m.id === modeId) || spec.modes[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const f of activeMode.fields) {
      if (f.required && !String(fieldValues[f.key] || '').trim()) {
        setError(`O campo "${f.label}" é obrigatório.`);
        return;
      }
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/hub/department/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId,
          modeId: activeMode.id,
          prompt: extraPrompt.trim() || activeMode.defaultPrompt,
          fields: fieldValues,
          memoryContext: memoryContext || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) throw new Error(data.error || 'Erro ao executar departamento.');
      setResult(data.result);
      onNotify(`${spec.name} concluiu a análise.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao executar pedido.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <EcosystemIcon iconKey={spec.iconKey} className="w-4 h-4" />
          <span>{spec.tagline}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {spec.name}
        </h1>
        <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
          {spec.description}
        </p>
      </div>

      {/* Mandatory Health / Legal / Shopping / Travel Disclaimer */}
      {spec.disclaimer && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 text-[13px] text-amber-900 dark:text-amber-200 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{spec.disclaimer}</span>
        </div>
      )}

      {/* Optional Gmail shortcut for Communication Center */}
      {departmentId === 'communication' && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a]">
          <div className="flex items-center gap-2.5 text-[13.5px]">
            <Mail className="w-4 h-4 text-slate-500" />
            <span>
              {hasWorkspaceLiveToken
                ? 'Google Workspace ligado — pode enviar e ler e-mails reais pelo assistente.'
                : 'Ligue o Google Workspace para aceder ao seu Gmail real com confirmação antes de enviar.'}
            </span>
          </div>
          {!hasWorkspaceLiveToken && (
            <button
              type="button"
              onClick={onConnectGoogleWorkspace}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-medium cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Ligar Google Workspace
            </button>
          )}
        </div>
      )}

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        {spec.modes.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setModeId(m.id);
              setFieldValues({});
              setError(null);
            }}
            className={`min-h-[40px] px-4 rounded-lg border text-[13.5px] font-medium cursor-pointer transition-colors ${
              m.id === activeMode.id
                ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                : 'border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:bg-slate-50 dark:hover:bg-[#222222]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
      >
        <p className="text-[13px] text-slate-500 dark:text-neutral-400">{activeMode.description}</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeMode.fields.map((field) => (
            <div key={field.key} className={field.type === 'textarea' ? 'md:col-span-2 space-y-1.5' : 'space-y-1.5'}>
              <label htmlFor={`dept-${field.key}`} className="block text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                {field.label}
                {field.required && <span className="text-red-500 ml-0.5">*</span>}
              </label>
              {field.type === 'textarea' ? (
                <textarea
                  id={`dept-${field.key}`}
                  rows={3}
                  value={fieldValues[field.key] || ''}
                  onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder}
                  className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[13.5px]"
                />
              ) : field.type === 'select' ? (
                <select
                  id={`dept-${field.key}`}
                  value={fieldValues[field.key] || field.options?.[0] || ''}
                  onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
                >
                  {(field.options || []).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : (
                <input
                  id={`dept-${field.key}`}
                  type={field.type === 'url' ? 'url' : 'text'}
                  value={fieldValues[field.key] || ''}
                  onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
                />
              )}
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="dept-extra" className="block text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
            Instrução adicional (opcional)
          </label>
          <input
            id="dept-extra"
            type="text"
            value={extraPrompt}
            onChange={(e) => setExtraPrompt(e.target.value)}
            placeholder="Ex.: Inclui tabela comparativa e foco no mercado de língua portuguesa"
            className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
          />
        </div>

        {error && (
          <div role="alert" className="text-[13px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {spec.quickExamples.slice(0, 2).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExtraPrompt(ex)}
                className="text-[12px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer text-left"
              >
                Exemplo: {ex.slice(0, 48)}…
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[42px] inline-flex items-center gap-2 px-5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'A pesquisar e estruturar…' : `Executar ${spec.name}`}
          </button>
        </div>
      </form>

      {result && (
        <ExecutionResultPanel
          result={result}
          onRunInBrowser={onRunInBrowser}
          onSaveToWorkspace={onSaveToWorkspace}
          onGenerateReport={onGenerateReport}
          onSaveToMemory={onSaveToMemory}
        />
      )}
    </div>
  );
};
