import React from 'react';
import {
  BookmarkPlus,
  Brain,
  ExternalLink,
  FileSpreadsheet,
  Globe,
} from 'lucide-react';
import type { EcosystemExecutionResult } from '../../types/ecosystem';

interface ExecutionResultPanelProps {
  result: EcosystemExecutionResult;
  onRunInBrowser: (directive: string) => void;
  onSaveToWorkspace: (result: EcosystemExecutionResult) => void;
  onGenerateReport: (result: EcosystemExecutionResult) => void;
  onSaveToMemory: (result: EcosystemExecutionResult) => void;
}

export const ExecutionResultPanel: React.FC<ExecutionResultPanelProps> = ({
  result,
  onRunInBrowser,
  onSaveToWorkspace,
  onGenerateReport,
  onSaveToMemory,
}) => {
  return (
    <section
      aria-label={`Resultado de ${result.sourceName}`}
      className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] divide-y divide-slate-200 dark:divide-[#2a2a2a]"
    >
      {/* Header & actions */}
      <div className="p-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">
            <span>{result.sourceName}</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span className="tabular-nums">
              {new Date(result.createdAtMs).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}
            </span>
            {result.usedMemory && (
              <>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>Memória ativa aplicada</span>
              </>
            )}
          </div>
          <h3 className="text-[17px] font-semibold text-slate-900 dark:text-white leading-snug">
            {result.objective}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onRunInBrowser(result.browserDirective || result.objective)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-[13px] font-semibold transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            Executar no Navegador
          </button>
          <button
            type="button"
            onClick={() => onGenerateReport(result)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-slate-800 dark:text-neutral-100 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Gerar Relatório
          </button>
          <button
            type="button"
            onClick={() => onSaveToWorkspace(result)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-slate-800 dark:text-neutral-100 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Guardar no Workspace
          </button>
          <button
            type="button"
            onClick={() => onSaveToMemory(result)}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#212121] hover:bg-slate-50 dark:hover:bg-[#2a2a2a] text-slate-800 dark:text-neutral-100 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Brain className="w-3.5 h-3.5" />
            Guardar na Memória
          </button>
        </div>
      </div>

      {/* Executive Summary */}
      <div className="p-5 space-y-2">
        <h4 className="text-[13px] font-semibold text-slate-900 dark:text-neutral-100">
          Resumo executivo
        </h4>
        <p className="text-[14.5px] leading-relaxed text-slate-700 dark:text-neutral-300 max-w-[76ch] whitespace-pre-line">
          {result.summary}
        </p>
      </div>

      {/* Sections */}
      {result.sections.length > 0 && (
        <div className="p-5 space-y-5">
          {result.sections.map((sec, idx) => (
            <div key={idx} className="space-y-1.5">
              <h4 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
                {sec.heading}
              </h4>
              <p className="text-[14px] leading-relaxed text-slate-700 dark:text-neutral-300 max-w-[78ch] whitespace-pre-line">
                {sec.content}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Structured Tables */}
      {result.tables.length > 0 && (
        <div className="p-5 space-y-5">
          {result.tables.map((tbl, tIdx) => (
            <div key={tIdx} className="space-y-2">
              <h4 className="text-[14px] font-semibold text-slate-900 dark:text-white">
                {tbl.title}
              </h4>
              <div className="overflow-x-auto border border-slate-200 dark:border-[#2f2f2f] rounded-lg">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead className="bg-slate-50 dark:bg-[#212121] border-b border-slate-200 dark:border-[#2f2f2f]">
                    <tr>
                      {tbl.columns.map((col, cIdx) => (
                        <th
                          key={cIdx}
                          className="px-3.5 py-2.5 font-semibold text-slate-700 dark:text-neutral-200 whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#262626]">
                    {tbl.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-[#202020]">
                        {tbl.columns.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3.5 py-2.5 text-slate-700 dark:text-neutral-300 align-top tabular-nums"
                          >
                            {row[cIdx] ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comparisons */}
      {result.comparisons.length > 0 && (
        <div className="p-5 space-y-3">
          <h4 className="text-[14px] font-semibold text-slate-900 dark:text-white">
            Comparação estruturada
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {result.comparisons.map((item, i) => (
              <div
                key={i}
                className="p-4 rounded-lg border border-slate-200 dark:border-[#2d2d2d] bg-slate-50/50 dark:bg-[#202020] space-y-2.5"
              >
                <div className="font-semibold text-[14.5px] text-slate-900 dark:text-white">
                  {item.name}
                </div>
                {item.pros.length > 0 && (
                  <div className="text-[13px] text-slate-700 dark:text-neutral-300">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">Pontos fortes: </span>
                    {item.pros.join(' · ')}
                  </div>
                )}
                {item.cons.length > 0 && (
                  <div className="text-[13px] text-slate-700 dark:text-neutral-300">
                    <span className="font-semibold text-amber-700 dark:text-amber-400">Limitações: </span>
                    {item.cons.join(' · ')}
                  </div>
                )}
                {item.notes && (
                  <p className="text-[12.5px] text-slate-500 dark:text-neutral-400">{item.notes}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Conclusions & Recommendations */}
      {(result.conclusions.length > 0 || result.recommendations.length > 0) && (
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {result.conclusions.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                Conclusões
              </h4>
              <ul className="space-y-1.5 text-[13.5px] text-slate-700 dark:text-neutral-300 list-disc pl-5">
                {result.conclusions.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          {result.recommendations.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                Próximos passos recomendados
              </h4>
              <ul className="space-y-1.5 text-[13.5px] text-slate-700 dark:text-neutral-300 list-disc pl-5">
                {result.recommendations.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Verified Sources */}
      {result.sources.length > 0 && (
        <div className="p-5 space-y-2.5">
          <h4 className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
            Fontes consultadas ({result.sources.length})
          </h4>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {result.sources.map((src, idx) => (
              <li key={idx} className="min-w-0">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2c2c2c] hover:bg-slate-50 dark:hover:bg-[#222222] transition-colors text-[13px] min-w-0"
                >
                  <span className="truncate text-slate-800 dark:text-neutral-200">
                    {src.title}
                    {src.domain ? (
                      <span className="text-slate-500 dark:text-neutral-400"> · {src.domain}</span>
                    ) : null}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
