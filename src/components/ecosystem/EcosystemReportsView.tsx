import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { EcosystemProjectItem, EcosystemReportItem } from '../../types/ecosystem';
import { formatRelativeDatePt } from '../../utils/ecosystemHelpers';
import { exportReportAsCsv, exportReportAsDocx, exportReportAsPdf } from '../../utils/reportExporter';

interface EcosystemReportsViewProps {
  reports: EcosystemReportItem[];
  selectedReportId: string | null;
  onSelectReport: (reportId: string | null) => void;
  projects: EcosystemProjectItem[];
  onGenerateAiReport: (params: {
    title: string;
    objective: string;
    contextText: string;
    projectId?: string;
  }) => Promise<EcosystemReportItem>;
  onCreateManualReport: (report: EcosystemReportItem) => void;
  onDeleteReport: (reportId: string) => void;
  onNotify: (msg: string) => void;
}

export const EcosystemReportsView: React.FC<EcosystemReportsViewProps> = ({
  reports,
  selectedReportId,
  onSelectReport,
  projects,
  onGenerateAiReport,
  onCreateManualReport,
  onDeleteReport,
  onNotify,
}) => {
  const activeReport = reports.find((r) => r.id === selectedReportId) || null;
  const [showGenerator, setShowGenerator] = useState(false);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [contextText, setContextText] = useState('');
  const [projectId, setProjectId] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (objective.trim().length < 5) {
      setError('Descreva o objetivo da pesquisa para criar o relatório.');
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const created = await onGenerateAiReport({
        title: title.trim() || objective.trim().slice(0, 80),
        objective: objective.trim(),
        contextText: contextText.trim(),
        projectId: projectId || undefined,
      });
      setTitle('');
      setObjective('');
      setContextText('');
      setShowGenerator(false);
      onSelectReport(created.id);
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar relatório.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCreateQuickManual = () => {
    if (!title.trim() || !objective.trim()) {
      setError('Preencha pelo menos título e objetivo para guardar manualmente.');
      return;
    }
    const now = Date.now();
    const manual: EcosystemReportItem = {
      id: `rep_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      objective: objective.trim(),
      executiveSummary: contextText.trim() || objective.trim(),
      collectedInfo: contextText.trim() ? [{ heading: 'Notas recolhidas', content: contextText.trim() }] : [],
      comparisons: [],
      tables: [],
      sources: [],
      conclusions: [],
      recommendations: [],
      originKind: 'manual',
      originName: 'Manual',
      projectId: projectId || undefined,
      createdAtMs: now,
      updatedAtMs: now,
    };
    onCreateManualReport(manual);
    setTitle('');
    setObjective('');
    setContextText('');
    setShowGenerator(false);
    onSelectReport(manual.id);
  };

  const runExport = async (fmt: 'pdf' | 'docx' | 'csv', rep: EcosystemReportItem) => {
    setExportingFmt(fmt);
    try {
      if (fmt === 'pdf') {
        const f = await exportReportAsPdf(rep);
        onNotify(`PDF exportado: ${f}`);
      } else if (fmt === 'csv') {
        const f = exportReportAsCsv(rep);
        onNotify(`CSV exportado: ${f}`);
      } else {
        const f = await exportReportAsDocx(rep);
        onNotify(`DOCX exportado: ${f}`);
      }
    } catch (err: any) {
      onNotify(err?.message || `Não foi possível exportar em ${fmt.toUpperCase()}.`);
    } finally {
      setExportingFmt(null);
    }
  };

  if (activeReport) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectReport(null)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar aos Relatórios
            </button>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-white leading-snug">
              {activeReport.title}
            </h1>
            <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
              <span>{activeReport.originName || 'Relatório'}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{new Date(activeReport.updatedAtMs).toLocaleDateString('pt-PT')}</span>
              <span aria-hidden="true" className="mx-1.5">·</span>
              <span>{activeReport.sources.length} fontes</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void runExport('pdf', activeReport)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {exportingFmt === 'pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Exportar PDF
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void runExport('docx', activeReport)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] text-slate-800 dark:text-neutral-100 text-[13px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {exportingFmt === 'docx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
              Exportar DOCX
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => void runExport('csv', activeReport)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] text-slate-800 dark:text-neutral-100 text-[13px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {exportingFmt === 'csv' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
              Exportar CSV
            </button>
          </div>
        </div>

        <article className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-200 dark:divide-[#2a2a2a]">
          <section className="p-5 space-y-1.5">
            <h2 className="text-[13px] font-semibold text-slate-900 dark:text-neutral-100">Objetivo da pesquisa</h2>
            <p className="text-[14.5px] text-slate-700 dark:text-neutral-300 leading-relaxed max-w-[78ch]">{activeReport.objective}</p>
          </section>

          <section className="p-5 space-y-1.5">
            <h2 className="text-[13px] font-semibold text-slate-900 dark:text-neutral-100">Resumo executivo</h2>
            <p className="text-[14.5px] text-slate-700 dark:text-neutral-300 leading-relaxed max-w-[78ch] whitespace-pre-line">{activeReport.executiveSummary}</p>
          </section>

          {activeReport.collectedInfo.length > 0 && (
            <section className="p-5 space-y-4">
              <h2 className="text-[14px] font-semibold text-slate-900 dark:text-white">Informações recolhidas</h2>
              {activeReport.collectedInfo.map((sec, idx) => (
                <div key={idx} className="space-y-1">
                  <h3 className="text-[14px] font-semibold text-slate-800 dark:text-neutral-200">{sec.heading}</h3>
                  <p className="text-[14px] text-slate-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line max-w-[78ch]">{sec.content}</p>
                </div>
              ))}
            </section>
          )}

          {activeReport.tables.length > 0 && (
            <section className="p-5 space-y-4">
              {activeReport.tables.map((tbl, idx) => (
                <div key={idx} className="space-y-2">
                  <h2 className="text-[14px] font-semibold text-slate-900 dark:text-white">{tbl.title}</h2>
                  <div className="overflow-x-auto border border-slate-200 dark:border-[#2f2f2f] rounded-lg">
                    <table className="w-full text-left border-collapse text-[13px]">
                      <thead className="bg-slate-50 dark:bg-[#212121] border-b border-slate-200 dark:border-[#2f2f2f]">
                        <tr>
                          {tbl.columns.map((c, ci) => (
                            <th key={ci} className="px-3.5 py-2.5 font-semibold text-slate-700 dark:text-neutral-200 whitespace-nowrap">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#262626]">
                        {tbl.rows.map((r, ri) => (
                          <tr key={ri}>
                            {tbl.columns.map((_, ci) => (
                              <td key={ci} className="px-3.5 py-2.5 text-slate-700 dark:text-neutral-300 tabular-nums">{r[ci] ?? '—'}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </section>
          )}

          {activeReport.comparisons.length > 0 && (
            <section className="p-5 space-y-3">
              <h2 className="text-[14px] font-semibold text-slate-900 dark:text-white">Comparações</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {activeReport.comparisons.map((c, idx) => (
                  <div key={idx} className="p-4 rounded-lg border border-slate-200 dark:border-[#2e2e2e] bg-slate-50/50 dark:bg-[#202020] space-y-1.5">
                    <div className="font-semibold text-[14px] text-slate-900 dark:text-white">{c.name}</div>
                    {c.pros.length > 0 && <div className="text-[13px] text-slate-700 dark:text-neutral-300"><b>Prós:</b> {c.pros.join(' · ')}</div>}
                    {c.cons.length > 0 && <div className="text-[13px] text-slate-700 dark:text-neutral-300"><b>Contras:</b> {c.cons.join(' · ')}</div>}
                    {c.notes && <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">{c.notes}</div>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {(activeReport.conclusions.length > 0 || activeReport.recommendations.length > 0) && (
            <section className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
              {activeReport.conclusions.length > 0 && (
                <div className="space-y-1.5">
                  <h2 className="text-[14px] font-semibold text-slate-900 dark:text-white">Conclusões</h2>
                  <ul className="list-disc pl-5 space-y-1 text-[13.5px] text-slate-700 dark:text-neutral-300">
                    {activeReport.conclusions.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                </div>
              )}
              {activeReport.recommendations.length > 0 && (
                <div className="space-y-1.5">
                  <h2 className="text-[14px] font-semibold text-slate-900 dark:text-white">Recomendações</h2>
                  <ul className="list-disc pl-5 space-y-1 text-[13.5px] text-slate-700 dark:text-neutral-300">
                    {activeReport.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
            </section>
          )}

          {activeReport.sources.length > 0 && (
            <section className="p-5 space-y-2.5">
              <h2 className="text-[14px] font-semibold text-slate-900 dark:text-white">Fontes consultadas</h2>
              <ul className="space-y-1.5">
                {activeReport.sources.map((s, idx) => (
                  <li key={idx}>
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[13px] text-blue-600 dark:text-blue-400 hover:underline break-all"
                    >
                      <span>{s.title || s.url}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Relatórios Profissionais
          </h1>
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Produza relatórios completos com fontes verificáveis e exporte diretamente em PDF, DOCX e CSV.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowGenerator((v) => !v)}
          className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo relatório
        </button>
      </div>

      {showGenerator && (
        <form
          onSubmit={handleGenerate}
          className="p-5 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-3.5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label htmlFor="rep-title" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                Título
              </label>
              <input
                id="rep-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Análise do Mercado de Energia Solar 2026"
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rep-proj" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
                Projeto (opcional)
              </label>
              <select
                id="rep-proj"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] text-slate-900 dark:text-white"
              >
                <option value="">Sem projeto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="rep-obj" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Objetivo da pesquisa *
            </label>
            <textarea
              id="rep-obj"
              rows={2}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Descreva exatamente o que o relatório deve investigar, comparar e concluir."
              className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 py-2 text-[13.5px] text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="rep-ctx" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
              Notas ou dados de apoio (opcional)
            </label>
            <textarea
              id="rep-ctx"
              rows={3}
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              placeholder="Cole aqui notas, links ou descobertas que queira incorporar no relatório."
              className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 py-2 text-[13.5px] text-slate-900 dark:text-white"
            />
          </div>

          {error && (
            <div role="alert" className="flex items-center gap-2 text-[13px] text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-4 h-4" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCreateQuickManual}
              className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] text-[13px] font-medium text-slate-700 dark:text-neutral-200 cursor-pointer"
            >
              Guardar rascunho manual
            </button>
            <button
              type="submit"
              disabled={isGenerating}
              className="min-h-[38px] inline-flex items-center gap-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-[13px] font-semibold cursor-pointer"
            >
              {isGenerating && <Loader2 className="w-4 h-4 animate-spin" />}
              {isGenerating ? 'A gerar relatório...' : 'Gerar relatório com IA'}
            </button>
          </div>
        </form>
      )}

      {reports.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-[#343434] text-center space-y-2.5">
          <FileSpreadsheet className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-[14px] text-slate-600 dark:text-neutral-400">
            Ainda não tem relatórios guardados. Gere um relatório acima ou clique em "Gerar Relatório" a partir de qualquer agente ou ferramenta.
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-100 dark:divide-[#262626]">
          {reports.map((rep) => (
            <div key={rep.id} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => onSelectReport(rep.id)}
                className="text-left min-w-0 flex-1 space-y-0.5 cursor-pointer"
              >
                <div className="text-[15px] font-semibold text-slate-900 dark:text-white hover:underline truncate">
                  {rep.title}
                </div>
                <div className="text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
                  {rep.originName || 'Relatório'} · {rep.tables.length} tabelas · {rep.sources.length} fontes · {formatRelativeDatePt(rep.updatedAtMs)}
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void runExport('pdf', rep)}
                  className="min-h-[32px] px-2.5 rounded-md border border-slate-200 dark:border-[#343434] text-[12px] font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer"
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => void runExport('docx', rep)}
                  className="min-h-[32px] px-2.5 rounded-md border border-slate-200 dark:border-[#343434] text-[12px] font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer"
                >
                  DOCX
                </button>
                <button
                  type="button"
                  onClick={() => void runExport('csv', rep)}
                  className="min-h-[32px] px-2.5 rounded-md border border-slate-200 dark:border-[#343434] text-[12px] font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer"
                >
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReport(rep.id)}
                  aria-label={`Apagar relatório ${rep.title}`}
                  className="min-h-[32px] px-2 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
