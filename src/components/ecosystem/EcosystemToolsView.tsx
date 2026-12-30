import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Globe,
  Loader2,
  Play,
  Search,
} from 'lucide-react';
import { AI_TOOLS_CATALOG, TOOL_CATEGORIES } from '../../data/ecosystemCatalog';
import type {
  AiMemoryProfile,
  EcosystemExecutionResult,
  EcosystemProjectItem,
  ToolCategoryId,
  ToolManifest,
} from '../../types/ecosystem';
import { EcosystemIcon } from './EcosystemIcon';
import { ExecutionResultPanel } from './ExecutionResultPanel';

interface EcosystemToolsViewProps {
  selectedToolId: string | null;
  onSelectTool: (toolId: string | null) => void;
  projects: EcosystemProjectItem[];
  memory: AiMemoryProfile;
  onExecuteTool: (params: {
    tool: ToolManifest;
    fields: Record<string, string>;
    projectId?: string;
    useMemory: boolean;
  }) => Promise<EcosystemExecutionResult>;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
}

export const EcosystemToolsView: React.FC<EcosystemToolsViewProps> = ({
  selectedToolId,
  onSelectTool,
  projects,
  memory,
  onExecuteTool,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ToolCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const activeTool = AI_TOOLS_CATALOG.find((t) => t.id === selectedToolId) || null;

  const [fields, setFields] = useState<Record<string, string>>({});
  const [projectId, setProjectId] = useState('');
  const [useMemory, setUseMemory] = useState(memory.useMemoryInAgents);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EcosystemExecutionResult | null>(null);

  useEffect(() => {
    setFields({});
    setError(null);
    setResult(null);
    setUseMemory(memory.useMemoryInAgents);
  }, [selectedToolId]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return AI_TOOLS_CATALOG.filter((tool) => {
      if (categoryFilter !== 'all' && tool.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.instructions.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTool) return;
    for (const field of activeTool.inputFields) {
      if (field.required && !String(fields[field.key] || '').trim()) {
        setError(`Preencha o campo obrigatório "${field.label}".`);
        return;
      }
    }
    setError(null);
    setIsRunning(true);
    try {
      const res = await onExecuteTool({
        tool: activeTool,
        fields,
        projectId: projectId || undefined,
        useMemory,
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao executar a ferramenta. Tente novamente.');
    } finally {
      setIsRunning(false);
    }
  };

  if (activeTool) {
    const catLabel = TOOL_CATEGORIES.find((c) => c.id === activeTool.category)?.label || '';
    const browserPreviewDirective = activeTool.browserPromptTemplate
      .replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => fields[k] || '...')
      .trim();
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => onSelectTool(null)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar às AI Tools
            </button>
            <div className="flex items-center gap-2.5">
              <EcosystemIcon iconKey={activeTool.iconKey} className="w-5 h-5 text-slate-800 dark:text-neutral-100" />
              <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
                {activeTool.name}
              </h1>
            </div>
            <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl">
              {activeTool.description}
            </p>
            <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">
              <span>{catLabel}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{activeTool.outputFormatHint}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRunInBrowser(browserPreviewDirective)}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-[13px] font-semibold text-slate-800 dark:text-neutral-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4" />
            Executar no Navegador
          </button>
        </div>

        <p className="text-[13.5px] text-slate-600 dark:text-neutral-400">
          <span className="font-semibold text-slate-800 dark:text-neutral-200">Instruções: </span>
          {activeTool.instructions}
        </p>

        <form
          onSubmit={handleSubmit}
          className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeTool.inputFields.map((field) => (
              <div
                key={field.key}
                className={field.type === 'textarea' ? 'md:col-span-2 space-y-1.5' : 'space-y-1.5'}
              >
                <label
                  htmlFor={`tool-field-${field.key}`}
                  className="block text-[13px] font-semibold text-slate-800 dark:text-neutral-200"
                >
                  {field.label}
                  {field.required ? <span className="text-rose-500 ml-0.5">*</span> : null}
                </label>
                {field.type === 'select' ? (
                  <select
                    id={`tool-field-${field.key}`}
                    value={fields[field.key] || ''}
                    onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  >
                    <option value="">Selecionar...</option>
                    {(field.options || []).map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : field.type === 'textarea' ? (
                  <textarea
                    id={`tool-field-${field.key}`}
                    rows={4}
                    value={fields[field.key] || ''}
                    onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    placeholder={field.placeholder}
                    className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                ) : (
                  <input
                    id={`tool-field-${field.key}`}
                    type={field.type === 'url' ? 'url' : 'text'}
                    value={fields[field.key] || ''}
                    onChange={(e) => setFields((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    placeholder={field.placeholder}
                    className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 text-[14px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                )}
              </div>
            ))}
          </div>

          <div className="pt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100 dark:border-[#262626]">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-[13px] text-slate-700 dark:text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useMemory}
                  onChange={(e) => setUseMemory(e.target.checked)}
                />
                Usar AI Memory
              </label>
              <select
                aria-label="Associar a projeto"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2.5 text-[13px] text-slate-800 dark:text-neutral-200"
              >
                <option value="">Sem projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isRunning}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {isRunning ? 'A executar...' : 'Executar ferramenta'}
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="p-4 rounded-xl border border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 flex items-start gap-2.5 text-[13.5px] text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && !isRunning && (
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
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            AI Tools
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            25 ferramentas profissionais independentes organizadas por categoria, com execução real e fontes verificáveis.
          </p>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar ferramenta..."
            aria-label="Pesquisar ferramenta"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[13.5px] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#1f1f1f] w-fit max-w-full overflow-x-auto">
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`min-h-[34px] px-3 py-1 rounded-md text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
            categoryFilter === 'all'
              ? 'bg-white dark:bg-[#2c2c2c] text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Todas ({AI_TOOLS_CATALOG.length})
        </button>
        {TOOL_CATEGORIES.map((cat) => {
          const count = AI_TOOLS_CATALOG.filter((t) => t.category === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`min-h-[34px] px-3 py-1 rounded-md text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                categoryFilter === cat.id
                  ? 'bg-white dark:bg-[#2c2c2c] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {filteredTools.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center space-y-2">
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Nenhuma ferramenta encontrada para "{searchQuery}".
          </p>
          <button
            type="button"
            onClick={() => { setSearchQuery(''); setCategoryFilter('all'); }}
            className="text-[13px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredTools.map((tool) => {
            const catLabel = TOOL_CATEGORIES.find((c) => c.id === tool.category)?.label || '';
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(tool.id)}
                className="group p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:border-slate-300 dark:hover:border-[#424242] text-left transition-colors cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <EcosystemIcon iconKey={tool.iconKey} className="w-4 h-4 text-slate-700 dark:text-neutral-200 shrink-0" />
                      <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white truncate">
                        {tool.name}
                      </h2>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </div>
                  <p className="text-[13px] text-slate-600 dark:text-neutral-400 leading-relaxed line-clamp-2">
                    {tool.description}
                  </p>
                </div>
                <div className="text-[12px] text-slate-500 dark:text-neutral-400">
                  {catLabel} · {tool.inputFields.length} campos
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
