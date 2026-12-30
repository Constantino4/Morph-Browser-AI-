import React, { useState } from 'react';
import { Download, Smartphone, X, ExternalLink, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  fullWidth?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  fullWidth = false,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Suppress when already running as installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
          fullWidth ? 'w-full min-h-[44px] px-3 py-2' : 'min-h-[34px] px-2.5 sm:px-3 py-1.5'
        } ${
          isInstallable
            ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
            : 'bg-slate-100 dark:bg-[#212121] hover:bg-slate-200 dark:hover:bg-[#2f2f2f] text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-[#2f2f2f]'
        }`}
        title="Instalar Morph AI no Android ou computador como aplicativo"
      >
        <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Instalar App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#1d1d1d] border border-[#2f2f2f] rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#2f2f2f] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                </div>
                <h3 className="text-sm font-semibold text-white truncate">
                  {isIOS ? 'Instalar no iPhone / iPad' : 'Instalar Morph AI no Android'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-[#2a2a2a] cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-neutral-300 leading-relaxed">
              {isInIframe && (
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-700/50 text-amber-200 space-y-2">
                  <p>
                    Estás a ver a app dentro de um painel incorporado. Para baixar e instalar no Android Chrome, abre primeiro a app numa aba própria do navegador:
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir no Navegador</span>
                  </a>
                </div>
              )}

              {isIOS ? (
                <ol className="space-y-2 list-decimal list-inside text-neutral-200">
                  <li>
                    Toca no botão <strong>Partilhar</strong> na barra inferior do Safari.
                  </li>
                  <li>
                    Desliza para baixo e escolhe <strong>Adicionar ao Ecrã Principal</strong>.
                  </li>
                  <li>
                    Confirma <strong>Morph AI</strong> para abrir como aplicativo próprio.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 list-decimal list-inside text-neutral-200">
                  <li>
                    Abre este endereço no <strong>Google Chrome</strong> do teu Android.
                  </li>
                  <li>
                    Toca no menu <strong>⋮</strong> (canto superior direito) ou no aviso inferior.
                  </li>
                  <li>
                    Escolhe <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã principal</strong>.
                  </li>
                </ol>
              )}

              <div className="pt-2 flex items-center gap-2 text-[11px] text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Após instalada, abre com ícone próprio escuro e suporte offline.</span>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] mt-2 rounded-xl bg-[#262626] hover:bg-[#303030] border border-[#363636] text-white text-xs font-medium cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
