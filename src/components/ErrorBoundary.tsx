import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  isPermissionError: boolean;
  isQuotaError: boolean;
  summary: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      isPermissionError: false,
      isQuotaError: false,
      summary: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let isPermissionError = false;
    let isQuotaError = false;
    let summary = 'Ocorreu um problema inesperado ao sincronizar a interface.';

    try {
      const parsed = JSON.parse(error.message);
      const rawErr = String(parsed?.error || '');
      if (rawErr.toLowerCase().includes('permission') || rawErr.toLowerCase().includes('insufficient')) {
        isPermissionError = true;
        summary =
          'Acesso negado às regras de sincronização na nuvem. Verifica se o teu email está confirmado ou inicia sessão novamente.';
      } else if (rawErr.toLowerCase().includes('quota')) {
        isQuotaError = true;
        summary =
          'O limite diário gratuito de operações na nuvem foi atingido. Os teus dados continuam guardados localmente e a sincronização será retomada amanhã.';
      }
    } catch {
      if (error.message.toLowerCase().includes('quota')) {
        isQuotaError = true;
        summary = 'O limite diário gratuito de operações na nuvem foi atingido.';
      }
    }

    return {
      hasError: true,
      isPermissionError,
      isQuotaError,
      summary,
    };
  }

  componentDidCatch(error: Error) {
    console.error('[ErrorBoundary] Caught boundary error:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-screen bg-[#171717] text-[#ececec] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#212121] border border-[#2f2f2f] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-base font-semibold text-white">
                {this.state.isQuotaError
                  ? 'Limite da nuvem atingido'
                  : this.state.isPermissionError
                  ? 'Permissão de conta necessária'
                  : 'Recuperação da sessão'}
              </h1>
            </div>
            <p className="text-sm text-neutral-300 leading-relaxed">{this.state.summary}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Recarregar aplicação</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
