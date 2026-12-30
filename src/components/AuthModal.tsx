import React, { useState, useEffect } from 'react';
import {
  X,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  RefreshCw,
  LogOut,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
  requestPasswordResetLink,
  verifyResetLinkCode,
  completePasswordReset,
  resendVerificationEmail,
  refreshCurrentUser,
  logoutUser,
  mapFirebaseAuthError,
} from '../services/cloudPersistence';
import {
  FIREBASE_PROJECT_ID,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
  onWorkspaceTokenChange,
} from '../firebase';
import { GoogleSignInButton } from './GoogleSignInButton';

export type AuthModalMode =
  | 'signin'
  | 'signup'
  | 'forgot_password'
  | 'reset_password'
  | 'account';

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthModalMode;
  user: User | null;
  resetOobCode?: string | null;
  onClose: () => void;
  onClearResetParams?: () => void;
  onAuthSuccess?: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode,
  user,
  resetOobCode,
  onClose,
  onClearResetParams,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsProviderHelp, setNeedsProviderHelp] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [verifiedResetEmail, setVerifiedResetEmail] = useState<string | null>(null);
  const [checkingResetLink, setCheckingResetLink] = useState(false);
  const [workspaceConnected, setWorkspaceConnected] = useState<boolean>(() => Boolean(getWorkspaceAccessToken()));

  useEffect(() => {
    setWorkspaceConnected(Boolean(getWorkspaceAccessToken()));
    return onWorkspaceTokenChange((tok) => setWorkspaceConnected(Boolean(tok)));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);
    setWorkspaceConnected(Boolean(getWorkspaceAccessToken()));
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [isOpen, initialMode, user?.email]);

  useEffect(() => {
    if (!isOpen || mode !== 'reset_password' || !resetOobCode) return;
    let active = true;
    setCheckingResetLink(true);
    setErrorMsg(null);
    verifyResetLinkCode(resetOobCode)
      .then((resolvedEmail) => {
        if (!active) return;
        setVerifiedResetEmail(resolvedEmail);
      })
      .catch((err) => {
        if (!active) return;
        const mapped = mapFirebaseAuthError(err);
        setErrorMsg(mapped.message);
        setVerifiedResetEmail(null);
      })
      .finally(() => {
        if (active) setCheckingResetLink(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, mode, resetOobCode]);

  if (!isOpen) return null;

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);

    if (!email.trim() || !password) {
      setErrorMsg('Preenche o endereço de email e a palavra-passe.');
      return;
    }

    setLoading(true);
    try {
      const loggedUser = await loginWithEmail(email, password);
      onAuthSuccess?.(loggedUser);
      if (!loggedUser.emailVerified) {
        setSuccessMsg(
          'Sessão iniciada. Confirma o link no teu email para ativar a sincronização automática na nuvem.'
        );
        setMode('account');
      } else {
        onClose();
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderHelp(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);

    if (!email.trim() || !password) {
      setErrorMsg('Introduz o teu email e escolhe uma palavra-passe.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('A palavra-passe precisa de pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('As palavras-passe não coincidem.');
      return;
    }

    setLoading(true);
    try {
      const createdUser = await registerWithEmail(email, password, displayName);
      onAuthSuccess?.(createdUser);
      setSuccessMsg(
        `Conta criada! Enviámos um link de verificação para ${email.trim()}. Clica no link do teu email e depois em "Já verifiquei".`
      );
      setMode('account');
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderHelp(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);
    setLoading(true);
    try {
      const loggedUser = await loginWithGoogle();
      onAuthSuccess?.(loggedUser);
      onClose();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderHelp(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleConnectWorkspace = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);
    setLoading(true);
    try {
      const { user: wsUser } = await connectGoogleWorkspace();
      onAuthSuccess?.(wsUser);
      setSuccessMsg('Conta Google Workspace ligada: Gmail, Agenda, Drive e Tarefas ativos.');
    } catch (err: any) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message || err?.message || 'Não foi possível ligar a conta Google.');
      setNeedsProviderHelp(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setNeedsProviderHelp(false);

    if (!email.trim()) {
      setErrorMsg('Introduz o endereço de email da tua conta.');
      return;
    }

    setLoading(true);
    try {
      await requestPasswordResetLink(email);
      setSuccessMsg(
        `Enviámos um link direto de redefinição de palavra-passe para ${email.trim()}. Abre o teu email (verifica também o spam) e clica no link para definir a nova senha na nuvem.`
      );
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderHelp(Boolean(mapped.needsProviderEnable));
    } finally {
      setLoading(false);
    }
  };

  const handleCompletePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!resetOobCode) {
      setErrorMsg('Link de redefinição em falta. Pede um novo link.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('A nova palavra-passe deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('A confirmação da palavra-passe não coincide.');
      return;
    }

    setLoading(true);
    try {
      await completePasswordReset(resetOobCode, password);
      onClearResetParams?.();
      setSuccessMsg(
        'Palavra-passe atualizada na nuvem com sucesso! Já podes iniciar sessão com a tua nova palavra-passe.'
      );
      if (verifiedResetEmail) {
        setEmail(verifiedResetEmail);
      }
      setPassword('');
      setConfirmPassword('');
      setMode('signin');
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const refreshed = await refreshCurrentUser();
      if (refreshed?.emailVerified) {
        setSuccessMsg('Email confirmado! A sincronização permanente na nuvem está ativa.');
        onAuthSuccess?.(refreshed);
      } else {
        setErrorMsg(
          'O email ainda não aparece como confirmado. Abre o link enviado para a tua caixa de entrada e volta a tentar.'
        );
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await resendVerificationEmail();
      setSuccessMsg(`Novo link de verificação enviado para ${user?.email || email}.`);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await logoutUser();
      switchMode('signin');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1d1d1d] border border-[#2f2f2f] rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#2f2f2f] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {(mode === 'forgot_password' || mode === 'signup') && !user && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer"
                aria-label="Voltar"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-white truncate">
                {mode === 'signin' && 'Iniciar sessão na conta'}
                {mode === 'signup' && 'Criar nova conta'}
                {mode === 'forgot_password' && 'Redefinir palavra-passe'}
                {mode === 'reset_password' && 'Nova palavra-passe na nuvem'}
                {mode === 'account' && 'Conta e sincronização na nuvem'}
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                {mode === 'reset_password'
                  ? verifiedResetEmail
                    ? `Conta: ${verifiedResetEmail}`
                    : 'Define uma nova palavra-passe definitiva'
                  : 'Guarda as tuas abas, histórico e estado em qualquer dispositivo'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (mode === 'reset_password') onClearResetParams?.();
              onClose();
            }}
            className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-[#2a2a2a] transition-colors cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-700/50 text-red-200 text-xs leading-relaxed space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {needsProviderHelp && (
                <a
                  href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-emerald-400 hover:text-emerald-300 underline font-medium"
                >
                  Abrir Authentication → Sign-in method na Consola Firebase
                </a>
              )}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-emerald-200 text-xs leading-relaxed flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ACCOUNT VIEW */}
          {mode === 'account' && user && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#242424] border border-[#323232] space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-semibold text-sm shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {user.displayName || 'Utilizador Morph'}
                    </div>
                    <div className="text-xs text-neutral-400 truncate">{user.email}</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#323232] flex items-center gap-2 text-xs">
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      user.emailVerified ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  />
                  <span className={user.emailVerified ? 'text-emerald-300' : 'text-amber-300'}>
                    {user.emailVerified
                      ? 'Email verificado — backup automático ativo na nuvem'
                      : 'Email pendente de verificação — dados guardados neste dispositivo'}
                  </span>
                </div>

                <div className="pt-2 border-t border-[#323232] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-neutral-400">Google Workspace (Gmail · Agenda · Drive · Tarefas)</span>
                    <span className={workspaceConnected ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'}>
                      {workspaceConnected ? 'Ligada' : 'Por ligar'}
                    </span>
                  </div>
                  {!workspaceConnected && (
                    <GoogleSignInButton
                      onClick={handleConnectWorkspace}
                      loading={loading}
                      fullWidth
                      label="Ligar Conta Google Workspace"
                    />
                  )}
                </div>
              </div>

              {!user.emailVerified && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRefreshVerification}
                    className="flex-1 min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>Já verifiquei o email</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendVerification}
                    className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#262626] hover:bg-[#303030] border border-[#363636] text-neutral-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Reenviar link</span>
                  </button>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    if (user.email) setEmail(user.email);
                    switchMode('forgot_password');
                  }}
                  className="flex-1 min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#262626] hover:bg-[#303030] border border-[#363636] text-neutral-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Alterar palavra-passe</span>
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleLogout}
                  className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#262626] hover:bg-red-950/60 border border-[#363636] hover:border-red-700/60 text-neutral-200 hover:text-red-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Terminar sessão</span>
                </button>
              </div>
            </div>
          )}

          {/* SIGN IN */}
          {mode === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@exemplo.com"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-neutral-300">Palavra-passe</label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot_password')}
                    className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    Esqueci a palavra-passe
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="A tua palavra-passe"
                    className="w-full min-h-[44px] pl-9 pr-10 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
                    aria-label="Mostrar ou ocultar palavra-passe"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Entrar</span>
              </button>

              <div className="relative py-1 flex items-center">
                <div className="flex-1 border-t border-[#2f2f2f]" />
                <span className="px-3 text-[11px] text-neutral-500">ou</span>
                <div className="flex-1 border-t border-[#2f2f2f]" />
              </div>

              <GoogleSignInButton
                onClick={handleGoogleSignIn}
                loading={loading}
                fullWidth
                label="Continuar com Google"
              />

              <p className="text-center text-xs text-neutral-400 pt-1">
                Ainda não tens conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                >
                  Criar conta
                </button>
              </p>
            </form>
          )}

          {/* SIGN UP */}
          {mode === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Nome (opcional)
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="O teu nome"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@exemplo.com"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Palavra-passe
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full min-h-[44px] pl-9 pr-10 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
                    aria-label="Mostrar ou ocultar palavra-passe"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Confirmar palavra-passe
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repete a palavra-passe"
                    className="w-full min-h-[44px] pl-9 pr-10 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
                    aria-label="Mostrar ou ocultar confirmação"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Criar conta</span>
              </button>

              <p className="text-center text-xs text-neutral-400">
                Já tens uma conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                >
                  Iniciar sessão
                </button>
              </p>
            </form>
          )}

          {/* FORGOT PASSWORD (SEND DIRECT EMAIL LINK) */}
          {mode === 'forgot_password' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-xs text-neutral-300 leading-relaxed">
                Introduz o endereço de email da tua conta. Vais receber um{' '}
                <strong className="text-white">link direto por email</strong> para redefinires a
                tua palavra-passe na nuvem e guardares a nova senha sem precisares de códigos.
              </p>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  Email da conta
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@exemplo.com"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Enviar link de redefinição</span>
              </button>
            </form>
          )}

          {/* DIRECT IN-APP PASSWORD RESET PAGE (FROM EMAIL LINK ?mode=resetPassword&oobCode=...) */}
          {mode === 'reset_password' && (
            <div className="space-y-4">
              {checkingResetLink ? (
                <div className="py-6 flex flex-col items-center gap-2 text-neutral-300 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                  <span>A validar o teu link de redefinição na nuvem...</span>
                </div>
              ) : verifiedResetEmail ? (
                <form onSubmit={handleCompletePasswordReset} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Nova palavra-passe
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Nova palavra-passe (mín. 6 caracteres)"
                        className="w-full min-h-[44px] pl-9 pr-10 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
                        aria-label="Mostrar ou ocultar palavra-passe"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Confirmar nova palavra-passe
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirma a nova palavra-passe"
                        className="w-full min-h-[44px] pl-9 pr-10 py-2.5 bg-[#151515] border border-[#2f2f2f] focus:border-emerald-500 rounded-xl text-sm text-white placeholder-neutral-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
                        aria-label="Mostrar ou ocultar confirmação"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Guardar nova palavra-passe</span>
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClearResetParams?.();
                    switchMode('forgot_password');
                  }}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  <span>Pedir novo link de redefinição</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
