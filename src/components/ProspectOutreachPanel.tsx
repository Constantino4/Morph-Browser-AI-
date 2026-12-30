import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Mail,
  MessageSquare,
  Users,
} from 'lucide-react';
import type { ProspectContactRecord } from '../types/agent';

interface ProspectOutreachPanelProps {
  prospects: ProspectContactRecord[];
  onPrepareEmailDraft?: (draft: {
    to: string;
    subject: string;
    body: string;
    companyName: string;
  }) => void;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (str.includes(',') || str.includes('"') || str.includes(';')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildTailoredDraft(p: ProspectContactRecord): {
  segmentLabel: string;
  subject: string;
  body: string;
} {
  const name = p.name || 'Equipa';
  const hasWebsite = Boolean(p.website && p.website.trim());
  const reviews = typeof p.userRatingsTotal === 'number' ? p.userRatingsTotal : 0;
  const rating = typeof p.rating === 'number' ? p.rating : null;

  if (!hasWebsite) {
    return {
      segmentLabel: 'Sem website',
      subject: `Proposta rápida para captar clientes online — ${name}`,
      body: `Olá equipa da ${name},\n\nReparei no vosso perfil do Google Maps e notei que já têm presença local, mas ainda não têm um website próprio ligado para converter quem procura os vossos serviços online.\n\nPreparei uma página direta e moderna com contacto imediato por WhatsApp para transformar essas pesquisas em pedidos semanais. Posso partilhar um exemplo rápido sem compromisso?\n\nCumprimentos,`,
    };
  }

  if (reviews < 35 || (rating !== null && rating < 4.3)) {
    return {
      segmentLabel: 'Visibilidade Maps',
      subject: `Diagnóstico rápido Google Maps para ${name}`,
      body: `Olá equipa da ${name},\n\nEstive a analisar o posicionamento local no vosso setor e vi que têm website ativo (${p.website}), mas existem oportunidades simples no Google Maps e prova social (${reviews} avaliações) que podem colocá-los no Top 3 da zona.\n\nTenho 2 recomendações práticas para aumentar chamadas e pedidos orgânicos este mês. Gostariam de ver o resumo?\n\nCumprimentos,`,
    };
  }

  return {
    segmentLabel: 'Escala comercial',
    subject: `Ideia de crescimento e conversão para ${name}`,
    body: `Olá equipa da ${name},\n\nParabéns pela reputação sólida que já construíram${rating ? ` (${rating.toFixed(1)}★ com ${reviews} avaliações)` : ''}. Como já têm procura validada e website (${p.website}), o próximo salto passa por funil direto e follow-up automático para aumentar agendamentos.\n\nPosso enviar em 1 minuto uma sugestão aplicada ao vosso negócio?\n\nCumprimentos,`,
  };
}

function buildWhatsAppHref(p: ProspectContactRecord, text: string): string | null {
  if (p.whatsapp && /^https?:\/\//i.test(p.whatsapp)) {
    const sep = p.whatsapp.includes('?') ? '&' : '?';
    return `${p.whatsapp}${p.whatsapp.includes('text=') ? '' : `${sep}text=${encodeURIComponent(text)}`}`;
  }
  const digits = (p.phone || '').replace(/[^\d]/g, '');
  if (digits.length >= 9) {
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }
  return null;
}

export const ProspectOutreachPanel: React.FC<ProspectOutreachPanelProps> = ({
  prospects,
  onPrepareEmailDraft,
}) => {
  const [isDraftsOpen, setIsDraftsOpen] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [editedSubjects, setEditedSubjects] = useState<Record<number, string>>({});
  const [editedBodies, setEditedBodies] = useState<Record<number, string>>({});
  const [editedEmails, setEditedEmails] = useState<Record<number, string>>({});
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [exportedCsv, setExportedCsv] = useState(false);

  const safeIdx = Math.min(selectedIdx, Math.max(0, prospects.length - 1));
  const activeProspect = prospects[safeIdx];

  const defaultsByIdx = useMemo(
    () => prospects.map((p) => buildTailoredDraft(p)),
    [prospects]
  );

  if (!prospects || prospects.length === 0) return null;

  const activeDefaults = defaultsByIdx[safeIdx];
  const currentSubject = editedSubjects[safeIdx] ?? activeDefaults.subject;
  const currentBody = editedBodies[safeIdx] ?? activeDefaults.body;
  const currentEmail = editedEmails[safeIdx] ?? (activeProspect.email || '');
  const whatsAppHref = buildWhatsAppHref(activeProspect, currentBody);

  const handleExportCsv = () => {
    const headers = [
      'Nome',
      'Categoria',
      'Email',
      'Telefone',
      'WhatsApp',
      'Website',
      'Morada',
      'Nota',
      'Avaliacoes',
      'Google Maps',
    ];
    const rows = prospects.map((p) => [
      escapeCsvCell(p.name),
      escapeCsvCell(p.category || ''),
      escapeCsvCell(p.email || ''),
      escapeCsvCell(p.phone || ''),
      escapeCsvCell(p.whatsapp || ''),
      escapeCsvCell(p.website || ''),
      escapeCsvCell(p.address || ''),
      escapeCsvCell(typeof p.rating === 'number' ? p.rating.toFixed(1) : ''),
      escapeCsvCell(typeof p.userRatingsTotal === 'number' ? p.userRatingsTotal : ''),
      escapeCsvCell(p.mapsUri || ''),
    ]);

    const csvContent =
      '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clientes_prospecao_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportedCsv(true);
    setTimeout(() => setExportedCsv(false), 2000);
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(`Assunto: ${currentSubject}\n\n${currentBody}`);
      setCopiedIdx(safeIdx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {}
  };

  const emailCount = prospects.filter((p) => Boolean(p.email)).length;
  const phoneCount = prospects.filter((p) => Boolean(p.phone || p.whatsapp)).length;

  return (
    <div className="mt-4 rounded-xl border border-slate-200 dark:border-[#343434] bg-white dark:bg-[#17191e] overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2a2d35] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
              Prospeção &amp; Abordagem ({prospects.length} empresa{prospects.length === 1 ? '' : 's'})
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-neutral-400 font-mono tabular-nums">
              {emailCount} e-mail(s) · {phoneCount} telefone(s)
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {exportedCsv ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            <span>{exportedCsv ? 'CSV Descarregado' : 'Exportar CSV'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDraftsOpen((v) => !v)}
            className="min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#252830] hover:bg-slate-200 dark:hover:bg-[#2f333d] text-slate-800 dark:text-neutral-100 border border-slate-200 dark:border-[#363a45] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
            <span>Rascunhos Prontos</span>
            {isDraftsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {isDraftsOpen && (
        <div className="p-4 space-y-3 bg-slate-50/70 dark:bg-[#13151a]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-neutral-300 shrink-0">
              Cliente:
            </label>
            <select
              value={safeIdx}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              className="flex-1 min-w-[200px] min-h-[36px] px-2.5 rounded-lg bg-white dark:bg-[#1c1f26] border border-slate-200 dark:border-[#323642] text-xs font-medium text-slate-900 dark:text-neutral-100 outline-none"
            >
              {prospects.map((p, idx) => (
                <option key={`${p.name}_${idx}`} value={idx}>
                  {idx + 1}. {p.name} ({defaultsByIdx[idx].segmentLabel})
                  {p.email ? ` — ${p.email}` : p.phone ? ` — ${p.phone}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                E-mail destinatário
              </label>
              <input
                type="email"
                value={currentEmail}
                onChange={(e) =>
                  setEditedEmails((prev) => ({ ...prev, [safeIdx]: e.target.value }))
                }
                placeholder="contacto@empresa.com"
                className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#1c1f26] border border-slate-200 dark:border-[#323642] text-xs text-slate-900 dark:text-neutral-100 outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
                Assunto do E-mail
              </label>
              <input
                type="text"
                value={currentSubject}
                onChange={(e) =>
                  setEditedSubjects((prev) => ({ ...prev, [safeIdx]: e.target.value }))
                }
                className="w-full min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#1c1f26] border border-slate-200 dark:border-[#323642] text-xs text-slate-900 dark:text-neutral-100 outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-neutral-400 mb-1">
              Mensagem personalizada ({activeDefaults.segmentLabel})
            </label>
            <textarea
              rows={5}
              value={currentBody}
              onChange={(e) =>
                setEditedBodies((prev) => ({ ...prev, [safeIdx]: e.target.value }))
              }
              className="w-full p-3 rounded-lg bg-white dark:bg-[#1c1f26] border border-slate-200 dark:border-[#323642] text-xs leading-relaxed text-slate-900 dark:text-neutral-100 outline-none focus:border-blue-500 resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyDraft()}
                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#242832] hover:bg-slate-100 dark:hover:bg-[#2d323e] border border-slate-200 dark:border-[#363b48] text-xs font-medium text-slate-800 dark:text-neutral-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedIdx === safeIdx ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedIdx === safeIdx ? 'Copiado' : 'Copiar texto'}</span>
              </button>

              {whatsAppHref && (
                <a
                  href={whatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Abrir WhatsApp</span>
                </a>
              )}
            </div>

            {onPrepareEmailDraft && (
              <button
                type="button"
                disabled={!currentEmail.trim().includes('@')}
                onClick={() =>
                  onPrepareEmailDraft({
                    to: currentEmail.trim(),
                    subject: currentSubject.trim(),
                    body: currentBody,
                    companyName: activeProspect.name,
                  })
                }
                title={
                  currentEmail.trim().includes('@')
                    ? 'Abrir confirmação de envio no teu Gmail'
                    : 'Preenche primeiro o e-mail destinatário acima'
                }
                className="min-h-[36px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Confirmar e Enviar Gmail</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
