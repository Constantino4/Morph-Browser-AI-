import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Square,
  Sparkles,
  Globe,
  CheckCircle2,
  Compass,
  ShieldAlert,
  KeyRound,
  Calendar,
  Download,
  AudioLines,
  Image as ImageIcon,
  Film,
  Plug,
  BookMarked,
} from 'lucide-react';
import {
  AgentState,
  PlanStep,
  TaskFindings,
  ExtractedQuote,
  ChatMessage,
  VerificationChallenge,
  GroundingMode,
  ShortcutPlaybook,
  WorkspaceConnectorPrefs,
} from '../types/agent';
import { PlacesCardList } from './PlacesCardList';
import { ProspectOutreachPanel } from './ProspectOutreachPanel';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ChatConnectorsPopover } from './ChatConnectorsPopover';
import { extractPreferredUrlFromBrowsing } from '../utils/browserTabFocus';

interface ChatViewProps {
  messages: ChatMessage[];
  agentState: AgentState;
  activePlan: PlanStep[];
  activeQuotes: ExtractedQuote[];
  latestFindings: TaskFindings | null;
  groundingMode: GroundingMode;
  onChangeGroundingMode: (mode: GroundingMode) => void;
  onSendMessage: (prompt: string, modeOverride?: GroundingMode) => void;
  onStopAgent: () => void;
  onToggleBrowser: () => void;
  onOpenLiveBrowser?: (target?: { url?: string; tabId?: string }) => void;
  isBrowserOpen: boolean;
  onOpenUrl: (url: string) => void;
  captchaDetected?: boolean;
  verificationChallenge?: VerificationChallenge;
  onOpenVerificationModal?: () => void;
  onOpenMap?: () => void;
  onSelectMapPlace?: (placeId: string) => void;
  isMapOpen?: boolean;
  onResumeWithUserInput?: (payload: {
    requestId?: string;
    fields?: Record<string, string>;
    action: 'submit' | 'continue' | 'cancel';
  }) => Promise<void> | void;
  isVoiceActive?: boolean;
  onToggleVoice?: () => void;
  onConnectGoogleWorkspace?: (preferredEmail?: string) => void;
  isConnectingWorkspace?: boolean;
  workspaceConnectors?: WorkspaceConnectorPrefs;
  hasWorkspaceLiveToken?: boolean;
  onToggleConnector?: (service: 'drive' | 'docs' | 'calendar' | 'gmail', enabled: boolean) => void;
  onCreateNewGoogleDoc?: () => void;
  apiFetch?: (url: string, init?: RequestInit) => Promise<Response>;
  onSaveMessageToVault?: (msg: ChatMessage) => void;
  shortcuts?: ShortcutPlaybook[];
  activePageUrl?: string;
  activePageTitle?: string;
  tabsCount?: number;
  onPrepareEmailDraft?: (draft: {
    to: string;
    subject: string;
    body: string;
    companyName: string;
  }) => void;
}

// Inline formatting for [links](url), **bold**, *italic*, and `code`
function formatInlineEmphasis(text: string) {
  const parts = text.split(/(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2];
      return (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-600 dark:text-emerald-400 underline underline-offset-2 hover:text-emerald-500 break-words font-medium"
        >
          {label}
        </a>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-slate-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-neutral-800 text-emerald-700 dark:text-emerald-300 font-mono text-[14px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-slate-800 dark:text-neutral-100">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

// Custom renderer for ChatGPT-like typography with prominent subtitles, larger font, and table support
function renderFormattedAnswer(text: string) {
  if (!text) return null;
  // Normalize accidental newline between markdown link label and URL: "[label]\n(https://...)"
  const normalizedText = text.replace(/\]\s*\n\s*\((https?:\/\/[^)\s]+)\)/g, ']($1)');
  const lines = normalizedText.split('\n');

  const elements: React.ReactNode[] = [];
  let tableRows: string[][] = [];
  let inTable = false;

  const flushTable = (keyIdx: number) => {
    if (tableRows.length > 0) {
      const headerRow = tableRows[0];
      const bodyRows = tableRows.slice(1).filter(r => !r.every(c => c.match(/^:?-+:?$/)));

      elements.push(
        <div key={`table-${keyIdx}`} className="overflow-x-auto my-4 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-900/70 shadow-sm">
          <table className="w-full text-left border-collapse text-[15px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-neutral-700 bg-slate-100 dark:bg-neutral-800/80">
                {headerRow.map((col, cIdx) => (
                  <th key={cIdx} className="p-3 font-semibold text-slate-900 dark:text-white">
                    {formatInlineEmphasis(col.trim())}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-neutral-800 text-slate-700 dark:text-neutral-200">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-neutral-800/40 transition-colors">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="p-3 text-[14.5px]">
                      {formatInlineEmphasis(cell.trim())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      tableRows = [];
      inTable = false;
    }
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();

    // Markdown Table Detection (starts and ends with |)
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      inTable = true;
      const cols = trimmed.slice(1, -1).split('|').map(c => c.trim());
      tableRows.push(cols);
      continue;
    } else if (inTable) {
      flushTable(idx);
    }

    // Level 2 heading: ## Subtitle
    if (trimmed.startsWith('## ')) {
      elements.push(
        <h2 key={idx} className="text-2xl font-extrabold text-slate-900 dark:text-white pt-6 pb-2 border-b border-slate-200 dark:border-neutral-700/60 font-sans tracking-tight">
          {trimmed.replace(/^##\s+/, '')}
        </h2>
      );
      continue;
    }

    // Level 3 heading: ### Subtitle (Prominent ChatGPT style)
    if (trimmed.startsWith('### ')) {
      elements.push(
        <h3 key={idx} className="text-xl font-bold text-slate-900 dark:text-white pt-5 pb-1.5 font-sans tracking-tight">
          {trimmed.replace(/^###\s+/, '')}
        </h3>
      );
      continue;
    }

    // Bullet point: - or *
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
      const content = trimmed.replace(/^[-*•]\s+/, '');
      elements.push(
        <div key={idx} className="flex items-start gap-3 pl-2 text-[16px] text-slate-700 dark:text-neutral-200 leading-relaxed my-1.5">
          <span className="text-emerald-500 dark:text-emerald-400 font-bold mt-1 text-base leading-none">•</span>
          <span className="flex-1">{formatInlineEmphasis(content)}</span>
        </div>
      );
      continue;
    }

    // Numbered list: 1. or 2.
    if (/^\d+\.\s+/.test(trimmed)) {
      const num = trimmed.match(/^(\d+\.)\s+/)?.[1];
      const content = trimmed.replace(/^\d+\.\s+/, '');
      elements.push(
        <div key={idx} className="flex items-start gap-3 pl-2 text-[16px] text-slate-700 dark:text-neutral-200 leading-relaxed my-1.5">
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono text-sm mt-0.5">{num}</span>
          <span className="flex-1">{formatInlineEmphasis(content)}</span>
        </div>
      );
      continue;
    }

    // Empty line
    if (!trimmed) {
      elements.push(<div key={idx} className="h-2" />);
      continue;
    }

    // Regular paragraph: larger font (16px), clean leading (1.75)
    elements.push(
      <p key={idx} className="text-[16px] text-slate-700 dark:text-neutral-200 leading-[1.78] my-2 font-sans">
        {formatInlineEmphasis(trimmed)}
      </p>
    );
  }

  if (inTable) {
    flushTable(lines.length);
  }

  return <div className="space-y-1">{elements}</div>;
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  agentState,
  activePlan,
  activeQuotes,
  latestFindings,
  groundingMode: _groundingMode,
  onChangeGroundingMode: _onChangeGroundingMode,
  onSendMessage,
  onStopAgent,
  onToggleBrowser,
  onOpenLiveBrowser,
  isBrowserOpen,
  onOpenUrl,
  captchaDetected,
  verificationChallenge,
  onOpenVerificationModal,
  onOpenMap,
  onSelectMapPlace,
  isMapOpen: _isMapOpen,
  onResumeWithUserInput,
  isVoiceActive = false,
  onToggleVoice,
  onConnectGoogleWorkspace,
  isConnectingWorkspace = false,
  workspaceConnectors,
  hasWorkspaceLiveToken = false,
  onToggleConnector,
  onCreateNewGoogleDoc,
  apiFetch,
  onSaveMessageToVault,
  shortcuts = [],
  activePageUrl,
  activePageTitle,
  tabsCount = 1,
  onPrepareEmailDraft,
}) => {
  const [inputPrompt, setInputPrompt] = useState('');
  const [isConnectorsOpen, setIsConnectorsOpen] = useState(false);
  const [savedVaultMsgIds, setSavedVaultMsgIds] = useState<Record<string, boolean>>({});
  const [userFormValues, setUserFormValues] = useState<Record<string, Record<string, string>>>({});
  const [submittingRequestId, setSubmittingRequestId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const effectiveConnectors: WorkspaceConnectorPrefs = workspaceConnectors || {
    email: '',
    drive: true,
    docs: true,
    calendar: true,
    gmail: true,
  };
  const enabledConnectorsCount = [
    effectiveConnectors.drive,
    effectiveConnectors.docs,
    effectiveConnectors.calendar,
    effectiveConnectors.gmail,
  ].filter(Boolean).length;

  const isRunning =
    agentState !== 'IDLE' &&
    agentState !== 'COMPLETED' &&
    agentState !== 'FAILED' &&
    agentState !== 'WAITING_FOR_USER';

  const matchingShortcuts = inputPrompt.trim().startsWith('/')
    ? shortcuts.filter((sc) =>
        sc.slash.toLowerCase().includes(inputPrompt.trim().toLowerCase()) ||
        sc.title.toLowerCase().includes(inputPrompt.trim().slice(1).toLowerCase())
      )
    : [];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activePlan, activeQuotes, latestFindings]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (inputPrompt.trim() && !isRunning) {
      onSendMessage(inputPrompt.trim(), 'auto');
      setInputPrompt('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const hasActivePage = Boolean(activePageUrl && activePageUrl !== 'about:blank');

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-[#171717] text-slate-900 dark:text-[#ececec] overflow-hidden relative font-sans">
      {/* Messages Scroll Feed */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-8">
          {messages.length === 0 ? (
            /* Clean Empty State without frontend clutter buttons */
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center pt-8">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-black mb-5 shadow-xl shadow-emerald-950/30">
                <Compass className="w-8 h-8" />
              </div>
              <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white mb-2.5 tracking-tight">
                Olá! Em que posso ajudar hoje?
              </h1>
              <p className="text-[15px] text-slate-600 dark:text-neutral-300 max-w-md leading-relaxed">
                Conversa comigo naturalmente, pede pesquisas na web em tempo real, cria sites e apps no Estúdio ou fala por voz.
              </p>
            </div>
          ) : (
            /* Messages Stream */
            messages.map(msg => (
              <div key={msg.id} className="space-y-4">
                {msg.role === 'user' ? (
                  /* User Message */
                  <div className="flex justify-end">
                    <div className="max-w-[85%] bg-slate-100 dark:bg-[#2f2f2f] text-slate-900 dark:text-white border border-slate-200 dark:border-transparent px-5 py-3.5 rounded-2xl text-[15px] leading-relaxed whitespace-pre-wrap shadow-xs">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  /* Assistant Message */
                  <div className="flex gap-4 items-start">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shrink-0 shadow-md">
                      <Sparkles className="w-4 h-4" />
                    </div>

                    <div className="flex-1 space-y-4 min-w-0">
                      {/* CAPTCHA Alert in Chat */}
                      {captchaDetected && (
                        <div className="p-4 rounded-2xl bg-amber-950/90 border border-amber-600/80 text-amber-200 flex items-center justify-between gap-3 shadow-lg">
                          <div className="flex items-center gap-2.5 text-xs font-medium">
                            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
                            <span>Verificação Humana (CAPTCHA) necessária. Clica em <strong>Visualizar</strong> para resolver no navegador.</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const url = extractPreferredUrlFromBrowsing(msg.browsing);
                              if (onOpenLiveBrowser) onOpenLiveBrowser({ url });
                              else onToggleBrowser();
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shrink-0 transition-colors shadow-sm cursor-pointer"
                          >
                            Visualizar
                          </button>
                        </div>
                      )}

                      {/* Verification Code / SMS / Email 2FA Challenge in Chat */}
                      {verificationChallenge?.detected && (
                        <div className="p-4 rounded-2xl bg-blue-950/90 border border-blue-600/80 text-blue-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                          <div className="flex items-center gap-2.5 text-xs font-medium">
                            <KeyRound className="w-5 h-5 text-blue-400 shrink-0" />
                            <span>{verificationChallenge.prompt}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                            {onOpenVerificationModal && (
                              <button
                                onClick={onOpenVerificationModal}
                                className="flex-1 sm:flex-none px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shrink-0 transition-colors shadow-sm"
                              >
                                Inserir Código
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const url = extractPreferredUrlFromBrowsing(msg.browsing);
                                if (onOpenLiveBrowser) onOpenLiveBrowser({ url });
                                else onToggleBrowser();
                              }}
                              className="px-3.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-medium shrink-0 transition-colors border border-neutral-700 cursor-pointer"
                            >
                              Visualizar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Interactive Exact-Point Pause Card (Login, Signup, CAPTCHA, Confirmation) */}
                      {msg.browsing?.waitingForUser && !msg.content && (
                        <div className="border border-amber-500/40 bg-[#212121] rounded-2xl p-5 shadow-md space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
                                <KeyRound className="w-4 h-4 text-amber-400" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-mono uppercase tracking-wider text-amber-400 font-bold">
                                  Pausa no Ponto Exato
                                </div>
                                <h4 className="text-base font-bold text-white mt-0.5">
                                  {msg.browsing.waitingForUser.title}
                                </h4>
                                <p className="text-[13.5px] text-neutral-200 leading-relaxed mt-1">
                                  {msg.browsing.waitingForUser.prompt}
                                </p>
                                {msg.browsing.waitingForUser.url && (
                                  <div className="text-xs font-mono text-neutral-400 truncate mt-1">
                                    {msg.browsing.waitingForUser.url}
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const url = extractPreferredUrlFromBrowsing(msg.browsing);
                                if (onOpenLiveBrowser) onOpenLiveBrowser({ url });
                                else onToggleBrowser();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2f2f2f] hover:bg-[#3a3a3a] text-neutral-100 text-[13px] font-semibold border border-[#3f3f3f] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Globe className="w-4 h-4 text-emerald-400" />
                              <span>Visualizar</span>
                            </button>
                          </div>

                          {msg.browsing.waitingForUser.fields && msg.browsing.waitingForUser.fields.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              {msg.browsing.waitingForUser.fields.slice(0, 4).map(field => {
                                const reqId = msg.browsing!.waitingForUser!.id;
                                const val = userFormValues[reqId]?.[field.name] || '';
                                return (
                                  <div key={field.name} className="space-y-1">
                                    <label className="block text-[11px] font-medium text-neutral-300">
                                      {field.name}
                                    </label>
                                    <input
                                      type={field.type === 'password' ? 'password' : field.type === 'email' ? 'email' : 'text'}
                                      value={val}
                                      onChange={e =>
                                        setUserFormValues(prev => ({
                                          ...prev,
                                          [reqId]: {
                                            ...(prev[reqId] || {}),
                                            [field.name]: e.target.value,
                                          },
                                        }))
                                      }
                                      placeholder={field.placeholder || field.name}
                                      className="w-full px-3 py-2 rounded-lg bg-[#171717] border border-[#343434] focus:border-emerald-500 outline-none text-xs text-white placeholder:text-neutral-500"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {msg.browsing.waitingForUser.fields && msg.browsing.waitingForUser.fields.length > 0 && (
                              <button
                                type="button"
                                disabled={submittingRequestId === msg.browsing.waitingForUser.id}
                                onClick={async () => {
                                  if (!onResumeWithUserInput || !msg.browsing?.waitingForUser) return;
                                  const reqId = msg.browsing.waitingForUser.id;
                                  setSubmittingRequestId(reqId);
                                  await onResumeWithUserInput({
                                    requestId: reqId,
                                    fields: userFormValues[reqId] || {},
                                    action: 'submit',
                                  });
                                  setSubmittingRequestId(null);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{msg.browsing.waitingForUser.actionLabel || 'Enviar Dados e Continuar'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={submittingRequestId === msg.browsing.waitingForUser.id}
                              onClick={async () => {
                                if (!onResumeWithUserInput || !msg.browsing?.waitingForUser) return;
                                const reqId = msg.browsing.waitingForUser.id;
                                setSubmittingRequestId(reqId);
                                await onResumeWithUserInput({
                                  requestId: reqId,
                                  action: 'continue',
                                });
                                setSubmittingRequestId(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2f2f2f] hover:bg-[#3a3a3a] text-neutral-100 text-xs font-medium border border-[#3f3f3f] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <span>Continuar no Navegador</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!onResumeWithUserInput || !msg.browsing?.waitingForUser) return;
                                onResumeWithUserInput({
                                  requestId: msg.browsing.waitingForUser.id,
                                  action: 'cancel',
                                });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-neutral-400 hover:text-white hover:bg-[#2a2a2a] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <span>Concluir Sem Preencher</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Single Active Step Display: Only shown while actively running */}
                      {msg.browsing &&
                        msg.browsing.state !== 'COMPLETED' &&
                        msg.browsing.state !== 'FAILED' &&
                        msg.browsing.state !== 'IDLE' &&
                        msg.browsing.state !== 'WAITING_FOR_USER' && (
                        <div className="border border-slate-200 dark:border-[#2f2f2f] bg-slate-50 dark:bg-[#212121] rounded-2xl px-4 py-3 shadow-sm">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-3.5 h-3.5 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin shrink-0" />
                              <div className="text-[14px] font-medium text-slate-800 dark:text-neutral-100 truncate">
                                {msg.browsing.statusText ||
                                  msg.browsing.steps?.find((s) => s.status === 'in_progress')?.description ||
                                  'A pensar...'}
                              </div>
                            </div>

                            {msg.browsing.state === 'EXECUTING' || msg.browsing.state === 'OBSERVING' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const url = extractPreferredUrlFromBrowsing(msg.browsing);
                                  if (onOpenLiveBrowser) onOpenLiveBrowser({ url });
                                  else onToggleBrowser();
                                }}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-200/80 dark:bg-[#2f2f2f] hover:bg-slate-300 dark:hover:bg-[#3f3f3f] text-slate-800 dark:text-neutral-100 text-[12.5px] font-medium transition-colors shrink-0 cursor-pointer"
                              >
                                <Globe className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                                <span>Visualizar</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      )}

                      {/* Main Synthesized Answer */}
                      {msg.content && (
                        <div className="bg-slate-50/90 dark:bg-[#212121]/80 border border-slate-200 dark:border-[#2f2f2f] rounded-2xl p-6 shadow-xs space-y-5">
                          {renderFormattedAnswer(msg.content)}

                          {/* Google Maps Places Results (only rendered when geographic places exist) */}
                          {msg.placesResult && (
                            <PlacesCardList
                              data={msg.placesResult}
                              onOpenMap={onOpenMap || onToggleBrowser}
                              onSelectPlace={onSelectMapPlace || (() => {})}
                              onInvestigateWebsite={onOpenUrl}
                            />
                          )}

                          {/* Prospect Outreach Tools (CSV Export & Confirmed Email/WhatsApp Drafts) */}
                          {msg.prospects && msg.prospects.length > 0 && (
                            <ProspectOutreachPanel
                              prospects={msg.prospects}
                              onPrepareEmailDraft={onPrepareEmailDraft}
                            />
                          )}

                          {/* Generated Image Card */}
                          {msg.generatedImage && (
                            <div className="mt-4 rounded-xl bg-neutral-900/90 border border-[#343434] overflow-hidden shadow-md">
                              <div className="bg-black/40 flex items-center justify-center p-2">
                                <img
                                  src={msg.generatedImage.url}
                                  alt={msg.generatedImage.title}
                                  className="max-h-[420px] w-auto max-w-full rounded-lg object-contain"
                                />
                              </div>
                              <div className="px-4 py-3 border-t border-[#2f2f2f] flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-white truncate">
                                      {msg.generatedImage.title}
                                    </div>
                                    <div className="text-[11px] text-neutral-400">
                                      {msg.generatedImage.width}×{msg.generatedImage.height}px · {msg.generatedImage.aspectRatio}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <a
                                    href={`${msg.generatedImage.url}?download=1`}
                                    download
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>PNG</span>
                                  </a>
                                  {msg.generatedImage.svgUrl && (
                                    <a
                                      href={`${msg.generatedImage.svgUrl}&download=1`}
                                      download
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#2f2f2f] hover:bg-[#3f3f3f] text-neutral-200 border border-[#3f3f3f] transition-colors"
                                    >
                                      <Download className="w-3.5 h-3.5 text-neutral-400" />
                                      <span>SVG</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Background Captured Public Media Download Links */}
                          {msg.mediaLinks && msg.mediaLinks.length > 0 && (
                            <div className="mt-4 p-4 rounded-xl bg-neutral-900/90 border border-[#343434] space-y-2.5">
                              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                                <Film className="w-4 h-4 text-emerald-400" />
                                <span>Mídias Públicas Capturadas em Segundo Plano</span>
                              </div>
                              <div className="space-y-2">
                                {msg.mediaLinks.map((item, mIdx) => (
                                  <div
                                    key={`${item.url}-${mIdx}`}
                                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#1b1b1b] border border-[#2d2d2d]"
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-medium text-neutral-200 truncate">
                                        {item.title || `Stream ${mIdx + 1}`}
                                      </div>
                                      <div className="text-[11px] font-mono text-neutral-500 truncate">
                                        {item.kind.toUpperCase()} · {item.url}
                                      </div>
                                    </div>
                                    <a
                                      href={`/api/media/download?url=${encodeURIComponent(item.url)}&title=${encodeURIComponent(item.title || `media_${mIdx + 1}`)}`}
                                      download
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 transition-colors"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>Descarregar</span>
                                    </a>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Calendar Event Action Card (only rendered when calendar event was created) */}
                          {msg.calendarEvent && (
                            <div className="mt-4 p-4 rounded-xl bg-neutral-900/90 border border-emerald-800/40 shadow-md">
                              <div className="flex items-center justify-between flex-wrap gap-2 mb-2 pb-2 border-b border-[#2f2f2f]">
                                <div className="flex items-center gap-2">
                                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-sm">
                                    📅
                                  </div>
                                  <div>
                                    <div className="text-xs font-semibold text-white">
                                      Ação no Calendário Confirmada
                                    </div>
                                    <div className="text-[11px] text-emerald-400 font-medium">
                                      {msg.calendarEvent.status || 'Concluído com Sucesso'}
                                    </div>
                                  </div>
                                </div>
                                <span className="px-2 py-0.5 rounded text-[11px] bg-emerald-950 text-emerald-300 font-mono border border-emerald-800/50">
                                  {msg.calendarEvent.date} {msg.calendarEvent.time ? `às ${msg.calendarEvent.time}` : ''}
                                </span>
                              </div>

                              <div className="text-sm font-semibold text-neutral-100 mb-1">
                                {msg.calendarEvent.title}
                              </div>
                              {msg.calendarEvent.description && (
                                <p className="text-xs text-neutral-400 mb-3 leading-relaxed">
                                  {msg.calendarEvent.description}
                                </p>
                              )}

                              <div className="flex flex-wrap gap-2 pt-2">
                                {msg.calendarEvent.googleCalendarUrl && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenUrl(msg.calendarEvent!.googleCalendarUrl!)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm transition-all cursor-pointer"
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                    <span>Abrir no Calendário</span>
                                  </button>
                                )}
                                {msg.calendarEvent.icsContent && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const blob = new Blob([msg.calendarEvent!.icsContent!], { type: 'text/calendar;charset=utf-8' });
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = `${msg.calendarEvent!.title.replace(/[^a-z0-9]/gi, '_')}.ics`;
                                      a.click();
                                      URL.revokeObjectURL(url);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#2f2f2f] hover:bg-[#3f3f3f] text-neutral-200 border border-[#3f3f3f] transition-all cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5 text-neutral-400" />
                                    <span>Descarregar .ICS</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Google Workspace Authorization Card */}
                          {msg.workspaceAuthRequired && onConnectGoogleWorkspace && (
                            <div className="mt-4 p-4 rounded-xl bg-[#16181c] border border-emerald-700/40 space-y-3">
                              <div className="text-xs font-medium text-neutral-200 leading-relaxed">
                                Liga a tua conta Google para permitir ao Morph consultar e agir com segurança no Gmail, Google Docs, Agenda, Google Drive e Tarefas.
                              </div>
                              <GoogleSignInButton
                                onClick={() => onConnectGoogleWorkspace(effectiveConnectors.email || undefined)}
                                loading={isConnectingWorkspace}
                                label="Ligar Conta Google Workspace"
                              />
                            </div>
                          )}

                          {/* Quick Save to Obsidian Vault */}
                          {onSaveMessageToVault && msg.content.trim().length > 20 && (
                            <div className="mt-3 pt-2 border-t border-slate-200/70 dark:border-[#2a2a2e] flex items-center justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  onSaveMessageToVault(msg);
                                  setSavedVaultMsgIds((prev) => ({ ...prev, [msg.id]: true }));
                                }}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer ${
                                  savedVaultMsgIds[msg.id]
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#26262b]'
                                }`}
                              >
                                <BookMarked className="w-3.5 h-3.5" />
                                <span>{savedVaultMsgIds[msg.id] ? 'Guardado em Notas' : 'Guardar em Notas'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Floating Bottom Prompt Input */}
      <div className="p-4 bg-gradient-to-t from-white via-white dark:from-[#171717] dark:via-[#171717] to-transparent shrink-0">
        <div className="max-w-3xl mx-auto relative">
          {/* Slash (/) Command Autocomplete Popover */}
          {matchingShortcuts.length > 0 && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-2xl bg-white dark:bg-[#1e1e23] border border-slate-200 dark:border-[#32323a] shadow-2xl overflow-hidden z-30 max-h-60 overflow-y-auto">
              <div className="px-3.5 py-2 text-xs font-bold text-slate-600 dark:text-neutral-300 border-b border-slate-200 dark:border-[#2c2c34]">
                Atalhos &amp; Fluxos (/)
              </div>
              {matchingShortcuts.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    onSendMessage(sc.promptTemplate, 'auto');
                    setInputPrompt('');
                  }}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-[#27272e] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[13.5px]">
                      <code className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {sc.slash}
                      </code>
                      <span className="font-semibold text-slate-900 dark:text-white truncate">{sc.title}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                      {sc.promptTemplate}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Contextual 1-Click AI Page Actions when an active external page is open */}
          {hasActivePage && !isRunning && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
              {[
                { label: 'Resumir página', prompt: `Resume a página aberta (${activePageTitle || activePageUrl}).` },
                { label: 'Resumir vídeo', prompt: `Extrai e resume os pontos principais do vídeo/conteúdo em ${activePageUrl}.` },
                { label: 'Traduzir PT', prompt: `Traduz para português os conteúdos principais de ${activePageUrl}.` },
                { label: 'Explicar', prompt: `Explica de forma simples e clara o conteúdo de ${activePageUrl}.` },
                ...(tabsCount > 1
                  ? [{ label: 'Comparar abas', prompt: 'Cruza e compara os dados das abas abertas atualmente.' }]
                  : []),
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => onSendMessage(chip.prompt, 'auto')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#222227] hover:bg-slate-200 dark:hover:bg-[#2b2b32] border border-slate-200 dark:border-[#32323a] text-[13px] font-semibold text-slate-700 dark:text-neutral-200 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {/* Connectors Popover (Drive, Docs, Calendar, Gmail) */}
          {apiFetch && onConnectGoogleWorkspace && onToggleConnector && (
            <ChatConnectorsPopover
              isOpen={isConnectorsOpen}
              onClose={() => setIsConnectorsOpen(false)}
              connectors={effectiveConnectors}
              hasLiveToken={hasWorkspaceLiveToken}
              isConnecting={isConnectingWorkspace}
              onConnectGoogle={(email) => onConnectGoogleWorkspace(email)}
              onToggleConnector={onToggleConnector}
              onQuickPrompt={(prompt) => onSendMessage(prompt, 'auto')}
              onCreateNewDoc={() => onCreateNewGoogleDoc?.()}
              apiFetch={apiFetch}
            />
          )}

          <form
            onSubmit={handleSubmit}
            className="relative flex items-center bg-slate-100 dark:bg-[#212121] border border-slate-200 dark:border-[#2f2f2f] focus-within:border-emerald-500 rounded-3xl p-2 shadow-xl transition-all"
          >
            {/* Live Browser Button: "Visualizar" */}
            <button
              type="button"
              onClick={onToggleBrowser}
              className={`flex items-center gap-1.5 ${isBrowserOpen ? 'px-2.5' : 'px-3'} py-2 rounded-full text-[13px] font-semibold transition-colors shrink-0 mr-1 cursor-pointer ${
                isBrowserOpen
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-[#2f2f2f] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-transparent'
              }`}
              title="Visualizar navegador e página ativa em tempo real"
              aria-label="Navegador"
            >
              <Globe className={`w-4 h-4 ${isBrowserOpen ? 'text-white' : 'text-emerald-500 dark:text-emerald-400'}`} />
              {!isBrowserOpen && <span className="hidden sm:inline">Navegador</span>}
            </button>

            {/* Visible Connectors Button right inside Chat */}
            <button
              type="button"
              onClick={() => setIsConnectorsOpen((o) => !o)}
              aria-expanded={isConnectorsOpen}
              className={`flex items-center gap-1 md:gap-1.5 ${isBrowserOpen ? 'px-2' : 'px-2 md:px-3'} py-2 rounded-full text-[13px] font-semibold transition-colors shrink-0 mr-1 cursor-pointer ${
                isConnectorsOpen || hasWorkspaceLiveToken
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                  : 'bg-white dark:bg-[#2f2f2f] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-transparent'
              }`}
              title="Conectores Google Workspace (Drive, Docs, Calendar, Gmail)"
            >
              <Plug className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
              {!isBrowserOpen && <span className="hidden md:inline">Conectores</span>}
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  hasWorkspaceLiveToken
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : effectiveConnectors.email
                    ? 'text-amber-500'
                    : 'text-slate-400 dark:text-neutral-400'
                }`}
              >
                {enabledConnectorsCount}/4
              </span>
            </button>

            {/* Prompt Textarea */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputPrompt}
              onChange={e => setInputPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Escreve uma mensagem ou pesquisa..."
              className="w-full bg-transparent resize-none outline-none text-[15px] text-slate-900 dark:text-[#ececec] placeholder:text-slate-400 dark:placeholder:text-neutral-500 px-3 py-1.5 max-h-32"
            />

            {/* Voice Conversation Button (ChatGPT style) */}
            {onToggleVoice && (
              <button
                type="button"
                onClick={onToggleVoice}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ml-1 cursor-pointer ${
                  isVoiceActive
                    ? 'bg-blue-500/20 text-blue-600 dark:text-blue-300 border border-blue-500/60 animate-pulse'
                    : 'bg-white dark:bg-[#2f2f2f] hover:bg-slate-200 dark:hover:bg-[#3f3f3f] text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-transparent'
                }`}
                title={isVoiceActive ? 'Conversa por voz ativa' : 'Iniciar conversa por voz em tempo real'}
                aria-label="Conversa por voz"
              >
                <AudioLines className="w-4 h-4" />
              </button>
            )}

            {/* Send or Stop Button */}
            {isRunning ? (
              <button
                type="button"
                onClick={onStopAgent}
                className="w-9 h-9 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors shrink-0 shadow-md ml-1 cursor-pointer"
                title="Parar"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!inputPrompt.trim()}
                className="w-9 h-9 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 disabled:hover:bg-emerald-600 text-white flex items-center justify-center transition-colors shrink-0 shadow-md ml-1 cursor-pointer"
                title="Enviar"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </form>

          <div className="text-center text-xs font-medium text-slate-400 dark:text-neutral-400 mt-2">
            Morph Browser AI · Navegação real, privacidade ativa e atalhos /
          </div>
        </div>
      </div>
    </div>
  );
};
