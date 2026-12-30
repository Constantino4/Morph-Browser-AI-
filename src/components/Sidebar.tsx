import React from 'react';
import {
  Plus,
  Globe,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  UserCircle2,
  Bell,
  Star,
  Settings,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AgentState } from '../types/agent';
import { PWAInstallButton } from './PWAInstallButton';
import type { SettingsSectionId } from './SettingsModal';

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
  onNewChat: () => void;
  onToggleBrowser: () => void;
  isBrowserOpen: boolean;
  agentState: AgentState;
  historyTopics: string[];
  onSelectTopic: (topic: string) => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  onOpenJobs?: () => void;
  onOpenLibrary?: () => void;
  onOpenSettings?: (section?: SettingsSectionId) => void;
  unreadAlertsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onToggle,
  onNewChat,
  onToggleBrowser,
  isBrowserOpen,
  agentState,
  historyTopics,
  onSelectTopic,
  currentUser,
  onOpenAuth,
  onOpenJobs,
  onOpenLibrary,
  onOpenSettings,
  unreadAlertsCount = 0,
}) => {
  const isRunning = agentState !== 'IDLE' && agentState !== 'COMPLETED' && agentState !== 'FAILED';

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onToggle}
          className="fixed inset-0 bg-black/60 z-30 md:hidden backdrop-blur-xs"
        />
      )}

      {/* Sidebar Container */}
      <aside
        aria-hidden={!isOpen ? undefined : false}
        className={`fixed md:static inset-y-0 left-0 z-40 bg-slate-50 dark:bg-[#171717] border-r border-slate-200 dark:border-[#2f2f2f] text-slate-900 dark:text-[#ececec] flex flex-col transition-all duration-300 select-none ${
          isOpen
            ? 'w-64 translate-x-0 visible'
            : 'w-0 -translate-x-full invisible pointer-events-none md:w-16 md:translate-x-0 md:visible md:pointer-events-auto overflow-hidden'
        }`}
      >
        {/* Top Header / New Chat */}
        <div className="p-3 border-b border-slate-200 dark:border-[#2f2f2f] flex items-center justify-between gap-2 shrink-0">
          <button
            onClick={onNewChat}
            className={`min-h-[42px] flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#212121] hover:bg-slate-200/70 dark:hover:bg-[#2f2f2f] text-slate-800 dark:text-neutral-100 border border-slate-200 dark:border-[#2f2f2f] text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              !isOpen ? 'justify-center p-2' : ''
            }`}
            title="Novo Chat"
          >
            <Plus className="w-4 h-4 text-emerald-500 shrink-0" />
            {isOpen && <span>Novo Chat</span>}
          </button>

          <button
            onClick={onToggle}
            className="min-h-[42px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#212121] transition-colors cursor-pointer"
            title={isOpen ? 'Recolher menu' : 'Expandir menu'}
            aria-label={isOpen ? 'Recolher menu' : 'Expandir menu'}
          >
            {isOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        {/* History Sessions List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {isOpen && (
            <div className="text-xs font-semibold tracking-wide text-slate-500 dark:text-neutral-400 px-2 py-1">
              Pesquisas recentes
            </div>
          )}

          {historyTopics.length === 0 ? (
            isOpen && (
              <div className="text-[13px] text-slate-500 dark:text-neutral-400 px-2 py-4 text-center">
                Sem histórico recente
              </div>
            )
          ) : (
            historyTopics.map((topic, idx) => (
              <button
                key={idx}
                onClick={() => onSelectTopic(topic)}
                className={`min-h-[40px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#212121] text-slate-700 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white text-[13px] font-medium text-left truncate transition-colors cursor-pointer ${
                  !isOpen ? 'justify-center' : ''
                }`}
                title={topic}
              >
                <MessageSquare className="w-4 h-4 text-slate-400 dark:text-neutral-500 shrink-0" />
                {isOpen && <span className="truncate">{topic}</span>}
              </button>
            ))
          )}
        </div>

        {/* Bottom Actions */}
        <div className="p-3 border-t border-slate-200 dark:border-[#2f2f2f] space-y-1 shrink-0">
          {onOpenLibrary && (
            <button
              type="button"
              onClick={onOpenLibrary}
              className={`min-h-[40px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#212121] text-[13.5px] font-medium transition-colors cursor-pointer text-slate-700 dark:text-neutral-200 ${
                !isOpen ? 'justify-center' : ''
              }`}
              title="Favoritos, Histórico e Downloads"
            >
              <Star className="w-4 h-4 text-amber-500 shrink-0" />
              {isOpen && <span className="truncate">Favoritos e Histórico</span>}
            </button>
          )}

          {onOpenJobs && (
            <button
              type="button"
              onClick={onOpenJobs}
              className={`min-h-[40px] w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#212121] text-[13.5px] font-medium transition-colors cursor-pointer text-slate-700 dark:text-neutral-200 ${
                !isOpen ? 'justify-center' : ''
              }`}
              title="Tarefas em Segundo Plano & Alertas"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell
                  className={`w-4 h-4 shrink-0 ${
                    unreadAlertsCount > 0 ? 'text-emerald-500' : 'text-slate-400 dark:text-neutral-400'
                  }`}
                />
                {isOpen && <span className="truncate">Alertas e Tarefas</span>}
              </div>
              {isOpen && unreadAlertsCount > 0 && (
                <span className="text-emerald-600 dark:text-emerald-400 text-[13px] font-mono font-bold tabular-nums shrink-0">
                  {unreadAlertsCount}
                </span>
              )}
            </button>
          )}

          <button
            onClick={onToggleBrowser}
            className={`min-h-[40px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#212121] text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isBrowserOpen
                ? 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400'
                : 'text-slate-700 dark:text-neutral-200'
            } ${!isOpen ? 'justify-center' : ''}`}
            title="Visualizar Navegador e Aba Ativa"
          >
            <Globe className="w-4 h-4 shrink-0" />
            {isOpen && <span>Navegador</span>}
          </button>

          {onOpenSettings && (
            <button
              type="button"
              onClick={() => onOpenSettings('main')}
              className={`min-h-[40px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#212121] text-[13.5px] font-medium transition-colors cursor-pointer text-slate-700 dark:text-neutral-200 whitespace-nowrap ${
                !isOpen ? 'justify-center' : ''
              }`}
              title="Definições, Segurança, Extensões e Privacidade"
            >
              <Settings className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0" />
              {isOpen && <span>Definições</span>}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAuth}
            className={`min-h-[40px] w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-[#212121] text-[13.5px] font-medium transition-colors cursor-pointer text-slate-700 dark:text-neutral-200 ${
              !isOpen ? 'justify-center' : ''
            }`}
            title={
              currentUser
                ? `Conta: ${currentUser.email || 'Sessão ativa'}`
                : 'Entrar ou criar conta para guardar tudo na nuvem'
            }
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <UserCircle2
                className={`w-4 h-4 shrink-0 ${
                  currentUser?.emailVerified ? 'text-emerald-500' : 'text-slate-400 dark:text-neutral-400'
                }`}
              />
              {isOpen && (
                <span className="truncate">
                  {currentUser
                    ? currentUser.displayName || currentUser.email || 'Minha Conta'
                    : 'Entrar / Criar Conta'}
                </span>
              )}
            </div>
          </button>

          {isOpen && <PWAInstallButton fullWidth />}

          {isOpen && (
            <div className="pt-2 px-2 flex items-center justify-between text-[13px] font-medium text-slate-500 dark:text-neutral-400">
              <span>Morph Browser AI</span>
              <span
                className={
                  agentState === 'COMPLETED'
                    ? 'text-emerald-500 font-semibold'
                    : isRunning
                    ? 'text-blue-400 font-semibold'
                    : 'text-slate-400 dark:text-neutral-500'
                }
              >
                {agentState === 'COMPLETED' ? 'Concluído' : isRunning ? 'Em curso' : 'Pronto'}
              </span>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
