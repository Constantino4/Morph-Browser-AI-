import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clapperboard,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Music,
  Sparkles,
  Trash2,
  Video,
  Volume2,
} from 'lucide-react';
import type { CreatorAssetRecord, MediaCapabilitiesStatus } from '../../types/superhub';
import type { EcosystemExecutionResult } from '../../types/ecosystem';
import { ExecutionResultPanel } from './ExecutionResultPanel';

type CreatorTab = 'scripts' | 'images' | 'video' | 'audio';

interface CreatorStudioViewProps {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  assets: CreatorAssetRecord[];
  onSaveAsset: (asset: CreatorAssetRecord) => void;
  onDeleteAsset: (id: string) => void;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
  onNotify: (msg: string) => void;
}

export const CreatorStudioView: React.FC<CreatorStudioViewProps> = ({
  apiFetch,
  assets,
  onSaveAsset,
  onDeleteAsset,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
  onNotify,
}) => {
  const [tab, setTab] = useState<CreatorTab>('scripts');
  const [caps, setCaps] = useState<MediaCapabilitiesStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<EcosystemExecutionResult | null>(null);

  // Scripts & design briefing
  const [scriptType, setScriptType] = useState('Roteiro de vídeo publicitário (Reels/TikTok)');
  const [scriptPrompt, setScriptPrompt] = useState('');
  const [scriptAudience, setScriptAudience] = useState('');

  // Image
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgRatio, setImgRatio] = useState('16:9');
  const [imgHighQuality, setImgHighQuality] = useState(false);
  const [imgPreview, setImgPreview] = useState<{ url: string; label: string; isVector?: boolean } | null>(null);

  // Video
  const [vidPrompt, setVidPrompt] = useState('');
  const [vidRatio, setVidRatio] = useState('16:9');
  const [vidPreview, setVidPreview] = useState<string | null>(null);

  // Audio / Music / TTS
  const [audioMode, setAudioMode] = useState<'tts' | 'music'>('tts');
  const [audioText, setAudioText] = useState('');
  const [ttsVoice, setTtsVoice] = useState('Aoede');
  const [audioPreview, setAudioPreview] = useState<{ url: string; mime: string; label: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/hub/media/capabilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setCaps(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiFetch]);

  const handleGenerateScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scriptPrompt.trim()) {
      setError('Descreva o que pretende criar.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/hub/department/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId: 'creator',
          prompt: `Cria um(a) ${scriptType} pronto(a) para produção.`,
          fields: {
            formato: scriptType,
            objetivo: scriptPrompt.trim(),
            publico: scriptAudience.trim() || 'Público geral',
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) throw new Error(data.error || 'Erro ao gerar roteiro.');
      setLastResult(data.result);
      onSaveAsset({
        id: `ast_${Date.now()}`,
        kind: 'script',
        title: `${scriptType}: ${scriptPrompt.trim()}`.slice(0, 100),
        prompt: scriptPrompt.trim(),
        textContent: data.result.summary,
        providerLabel: 'Gemini (Gratuito)',
        createdAtMs: Date.now(),
      });
      onNotify('Roteiro criativo gerado.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar conteúdo.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateImage = async (useVectorFallback: boolean) => {
    if (!imgPrompt.trim()) {
      setError('Descreva a imagem ou peça visual pretendida.');
      return;
    }
    setError(null);
    setLoading(true);
    setImgPreview(null);
    try {
      if (useVectorFallback) {
        const res = await apiFetch('/api/media/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: imgPrompt.trim(),
            aspectRatio: imgRatio,
            style: 'editorial clean modern',
            includeDataUri: true,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Falha ao criar arte vetorial.');
        const url = data.dataUri || data.url || (data.id ? `/api/media/generated/${data.id}` : '');
        if (!url) throw new Error('Arte gerada sem URL de pré-visualização.');
        setImgPreview({ url, label: 'Arte vetorial (SVG/PNG gratuito)', isVector: true });
        onSaveAsset({
          id: `ast_${Date.now()}`,
          kind: 'svg_graphic',
          title: imgPrompt.trim().slice(0, 90),
          prompt: imgPrompt.trim(),
          mediaDataUrl: url.startsWith('data:') ? url : undefined,
          downloadUrl: data.id ? `/api/media/generated/${data.id}?download=1` : url,
          providerLabel: 'Renderizador SVG/PNG (Gratuito)',
          createdAtMs: Date.now(),
        });
        onNotify('Gráfico vetorial gerado e pronto a transferir.');
      } else {
        const res = await apiFetch('/api/hub/creator/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: imgPrompt.trim(),
            aspectRatio: imgRatio,
            highQuality: imgHighQuality,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.dataUrl) {
          throw new Error(data.error || 'Geração de imagem IA indisponível para a chave atual.');
        }
        setImgPreview({ url: data.dataUrl, label: `Imagem IA (${data.modelUsed})` });
        onSaveAsset({
          id: `ast_${Date.now()}`,
          kind: 'image',
          title: imgPrompt.trim().slice(0, 90),
          prompt: imgPrompt.trim(),
          mediaDataUrl: data.dataUrl,
          mimeType: data.mimeType,
          providerLabel: data.modelUsed,
          createdAtMs: Date.now(),
        });
        onNotify('Imagem IA gerada com sucesso.');
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar imagem.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!vidPrompt.trim()) {
      setError('Descreva a cena do vídeo.');
      return;
    }
    setError(null);
    setLoading(true);
    setVidPreview(null);
    try {
      const res = await apiFetch('/api/hub/creator/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: vidPrompt.trim(), aspectRatio: vidRatio }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.dataUrl) {
        throw new Error(data.error || 'Geração de vídeo IA não está ativa nesta chave.');
      }
      setVidPreview(data.dataUrl);
      onSaveAsset({
        id: `ast_${Date.now()}`,
        kind: 'video',
        title: vidPrompt.trim().slice(0, 90),
        prompt: vidPrompt.trim(),
        mimeType: data.mimeType,
        providerLabel: data.modelUsed,
        createdAtMs: Date.now(),
      });
      onNotify('Vídeo gerado com sucesso.');
    } catch (err: any) {
      setError(err?.message || 'Geração de vídeo indisponível.');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateAudio = async () => {
    if (!audioText.trim()) {
      setError(audioMode === 'tts' ? 'Escreva o texto para narração.' : 'Descreva o estilo e clima da música.');
      return;
    }
    setError(null);
    setLoading(true);
    setAudioPreview(null);
    try {
      const endpoint = audioMode === 'tts' ? '/api/hub/creator/tts' : '/api/hub/creator/music';
      const body = audioMode === 'tts' ? { text: audioText.trim(), voice: ttsVoice } : { prompt: audioText.trim() };
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.dataUrl) {
        throw new Error(data.error || 'Serviço de áudio neural não disponível na chave atual.');
      }
      setAudioPreview({
        url: data.dataUrl,
        mime: data.mimeType || 'audio/wav',
        label: `${audioMode === 'tts' ? 'Narração TTS' : 'Música Lyria'} (${data.modelUsed})`,
      });
      onSaveAsset({
        id: `ast_${Date.now()}`,
        kind: audioMode === 'tts' ? 'audio' : 'music',
        title: audioText.trim().slice(0, 90),
        prompt: audioText.trim(),
        providerLabel: data.modelUsed,
        createdAtMs: Date.now(),
      });
      onNotify('Áudio gerado com sucesso.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar áudio.');
    } finally {
      setLoading(false);
    }
  };

  const handleBrowserSpeakFallback = () => {
    if (!('speechSynthesis' in window) || !audioText.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(audioText.trim());
    u.lang = 'pt-PT';
    window.speechSynthesis.speak(u);
    onNotify('A reproduzir com a voz local do navegador.');
  };

  const tabs: Array<{ id: CreatorTab; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'scripts', label: 'Design & Roteiros', icon: FileText },
    { id: 'images', label: 'Imagens', icon: ImageIcon },
    { id: 'video', label: 'Vídeos', icon: Video },
    { id: 'audio', label: 'Áudio & Voz', icon: Music },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Clapperboard className="w-4 h-4" />
          <span>AI Creator · Produção Multimédia Transparente</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Morph AI Creator
        </h1>
        <p className="text-[14.5px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          Crie roteiros, legendas, briefings visuais e artes vetoriais gratuitamente. Os geradores de foto, vídeo, música e voz neural acionam modelos oficiais v1beta quando disponíveis na chave configurada.
        </p>
      </div>

      {/* Honest Capabilities Strip */}
      {caps && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[12.5px]">
          {[
            { label: 'Roteiros & Texto', info: caps.textAndResearch },
            { label: 'Artes Vetoriais SVG/PNG', info: caps.vectorGraphicFallback },
            { label: 'Imagem / Vídeo IA', info: caps.imageGen },
            { label: 'Música / Voz Neural', info: caps.ttsNeural },
          ].map((item) => (
            <div
              key={item.label}
              className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a]"
            >
              <div className="font-semibold text-slate-900 dark:text-white">{item.label}</div>
              <div className={item.info.tier === 'free' && item.info.available ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {item.info.tier === 'free'
                  ? item.info.available
                    ? 'Ativo · Gratuito'
                    : 'Indisponível'
                  : 'Opcional · Chave paga v1beta'}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 dark:border-[#2a2a2a] pb-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setError(null);
              }}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg text-[13.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                  : 'text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#222222]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 text-[13.5px] text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl p-4">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB: SCRIPTS */}
      {tab === 'scripts' && (
        <div className="space-y-5">
          <form
            onSubmit={handleGenerateScript}
            className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                  Tipo de conteúdo
                </label>
                <select
                  value={scriptType}
                  onChange={(e) => setScriptType(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
                >
                  <option>Roteiro de vídeo publicitário (Reels/TikTok)</option>
                  <option>Roteiro de vídeo YouTube (educativo/vendas)</option>
                  <option>Carrossel e legendas para Instagram</option>
                  <option>Briefing visual e prompts para design/foto</option>
                  <option>Texto e variações de anúncio pago</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                  Público-alvo (opcional)
                </label>
                <input
                  type="text"
                  value={scriptAudience}
                  onChange={(e) => setScriptAudience(e.target.value)}
                  placeholder="Ex.: Pequenos empreendedores em Moçambique"
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                Descreva o produto, mensagem ou tema
              </label>
              <textarea
                rows={3}
                value={scriptPrompt}
                onChange={(e) => setScriptPrompt(e.target.value)}
                placeholder="Ex.: Anúncio de 30 segundos para promover entregas rápidas de acessórios tecnológicos."
                className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? 'A produzir…' : 'Gerar Roteiro / Briefing (Gratuito)'}
            </button>
          </form>

          {lastResult && (
            <ExecutionResultPanel
              result={lastResult}
              onRunInBrowser={onRunInBrowser}
              onSaveToWorkspace={onSaveToWorkspace}
              onGenerateReport={onGenerateReport}
              onSaveToMemory={onSaveToMemory}
            />
          )}
        </div>
      )}

      {/* TAB: IMAGES */}
      {tab === 'images' && (
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Descrição da imagem ou peça gráfica
            </label>
            <textarea
              rows={3}
              value={imgPrompt}
              onChange={(e) => setImgPrompt(e.target.value)}
              placeholder="Ex.: Banner minimalista para loja online de acessórios tecnológicos com fundo azul escuro e destaque de produto."
              className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="text-[13px] flex items-center gap-2 text-slate-700 dark:text-neutral-300">
              Proporção
              <select
                value={imgRatio}
                onChange={(e) => setImgRatio(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2.5 text-[13px]"
              >
                <option value="1:1">1:1 (Quadrado)</option>
                <option value="16:9">16:9 (Horizontal)</option>
                <option value="9:16">9:16 (Vertical)</option>
                <option value="4:3">4:3</option>
              </select>
            </label>
            <label className="text-[13px] flex items-center gap-2 text-slate-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={imgHighQuality}
                onChange={(e) => setImgHighQuality(e.target.checked)}
                className="rounded border-slate-300"
              />
              Usar modelo avançado v1beta (pago)
            </label>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleGenerateImage(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
              Gerar Arte Vetorial SVG/PNG (Gratuito)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleGenerateImage(false)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13.5px] font-medium cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              Gerar Fotografia IA (se chave paga ativa)
            </button>
          </div>

          {imgPreview && (
            <div className="pt-4 border-t border-slate-100 dark:border-[#262626] space-y-3">
              <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">{imgPreview.label}</div>
              <img
                src={imgPreview.url}
                alt="Pré-visualização gerada"
                className="max-h-[420px] w-auto rounded-lg border border-slate-200 dark:border-[#2f2f2f]"
              />
              <a
                href={imgPreview.url}
                download={`morph-criador-${Date.now()}.png`}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[13px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424]"
              >
                <Download className="w-4 h-4" />
                Transferir imagem
              </a>
            </div>
          )}
        </div>
      )}

      {/* TAB: VIDEO */}
      {tab === 'video' && (
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
          <p className="text-[13.5px] text-slate-600 dark:text-neutral-400">
            Requer acesso ativo ao modelo Gemini Omni Video (v1beta pago). Caso não esteja disponível para a chave atual, o servidor informa com transparência e pode gerar o roteiro e storyboard no separador <strong>Design &amp; Roteiros</strong>.
          </p>
          <textarea
            rows={3}
            value={vidPrompt}
            onChange={(e) => setVidPrompt(e.target.value)}
            placeholder="Ex.: Plano suave a mostrar um telemóvel moderno sobre uma mesa minimalista com luz dourada matinal."
            className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px]"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={vidRatio}
              onChange={(e) => setVidRatio(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px]"
            >
              <option value="16:9">16:9 (Paisagem)</option>
              <option value="9:16">9:16 (Vertical Reels)</option>
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={handleGenerateVideo}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
              {loading ? 'A gerar vídeo (pode demorar)…' : 'Tentar Gerar Vídeo IA'}
            </button>
          </div>
          {vidPreview && (
            <video src={vidPreview} controls className="w-full max-w-2xl rounded-lg border border-slate-200 dark:border-[#2f2f2f]" />
          )}
        </div>
      )}

      {/* TAB: AUDIO */}
      {tab === 'audio' && (
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAudioMode('tts')}
              className={`min-h-[38px] px-3.5 rounded-lg border text-[13px] font-medium cursor-pointer ${
                audioMode === 'tts'
                  ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#343434]'
              }`}
            >
              Narração / Texto para Voz
            </button>
            <button
              type="button"
              onClick={() => setAudioMode('music')}
              className={`min-h-[38px] px-3.5 rounded-lg border text-[13px] font-medium cursor-pointer ${
                audioMode === 'music'
                  ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'border-slate-200 dark:border-[#343434]'
              }`}
            >
              Música Instrumental (Lyria)
            </button>
          </div>

          <textarea
            rows={3}
            value={audioText}
            onChange={(e) => setAudioText(e.target.value)}
            placeholder={
              audioMode === 'tts'
                ? 'Escreva o texto para ser lido em voz alta…'
                : 'Ex.: Música eletrónica leve e otimista para abertura de vídeo institucional, 110 BPM.'
            }
            className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[14px]"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            {audioMode === 'tts' && (
              <>
                <select
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px]"
                >
                  {['Aoede', 'Puck', 'Kore', 'Zephyr', 'Fenrir'].map((v) => (
                    <option key={v} value={v}>Voz {v}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleBrowserSpeakFallback}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-medium cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  Ouvir no Navegador (Gratuito)
                </button>
              </>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={handleGenerateAudio}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
              {audioMode === 'tts' ? 'Gerar Voz Neural v1beta' : 'Gerar Música v1beta'}
            </button>
          </div>

          {audioPreview && (
            <div className="pt-3 border-t border-slate-100 dark:border-[#262626] space-y-2">
              <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">{audioPreview.label}</div>
              <audio src={audioPreview.url} controls className="w-full max-w-lg" />
            </div>
          )}
        </div>
      )}

      {/* Saved Assets Gallery */}
      {assets.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
            Criações recentes ({assets.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {assets.map((ast) => (
              <div
                key={ast.id}
                className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="text-[12px] text-slate-500 dark:text-neutral-400">{ast.providerLabel}</div>
                  <div className="text-[14px] font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {ast.title}
                  </div>
                  {ast.mediaDataUrl && (ast.kind === 'image' || ast.kind === 'svg_graphic') && (
                    <img src={ast.mediaDataUrl} alt={ast.title} className="w-full h-32 object-cover rounded-lg border border-slate-200 dark:border-[#2a2a2a]" />
                  )}
                  {ast.textContent && (
                    <p className="text-[12.5px] text-slate-600 dark:text-neutral-400 line-clamp-3">{ast.textContent}</p>
                  )}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-[#262626]">
                  <span className="text-[12px] text-slate-400 tabular-nums">
                    {new Date(ast.createdAtMs).toLocaleDateString('pt-PT')}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover criação ${ast.title}`}
                    onClick={() => onDeleteAsset(ast.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
