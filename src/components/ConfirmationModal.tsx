import React from 'react';
import { ShieldAlert, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';
import { SensitiveActionRequest } from '../types/agent';

interface ConfirmationModalProps {
  request: SensitiveActionRequest | null;
  onConfirm: (approved: boolean) => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({ request, onConfirm }) => {
  if (!request || request.status !== 'PENDING') return null;

  const isHighRisk = request.riskLevel === 'HIGH';

  return (
    <div
      className="fixed inset-0 z-[9998] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="morph-confirm-title"
    >
      <div className="bg-slate-900 border border-amber-500/70 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-amber-950/90 border border-amber-600/70 text-amber-400 shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="morph-confirm-title" className="text-[15px] font-bold text-white tracking-tight">
              Autorização Obrigatória no Ecrã
            </h3>
            <p className="text-xs text-amber-300 font-medium mt-0.5">
              Ação sensível detetada ({request.actionType})
            </p>
          </div>
        </div>

        <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 mb-4 text-[13px] text-slate-200 leading-relaxed space-y-2">
          <p className="font-medium text-white">{request.description}</p>
          <div className="flex items-center justify-between gap-2 pt-1 text-xs text-slate-400">
            <span>Nível de risco</span>
            <span
              className={`px-2 py-0.5 rounded font-semibold ${
                isHighRisk
                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                  : 'bg-amber-950 text-amber-300 border border-amber-800'
              }`}
            >
              {isHighRisk ? 'Alto (Dados / Conta / Pagamento)' : request.riskLevel}
            </span>
          </div>
        </div>

        <p className="text-xs text-slate-300 mb-5 leading-relaxed">
          Para proteger a tua conta e impedir ordens de páginas externas ou vozes de fundo, esta ação só avança se clicares em{' '}
          <strong className="text-white">Sim, Autorizar</strong>.
        </p>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onConfirm(false)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-[13px] font-semibold transition-colors cursor-pointer"
          >
            <XCircle className="w-4 h-4 text-rose-400" />
            Não, Recusar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-[13px] font-semibold shadow-lg shadow-amber-950/60 transition-colors cursor-pointer"
          >
            <CheckCircle className="w-4 h-4" />
            Sim, Autorizar
          </button>
        </div>
      </div>
    </div>
  );
};
