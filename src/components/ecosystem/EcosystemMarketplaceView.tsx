import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_TOOLS_CATALOG,
  MARKETPLACE_CATEGORIES,
} from '../../data/ecosystemCatalog';
import type {
  AgentManifest,
  EcosystemCategoryId,
} from '../../types/ecosystem';
import { validateCustomAgentManifestInput } from '../../utils/ecosystemHelpers';
import { EcosystemIcon } from './EcosystemIcon';

interface EcosystemMarketplaceViewProps {
  agents: AgentManifest[];
  activeAgentIds: string[];
  onToggleActiveAgent: (agentId: string) => void;
  onOpenAgent: (agentId: string) => void;
  onOpenTool: (toolId: string) => void;
  onCreateCustomAgent: (agent: AgentManifest) => void;
  onDeleteCustomAgent: (agentId: string) => void;
}

const ICON_OPTIONS = [
  { value: 'compass', label: 'Bússola' },
  { value: 'briefcase', label: 'Negócios' },
  { value: 'megaphone', label: 'Marketing' },
  { value: 'code', label: 'Código' },
  { value: 'search', label: 'Pesquisa' },
  { value: 'graduation', label: 'Educação' },
  { value: 'bag', label: 'Comércio' },
  { value: 'share', label: 'Social' },
  { value: 'cpu', label: 'Sistema' },
  { value: 'users', label: 'Pessoas' },
];

export const EcosystemMarketplaceView: React.FC<EcosystemMarketplaceViewProps> = ({
  agents,
  activeAgentIds,
  onToggleActiveAgent,
  onOpenAgent,
  onOpenTool,
  onCreateCustomAgent,
  onDeleteCustomAgent,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | EcosystemCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showRegister, setShowRegister] = useState(false);

  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [category, setCategory] = useState<EcosystemCategoryId>('business');
  const [objective, setObjective] = useState('');
  const [systemInstruction, setSystemInstruction] = useState('');
  const [author, setAuthor] = useState('');
  const [iconKey, setIconKey] = useState('compass');
  const [formError, setFormError] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAgents = useMemo(() => {
    return agents.filter((agent) => {
      if (selectedCategory !== 'all' && agent.category !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      return (
        agent.name.toLowerCase().includes(normalizedQuery) ||
        agent.tagline.toLowerCase().includes(normalizedQuery) ||
        agent.description.toLowerCase().includes(normalizedQuery) ||
        agent.capabilities.some((c) => c.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [agents, selectedCategory, normalizedQuery]);

  const filteredTools = useMemo(() => {
    return AI_TOOLS_CATALOG.filter((tool) => {
      if (selectedCategory !== 'all' && tool.marketplaceCategory !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      return (
        tool.name.toLowerCase().includes(normalizedQuery) ||
        tool.description.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [selectedCategory, normalizedQuery]);

  const categoryLabel = (catId: EcosystemCategoryId) =>
    MARKETPLACE_CATEGORIES.find((c) => c.id === catId)?.label || catId;

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCustomAgentManifestInput({
      name,
      category,
      objective,
      systemInstruction,
    });
    if (!check.valid) {
      setFormError(check.error || 'Dados inválidos.');
      return;
    }

    const now = Date.now();
    const cleanName = name.trim();
    const manifest: AgentManifest = {
      id: `custom_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      shortName: cleanName.slice(0, 18),
      tagline: (tagline.trim() || objective.trim()).slice(0, 120),
      description: objective.trim(),
      category,
      objective: objective.trim(),
      systemInstruction: systemInstruction.trim(),
      capabilities: [
        'Pesquisa web fundamentada',
        'Instruções personalizadas',
        'Envio ao navegador autónomo',
        'Exportação para relatório e Workspace',
      ],
      quickPrompts: [
        `Executar análise completa sobre: ${objective.trim().slice(0, 80)}`,
        'Comparar alternativas principais e indicar riscos práticos',
        'Construir um plano de ação objetivo em 3 etapas',
      ],
      inputFields: [
        {
          key: 'contexto',
          label: 'Contexto ou URL de referência (opcional)',
          type: 'text',
          placeholder: 'Ex.: país, setor, restrições ou link de apoio',
        },
      ],
      requiredPermissions: ['web_search', 'url_context', 'browser_handoff', 'workspace_save'],
      recommendedGoals: [],
      outputFormatHint: 'Resumo executivo, secções organizadas, fontes e próximos passos.',
      version: '1.0.0',
      author: author.trim() || 'Utilizador',
      isNative: false,
      iconKey,
      accentTone: 'slate',
    };

    onCreateCustomAgent(manifest);
    setName('');
    setTagline('');
    setObjective('');
    setSystemInstruction('');
    setAuthor('');
    setFormError(null);
    setShowRegister(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            AI Marketplace
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Descubra agentes e ferramentas por categoria, ative ou desative módulos no seu ecossistema e registe manifestos personalizados preparados para futuras extensões de terceiros.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowRegister((v) => !v);
            setFormError(null);
          }}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
        >
          {showRegister ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showRegister ? 'Fechar registo' : 'Registar agente personalizado'}
        </button>
      </div>

      {/* Custom Agent Manifest Registration Form */}
      {showRegister && (
        <form
          onSubmit={handleRegisterSubmit}
          className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-4"
        >
          <div className="space-y-1">
            <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              Registar manifesto de agente
            </h2>
            <p className="text-[13px] text-slate-500 dark:text-neutral-400">
              O agente fica imediatamente disponível em AI Agents e utiliza o mesmo motor de pesquisa fundamentada e envio ao navegador.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                Nome do agente *
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Consultor de Importação"
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                Categoria *
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EcosystemCategoryId)}
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {MARKETPLACE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                Descrição curta (opcional)
              </span>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Ex.: Avalia custos aduaneiros e fornecedores certificados"
                className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                  Autor
                </span>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Equipa interna"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
                  Ícone
                </span>
                <select
                  value={iconKey}
                  onChange={(e) => setIconKey(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
              Objetivo principal *
            </span>
            <input
              type="text"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Ex.: Pesquisar fornecedores, comparar tarifas e sugerir margens de venda."
              className="w-full min-h-[42px] px-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-[13px] font-medium text-slate-700 dark:text-neutral-300">
              Instruções especializadas (System Prompt) *
            </span>
            <textarea
              rows={3}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="Descreva exatamente como o agente deve pesquisar, comparar critérios e apresentar recomendações."
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>

          {formError && (
            <p className="text-[13px] text-red-600 dark:text-red-400">{formError}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowRegister(false);
                setFormError(null);
              }}
              className="min-h-[40px] px-4 rounded-lg border border-slate-300 dark:border-[#343434] text-[13.5px] font-medium text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#242424] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[13.5px] font-semibold cursor-pointer"
            >
              Registar e ativar agente
            </button>
          </div>
        </form>
      )}

      {/* Search & 8 Category Filters */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar agentes ou ferramentas..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-slate-300 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] text-[14px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            aria-pressed={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[38px] px-3 rounded-lg text-[13px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
              selectedCategory === 'all'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                : 'bg-white dark:bg-[#1a1a1a] text-slate-700 dark:text-neutral-300 border-slate-200 dark:border-[#2f2f2f] hover:bg-slate-50 dark:hover:bg-[#222222]'
            }`}
          >
            Todas as categorias
          </button>
          {MARKETPLACE_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[38px] px-3 rounded-lg text-[13px] font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                  active
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                    : 'bg-white dark:bg-[#1a1a1a] text-slate-700 dark:text-neutral-300 border-slate-200 dark:border-[#2f2f2f] hover:bg-slate-50 dark:hover:bg-[#222222]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Agents Section */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
            Agentes ({filteredAgents.length})
          </h2>
          <span className="text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
            {activeAgentIds.length} ativo{activeAgentIds.length === 1 ? '' : 's'} no catálogo
          </span>
        </div>

        {filteredAgents.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center text-[13.5px] text-slate-500 dark:text-neutral-400">
            Nenhum agente corresponde ao filtro atual.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredAgents.map((agent) => {
              const isEnabled = activeAgentIds.includes(agent.id);
              return (
                <div
                  key={agent.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EcosystemIcon
                          iconKey={agent.iconKey}
                          className="w-5 h-5 text-slate-700 dark:text-neutral-200 shrink-0"
                        />
                        <h3 className="font-semibold text-[15px] text-slate-900 dark:text-white truncate">
                          {agent.name}
                        </h3>
                      </div>
                      {!agent.isNative && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomAgent(agent.id)}
                          aria-label={`Remover ${agent.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <p className="text-[12.5px] text-slate-500 dark:text-neutral-400">
                      {categoryLabel(agent.category)} · v{agent.version} · {agent.isNative ? 'Nativo Morph' : agent.author}
                    </p>

                    <p className="text-[13.5px] text-slate-600 dark:text-neutral-300 leading-relaxed line-clamp-2">
                      {agent.tagline}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-[#262626]">
                    <button
                      type="button"
                      aria-pressed={isEnabled}
                      onClick={() => onToggleActiveAgent(agent.id)}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg text-[13px] font-medium cursor-pointer border transition-colors whitespace-nowrap ${
                        isEnabled
                          ? 'border-emerald-600/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                          : 'border-slate-300 dark:border-[#343434] text-slate-600 dark:text-neutral-300 hover:bg-slate-50 dark:hover:bg-[#242424]'
                      }`}
                    >
                      {isEnabled && <Check className="w-3.5 h-3.5" />}
                      {isEnabled ? 'Ativo' : 'Ativar'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenAgent(agent.id)}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 rounded-lg text-[13px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer whitespace-nowrap"
                    >
                      Abrir agente
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Featured Tools Matching Filter */}
      <section className="space-y-3">
        <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
          Ferramentas nesta seleção ({filteredTools.length})
        </h2>

        {filteredTools.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center text-[13.5px] text-slate-500 dark:text-neutral-400">
            Nenhuma ferramenta corresponde ao filtro atual.
          </div>
        ) : (
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
            {filteredTools.slice(0, 12).map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => onOpenTool(tool.id)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-[#222222] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <EcosystemIcon
                    iconKey={tool.iconKey}
                    className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">
                      {tool.name}
                    </div>
                    <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 truncate">
                      {categoryLabel(tool.marketplaceCategory)} · {tool.description}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
