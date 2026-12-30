import React, { useMemo, useState } from 'react';
import {
  Download,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FINANCE_CATEGORIES } from '../../data/superhubCatalog';
import type { FinanceLedgerEntry } from '../../types/superhub';
import { computeFinanceSummary } from '../../utils/superhubHelpers';
import { exportReportAsCsv } from '../../utils/reportExporter';

const PIE_COLORS = ['#2563eb', '#d97706', '#059669', '#7c3aed', '#0891b2', '#e11d48', '#64748b'];

interface FinanceOrganizerViewProps {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  entries: FinanceLedgerEntry[];
  savingsGoal: number;
  onUpdateSavingsGoal: (goal: number) => void;
  onAddEntry: (entry: FinanceLedgerEntry) => void;
  onDeleteEntry: (id: string) => void;
  onNotify: (msg: string) => void;
}

export const FinanceOrganizerView: React.FC<FinanceOrganizerViewProps> = ({
  apiFetch,
  entries,
  savingsGoal,
  onUpdateSavingsGoal,
  onAddEntry,
  onDeleteEntry,
  onNotify,
}) => {
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(FINANCE_CATEGORIES.expense[0]);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<FinanceLedgerEntry['currency']>('EUR');
  const [dateIso, setDateIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [filterKind, setFilterKind] = useState<'all' | 'income' | 'expense'>('all');
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const summary = useMemo(() => computeFinanceSummary(entries), [entries]);
  const filtered = useMemo(
    () =>
      entries
        .filter((e) => (filterKind === 'all' ? true : e.kind === filterKind))
        .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || '')),
    [entries, filterKind]
  );

  const savingsPct = savingsGoal > 0 ? Math.min(100, Math.max(0, (summary.netBalance / savingsGoal) * 100)) : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount.replace(',', '.'));
    if (!title.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    const now = Date.now();
    onAddEntry({
      id: `fin_${now}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      title: title.trim(),
      category,
      amount: Math.round(numeric * 100) / 100,
      currency,
      dateIso,
      createdAtMs: now,
      updatedAtMs: now,
    });
    setTitle('');
    setAmount('');
    onNotify('Registo financeiro adicionado.');
  };

  const handleAnalyze = async () => {
    if (entries.length === 0) return;
    setAnalyzing(true);
    try {
      const res = await apiFetch('/api/hub/data/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          datasetName: 'Orçamento Pessoal',
          rowCount: entries.length,
          columnStats: [
            { totalIncome: summary.totalIncome, totalExpense: summary.totalExpense, netBalance: summary.netBalance, savingsGoal },
            ...summary.byCategory,
          ],
          sampleRows: entries.slice(0, 20),
          question: 'Analisa as despesas e receitas, identifica onde posso poupar e apresenta uma previsão simples realista.',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao analisar.');
      setAiAdvice(
        [data.summary, ...(data.recommendations || []).map((r: string) => `• ${r}`)].join('\n\n')
      );
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao analisar finanças.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleExportCsv = () => {
    exportReportAsCsv({
      id: 'finance_csv',
      title: 'Finance Organizer Registos',
      objective: 'Exportação manual de receitas e despesas',
      executiveSummary: `Receitas: ${summary.totalIncome} | Despesas: ${summary.totalExpense} | Saldo: ${summary.netBalance}`,
      collectedInfo: [],
      comparisons: [],
      tables: [
        {
          title: 'Movimentos',
          columns: ['Data', 'Tipo', 'Descrição', 'Categoria', 'Valor', 'Moeda'],
          rows: entries.map((e) => [
            e.dateIso,
            e.kind === 'income' ? 'Receita' : 'Despesa',
            e.title,
            e.category,
            String(e.amount),
            e.currency,
          ]),
        },
      ],
      sources: [],
      conclusions: [],
      recommendations: [],
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
    onNotify('Ficheiro CSV financeiro exportado.');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-[#2a2a2a]">
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-slate-500 dark:text-neutral-400">
          <Wallet className="w-4 h-4" />
          <span>Finance Organizer · Registo Manual &amp; Gráficos</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          AI Finance Organizer
        </h1>
        <p className="text-[14px] text-slate-600 dark:text-neutral-400 max-w-2xl">
          Organize receitas, despesas, categorias e metas de poupança com gráficos reais. Esta ferramenta <strong>não executa pagamentos nem movimentações bancárias</strong> automaticamente.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 dark:border-[#2f2f2f] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-[#2f2f2f] bg-white dark:bg-[#1a1a1a]">
        <div className="p-5">
          <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">Total de receitas</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
            {summary.totalIncome.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-5">
          <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">Total de despesas</div>
          <div className="mt-1 text-2xl font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
            {summary.totalExpense.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-5">
          <div className="text-[12.5px] text-slate-500 dark:text-neutral-400">Saldo líquido</div>
          <div className={`mt-1 text-2xl font-mono tabular-nums font-semibold ${summary.netBalance >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`}>
            {summary.netBalance.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Entry Form + Savings Goal */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4"
        >
          <div className="flex flex-wrap gap-2">
            {(['expense', 'income'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setCategory(FINANCE_CATEGORIES[k][0]);
                }}
                className={`min-h-[38px] px-4 rounded-lg border text-[13px] font-medium cursor-pointer ${
                  kind === k
                    ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold'
                    : 'border-slate-200 dark:border-[#343434]'
                }`}
              >
                {k === 'income' ? '+ Receita' : '− Despesa'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Descrição (ex.: Supermercado)"
              className="sm:col-span-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px]"
            >
              {FINANCE_CATEGORIES[kind].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="date"
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] tabular-nums"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Valor"
              className="w-36 min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] font-mono tabular-nums"
            />
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as FinanceLedgerEntry['currency'])}
              className="min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13px]"
            >
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
              <option value="MZN">MZN</option>
              <option value="BRL">BRL</option>
            </select>
            <button
              type="submit"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[13.5px] font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Registar
            </button>
          </div>
        </form>

        {/* Savings Goal & AI Analysis */}
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="savings-goal" className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
              Meta de poupança
            </label>
            <input
              id="savings-goal"
              type="number"
              min="0"
              step="50"
              value={savingsGoal || ''}
              onChange={(e) => onUpdateSavingsGoal(Math.max(0, Number(e.target.value) || 0))}
              placeholder="Ex.: 1000"
              className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-[#343434] bg-slate-50 dark:bg-[#141414] px-3 text-[13.5px] font-mono tabular-nums"
            />
            {savingsGoal > 0 && (
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-[12px] text-slate-500 tabular-nums">
                  <span>Progresso</span>
                  <span>{Math.round(savingsPct)}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-[#2a2a2a] overflow-hidden">
                  <div className="h-full bg-emerald-600 transition-all" style={{ width: `${savingsPct}%` }} />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-[#262626]">
            <button
              type="button"
              disabled={analyzing || entries.length === 0}
              onClick={handleAnalyze}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-medium cursor-pointer disabled:opacity-40"
            >
              {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Analisar gastos com IA
            </button>
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={handleExportCsv}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-slate-200 dark:border-[#343434] hover:bg-slate-50 dark:hover:bg-[#242424] text-[13px] font-medium cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>
      </div>

      {aiAdvice && (
        <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 text-[13.5px] leading-relaxed text-slate-700 dark:text-neutral-300 whitespace-pre-line">
          {aiAdvice}
        </div>
      )}

      {/* Charts */}
      {entries.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-3">
            <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
              Receitas vs Despesas por mês
            </h3>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.byMonth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="income" name="Receitas" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="Despesas" fill="#e11d48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] p-5 space-y-3">
            <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
              Distribuição de despesas por categoria
            </h3>
            {summary.byCategory.length > 0 ? (
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip />
                    <Pie data={summary.byCategory} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                      {summary.byCategory.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-[13px] text-slate-500">Ainda não existem despesas registadas.</p>
            )}
          </div>
        </div>
      )}

      {/* Ledger Table */}
      <section className="border border-slate-200 dark:border-[#2f2f2f] rounded-xl bg-white dark:bg-[#1a1a1a] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-[#262626] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-white">
            Movimentos registados ({filtered.length})
          </h3>
          <div className="flex gap-1">
            {(['all', 'income', 'expense'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilterKind(f)}
                className={`min-h-[34px] px-3 rounded-md text-[12.5px] font-medium cursor-pointer ${
                  filterKind === f ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900' : 'text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-[#242424]'
                }`}
              >
                {f === 'all' ? 'Todos' : f === 'income' ? 'Receitas' : 'Despesas'}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-[13.5px] text-slate-500 dark:text-neutral-400">
            Registe a primeira receita ou despesa acima para acompanhar o seu saldo e gráficos.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-slate-50 dark:bg-[#212121] border-b border-slate-200 dark:border-[#262626]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Data</th>
                  <th className="px-4 py-2.5 font-semibold">Descrição</th>
                  <th className="px-4 py-2.5 font-semibold">Categoria</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Valor</th>
                  <th className="px-4 py-2.5 w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#262626]">
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">{item.dateIso}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{item.title}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-neutral-400">{item.category}</td>
                    <td className={`px-4 py-2.5 font-mono tabular-nums text-right font-semibold whitespace-nowrap ${item.kind === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {item.kind === 'income' ? '+' : '−'}{item.amount.toLocaleString('pt-PT', { minimumFractionDigits: 2 })} {item.currency}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Eliminar registo ${item.title}`}
                        onClick={() => onDeleteEntry(item.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
