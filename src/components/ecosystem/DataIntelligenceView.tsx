import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DataAnalysisSession, ParsedTabularDataset } from '../../types/superhub';
import { buildChartSeriesFromDataset, parseTabularText } from '../../utils/superhubHelpers';
import { exportReportAsPdf } from '../../utils/reportExporter';

const CHART_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#0891b2', '#e11d48'];

const SAMPLE_CSV = `Mes;Vendas;Despesas;Clientes
Jan;4200;2600;38
Fev;5100;2800;44
Mar;4900;2950;41
Abr;6400;3100;56
Mai;7200;3400;63
Jun;6800;3300;59`;

interface DataIntelligenceViewProps {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  sessions: DataAnalysisSession[];
  onSaveSession: (session: DataAnalysisSession) => void;
  onNotify: (msg: string) => void;
}

export const DataIntelligenceView: React.FC<DataIntelligenceViewProps> = ({
  apiFetch,
  sessions,
  onSaveSession,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawText, setRawText] = useState('');
  const [datasetName, setDatasetName] = useState('Análise de dados');
  const [dataset, setDataset] = useState<ParsedTabularDataset | null>(null);
  const [labelCol, setLabelCol] = useState('');
  const [valueCol, setValueCol] = useState('');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'area' | 'pie'>('bar');
  const [question, setQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiOutput, setAiOutput] = useState<{
    summary: string;
    patterns: string[];
    anomalies: string[];
    recommendations: string[];
  } | null>(null);

  const loadParsed = (raw: string, name: string) => {
    setError(null);
    const parsed = parseTabularText(raw, name);
    if (!parsed) {
      setError('Não foi possível ler os dados. Utilize CSV (vírgula ou ponto-e-vírgula), TSV ou array JSON com cabeçalhos.');
      return;
    }
    setDataset(parsed);
    setDatasetName(parsed.name);
    setLabelCol(parsed.columns.find((c) => !parsed.numericColumns.includes(c)) || parsed.columns[0] || '');
    setValueCol(parsed.numericColumns[0] || parsed.columns[1] || '');
    setAiOutput(null);
    onNotify(`${parsed.rawRowCount} linhas e ${parsed.columns.length} colunas carregadas.`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setRawText(content.slice(0, 120_000));
      loadParsed(content, file.name.replace(/\.[^.]+$/, ''));
    };
    reader.readAsText(file);
  };

  const chartData = useMemo(() => {
    if (!dataset || !labelCol || !valueCol) return [];
    return buildChartSeriesFromDataset(dataset, labelCol, valueCol, 24);
  }, [dataset, labelCol, valueCol]);

  const handleAnalyzeWithAi = async () => {
    if (!dataset) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await apiFetch('/api/hub/data/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          datasetName: dataset.name,
          rowCount: dataset.rawRowCount,
          columnStats: dataset.columnStats,
          sampleRows: dataset.rows.slice(0, 20),
          question: question.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.summary) throw new Error(data.error || 'Falha na análise de dados.');
      setAiOutput({
        summary: data.summary,
        patterns: Array.isArray(data.patterns) ? data.patterns : [],
        anomalies: Array.isArray(data.anomalies) ? data.anomalies : [],
        recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
      });
      const now = Date.now();
      onSaveSession({
        id: `data_${now}`,
        name: dataset.name,
        rowCount: dataset.rawRowCount,
        columns: dataset.columns,
        chartType,
        labelColumn: labelCol,
        valueColumn: valueCol,
        aiSummary: data.summary,
        patterns: Array.isArray(data.patterns) ? data.patterns : [],
        anomalies: Array.isArray(data.anomalies) ? data.anomalies : [],
        recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
        createdAtMs: now,
        updatedAtMs: now,
      });
      onNotify('Análise concluída e guardada no histórico.');
    } catch (err: any) {
      setError(err?.message || 'Erro ao analisar com IA.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleExportPdf = async () => {
    if (!dataset) return;
    await exportReportAsPdf({
      id: `data_pdf_${Date.now()}`,
      title: `Data Intelligence: ${dataset.name}`,
      objective: question || 'Análise de dados tabulares',
      executiveSummary:
        aiOutput?.summary ||
        `Dataset com ${dataset.rawRowCount} linhas e ${dataset.columns.length} colunas.`,
      collectedInfo: aiOutput
        ? [
            { heading: 'Padrões detetados', content: aiOutput.patterns.join('\n') || 'Sem padrões listados.' },
            { heading: 'Anomalias e atenção', content: aiOutput.anomalies.join('\n') || 'Nenhuma anomalia registada.' },
          ]
        : [],
      comparisons: [],
      tables: [
        {
          title: 'Pré-visualização de dados',
          columns: dataset.columns.slice(0, 6),
          rows: dataset.rows
            .slice(0, 20)
            .map((r) => dataset.columns.slice(0, 6).map((c) => String(r[c] ?? ''))),
        },
      ],
      sources: [],
      conclusions: aiOutput?.patterns || [],
      recommendations: aiOutput?.recommendations || [],
      originKind: 'tool',
      originName: 'Data Intelligence',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
    onNotify('Relatório PDF exportado.');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <BarChart3 className="w-4 h-4" />
          <span>Data Intelligence · Tabelas &amp; Gráficos Interativos</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Data Intelligence
        </h1>
        <p className="text-[14.5px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          Carregue ficheiros CSV, TSV ou JSON (ou cole diretamente os seus dados) para gerar gráficos interativos no navegador e pedir conclusões fundamentadas à IA.
        </p>
      </div>

      {/* Importer */}
      <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.json,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Carregar CSV / TSV / JSON
          </button>
          <button
            type="button"
            onClick={() => {
              setRawText(SAMPLE_CSV);
              loadParsed(SAMPLE_CSV, 'Exemplo de Vendas Semestral');
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-medium cursor-pointer"
          >
            Carregar exemplo
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="data-raw-input" className="text-[13px] font-semibold text-slate-800 dark:text-neutral-200">
            Ou cole dados CSV / TSV / JSON aqui
          </label>
          <textarea
            id="data-raw-input"
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Mes;Vendas;Despesas&#10;Jan;4200;2600&#10;Fev;5100;2800"
            className="w-full rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3.5 py-2.5 text-[13px] font-mono"
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              aria-label="Nome do conjunto de dados"
              placeholder="Nome do dataset"
              className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px]"
            />
            <button
              type="button"
              onClick={() => loadParsed(rawText, datasetName || 'Dados colados')}
              className="min-h-[38px] px-4 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-semibold cursor-pointer"
            >
              Processar Tabela e Gráfico
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="text-[13px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 rounded-lg px-3 py-2">
            {error}
          </div>
        )}
      </div>

      {/* Chart + Stats + AI */}
      {dataset && (
        <div className="space-y-6">
          {/* Interactive Chart Card */}
          <section className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900 dark:text-white">
                  {dataset.name}
                </h2>
                <p className="text-[12.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
                  {dataset.rawRowCount} linhas · {dataset.columns.length} colunas ({dataset.numericColumns.length} numéricas)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <select
                  aria-label="Coluna do eixo X"
                  value={labelCol}
                  onChange={(e) => setLabelCol(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2.5"
                >
                  {dataset.columns.map((c) => (
                    <option key={c} value={c}>Eixo: {c}</option>
                  ))}
                </select>
                <select
                  aria-label="Coluna numérica"
                  value={valueCol}
                  onChange={(e) => setValueCol(e.target.value)}
                  className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2.5"
                >
                  {dataset.columns.map((c) => (
                    <option key={c} value={c}>Valor: {c}</option>
                  ))}
                </select>
                <select
                  aria-label="Tipo de gráfico"
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as any)}
                  className="min-h-[38px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-2.5"
                >
                  <option value="bar">Barras</option>
                  <option value="line">Linhas</option>
                  <option value="area">Área</option>
                  <option value="pie">Circular</option>
                </select>
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF
                </button>
              </div>
            </div>

            {chartData.length > 0 ? (
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {chartType === 'bar' ? (
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="value" fill="#2563eb" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  ) : chartType === 'line' ? (
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 4 }} />
                    </LineChart>
                  ) : chartType === 'area' ? (
                    <AreaChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="value" stroke="#2563eb" fill="#2563eb" fillOpacity={0.18} />
                    </AreaChart>
                  ) : (
                    <PieChart>
                      <Tooltip />
                      <Pie data={chartData} dataKey="value" nameKey="label" cx="50%" cy="50%" outerRadius={110} label>
                        {chartData.map((_, i) => (
                          <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                    </PieChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-[13px] text-slate-500 dark:text-neutral-400">
                Selecione uma coluna numérica para visualizar o gráfico.
              </p>
            )}
          </section>

          {/* Numeric Column Summary + AI Request */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-3">
              <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
                Resumo estatístico
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-[#262626] text-[13px]">
                {dataset.columnStats.map((st) => (
                  <div key={st.column} className="py-2 space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-white">{st.column}</div>
                    {st.isNumeric ? (
                      <div className="font-mono tabular-nums text-[12px] text-slate-600 dark:text-neutral-400">
                        Soma {st.sum} · Média {st.avg} · Mín {st.min} · Máx {st.max}
                      </div>
                    ) : (
                      <div className="text-[12px] text-slate-500 dark:text-neutral-400 tabular-nums">
                        {st.count} registos · {st.uniqueCount} valores únicos
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
              <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
                Interpretação com IA
              </h3>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ex.: Quais os meses de maior margem e tendência para o próximo trimestre?"
                  className="flex-1 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
                />
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyzeWithAi}
                  className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {analyzing ? 'A analisar…' : 'Analisar Dados'}
                </button>
              </div>

              {aiOutput && (
                <div className="space-y-4 pt-2 text-[13.5px]">
                  <p className="text-slate-700 dark:text-neutral-300 leading-relaxed">{aiOutput.summary}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {aiOutput.patterns.length > 0 && (
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white mb-1">Padrões identificados</div>
                        <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-neutral-300">
                          {aiOutput.patterns.map((p, i) => <li key={i}>{p}</li>)}
                        </ul>
                      </div>
                    )}
                    {aiOutput.recommendations.length > 0 && (
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white mb-1">Recomendações</div>
                        <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-neutral-300">
                          {aiOutput.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Data Preview Table */}
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-slate-50 dark:bg-[#212121] border-b border-slate-200 dark:border-[#2f2f2f]">
                  <tr>
                    {dataset.columns.map((c) => (
                      <th key={c} className="px-3.5 py-2.5 font-semibold text-slate-700 dark:text-neutral-200 whitespace-nowrap">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#262626]">
                  {dataset.rows.slice(0, 12).map((row, idx) => (
                    <tr key={idx}>
                      {dataset.columns.map((c) => (
                        <td key={c} className="px-3.5 py-2 font-mono tabular-nums text-slate-700 dark:text-neutral-300 whitespace-nowrap">
                          {String(row[c] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {sessions.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
            Análises guardadas ({sessions.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sessions.slice(0, 6).map((s) => (
              <div key={s.id} className="p-4 rounded-xl border border-slate-200 dark:border-[#2f2f2f] bg-white dark:bg-[#1a1a1a] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[13.5px] text-slate-900 dark:text-white truncate">{s.name}</span>
                  <span className="text-[12px] text-slate-500 tabular-nums">{s.rowCount} linhas</span>
                </div>
                <p className="text-[12.5px] text-slate-600 dark:text-neutral-400 line-clamp-2">{s.aiSummary}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
