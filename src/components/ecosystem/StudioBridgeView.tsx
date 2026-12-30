import React, { useState } from 'react';
import { ArrowRight, Code2, LayoutTemplate } from 'lucide-react';
import type { StudioRuntime } from '../../types/agent';

interface StudioBridgeViewProps {
  mode: 'website_builder' | 'developer_studio';
  onOpenCodeStudio: (title: string, prompt: string, runtime: StudioRuntime) => void;
}

const WEB_TEMPLATES = [
  { label: 'Loja Online', prompt: 'Cria uma loja online moderna e responsiva com catálogo, carrinho funcional, pesquisa e página de contacto.' },
  { label: 'Landing Page de Empresa', prompt: 'Cria uma landing page executiva com proposta de valor, serviços, testemunhos, FAQ e formulário de contacto.' },
  { label: 'Portfólio Profissional', prompt: 'Cria um portfólio minimalista com projetos filtráveis, biografia, competências e contactos.' },
  { label: 'Blog / Portal', prompt: 'Cria um blog limpo com categorias, pesquisa de artigos, destaque principal e página de leitura.' },
];

const DEV_TEMPLATES: Array<{ label: string; runtime: StudioRuntime; prompt: string }> = [
  { label: 'App Web / Dashboard', runtime: 'web', prompt: 'Cria uma aplicação web com painel de métricas, filtros interativos, tabela editável e persistência local.' },
  { label: 'API / Script TypeScript', runtime: 'typescript', prompt: 'Escreve um script TypeScript limpo e tipado com validação de dados e exemplos de execução.' },
  { label: 'Script Python', runtime: 'python', prompt: 'Cria um script Python prático e documentado para automação e análise de dados.' },
  { label: 'Jogo 2D Interativo', runtime: 'game2d', prompt: 'Cria um jogo 2D responsivo com controlos suaves, pontuação e reinício rápido.' },
];

export const StudioBridgeView: React.FC<StudioBridgeViewProps> = ({ mode, onOpenCodeStudio }) => {
  const isWeb = mode === 'website_builder';
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [runtime, setRuntime] = useState<StudioRuntime>('web');

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    onOpenCodeStudio(
      title.trim() || (isWeb ? 'Novo Website' : 'Novo Projeto de Código'),
      prompt.trim(),
      isWeb ? 'web' : runtime
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          {isWeb ? <LayoutTemplate className="w-4 h-4" /> : <Code2 className="w-4 h-4" />}
          <span>Integrado diretamente ao Estúdio de Código do Morph</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {isWeb ? 'AI Website Builder' : 'Developer Studio'}
        </h1>
        <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          {isWeb
            ? 'Descreva o site, loja online ou landing page pretendida. O projeto é criado diretamente no Estúdio de Código existente com pré-visualização ao vivo e edição contínua.'
            : 'Estruture o seu app, script, utilitário ou jogo e abra-o diretamente no Estúdio de Código real com execução, histórico de versões e ficheiros múltiplos.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(isWeb ? WEB_TEMPLATES : DEV_TEMPLATES).map((tpl) => (
          <button
            key={tpl.label}
            type="button"
            onClick={() => {
              setTitle(tpl.label);
              setPrompt(tpl.prompt);
              if ('runtime' in tpl) setRuntime((tpl as any).runtime);
            }}
            className="p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] hover:bg-slate-50 dark:hover:bg-[#222222] text-left cursor-pointer space-y-1 transition-colors"
          >
            <div className="text-[14px] font-semibold text-slate-900 dark:text-white">{tpl.label}</div>
            <p className="text-[12.5px] text-slate-500 dark:text-neutral-400 line-clamp-2">{tpl.prompt}</p>
          </button>
        ))}
      </div>

      <form
        onSubmit={handleLaunch}
        className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className={isWeb ? 'md:col-span-3 space-y-1.5' : 'md:col-span-2 space-y-1.5'}>
            <label htmlFor="bridge-title" className="text-[13px] font-semibold">Nome do projeto</label>
            <input
              id="bridge-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isWeb ? 'Ex.: Loja Acessórios Tech Maputo' : 'Ex.: Calculadora de Margem e Estoque'}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
            />
          </div>
          {!isWeb && (
            <div className="space-y-1.5">
              <label htmlFor="bridge-runtime" className="text-[13px] font-semibold">Linguagem / ambiente</label>
              <select
                id="bridge-runtime"
                value={runtime}
                onChange={(e) => setRuntime(e.target.value as StudioRuntime)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
              >
                <option value="web">Aplicação Web (HTML/CSS/JS)</option>
                <option value="typescript">TypeScript</option>
                <option value="javascript">JavaScript</option>
                <option value="python">Python</option>
                <option value="game2d">Jogo 2D</option>
                <option value="game3d">Jogo 3D</option>
              </select>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="bridge-prompt" className="text-[13px] font-semibold">
            Especificação do que pretende construir
          </label>
          <textarea
            id="bridge-prompt"
            required
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Descreva funcionalidades, secções, público-alvo, estilo visual e integrações desejadas."
            className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] p-3.5 text-[14px]"
          />
        </div>

        <button
          type="submit"
          className="min-h-[42px] inline-flex items-center gap-2 px-5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer"
        >
          {isWeb ? 'Abrir no Website / Code Studio' : 'Abrir no Developer Studio'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
