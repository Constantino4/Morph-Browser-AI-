import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Cpu,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  Play,
  Plus,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  LANGUAGE_TOOLKIT_PRESETS,
  PLAYABLE_SFX_PRESETS,
  VISUAL_ASSET_PACKS,
  previewStudioSfx,
  svgToDataUrl,
  type StudioLanguagePreset,
  type StudioSfxPreset,
  type StudioVisualAssetPreset,
} from '../services/studioAssets';
import type { EngineModuleDescriptor, StudioRuntime } from '../types/agent';

interface GeneratedStudioAssetItem {
  id: string;
  title: string;
  dataUrl: string;
  svgSource?: string;
  width: number;
  height: number;
}

interface StudioAssetLibraryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  hasActiveProject: boolean;
  isPreviewProject: boolean;
  activeRuntime?: StudioRuntime;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onInjectAudioEngine: () => void;
  onInjectEngineModule: (filePath: string, code: string, title: string) => void;
  onLaunchLanguageStarter: (preset: StudioLanguagePreset) => void;
  onApplyAssetWithAi: (instructionPrompt: string) => void;
}

type DrawerTab = 'engine' | 'languages' | 'sfx' | 'visuals';
type EngineFilter = 'all' | EngineModuleDescriptor['category'];

const ENGINE_FILTER_LABELS: Array<{ id: EngineFilter; label: string }> = [
  { id: 'all', label: 'Tudo' },
  { id: 'physics', label: 'Física' },
  { id: 'graphics', label: 'Gráficos' },
  { id: 'core', label: 'ECS' },
  { id: 'gameplay', label: 'IA & Anim' },
  { id: 'audio_input', label: 'Áudio/Input' },
];

export const StudioAssetLibraryDrawer: React.FC<StudioAssetLibraryDrawerProps> = ({
  isOpen,
  onClose,
  hasActiveProject,
  isPreviewProject,
  apiFetch,
  onInjectAudioEngine,
  onInjectEngineModule,
  onLaunchLanguageStarter,
  onApplyAssetWithAi,
}) => {
  const [activeTab, setActiveTab] = useState<DrawerTab>('languages');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [injectedAudioNotice, setInjectedAudioNotice] = useState(false);
  const [injectedModuleId, setInjectedModuleId] = useState<string | null>(null);

  // Engine modules catalog fetched live from /api/studio/engine-modules?includeCode=1
  const [engineModules, setEngineModules] = useState<EngineModuleDescriptor[]>([]);
  const [engineFilter, setEngineFilter] = useState<EngineFilter>('all');
  const [isLoadingEngine, setIsLoadingEngine] = useState(false);
  const [engineLoadError, setEngineLoadError] = useState<string | null>(null);
  const loadingEngineRef = useRef(false);

  // Custom AI Visual Generator
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgAspect, setImgAspect] = useState<'1:1' | '16:9' | '4:3'>('1:1');
  const [isGeneratingImg, setIsGeneratingImg] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [customAssets, setCustomAssets] = useState<GeneratedStudioAssetItem[]>([]);

  const loadEngineModules = useCallback(async () => {
    if (loadingEngineRef.current) return;
    loadingEngineRef.current = true;
    setIsLoadingEngine(true);
    setEngineLoadError(null);
    try {
      const res = await apiFetch('/api/studio/engine-modules?includeCode=1');
      if (!res.ok) throw new Error('Falha ao carregar módulos');
      const data = await res.json();
      if (Array.isArray(data?.modules)) {
        setEngineModules(data.modules);
      }
    } catch {
      setEngineLoadError('Não foi possível obter os módulos do motor agora.');
    } finally {
      loadingEngineRef.current = false;
      setIsLoadingEngine(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!isOpen || engineModules.length > 0) return;
    void loadEngineModules();
  }, [isOpen, engineModules.length, loadEngineModules]);

  const filteredModules = useMemo(() => {
    if (engineFilter === 'all') return engineModules;
    return engineModules.filter((m) => m.category === engineFilter);
  }, [engineModules, engineFilter]);

  if (!isOpen) return null;

  const copySnippet = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {}
  };

  const handleGenerateCustomVisual = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = imgPrompt.trim();
    if (!clean || isGeneratingImg) return;
    setIsGeneratingImg(true);
    setImgError(null);
    try {
      const res = await apiFetch('/api/media/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          aspectRatio: imgAspect,
          style: 'Arte de Estúdio limpa sem fundo confuso',
          includeDataUri: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImgError(data?.error || 'Não foi possível gerar o recurso agora.');
        return;
      }
      const dataUrl = data.dataUrl || data.url;
      setCustomAssets((prev) =>
        [
          {
            id: data.id || `asset_${Date.now()}`,
            title: data.title || clean,
            dataUrl,
            svgSource: data.svgSource,
            width: data.width || 1024,
            height: data.height || 1024,
          },
          ...prev,
        ].slice(0, 8)
      );
      setImgPrompt('');
    } catch {
      setImgError('Falha na ligação ao gerador visual.');
    } finally {
      setIsGeneratingImg(false);
    }
  };

  const handleUseModuleWithAi = (mod: EngineModuleDescriptor) => {
    onClose();
    onApplyAssetWithAi(
      `Integra o módulo nativo "${mod.title}" (${mod.filePath}) no projeto atual usando os exports (${mod.exportsList.join(', ')}), mantendo o estilo e toda a estrutura atual intactos. Exemplo base:\n${mod.snippet}`
    );
  };

  const handleUseSfxWithAi = (sfx: StudioSfxPreset) => {
    onClose();
    onApplyAssetWithAi(
      `Adiciona o motor Web Audio real window.MorphAudio (caso ainda não exista) e liga o efeito sonoro "${sfx.name}" com window.MorphAudio.play('${sfx.id}') nos eventos principais deste projeto (${sfx.description}), mantendo toda a estrutura atual intacta.`
    );
  };

  const handleUsePresetVisualWithAi = (preset: StudioVisualAssetPreset) => {
    const dataUrl = svgToDataUrl(preset.svg);
    onClose();
    onApplyAssetWithAi(
      `Integra o recurso visual "${preset.name}" diretamente no projeto atual mantendo o restante layout intacto. Usa exatamente este SVG/Data URL pronto a renderizar offline: ${dataUrl}`
    );
  };

  const handleUseCustomVisualWithAi = (asset: GeneratedStudioAssetItem) => {
    onClose();
    onApplyAssetWithAi(
      `Integra a imagem gerada "${asset.title}" no local mais adequado do projeto atual sem alterar a restante estrutura. Usa diretamente esta URI autocontida: ${asset.dataUrl}`
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        onClick={onClose}
        className="flex-1 bg-black/50 cursor-pointer"
        aria-label="Fechar biblioteca de recursos"
      />
      <aside className="w-[94vw] max-w-[490px] h-full bg-white dark:bg-[#131720] border-l border-slate-200 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden">
        <div className="h-12 px-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-blue-500 shrink-0" />
            <span className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">
              Recursos do Estúdio
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer flex items-center justify-center"
            aria-label="Fechar recursos"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tab Navigation */}
        <div className="px-3 py-2 border-b border-slate-200 dark:border-white/10 grid grid-cols-3 gap-1 shrink-0 bg-slate-50 dark:bg-[#0d1016]">
          <button
            type="button"
            onClick={() => setActiveTab('languages')}
            className={`min-h-[34px] px-1.5 rounded-lg text-[11.5px] sm:text-[12px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'languages'
                ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 shrink-0" />
            <span>Linguagens</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sfx')}
            className={`min-h-[34px] px-1.5 rounded-lg text-[11.5px] sm:text-[12px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'sfx'
                ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5 shrink-0" />
            <span>Sons</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('visuals')}
            className={`min-h-[34px] px-1.5 rounded-lg text-[11.5px] sm:text-[12px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'visuals'
                ? 'bg-white dark:bg-[#1e2430] text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-white/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Visuais</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'engine' && (
            <>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e14] space-y-2">
                <div className="text-[12.5px] font-semibold text-slate-900 dark:text-white">
                  Arquitetura Modular do Motor ({engineModules.length} subsistemas)
                </div>
                <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Módulos reutilizáveis puros (sem jogos prontos). Injeta qualquer sistema em{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-200">src/engine/*</code> ou copia os imports para construir o teu próprio projeto.
                </p>
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {ENGINE_FILTER_LABELS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setEngineFilter(f.id)}
                      className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                        engineFilter === f.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-white dark:bg-[#171c26] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {isLoadingEngine && (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  <span>A carregar módulos do motor...</span>
                </div>
              )}

              {engineLoadError && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-500">
                  {engineLoadError}
                </div>
              )}

              <div className="space-y-2.5">
                {filteredModules.map((mod) => (
                  <div
                    key={mod.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171c26] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
                          {mod.title}
                        </div>
                        <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400 truncate">
                          {mod.filePath}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                      <strong className="text-slate-800 dark:text-slate-100 font-semibold">Para que serve:</strong>{' '}
                      {mod.usedFor}
                    </p>

                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      Exports: {mod.exportsList.join(', ')}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void copySnippet(`mod_${mod.id}`, mod.snippet)}
                        className="min-h-[30px] px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === `mod_${mod.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === `mod_${mod.id}` ? 'Copiado' : 'Copiar import'}</span>
                      </button>

                      {mod.code && (
                        <button
                          type="button"
                          onClick={() => {
                            onInjectEngineModule(mod.filePath, mod.code || '', mod.title);
                            setInjectedModuleId(mod.id);
                            setTimeout(() => setInjectedModuleId(null), 1800);
                          }}
                          className="min-h-[30px] px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          {injectedModuleId === mod.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>{injectedModuleId === mod.id ? 'Injetado' : 'Injetar no código'}</span>
                        </button>
                      )}

                      {hasActiveProject && isPreviewProject && (
                        <button
                          type="button"
                          onClick={() => handleUseModuleWithAi(mod)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Integrar IA</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'languages' && (
            <>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e14] space-y-1">
                <div className="text-[12.5px] font-semibold text-slate-900 dark:text-white">
                  Linguagens &amp; Execução Real no Estúdio
                </div>
                <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Compilação e execução reais no servidor (C++17, C, TypeScript, Node.js, Python 3, Bash) e preview web interativo.
                </p>
              </div>

              <div className="space-y-2.5">
                {LANGUAGE_TOOLKIT_PRESETS.map((lang) => (
                  <div
                    key={lang.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171c26] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                        {lang.name}
                      </div>
                      <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 shrink-0">
                        {lang.badge}
                      </span>
                    </div>
                    <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                      <strong className="text-slate-800 dark:text-slate-100 font-semibold">Para que serve:</strong>{' '}
                      {lang.usedFor}
                    </p>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang.roleInGames}
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      {lang.starterCode && (
                        <button
                          type="button"
                          onClick={() => void copySnippet(lang.id, lang.starterCode)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedId === lang.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === lang.id ? 'Copiado' : 'Copiar base'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onLaunchLanguageStarter(lang);
                          onClose();
                        }}
                        className="min-h-[30px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Abrir &amp; Executar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'sfx' && (
            <>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e14] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-slate-900 dark:text-white">
                    Motor Web Audio Sintetizado
                  </div>
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    Funciona offline no Preview com zero ficheiros externos.
                  </div>
                </div>
                {hasActiveProject && isPreviewProject && (
                  <button
                    type="button"
                    onClick={() => {
                      onInjectAudioEngine();
                      setInjectedAudioNotice(true);
                      setTimeout(() => setInjectedAudioNotice(false), 2000);
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {injectedAudioNotice ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{injectedAudioNotice ? 'Injetado' : 'Injetar no código'}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {PLAYABLE_SFX_PRESETS.map((sfx) => (
                  <div
                    key={sfx.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171c26] flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => previewStudioSfx(sfx.id)}
                        className="w-9 h-9 rounded-lg bg-blue-600/12 hover:bg-blue-600/22 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 cursor-pointer"
                        title={`Ouvir ${sfx.name}`}
                        aria-label={`Ouvir ${sfx.name}`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                          {sfx.name}
                        </div>
                        <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                          {sfx.description}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copySnippet(`sfx_${sfx.id}`, `window.MorphAudio?.play('${sfx.id}');`)}
                        className="min-h-[32px] px-2 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-[11.5px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        title="Copiar chamada JS"
                      >
                        {copiedId === `sfx_${sfx.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {hasActiveProject && isPreviewProject && (
                        <button
                          type="button"
                          onClick={() => handleUseSfxWithAi(sfx)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Aplicar</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'visuals' && (
            <>
              <form
                onSubmit={(e) => void handleGenerateCustomVisual(e)}
                className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e14] space-y-2.5"
              >
                <div className="text-[12.5px] font-semibold text-slate-900 dark:text-white">
                  Gerar Ilustração / Banner / Textura
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={imgPrompt}
                    onChange={(e) => setImgPrompt(e.target.value)}
                    placeholder="Ex: Casaco streetwear preto editorial, textura pedra..."
                    className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#171c26] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
                  />
                  <select
                    value={imgAspect}
                    onChange={(e) => setImgAspect(e.target.value as '1:1' | '16:9' | '4:3')}
                    aria-label="Proporção"
                    className="min-h-[36px] px-2 rounded-lg bg-white dark:bg-[#171c26] border border-slate-200 dark:border-white/10 text-xs text-slate-800 dark:text-slate-200 outline-none"
                  >
                    <option value="1:1">1:1</option>
                    <option value="16:9">16:9</option>
                    <option value="4:3">4:3</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {imgError ? (
                    <span className="text-[11.5px] text-rose-500 truncate">{imgError}</span>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Autocontido para Preview offline e HTML exportado
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={!imgPrompt.trim() || isGeneratingImg}
                    className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    {isGeneratingImg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{isGeneratingImg ? 'A criar...' : 'Gerar'}</span>
                  </button>
                </div>
              </form>

              {customAssets.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Gerados nesta sessão
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {customAssets.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171c26] overflow-hidden flex flex-col"
                      >
                        <div className="h-28 bg-black/40 flex items-center justify-center p-1.5">
                          <img
                            src={item.dataUrl}
                            alt={item.title}
                            className="max-h-full max-w-full object-contain rounded"
                          />
                        </div>
                        <div className="p-2 space-y-1.5">
                          <div className="text-[11.5px] font-medium text-slate-900 dark:text-white truncate">
                            {item.title}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void copySnippet(item.id, item.dataUrl)}
                              className="flex-1 min-h-[30px] rounded-md bg-slate-100 dark:bg-white/10 text-[11px] text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {copiedId === item.id ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>Copiar</span>
                            </button>
                            {hasActiveProject && isPreviewProject && (
                              <button
                                type="button"
                                onClick={() => handleUseCustomVisualWithAi(item)}
                                className="flex-1 min-h-[30px] rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Integrar
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pacote Vetorial Pronto (Offline)
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {VISUAL_ASSET_PACKS.map((preset) => {
                    const dataUrl = svgToDataUrl(preset.svg);
                    return (
                      <div
                        key={preset.id}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171c26] overflow-hidden flex flex-col"
                      >
                        <div className="h-24 bg-[#0b0e14] flex items-center justify-center p-2">
                          <img
                            src={dataUrl}
                            alt={preset.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                          <div>
                            <div className="text-[12px] font-semibold text-slate-900 dark:text-white truncate">
                              {preset.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {preset.description}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => void copySnippet(preset.id, preset.svg)}
                              className="min-h-[30px] px-2 rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-[11px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                              title="Copiar código SVG"
                            >
                              {copiedId === preset.id ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>SVG</span>
                            </button>
                            {hasActiveProject && isPreviewProject && (
                              <button
                                type="button"
                                onClick={() => handleUsePresetVisualWithAi(preset)}
                                className="flex-1 min-h-[30px] px-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Aplicar
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
