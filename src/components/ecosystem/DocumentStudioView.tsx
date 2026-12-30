import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import { DOCUMENT_TEMPLATES } from '../../data/superhubCatalog';
import type { DocumentTemplateId } from '../../types/superhub';
import type { EcosystemReportItem } from '../../types/ecosystem';
import {
  exportReportAsCsv,
  exportReportAsDocx,
  exportReportAsPdf,
} from '../../utils/reportExporter';

interface DocumentStudioViewProps {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  memoryContext: string;
  onSaveVaultNote: (note: {
    title: string;
    folder: string;
    content: string;
    source?: 'workspace';
  }) => Promise<unknown>;
  onSaveReport: (report: EcosystemReportItem) => void;
  onNotify: (msg: string) => void;
}

export const DocumentStudioView: React.FC<DocumentStudioViewProps> = ({
  apiFetch,
  memoryContext,
  onSaveVaultNote,
  onSaveReport,
  onNotify,
}) => {
  const [templateId, setTemplateId] = useState<DocumentTemplateId>('proposal');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [structuredDoc, setStructuredDoc] = useState<EcosystemReportItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'docx' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeTemplate = DOCUMENT_TEMPLATES.find((t) => t.id === templateId) || DOCUMENT_TEMPLATES[0];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instructions.trim()) {
      setError('Indique o conteúdo ou briefing do documento.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch('/api/hub/department/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId: 'documents',
          modeId: templateId,
          prompt: instructions.trim(),
          fields: {
            titulo: title.trim() || activeTemplate.label,
            tipo: activeTemplate.label,
            textoBase: draftBody.trim() ? draftBody.slice(0, 3000) : '',
          },
          memoryContext: memoryContext || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) throw new Error(data.error || 'Erro ao criar documento.');

      const result = data.result;
      const now = Date.now();
      const docTitle = title.trim() || result.objective || activeTemplate.label;
      const report: EcosystemReportItem = {
        id: `doc_${now}_${Math.random().toString(36).slice(2, 6)}`,
        title: docTitle.slice(0, 160),
        objective: instructions.trim().slice(0, 600),
        executiveSummary: result.summary,
        collectedInfo: result.sections,
        comparisons: result.comparisons,
        tables: result.tables,
        sources: result.sources,
        conclusions: result.conclusions,
        recommendations: result.recommendations,
        originKind: 'tool',
        originName: `Document Studio · ${activeTemplate.label}`,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setStructuredDoc(report);
      const md = [
        `# ${report.title}`,
        '',
        report.executiveSummary,
        '',
        ...report.collectedInfo.flatMap((s) => [`## ${s.heading}`, s.content, '']),
        ...(report.recommendations.length > 0
          ? ['## Próximos passos', ...report.recommendations.map((r) => `- ${r}`)]
          : []),
      ].join('\n');
      setDraftBody(md);
      if (!title.trim()) setTitle(report.title);
      onNotify(`${activeTemplate.label} gerado e pronto para editar ou exportar.`);
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar documento.');
    } finally {
      setLoading(false);
    }
  };

  const buildCurrentReport = (): EcosystemReportItem => {
    const now = Date.now();
    if (structuredDoc && draftBody.trim()) {
      return {
        ...structuredDoc,
        title: title.trim() || structuredDoc.title,
        executiveSummary: draftBody.trim().slice(0, 1000),
        collectedInfo: [{ heading: 'Conteúdo editado', content: draftBody.trim() }],
        updatedAtMs: now,
      };
    }
    return {
      id: `doc_${now}`,
      title: title.trim() || activeTemplate.label,
      objective: instructions.trim() || activeTemplate.description,
      executiveSummary: draftBody.trim().slice(0, 500),
      collectedInfo: [{ heading: activeTemplate.label, content: draftBody.trim() }],
      comparisons: [],
      tables: structuredDoc?.tables || [],
      sources: structuredDoc?.sources || [],
      conclusions: structuredDoc?.conclusions || [],
      recommendations: structuredDoc?.recommendations || [],
      originKind: 'manual',
      originName: 'Document Studio',
      createdAtMs: now,
      updatedAtMs: now,
    };
  };

  const handleExport = async (format: 'pdf' | 'docx' | 'csv') => {
    if (!draftBody.trim() && !structuredDoc) {
      setError('Gere ou escreva primeiro o conteúdo do documento.');
      return;
    }
    setExporting(format);
    try {
      const rep = structuredDoc && !draftBody.trim() ? structuredDoc : buildCurrentReport();
      if (format === 'pdf') await exportReportAsPdf(rep);
      if (format === 'docx') await exportReportAsDocx(rep);
      if (format === 'csv') exportReportAsCsv(rep);
      onNotify(`Ficheiro ${format.toUpperCase()} exportado.`);
    } catch (err: any) {
      setError(err?.message || `Falha ao exportar ${format.toUpperCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  const handleSaveAll = async () => {
    if (!draftBody.trim()) return;
    const rep = buildCurrentReport();
    onSaveReport(rep);
    await onSaveVaultNote({
      title: rep.title,
      folder: 'Documentos',
      content: draftBody,
      source: 'workspace',
    });
    onNotify('Documento guardado nas Notas e nos Relatórios.');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <FileText className="w-4 h-4" />
          <span>Document Studio · PDF, DOCX &amp; CSV</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Document Studio
        </h1>
        <p className="text-[14.5px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          Crie, edite e exporte currículos, propostas comerciais, cartas, relatórios, roteiros, apresentações estruturadas e tabelas em formatos reais no navegador.
        </p>
      </div>

      {/* Template Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {DOCUMENT_TEMPLATES.map((tpl) => {
          const active = tpl.id === templateId;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setTemplateId(tpl.id)}
              className={`min-h-[42px] px-3 py-2 rounded-lg border text-[12.5px] font-medium text-left cursor-pointer transition-colors ${
                active
                  ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                  : 'border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] text-slate-700 dark:text-neutral-200 hover:bg-slate-50 dark:hover:bg-[#222222]'
              }`}
            >
              {tpl.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Composer */}
        <form
          onSubmit={handleGenerate}
          className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4 h-fit"
        >
          <div className="space-y-1">
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
              {activeTemplate.label}
            </h2>
            <p className="text-[12.5px] text-slate-500 dark:text-neutral-400">
              {activeTemplate.description}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="doc-title" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Título do documento
            </label>
            <input
              id="doc-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`Ex.: ${activeTemplate.label} — Projeto 2026`}
              className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="doc-instructions" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Instruções e dados principais
            </label>
            <textarea
              id="doc-instructions"
              rows={5}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={activeTemplate.placeholder}
              className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[13.5px]"
            />
          </div>

          {error && (
            <div role="alert" className="text-[13px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'A redigir documento…' : `Gerar ${activeTemplate.label}`}
          </button>
        </form>

        {/* Live Editor & Real Export */}
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white">
              Editor &amp; Exportação
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={!draftBody.trim()}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] text-[12.5px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                Guardar
              </button>
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                disabled={exporting !== null}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[12.5px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
              >
                {exporting === 'pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                PDF
              </button>
              <button
                type="button"
                onClick={() => handleExport('docx')}
                disabled={exporting !== null}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[12.5px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
              >
                {exporting === 'docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                DOCX
              </button>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                disabled={exporting !== null}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[12.5px] font-medium hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>

          <textarea
            aria-label="Conteúdo do documento"
            rows={15}
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            placeholder="O documento gerado aparece aqui para revisão livre — ou comece a escrever diretamente."
            className="flex-1 w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-3 text-[13.5px] leading-relaxed font-mono"
          />

          {structuredDoc && structuredDoc.tables.length > 0 && (
            <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">
              Inclui {structuredDoc.tables.length} tabela(s) estruturada(s) — incluídas automaticamente na exportação PDF, DOCX e CSV.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
