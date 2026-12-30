import React, { useState } from 'react';
import { Lock, Unlock, Plus, Trash2, ShieldCheck, AlertTriangle, RotateCcw, X } from 'lucide-react';
import type { ProtectedFeature } from '../utils/studioProtection';

interface StudioProtectedFeaturesPanelProps {
  features: ProtectedFeature[];
  missingWarning: string[];
  onToggleLock: (featureId: string) => void;
  onAddCustom: (label: string, marker: string) => void;
  onRemoveCustom: (featureId: string) => void;
  onRestoreLatest?: () => void;
  onDismissWarning: () => void;
  onClose: () => void;
}

export const StudioProtectedFeaturesPanel: React.FC<StudioProtectedFeaturesPanelProps> = ({
  features,
  missingWarning,
  onToggleLock,
  onAddCustom,
  onRemoveCustom,
  onRestoreLatest,
  onDismissWarning,
  onClose,
}) => {
  const [label, setLabel] = useState('');
  const [marker, setMarker] = useState('');
  const [error, setError] = useState('');

  const lockedCount = features.filter((f) => f.locked).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = label.trim();
    const cleanMarker = marker.trim();
    if (!cleanLabel) {
      setError('Indique um nome para a função.');
      return;
    }
    if (!cleanMarker || cleanMarker.length < 2) {
      setError('Indique um identificador (ex: cam-sensitivity).');
      return;
    }
    setError('');
    onAddCustom(cleanLabel, cleanMarker);
    setLabel('');
    setMarker('');
  };

  return (
    <div className="relative mt-1.5 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#151a24] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1a202c]">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-[12.5px] font-semibold leading-tight truncate">
              Funções protegidas
            </div>
            <div className="text-[11px] leading-tight tabular-nums text-slate-500 dark:text-slate-400">
              {lockedCount} de {features.length} bloqueadas contra regressão
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Fechar painel"
          aria-label="Fechar funções protegidas"
          className="p-1 rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {missingWarning.length > 0 && (
        <div className="px-3.5 py-2.5 border-b border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 text-[11.5px] flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
            <div className="leading-snug">
              <strong className="font-semibold">Atenção:</strong> na última edição não foi possível confirmar:{' '}
              {missingWarning.join(', ')}.
            </div>
          </div>
          <div className="flex items-center gap-2 justify-end">
            {onRestoreLatest && (
              <button
                type="button"
                onClick={onRestoreLatest}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Restaurar anterior
              </button>
            )}
            <button
              type="button"
              onClick={onDismissWarning}
              className="px-2 py-1 rounded-md text-[11px] font-medium hover:bg-amber-200/60 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Ignorar
            </button>
          </div>
        </div>
      )}

      <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
        {features.length === 0 ? (
          <div className="px-3.5 py-6 text-center text-[12px] text-slate-500 dark:text-slate-400">
            Ainda não há funções detetadas neste projeto. Crie ou abra um jogo 3D para proteger automaticamente os seus controlos e sistemas.
          </div>
        ) : (
          features.map((feat) => (
            <div
              key={feat.id}
              className="flex items-start justify-between gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-medium truncate">{feat.label}</span>
                  {!feat.autoDetected && (
                    <span className="text-[9.5px] uppercase tracking-wider font-mono text-sky-600 dark:text-sky-400 shrink-0">
                      manual
                    </span>
                  )}
                </div>
                {feat.description && (
                  <p className="text-[11px] leading-snug mt-0.5 line-clamp-2 text-slate-500 dark:text-slate-400">
                    {feat.description}
                  </p>
                )}
                {feat.markers.length > 0 && (
                  <div className="text-[10px] font-mono mt-1 truncate text-slate-400 dark:text-slate-500">
                    {feat.markers.slice(0, 3).join(' · ')}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                <button
                  type="button"
                  onClick={() => onToggleLock(feat.id)}
                  title={feat.locked ? 'Desbloquear função' : 'Bloquear função contra remoção'}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                    feat.locked
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-500/25'
                      : 'bg-transparent border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200'
                  }`}
                >
                  {feat.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {feat.locked ? 'Protegida' : 'Livre'}
                </button>
                {!feat.autoDetected && (
                  <button
                    type="button"
                    onClick={() => onRemoveCustom(feat.id)}
                    title="Remover regra manual"
                    aria-label={`Remover ${feat.label}`}
                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-500 dark:hover:text-rose-400 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#10141c] space-y-2"
      >
        <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
          Adicionar função a proteger
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Nome (ex: Botão de turbo)"
            className="w-full px-2.5 py-1.5 rounded-md text-[11.5px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181f2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-emerald-500"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={marker}
              onChange={(e) => setMarker(e.target.value)}
              placeholder="ID ou código (ex: btn-turbo)"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md text-[11.5px] font-mono border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181f2c] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3 h-3" />
              Proteger
            </button>
          </div>
        </div>
        {error && <div className="text-[11px] text-rose-500 dark:text-rose-400">{error}</div>}
      </form>
    </div>
  );
};

export default StudioProtectedFeaturesPanel;
