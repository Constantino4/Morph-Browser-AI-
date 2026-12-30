import React, { useRef, useState } from 'react';
import {
  CheckSquare,
  Copy,
  Eye,
  Languages,
  Loader2,
  Mic,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Volume2,
} from 'lucide-react';
import { TRANSLATOR_LANGUAGES } from '../../data/superhubCatalog';
import type { EcosystemExecutionResult } from '../../types/ecosystem';
import type { MeetingNoteRecord } from '../../types/superhub';
import { ExecutionResultPanel } from './ExecutionResultPanel';

// ---------- AI Vision ----------

export const AiVisionView: React.FC<{
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
  onNotify: (msg: string) => void;
}> = ({ apiFetch, onRunInBrowser, onSaveToWorkspace, onGenerateReport, onSaveToMemory, onNotify }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [mode, setMode] = useState<'analyze' | 'ocr' | 'chart' | 'ui_screenshot'>('analyze');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EcosystemExecutionResult | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 7 * 1024 * 1024) {
      setError('A imagem deve ter no máximo 7 MB.');
      return;
    }
    setMimeType(file.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => setPreviewUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
    setError(null);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewUrl) {
      setError('Carregue primeiro uma imagem.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/hub/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: previewUrl,
          mimeType,
          mode,
          prompt: prompt.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) throw new Error(data.error || 'Falha na leitura da imagem.');
      setResult(data.result);
      onNotify('Imagem analisada com sucesso.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao analisar imagem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Eye className="w-4 h-4" />
          <span>AI Vision · Multimodal &amp; OCR</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          AI Vision
        </h1>
        <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          Carregue fotografias, documentos digitalizados, capturas de ecrã ou gráficos para extrair texto (OCR) e interpretar detalhes com Gemini multimodal gratuito.
        </p>
      </div>

      <form
        onSubmit={handleAnalyze}
        className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
      >
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleFile} className="hidden" />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13.5px] font-medium cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Selecionar Imagem
          </button>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as any)}
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px]"
          >
            <option value="analyze">Análise geral</option>
            <option value="ocr">Extrair texto (OCR)</option>
            <option value="chart">Interpretar gráfico</option>
            <option value="ui_screenshot">Analisar captura de ecrã</option>
          </select>
        </div>

        {previewUrl && (
          <img src={previewUrl} alt="Imagem carregada para análise" className="max-h-72 rounded-lg border border-slate-200 dark:border-[#2f2f2f]" />
        )}

        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Pergunta opcional (ex.: Resume esta fatura ou extrai os valores da tabela)"
          className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 text-[13.5px]"
        />

        {error && <div role="alert" className="text-[13px] text-red-600 dark:text-red-400">{error}</div>}

        <button
          type="submit"
          disabled={loading || !previewUrl}
          className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
          {loading ? 'A analisar imagem…' : 'Analisar Imagem'}
        </button>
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

// ---------- AI Translator ----------

export const AiTranslatorView: React.FC<{
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onSaveVaultNote: (note: { title: string; folder: string; content: string; source?: 'workspace' }) => Promise<unknown>;
  onNotify: (msg: string) => void;
}> = ({ apiFetch, onSaveVaultNote, onNotify }) => {
  const [sourceLang, setSourceLang] = useState('Auto-detetar');
  const [targetLang, setTargetLang] = useState('English');
  const [tone, setTone] = useState('Natural e fiel');
  const [sourceText, setSourceText] = useState('');
  const [translated, setTranslated] = useState('');
  const [detected, setDetected] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceText.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/hub/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sourceText.trim(), sourceLang, targetLang, tone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.translatedText) throw new Error(data.error || 'Erro ao traduzir.');
      setTranslated(data.translatedText);
      setDetected(data.detectedLanguage || '');
      onNotify('Tradução concluída.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao traduzir texto.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Languages className="w-4 h-4" />
          <span>AI Translator · Preservação de Contexto e Tom</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          AI Translator
        </h1>
      </div>

      <form onSubmit={handleTranslate} className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <select value={sourceLang} onChange={(e) => setSourceLang(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] px-3 text-[13px]">
            {TRANSLATOR_LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <span className="text-slate-400">→</span>
          <select value={targetLang} onChange={(e) => setTargetLang(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] px-3 text-[13px]">
            {TRANSLATOR_LANGUAGES.filter((l) => l !== 'Auto-detetar').map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select value={tone} onChange={(e) => setTone(e.target.value)} className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#1a1a1a] px-3 text-[13px]">
            <option>Natural e fiel</option>
            <option>Formal / empresarial</option>
            <option>Simples e acessível</option>
            <option>Técnico / académico</option>
          </select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <textarea
            rows={10}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Escreva ou cole o texto original aqui…"
            className="w-full rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] p-4 text-[14px] leading-relaxed"
          />
          <div className="relative flex flex-col">
            <textarea
              rows={10}
              readOnly
              value={translated}
              placeholder="A tradução aparecerá aqui preservando listas e estrutura."
              className="w-full rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-slate-50 dark:bg-[#141414] p-4 text-[14px] leading-relaxed"
            />
            {detected && (
              <div className="mt-1.5 text-[12px] text-slate-500">Origem detetada: {detected}</div>
            )}
          </div>
        </div>

        {error && <div role="alert" className="text-[13px] text-red-600">{error}</div>}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="submit"
            disabled={loading}
            className="min-h-[40px] inline-flex items-center gap-2 px-5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Languages className="w-4 h-4" />}
            Traduzir
          </button>
          {translated && (
            <>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(translated);
                  onNotify('Tradução copiada.');
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[13px] font-medium cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Copiar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onSaveVaultNote({
                    title: `Tradução (${targetLang})`,
                    folder: 'Traduções',
                    content: translated,
                    source: 'workspace',
                  });
                  onNotify('Tradução guardada nas Notas.');
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[13px] font-medium cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Guardar nas Notas
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
};

// ---------- AI Meeting Assistant ----------

export const AiMeetingAssistantView: React.FC<{
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  meetings: MeetingNoteRecord[];
  onSaveMeeting: (m: MeetingNoteRecord) => void;
  onDeleteMeeting: (id: string) => void;
  onSendTask: (title: string) => Promise<void>;
  onSaveVaultNote: (note: { title: string; folder: string; content: string; source?: 'workspace' }) => Promise<unknown>;
  onNotify: (msg: string) => void;
}> = ({ apiFetch, meetings, onSaveMeeting, onDeleteMeeting, onSendTask, onSaveVaultNote, onNotify }) => {
  const [title, setTitle] = useState('');
  const [participants, setParticipants] = useState('');
  const [transcript, setTranscript] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<MeetingNoteRecord | null>(meetings[0] || null);

  const handleSummarize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent) {
      setError('Confirme o consentimento dos participantes antes de processar.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/hub/meeting/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || 'Reunião',
          participants: participants.trim(),
          transcript: transcript.trim(),
          consentConfirmed: consent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.summary) throw new Error(data.error || 'Erro ao resumir reunião.');
      const now = Date.now();
      const record: MeetingNoteRecord = {
        id: `meet_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim() || 'Reunião',
        participants: participants.trim(),
        dateIso: new Date().toISOString().slice(0, 10),
        consentConfirmed: true,
        transcript: transcript.trim().slice(0, 18000),
        summary: data.summary,
        keyTopics: Array.isArray(data.keyTopics) ? data.keyTopics : [],
        decisions: Array.isArray(data.decisions) ? data.decisions : [],
        actionItems: Array.isArray(data.actionItems)
          ? data.actionItems.map((a: any, i: number) => ({
              id: `act_${now}_${i}`,
              title: a.title,
              owner: a.owner,
              dueHint: a.dueHint,
              sentToTasks: false,
            }))
          : [],
        minutesMarkdown: data.minutesMarkdown || data.summary,
        createdAtMs: now,
        updatedAtMs: now,
      };
      onSaveMeeting(record);
      setActive(record);
      onNotify('Ata, decisões e tarefas extraídas.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao processar reunião.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Users className="w-4 h-4" />
          <span>AI Meeting Assistant · Resumo, Decisões &amp; Tarefas</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          AI Meeting Assistant
        </h1>
      </div>

      <form
        onSubmit={handleSummarize}
        className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título da reunião (ex.: Alinhamento semanal)"
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
          />
          <input
            type="text"
            value={participants}
            onChange={(e) => setParticipants(e.target.value)}
            placeholder="Participantes (opcional)"
            className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
          />
        </div>
        <textarea
          rows={5}
          required
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Cole aqui a transcrição ou notas brutas da reunião…"
          className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] p-3.5 text-[13.5px]"
        />
        <label className="flex items-start gap-2.5 text-[13px] text-slate-700 dark:text-neutral-300 cursor-pointer">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1 rounded border-slate-300"
          />
          <span>Confirmo que todos os participantes autorizaram o registo e processamento destas notas/transcrição.</span>
        </label>
        {error && <div role="alert" className="text-[13px] text-red-600">{error}</div>}
        <button
          type="submit"
          disabled={loading}
          className="min-h-[40px] inline-flex items-center gap-2 px-5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          Gerar Resumo e Ata
        </button>
      </form>

      {active && (
        <section className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">{active.title}</h2>
              <div className="text-[12px] text-slate-500 tabular-nums">{active.dateIso}{active.participants ? ` · ${active.participants}` : ''}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await onSaveVaultNote({ title: `Ata: ${active.title}`, folder: 'Reuniões', content: active.minutesMarkdown, source: 'workspace' });
                onNotify('Ata guardada nas Notas.');
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] text-[13px] font-medium cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Guardar Ata
            </button>
          </div>
          <p className="text-[14px] text-slate-700 dark:text-neutral-300 leading-relaxed">{active.summary}</p>
          {active.decisions.length > 0 && (
            <div className="space-y-1">
              <div className="text-[13.5px] font-semibold">Decisões tomadas</div>
              <ul className="list-disc pl-5 text-[13.5px] text-slate-700 dark:text-neutral-300 space-y-1">
                {active.decisions.map((d, i) => <li key={i}>{d}</li>)}
              </ul>
            </div>
          )}
          {active.actionItems.length > 0 && (
            <div className="space-y-2">
              <div className="text-[13.5px] font-semibold">Tarefas identificadas</div>
              <div className="divide-y divide-slate-100 dark:divide-[#262626]">
                {active.actionItems.map((act) => (
                  <div key={act.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div>
                      <span className="font-medium text-slate-900 dark:text-white">{act.title}</span>
                      <span className="text-slate-500 ml-2">({act.owner || 'Sem responsável'} · {act.dueHint || 'Sem prazo'})</span>
                    </div>
                    <button
                      type="button"
                      disabled={act.sentToTasks}
                      onClick={async () => {
                        await onSendTask(act.title);
                        const updated: MeetingNoteRecord = {
                          ...active,
                          actionItems: active.actionItems.map((x) => (x.id === act.id ? { ...x, sentToTasks: true } : x)),
                        };
                        onSaveMeeting(updated);
                        setActive(updated);
                        onNotify('Tarefa enviada para My Tasks.');
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-md border border-slate-200 dark:border-[#343434] text-[12px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      {act.sentToTasks ? 'Adicionada' : 'Enviar p/ My Tasks'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {meetings.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {meetings.map((m) => (
            <div key={m.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] flex items-center justify-between gap-2">
              <button type="button" onClick={() => setActive(m)} className="text-left min-w-0 flex-1 cursor-pointer">
                <div className="text-[13.5px] font-semibold truncate">{m.title}</div>
                <div className="text-[12px] text-slate-500 tabular-nums">{m.dateIso} · {m.actionItems.length} tarefas</div>
              </button>
              <button
                type="button"
                aria-label={`Eliminar reunião ${m.title}`}
                onClick={() => {
                  onDeleteMeeting(m.id);
                  if (active?.id === m.id) setActive(null);
                }}
                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------- AI Voice ----------

export const AiVoiceView: React.FC<{
  isVoiceActive: boolean;
  onToggleVoice: () => void;
  onNotify: (msg: string) => void;
}> = ({ isVoiceActive, onToggleVoice, onNotify }) => {
  const [readText, setReadText] = useState('');

  const handleSpeak = () => {
    if (!('speechSynthesis' in window) || !readText.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(readText.trim());
    u.lang = 'pt-PT';
    window.speechSynthesis.speak(u);
    onNotify('A ler texto em voz alta.');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Mic className="w-4 h-4" />
          <span>AI Voice · Conversa em Tempo Real &amp; Leitura</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          AI Voice
        </h1>
      </div>

      <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-6 space-y-4">
        <h2 className="text-[16px] font-semibold">Conversa por voz em tempo real (Live)</h2>
        <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-xl">
          Ative o assistente de voz bidirecional já integrado no Morph Browser AI para ditar pedidos, fazer perguntas e controlar tarefas falando naturalmente.
        </p>
        <button
          type="button"
          onClick={onToggleVoice}
          className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[14px] font-semibold cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          {isVoiceActive ? 'Desativar Modo de Voz' : 'Iniciar Conversa por Voz'}
        </button>
      </div>

      <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-6 space-y-3">
        <h2 className="text-[16px] font-semibold">Leitura rápida de texto (voz local do navegador)</h2>
        <textarea
          rows={4}
          value={readText}
          onChange={(e) => setReadText(e.target.value)}
          placeholder="Cole um resumo, e-mail ou apontamento para ouvir em voz alta…"
          className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] p-3.5 text-[14px]"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSpeak}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg border border-slate-200 dark:border-[#343434] text-[13.5px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            Ouvir texto
          </button>
          <button
            type="button"
            onClick={() => window.speechSynthesis?.cancel()}
            className="min-h-[40px] px-4 rounded-lg border border-slate-200 dark:border-[#343434] text-[13.5px] text-slate-600 cursor-pointer"
          >
            Parar
          </button>
        </div>
      </div>
    </div>
  );
};
