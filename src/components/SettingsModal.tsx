import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  HelpCircle,
  Search,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Check,
  AlertTriangle,
  Info,
  Shield,
  ShieldCheck,
  Lock,
  Globe,
  EyeOff,
  Sliders,
  Trash2,
  Plus,
  Languages,
  Puzzle,
  Download,
  Bell,
  Home,
  Palette,
  Layers,
  KeyRound,
  Cpu,
  Volume2,
  MapPin,
  Camera,
  Mic,
  Clipboard,
  Compass,
  Code2,
  ExternalLink,
  Monitor,
  Cookie,
  Ban,
  CheckCircle2,
  X,
  Building2,
  Gauge,
  Landmark,
  CreditCard,
  IdCard,
  Unlock,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BrowserDownloadItem,
  BrowserObservation,
  BrowserPrefs,
  EncryptedCredentialRecord,
  PreloadPagesMode,
  PublicProState,
  SafeBrowsingLevel,
  SearchEngineId,
  SecureDnsMode,
  SecurityCheckReport,
  SitePermissionSetting,
  SitePolicyVerdict,
  ThirdPartyCookiesMode,
  VaultCredentialMeta,
  VaultEntryType,
  VaultPinStatus,
  VoiceProfileId,
} from '../types/agent';
import {
  deleteCloudCredentialVaultEntry,
  saveCloudSessionVault,
  upsertCloudCredentialVaultEntry,
} from '../services/cloudPersistence';

export type SettingsSectionId =
  | 'main'
  | 'google_services'
  | 'search_engine'
  | 'privacy'
  | 'clear_browsing_data'
  | 'privacy_guide'
  | 'security_check'
  | 'autofill'
  | 'tabs'
  | 'homepage'
  | 'notifications'
  | 'appearance'
  | 'accessibility'
  | 'site_settings'
  | 'languages'
  | 'downloads'
  | 'extensions'
  | 'about';

interface SettingsModalProps {
  isOpen: boolean;
  initialSection?: SettingsSectionId;
  proState: PublicProState | null;
  observation: BrowserObservation | null;
  downloads: BrowserDownloadItem[];
  currentUser: User | null;
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>;
  onProStateUpdated: (next: PublicProState) => void;
  onObservationUpdated: (obs: BrowserObservation) => void;
  onOpenAuth: () => void;
  onRefreshState: () => Promise<void>;
  onClose: () => void;
}

const LANGUAGE_CATALOG: Array<{ code: string; label: string; nativeLabel?: string }> = [
  { code: 'pt-PT', label: 'português (Portugal)' },
  { code: 'pt', label: 'português' },
  { code: 'pt-BR', label: 'português (Brasil)' },
  { code: 'en-US', label: 'inglês (Estados Unidos)', nativeLabel: 'English (United States)' },
  { code: 'en', label: 'inglês', nativeLabel: 'English' },
  { code: 'es', label: 'espanhol', nativeLabel: 'Español' },
  { code: 'fr', label: 'francês', nativeLabel: 'Français' },
  { code: 'de', label: 'alemão', nativeLabel: 'Deutsch' },
  { code: 'it', label: 'italiano', nativeLabel: 'Italiano' },
];

const SITE_PERMISSION_ITEMS: Array<{
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'location', label: 'Localização', Icon: MapPin },
  { key: 'camera', label: 'Câmara', Icon: Camera },
  { key: 'microphone', label: 'Microfone', Icon: Mic },
  { key: 'notifications', label: 'Notificações', Icon: Bell },
  { key: 'clipboard', label: 'Área de transferência', Icon: Clipboard },
  { key: 'motion', label: 'Sensores de movimento', Icon: Compass },
  { key: 'vr', label: 'Realidade virtual', Icon: Monitor },
  { key: 'ar', label: 'Realidade aumentada', Icon: Monitor },
  { key: 'usb', label: 'O uso do dispositivo', Icon: Cpu },
  { key: 'localNetwork', label: 'Rede local', Icon: Globe },
  { key: 'deviceApps', label: 'Apps no dispositivo', Icon: Puzzle },
];

function getCardCornerClass(idx: number, total: number): string {
  if (total <= 1) return 'rounded-[18px]';
  if (idx === 0) return 'rounded-t-[18px] rounded-b-[4px]';
  if (idx === total - 1) return 'rounded-t-[4px] rounded-b-[18px]';
  return 'rounded-[4px]';
}

function formatPermissionLabel(val: SitePermissionSetting): string {
  if (val === 'allow') return 'Permitido';
  if (val === 'block') return 'Bloqueado';
  return 'Perguntar primeiro';
}

function cyclePermission(val: SitePermissionSetting): SitePermissionSetting {
  if (val === 'ask') return 'allow';
  if (val === 'allow') return 'block';
  return 'ask';
}

const MaterialSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}> = ({ checked, onChange, ariaLabel, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      if (!disabled) onChange(!checked);
    }}
    className={`relative inline-flex h-[28px] w-[50px] shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors focus:outline-none disabled:opacity-50 ${
      checked
        ? 'bg-[#A8C7FA] border-[#A8C7FA]'
        : 'bg-[#3B3D42] border-[#8E918F]'
    }`}
  >
    <span
      className={`inline-block rounded-full transition-transform duration-150 ${
        checked
          ? 'h-[20px] w-[20px] translate-x-[24px] bg-[#062E6F]'
          : 'h-[14px] w-[14px] translate-x-[5px] bg-[#9AA0A6]'
      }`}
    />
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialSection = 'main',
  proState,
  observation,
  downloads,
  currentUser,
  apiFetch,
  onProStateUpdated,
  onObservationUpdated,
  onOpenAuth,
  onRefreshState,
  onClose,
}) => {
  const [sectionStack, setSectionStack] = useState<SettingsSectionId[]>([initialSection]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showHelpPanel, setShowHelpPanel] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Security check live report
  const [securityReport, setSecurityReport] = useState<SecurityCheckReport | null>(null);
  const [isCheckingSecurity, setIsCheckingSecurity] = useState(false);
  const [expandedSecurityIds, setExpandedSecurityIds] = useState<Record<string, boolean>>({});

  // Clear browsing data form state
  const [clearOpts, setClearOpts] = useState({
    history: true,
    cookies: true,
    cache: true,
    downloads: false,
    closeIncognito: false,
  });
  const [isClearingData, setIsClearingData] = useState(false);

  // Site rules form
  const [newRuleHost, setNewRuleHost] = useState('');
  const [newRulePolicy, setNewRulePolicy] = useState<SitePolicyVerdict>('block');

  // Homepage shortcut form
  const [newShortcutLabel, setNewShortcutLabel] = useState('');
  const [newShortcutUrl, setNewShortcutUrl] = useState('');

  // Custom extension form
  const [newExtName, setNewExtName] = useState('');
  const [newExtDesc, setNewExtDesc] = useState('');

  // Languages picker + menu
  const [showAddLangPicker, setShowAddLangPicker] = useState(false);

  // Active cookies preview inside site settings / privacy
  const [activeCookiesCount, setActiveCookiesCount] = useState<number | null>(null);

  // Encrypted credential vault, PIN lock & session persistence state
  const [vaultCreds, setVaultCreds] = useState<VaultCredentialMeta[]>([]);
  const [isLoadingVault, setIsLoadingVault] = useState(false);
  const [isSyncingSessionVault, setIsSyncingSessionVault] = useState(false);
  const [vaultPinStatus, setVaultPinStatus] = useState<VaultPinStatus>({
    hasPin: false,
    unlocked: false,
    failedAttempts: 0,
  });
  const [pinInput, setPinInput] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [isSubmittingPin, setIsSubmittingPin] = useState(false);
  const [pinNotice, setPinNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const [newEntryType, setNewEntryType] = useState<VaultEntryType>('credential');
  const [newCredDomain, setNewCredDomain] = useState('');
  const [newCredUser, setNewCredUser] = useState('');
  const [newCredPassword, setNewCredPassword] = useState('');
  const [newCredExpiry, setNewCredExpiry] = useState('');
  const [newCredTrusted, setNewCredTrusted] = useState(false);
  const [isSavingCred, setIsSavingCred] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSectionStack(initialSection === 'main' ? ['main'] : ['main', initialSection]);
      setSearchQuery('');
      setShowHelpPanel(false);
    }
  }, [isOpen, initialSection]);

  const currentSection = sectionStack[sectionStack.length - 1] || 'main';

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  const navigateTo = (next: SettingsSectionId) => {
    setShowHelpPanel(false);
    setSectionStack((prev) => (prev[prev.length - 1] === next ? prev : [...prev, next]));
  };

  const goBack = () => {
    setShowHelpPanel(false);
    if (sectionStack.length > 1) {
      setSectionStack((prev) => prev.slice(0, -1));
    } else {
      onClose();
    }
  };

  const prefs: BrowserPrefs | undefined = proState?.browserPrefs;

  const updatePrefs = async (patch: Partial<BrowserPrefs>, successNotice?: string) => {
    setIsSaving(true);
    try {
      const res = await apiFetch('/api/pro/browser-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.proState) onProStateUpdated(data.proState);
        if (data.observation) onObservationUpdated(data.observation);
        if (successNotice) showToast(successNotice);
      }
    } catch {
      showToast('Não foi possível guardar esta definição.');
    } finally {
      setIsSaving(false);
    }
  };

  const runSecurityVerification = async (hardenAll = false) => {
    setIsCheckingSecurity(true);
    try {
      const res = await apiFetch('/api/pro/security-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hardenAll }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.report) setSecurityReport(data.report);
        if (data.proState) onProStateUpdated(data.proState);
        if (data.observation) onObservationUpdated(data.observation);
        if (hardenAll) {
          showToast('Proteção máxima ativada em todas as camadas.');
        }
      }
    } finally {
      setIsCheckingSecurity(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (currentSection === 'security_check') {
      void runSecurityVerification(false);
    }
    if (currentSection === 'privacy' || currentSection === 'clear_browsing_data' || currentSection === 'site_settings') {
      apiFetch('/api/browser/cookies')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && Array.isArray(d.cookies)) setActiveCookiesCount(d.cookies.length);
        })
        .catch(() => {});
    }
    if (currentSection === 'autofill' || currentSection === 'google_services') {
      setIsLoadingVault(true);
      setPinNotice(null);
      Promise.all([
        apiFetch('/api/vault/credentials').then((r) => (r.ok ? r.json() : null)),
        apiFetch('/api/vault/pin/status').then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([credsData, pinData]) => {
          if (credsData && Array.isArray(credsData.credentials)) {
            setVaultCreds(credsData.credentials);
          }
          if (pinData && typeof pinData.hasPin === 'boolean') {
            setVaultPinStatus(pinData);
          } else if (credsData?.pinStatus && typeof credsData.pinStatus.hasPin === 'boolean') {
            setVaultPinStatus(credsData.pinStatus);
          }
        })
        .catch(() => {})
        .finally(() => setIsLoadingVault(false));
    }
  }, [isOpen, currentSection]);

  const executeClearBrowsingData = async () => {
    setIsClearingData(true);
    try {
      const res = await apiFetch('/api/pro/clear-browsing-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clearOpts),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.proState) onProStateUpdated(data.proState);
        if (data.observation) onObservationUpdated(data.observation);
        setActiveCookiesCount(0);
        const removedCookies = data.cleared?.cookiesRemoved || 0;
        showToast(
          `Dados eliminados (${removedCookies} cookies, cache${clearOpts.history ? ' e histórico' : ''}).`
        );
      }
    } finally {
      setIsClearingData(false);
    }
  };

  const sectionTitles: Record<SettingsSectionId, string> = {
    main: 'Definições',
    google_services: 'Serviços e IA Morph',
    search_engine: 'Motor de pesquisa',
    privacy: 'Privacidade e segurança',
    clear_browsing_data: 'Eliminar dados de navegação',
    privacy_guide: 'Guia de privacidade',
    security_check: 'Verificação de segurança',
    autofill: 'Preenchimento automático e palavras-passe',
    tabs: 'Separadores e velocidade',
    homepage: 'Página inicial',
    notifications: 'Notificações',
    appearance: 'Aspeto',
    accessibility: 'Acessibilidade',
    site_settings: 'Definições de sites',
    languages: 'Idiomas',
    downloads: 'Transferências',
    extensions: 'Extensões',
    about: 'Acerca do Morph Browser',
  };

  const searchIndex = useMemo(
    () => [
      { label: 'Motor de pesquisa', desc: 'Google, DuckDuckGo, Bing ou Brave', target: 'search_engine' as const },
      { label: 'Privacidade e segurança', desc: 'HTTPS-First, DNS seguro, Do Not Track, anti-rastreio', target: 'privacy' as const },
      { label: 'Eliminar dados de navegação', desc: 'Limpar histórico, cookies e cache', target: 'clear_browsing_data' as const },
      { label: 'Guia de privacidade', desc: 'Configuração guiada de proteção máxima', target: 'privacy_guide' as const },
      { label: 'Verificação de segurança', desc: 'Auditoria em tempo real e proteção máxima num toque', target: 'security_check' as const },
      { label: 'Preenchimento automático e palavras-passe', desc: 'Cofre cifrado, voz humana e sessões persistentes', target: 'autofill' as const },
      { label: 'Separadores e velocidade', desc: 'Poupança de memória, modo leve e agrupamento', target: 'tabs' as const },
      { label: 'Página inicial', desc: 'Atalhos rápidos e página de início', target: 'homepage' as const },
      { label: 'Notificações', desc: 'Alertas de sites e tarefas em segundo plano', target: 'notifications' as const },
      { label: 'Aspeto', desc: 'Tema escuro/claro, vista de separadores e fundo', target: 'appearance' as const },
      { label: 'Acessibilidade', desc: 'Zoom predefinido, vista simplificada e leitura', target: 'accessibility' as const },
      { label: 'Definições de sites', desc: 'Cookies de terceiros, JavaScript, pop-ups, câmara, localização e regras por domínio', target: 'site_settings' as const },
      { label: 'Idiomas', desc: 'Idiomas preferidos e tradução automática', target: 'languages' as const },
      { label: 'Transferências', desc: 'Ficheiros transferidos e análise de segurança', target: 'downloads' as const },
      { label: 'Extensões', desc: 'Gerir, instalar e controlar permissões de extensões', target: 'extensions' as const },
      { label: 'Acerca do Morph Browser', desc: 'Motor de navegação, estatísticas de bloqueio e isolamento', target: 'about' as const },
    ],
    []
  );

  const filteredSearchItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return searchIndex.filter(
      (i) => i.label.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)
    );
  }, [searchQuery, searchIndex]);

  if (!isOpen) return null;

  const activeSearchEngineLabel: Record<SearchEngineId, string> = {
    google: 'Google',
    duckduckgo: 'DuckDuckGo',
    bing: 'Bing',
    brave: 'Brave Search',
  };

  const currentZoom = prefs?.defaultZoomPercent ?? 100;
  const preferredLangs = prefs?.preferredLanguages || ['pt-PT', 'pt', 'en-US', 'en'];
  const sitePerms = prefs?.sitePermissions || {
    location: 'ask',
    camera: 'ask',
    microphone: 'ask',
    notifications: 'ask',
    clipboard: 'ask',
    motion: 'ask',
    vr: 'ask',
    ar: 'ask',
    usb: 'ask',
    localNetwork: 'ask',
    deviceApps: 'ask',
  };

  const renderMainScreen = () => {
    const basics = [
      {
        id: 'search_engine' as const,
        label: 'Motor de pesquisa',
        sub: activeSearchEngineLabel[prefs?.searchEngine || 'google'],
      },
      { id: 'privacy' as const, label: 'Privacidade e segurança' },
      { id: 'security_check' as const, label: 'Verificação de segurança' },
      { id: 'autofill' as const, label: 'Preenchimento automático e palavras-passe' },
    ];

    const advanced = [
      {
        id: 'tabs' as const,
        label: 'Separadores e velocidade',
        sub: prefs?.lightweightSpeedMode ? 'Modo leve e poupança de RAM ativos' : undefined,
      },
      {
        id: 'homepage' as const,
        label: 'Página inicial',
        sub: prefs?.homePageEnabled !== false ? 'Ativado' : 'Desativado',
      },
      {
        id: 'notifications' as const,
        label: 'Notificações',
        sub: prefs?.notificationsEnabled !== false ? 'Permitido' : 'Silenciado',
      },
      { id: 'appearance' as const, label: 'Aspeto', badge: 'Novo' },
      {
        id: 'accessibility' as const,
        label: 'Acessibilidade',
        sub: currentZoom !== 100 ? `Zoom ${currentZoom}%` : undefined,
      },
      { id: 'site_settings' as const, label: 'Definições de sites' },
      { id: 'languages' as const, label: 'Idiomas' },
      { id: 'downloads' as const, label: 'Transferências' },
      { id: 'extensions' as const, label: 'Extensões' },
      { id: 'about' as const, label: 'Acerca do Morph Browser' },
    ];

    return (
      <div className="space-y-5">
        {/* Search Pill */}
        <div className="flex items-center gap-3 rounded-full bg-[#2B2C2F] px-4 py-3 border border-white/5">
          <Search className="w-[18px] h-[18px] text-[#E3E3E3] shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquise definições"
            className="w-full bg-transparent text-[15px] text-[#E3E3E3] placeholder:text-[#9AA0A6] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-[#9AA0A6] hover:text-white cursor-pointer"
              aria-label="Limpar pesquisa"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {searchQuery.trim() ? (
          <div className="space-y-[2px]">
            {filteredSearchItems.length === 0 ? (
              <div className="rounded-[18px] bg-[#2B2C2F] p-5 text-center text-[14px] text-[#9AA0A6]">
                Nenhuma definição encontrada para "{searchQuery}".
              </div>
            ) : (
              filteredSearchItems.map((item, idx) => (
                <button
                  key={item.target}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    navigateTo(item.target);
                  }}
                  className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${getCardCornerClass(
                    idx,
                    filteredSearchItems.length
                  )}`}
                >
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium text-[#E3E3E3]">{item.label}</div>
                    <div className="text-[13px] text-[#9AA0A6] truncate">{item.desc}</div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                </button>
              ))
            )}
          </div>
        ) : (
          <>
            {/* Eu e a Google / Morph */}
            <div>
              <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
                Eu e o Morph
              </div>
              <div className="space-y-[2px]">
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center gap-3.5 rounded-t-[18px] rounded-b-[4px] transition-colors cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-sky-500 flex items-center justify-center text-[#071318] font-bold text-sm shrink-0">
                    {(currentUser?.displayName || currentUser?.email || 'M').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-medium text-[#E3E3E3] truncate">
                      {currentUser?.displayName || 'Perfil Morph Browser'}
                    </div>
                    <div className="text-[13px] text-[#9AA0A6] truncate">
                      {currentUser?.email || 'Iniciar sessão para sincronizar favoritos e abas'}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('google_services')}
                  className="w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center gap-3.5 rounded-t-[4px] rounded-b-[18px] transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-full bg-[#1A73E8] flex items-center justify-center text-white font-bold text-[13px] shrink-0">
                    M
                  </div>
                  <div className="text-[15px] font-medium text-[#E3E3E3] flex-1">
                    Serviços Morph & Google
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                </button>
              </div>
            </div>

            {/* Noções básicas */}
            <div>
              <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
                Noções básicas
              </div>
              <div className="space-y-[2px]">
                {basics.map((row, idx) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => navigateTo(row.id)}
                    className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${getCardCornerClass(
                      idx,
                      basics.length
                    )}`}
                  >
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium text-[#E3E3E3]">{row.label}</div>
                      {row.sub && <div className="text-[13px] text-[#9AA0A6] mt-0.5">{row.sub}</div>}
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            {/* Avançadas */}
            <div>
              <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
                Avançadas
              </div>
              <div className="space-y-[2px]">
                {advanced.map((row, idx) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => navigateTo(row.id)}
                    className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${getCardCornerClass(
                      idx,
                      advanced.length
                    )}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="text-[15px] font-medium text-[#E3E3E3]">{row.label}</span>
                        {row.badge && (
                          <span className="text-[12px] font-medium text-[#A8C7FA]">
                            {row.badge}
                          </span>
                        )}
                      </div>
                      {row.sub && <div className="text-[13px] text-[#9AA0A6] mt-0.5">{row.sub}</div>}
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderSecurityCheckScreen = () => {
    const rep = securityReport;
    const isMax = rep?.overallStatus === 'maximum';
    return (
      <div className="space-y-4">
        <p className="text-[13.5px] text-[#9AA0A6] leading-relaxed px-1">
          O Morph verifica regularmente se o navegador tem as definições mais seguras. Entramos em
          contacto consigo se algo precisar de revisão.
        </p>

        <div className="px-2 pt-1 text-[13px] font-medium text-[#A8C7FA]">
          Resumo de segurança
        </div>

        <div className="space-y-[2px]">
          {/* Primary Action Card matching Screenshot_20261124-211853_Chrome */}
          <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] p-4 space-y-3">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  isMax
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-[#F2B8B5] text-[#601410]'
                }`}
              >
                {isMax ? <Check className="w-3.5 h-3.5" /> : <span className="text-xs font-bold">!</span>}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  {isCheckingSecurity
                    ? 'A analisar camadas de segurança...'
                    : rep?.headline || 'A analisar o estado do navegador...'}
                </div>
                <div className="text-[13px] text-[#9AA0A6] mt-0.5">
                  {rep?.subline ||
                    'Verifica proteção HTTPS-First, bloqueadores, isolamento e DNS encriptado.'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isCheckingSecurity}
                onClick={() => void runSecurityVerification(!isMax)}
                className="px-5 py-2.5 rounded-full bg-[#A8C7FA] hover:bg-[#BDD6FC] text-[#062E6F] text-[14px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                {isCheckingSecurity
                  ? 'A verificar...'
                  : isMax
                  ? 'Verificar novamente'
                  : 'Ativar proteção máxima'}
              </button>
            </div>
          </div>

          {/* Audit Check Rows */}
          {(rep?.items || []).map((item) => {
            const expanded = Boolean(expandedSecurityIds[item.id]);
            return (
              <div key={item.id} className="bg-[#2B2C2F] rounded-[4px] overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSecurityIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                  className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#34363A] transition-colors text-left cursor-pointer"
                >
                  {item.status === 'ok' ? (
                    <Check className="w-5 h-5 text-[#6DD58C] shrink-0" />
                  ) : item.status === 'warning' ? (
                    <AlertTriangle className="w-5 h-5 text-[#F2B8B5] shrink-0" />
                  ) : (
                    <Info className="w-5 h-5 text-[#9AA0A6] shrink-0" />
                  )}
                  <span className="flex-1 text-[14.5px] font-medium text-[#E3E3E3]">
                    {item.title}
                  </span>
                  {expanded ? (
                    <ChevronUp className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#9AA0A6] shrink-0" />
                  )}
                </button>
                {expanded && (
                  <div className="px-4 pb-3.5 pl-12 text-[13px] text-[#9AA0A6] space-y-2">
                    <p>{item.subtitle}</p>
                    {item.targetSection && (
                      <button
                        type="button"
                        onClick={() => navigateTo(item.targetSection as SettingsSectionId)}
                        className="text-[#A8C7FA] font-medium hover:underline cursor-pointer"
                      >
                        Abrir configuração relacionada
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowHelpPanel(true)}
            className="w-full bg-[#2B2C2F] hover:bg-[#34363A] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between cursor-pointer"
          >
            <span className="text-[14.5px] font-medium text-[#A8C7FA]">
              Saiba como o Morph mantém a sua segurança
            </span>
            <ChevronRight className="w-4 h-4 text-[#9AA0A6]" />
          </button>
        </div>
      </div>
    );
  };

  const renderPrivacyScreen = () => {
    const safeLevel: SafeBrowsingLevel = prefs?.safeBrowsingLevel || 'enhanced';
    const cookieMode: ThirdPartyCookiesMode = prefs?.thirdPartyCookies || 'block';
    const dnsMode: SecureDnsMode = prefs?.secureDnsMode || 'cloudflare';

    return (
      <div className="space-y-5">
        <div className="space-y-[2px]">
          <button
            type="button"
            onClick={() => navigateTo('clear_browsing_data')}
            className="w-full bg-[#2B2C2F] hover:bg-[#34363A] rounded-t-[18px] rounded-b-[4px] px-4 py-3.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <div className="text-[15px] font-medium text-[#E3E3E3]">Eliminar dados de navegação</div>
              <div className="text-[13px] text-[#9AA0A6]">
                Limpar histórico, cookies, cache e sessões anónimas
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#9AA0A6]" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('privacy_guide')}
            className="w-full bg-[#2B2C2F] hover:bg-[#34363A] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <div className="text-[15px] font-medium text-[#E3E3E3]">Guia de privacidade</div>
              <div className="text-[13px] text-[#9AA0A6]">
                Rever e configurar facilmente os níveis de proteção
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#9AA0A6]" />
          </button>
        </div>

        <div>
          <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
            Navegação Segura e Anti-Rastreio
          </div>
          <div className="space-y-[2px]">
            <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] px-4 py-3.5">
              <div className="text-[15px] font-medium text-[#E3E3E3]">Navegação segura</div>
              <div className="text-[13px] text-[#9AA0A6] mb-3">
                Protege contra sites de phishing, malware, cryptojacking e downloads perigosos
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'enhanced' as const, title: 'Melhorada' },
                  { id: 'standard' as const, title: 'Padrão' },
                  { id: 'off' as const, title: 'Desativada' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void updatePrefs({ safeBrowsingLevel: opt.id }, `Navegação segura: ${opt.title}`)}
                    className={`py-2 px-3 rounded-xl text-[13px] font-medium transition-colors cursor-pointer ${
                      safeLevel === opt.id
                        ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                        : 'bg-[#1F1F1F] text-[#E3E3E3] hover:bg-[#34363A]'
                    }`}
                  >
                    {opt.title}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Utilizar sempre ligações seguras (HTTPS-First)
                </div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Atualiza automaticamente ligações HTTP não encriptadas para HTTPS ({observation?.shield?.httpsUpgradesCount || 0} atualizações)
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.httpsFirst ?? true}
                onChange={(v) => void updatePrefs({ httpsFirst: v })}
                ariaLabel="HTTPS-First"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">Bloqueador de anúncios intrusivos</div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Bloqueia redes publicitárias em tempo real ({observation?.shield?.blockedAdsCount || 0} bloqueados)
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.adBlockEnabled ?? true}
                onChange={(v) => void updatePrefs({ adBlockEnabled: v })}
                ariaLabel="Bloquear anúncios"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">Proteção contra rastreadores</div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Bloqueia scripts de telemetria e recolha comportamental ({observation?.shield?.blockedTrackersCount || 0} bloqueados)
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.trackerBlockEnabled ?? true}
                onChange={(v) => void updatePrefs({ trackerBlockEnabled: v })}
                ariaLabel="Bloquear rastreadores"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Proteção Anti-Impressão Digital (Anti-Fingerprint)
                </div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Mascara Canvas, WebGL, GPU, Bateria e bloqueia fugas de IP local por WebRTC
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.antiFingerprintEnabled ?? true}
                onChange={(v) => void updatePrefs({ antiFingerprintEnabled: v })}
                ariaLabel="Anti-impressão digital"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Enviar pedido "Não seguir" (Do Not Track & Sec-GPC)
                </div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Envia cabeçalhos legais de privacidade global em todas as requisições
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.doNotTrack ?? true}
                onChange={(v) => void updatePrefs({ doNotTrack: v })}
                ariaLabel="Do Not Track"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5">
              <div className="text-[15px] font-medium text-[#E3E3E3]">Cookies de terceiros</div>
              <div className="text-[13px] text-[#9AA0A6] mb-3">
                Impede que sites externos sigam a tua navegação entre plataformas ({activeCookiesCount ?? 0} cookies em sessão)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'block' as const, label: 'Bloquear' },
                  { id: 'block_incognito' as const, label: 'Só Anónimo' },
                  { id: 'allow' as const, label: 'Permitir' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void updatePrefs({ thirdPartyCookies: opt.id })}
                    className={`py-2 px-2 rounded-xl text-[13px] font-medium cursor-pointer ${
                      cookieMode === opt.id
                        ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                        : 'bg-[#1F1F1F] text-[#E3E3E3] hover:bg-[#34363A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5">
              <div className="text-[15px] font-medium text-[#E3E3E3]">Utilizar DNS seguro (DoH)</div>
              <div className="text-[13px] text-[#9AA0A6] mb-3">
                Encripta as consultas de nomes de domínio contra interceção na rede
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'cloudflare' as const, label: 'Cloudflare 1.1.1.1' },
                  { id: 'quad9' as const, label: 'Quad9 Segurança' },
                  { id: 'auto' as const, label: 'Automático' },
                  { id: 'off' as const, label: 'Desativado' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void updatePrefs({ secureDnsMode: opt.id })}
                    className={`py-2 px-2 rounded-xl text-[12.5px] font-medium cursor-pointer ${
                      dnsMode === opt.id
                        ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                        : 'bg-[#1F1F1F] text-[#E3E3E3] hover:bg-[#34363A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Bloquear separadores anónimos ao sair do Morph
                </div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Encerra e limpa sessões anónimas quando a janela perde foco por completo
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.lockIncognitoOnExit ?? true}
                onChange={(v) => void updatePrefs({ lockIncognitoOnExit: v })}
                ariaLabel="Bloquear separadores anónimos"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Isolamento rigoroso de sites e proteção Spectre
                </div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Separa processos e atenua temporizadores de alta precisão
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.siteIsolationEnabled ?? true}
                onChange={(v) => void updatePrefs({ siteIsolationEnabled: v })}
                ariaLabel="Isolamento de sites"
              />
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderClearBrowsingDataScreen = () => {
    const checkboxes = [
      {
        key: 'history' as const,
        label: 'Histórico de navegação',
        sub: `${proState?.history?.length || 0} páginas registadas nesta sessão`,
      },
      {
        key: 'cookies' as const,
        label: 'Cookies e dados de sites',
        sub: `${activeCookiesCount ?? 0} cookies guardados (termina sessão em sites abertos)`,
      },
      {
        key: 'cache' as const,
        label: 'Imagens, armazenamento local e cache',
        sub: 'Limpa localStorage, sessionStorage e instantâneos de visualização',
      },
      {
        key: 'downloads' as const,
        label: 'Histórico de transferências',
        sub: `${downloads.length} registos nesta sessão`,
      },
      {
        key: 'closeIncognito' as const,
        label: 'Fechar todos os separadores anónimos abertos',
        sub: 'Destrói imediatamente os contextos privados em memória',
      },
    ];

    return (
      <div className="space-y-4">
        <div className="space-y-[2px]">
          {checkboxes.map((item, idx) => {
            const active = clearOpts[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setClearOpts((p) => ({ ...p, [item.key]: !p[item.key] }))}
                className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer ${getCardCornerClass(
                  idx,
                  checkboxes.length
                )}`}
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-medium text-[#E3E3E3]">{item.label}</div>
                  <div className="text-[13px] text-[#9AA0A6]">{item.sub}</div>
                </div>
                <div
                  className={`w-5 h-5 rounded-[4px] flex items-center justify-center border shrink-0 ${
                    active
                      ? 'bg-[#A8C7FA] border-[#A8C7FA] text-[#062E6F]'
                      : 'border-[#8E918F] bg-transparent'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={isClearingData}
            onClick={() => void executeClearBrowsingData()}
            className="px-6 py-2.5 rounded-full bg-[#A8C7FA] hover:bg-[#BDD6FC] text-[#062E6F] text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isClearingData ? 'A eliminar...' : 'Eliminar dados'}
          </button>
        </div>
      </div>
    );
  };

  const renderPrivacyGuideScreen = () => (
    <div className="space-y-3">
      <p className="text-[13.5px] text-[#9AA0A6] px-1">
        Configuração guiada dos 4 pilares que tornam os navegadores mais seguros do mundo resistentes a
        rastreamento e ataques.
      </p>
      <div className="space-y-[2px]">
        <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">1. Proteção Melhorada contra Phishing</div>
            <div className="text-[13px] text-[#9AA0A6]">
              Bloqueia domínios maliciosos, fraudes e ficheiros executáveis arriscados antes do carregamento.
            </div>
          </div>
          <MaterialSwitch
            checked={(prefs?.safeBrowsingLevel || 'enhanced') === 'enhanced'}
            onChange={(v) => void updatePrefs({ safeBrowsingLevel: v ? 'enhanced' : 'standard' })}
            ariaLabel="Proteção Melhorada"
          />
        </div>
        <div className="bg-[#2B2C2F] rounded-[4px] p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">2. Bloqueio Total de Cookies de Terceiros</div>
            <div className="text-[13px] text-[#9AA0A6]">
              Impede seguimento cruzado entre redes publicitárias mantendo logins no site principal.
            </div>
          </div>
          <MaterialSwitch
            checked={(prefs?.thirdPartyCookies || 'block') === 'block'}
            onChange={(v) => void updatePrefs({ thirdPartyCookies: v ? 'block' : 'block_incognito' })}
            ariaLabel="Bloquear Cookies de Terceiros"
          />
        </div>
        <div className="bg-[#2B2C2F] rounded-[4px] p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">3. Encriptação Obrigatória (HTTPS + DNS)</div>
            <div className="text-[13px] text-[#9AA0A6]">
              Atualiza ligações HTTP e protege consultas DNS em redes Wi-Fi públicas.
            </div>
          </div>
          <MaterialSwitch
            checked={Boolean(prefs?.httpsFirst && prefs?.secureDnsMode !== 'off')}
            onChange={(v) =>
              void updatePrefs({
                httpsFirst: v,
                secureDnsMode: v ? 'cloudflare' : 'off',
              })
            }
            ariaLabel="Encriptação obrigatória"
          />
        </div>
        <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">4. Blindagem Anti-Fingerprint & WebRTC</div>
            <div className="text-[13px] text-[#9AA0A6]">
              Neutraliza leitura de placa gráfica, canvas e fuga de endereço IP local.
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.antiFingerprintEnabled ?? true}
            onChange={(v) => void updatePrefs({ antiFingerprintEnabled: v })}
            ariaLabel="Anti-Fingerprint"
          />
        </div>
      </div>
    </div>
  );

  const renderAccessibilityScreen = () => (
    <div className="space-y-4">
      {/* Default Zoom Slider Card matching Screenshot_20261124-211727_Chrome */}
      <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3">
        <div>
          <div className="text-[15px] font-medium text-[#E3E3E3]">Zoom predefinido</div>
          <div className="text-[13px] text-[#9AA0A6] mt-0.5">
            Aumente ou diminua o tamanho do texto e das imagens de todos os sites que visitar
          </div>
        </div>

        <div className="text-center text-[13px] font-medium text-[#E3E3E3] tabular-nums">
          {currentZoom}%
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              void updatePrefs({ defaultZoomPercent: Math.max(75, currentZoom - 5) })
            }
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#E3E3E3] hover:bg-[#34363A] text-xl cursor-pointer"
            aria-label="Diminuir zoom"
          >
            −
          </button>
          <input
            type="range"
            min={75}
            max={175}
            step={5}
            value={currentZoom}
            onChange={(e) => void updatePrefs({ defaultZoomPercent: Number(e.target.value) })}
            className="flex-1 accent-[#A8C7FA] cursor-pointer"
          />
          <button
            type="button"
            onClick={() =>
              void updatePrefs({ defaultZoomPercent: Math.min(175, currentZoom + 5) })
            }
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#E3E3E3] hover:bg-[#34363A] text-xl cursor-pointer"
            aria-label="Aumentar zoom"
          >
            +
          </button>
        </div>
      </div>

      {/* Live Preview Box matching "O Maravilhoso Feiticeiro de Oz" */}
      <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-2.5">
        <div className="text-[13.5px] font-medium text-[#9AA0A6]">Pré-visualizar</div>
        <Building2 className="w-5 h-5 text-[#E3E3E3]" />
        <div
          style={{ fontSize: `${Math.round((15 * currentZoom) / 100)}px` }}
          className="font-medium text-[#E3E3E3] transition-all"
        >
          O Maravilhoso Feiticeiro de Oz
        </div>
        <div
          style={{ fontSize: `${Math.round((13.5 * currentZoom) / 100)}px` }}
          className="text-[#E3E3E3]/90 transition-all"
        >
          Capítulo 11: A Maravilhosa Cidade Esmeralda de Oz
        </div>
        <p
          style={{ fontSize: `${Math.round((12.5 * currentZoom) / 100)}px` }}
          className="text-[#9AA0A6] leading-relaxed transition-all"
        >
          Mesmo com os olhos protegidos pelos óculos verdes, Dorothy e os seus amigos ficaram
          ofuscados pelo brilho da cidade maravilhosa.
        </p>
      </div>

      {/* Switches List matching Screenshot */}
      <div className="space-y-[2px]">
        <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">
              Mostrar opção de zoom no menu principal
            </div>
            <div className="text-[13px] text-[#9AA0A6]">
              Facilite a personalização do zoom para diferentes sites
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.showZoomInMenu ?? true}
            onChange={(v) => void updatePrefs({ showZoomInMenu: v })}
            ariaLabel="Mostrar opção de zoom no menu principal"
          />
        </div>

        <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">Forçar ativação do zoom</div>
            <div className="text-[13px] text-[#9AA0A6]">
              Substituir pedido de um Website para evitar aumentar o zoom
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.forceEnableZoom ?? false}
            onChange={(v) => void updatePrefs({ forceEnableZoom: v })}
            ariaLabel="Forçar ativação do zoom"
          />
        </div>

        <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">
              Vista simplificada de páginas Web
            </div>
            <div className="text-[13px] text-[#9AA0A6]">
              Remove menus laterais e distrações visuais ao abrir artigos
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.simplifiedPageView ?? false}
            onChange={(v) => void updatePrefs({ simplifiedPageView: v })}
            ariaLabel="Vista simplificada"
          />
        </div>

        <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">Mostrar hiperligações</div>
            <div className="text-[13px] text-[#9AA0A6]">
              Mostrar links assim que o Modo de leitura estiver ativado
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.showHyperlinksInReader ?? true}
            onChange={(v) => void updatePrefs({ showHyperlinksInReader: v })}
            ariaLabel="Mostrar hiperligações"
          />
        </div>

        <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">
              Navegar pelas páginas com um cursor de texto
            </div>
            <div className="text-[13px] text-[#9AA0A6]">
              Para ativar ou desativar a navegação por cursor, utilize o atalho F7
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.caretBrowsing ?? false}
            onChange={(v) => void updatePrefs({ caretBrowsing: v })}
            ariaLabel="Cursor de texto"
          />
        </div>

        <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">
              Deslizar rapidamente entre páginas
            </div>
            <div className="text-[13px] text-[#9AA0A6]">
              Navegue para a frente e para trás deslizando rapidamente no touchpad ou ecrã
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.swipeNavigation ?? true}
            onChange={(v) => void updatePrefs({ swipeNavigation: v })}
            ariaLabel="Deslizar entre páginas"
          />
        </div>
      </div>
    </div>
  );

  const renderSiteSettingsScreen = () => {
    const contentItems = [
      {
        id: 'cookies',
        label: 'Cookies de terceiros',
        sub:
          prefs?.thirdPartyCookies === 'allow'
            ? 'Os cookies de terceiros são permitidos'
            : prefs?.thirdPartyCookies === 'block_incognito'
            ? 'Bloqueados em navegação anónima'
            : 'Bloqueados em todos os sites',
        Icon: Cookie,
        onClick: () => {
          const order: ThirdPartyCookiesMode[] = ['block', 'block_incognito', 'allow'];
          const cur = prefs?.thirdPartyCookies || 'block';
          const next = order[(order.indexOf(cur) + 1) % order.length];
          void updatePrefs({ thirdPartyCookies: next });
        },
      },
      {
        id: 'js',
        label: 'JavaScript',
        sub: prefs?.javascriptEnabled !== false ? 'Permitido' : 'Bloqueado (máxima defesa)',
        Icon: Code2,
        onClick: () =>
          void updatePrefs({ javascriptEnabled: !(prefs?.javascriptEnabled ?? true) }),
      },
      {
        id: 'popups',
        label: 'Pop-ups e redirecionamentos',
        sub: prefs?.blockPopupsAndRedirects !== false ? 'Não permitida' : 'Permitido',
        Icon: ExternalLink,
        onClick: () =>
          void updatePrefs({ blockPopupsAndRedirects: !(prefs?.blockPopupsAndRedirects ?? true) }),
      },
      {
        id: 'sound',
        label: 'Som',
        sub: prefs?.soundEnabled !== false ? 'Permitido' : 'Silenciado',
        Icon: Volume2,
        onClick: () => void updatePrefs({ soundEnabled: !(prefs?.soundEnabled ?? true) }),
      },
      {
        id: 'ads',
        label: 'Anúncios intrusivos',
        sub: prefs?.adBlockEnabled !== false ? 'Bloqueado nos sites' : 'Permitido',
        Icon: Ban,
        onClick: () => void updatePrefs({ adBlockEnabled: !(prefs?.adBlockEnabled ?? true) }),
      },
      {
        id: 'desktop',
        label: 'Site para computador',
        sub: prefs?.desktopSiteMode ? 'Ativado' : 'Desativado',
        Icon: Monitor,
        onClick: () => void updatePrefs({ desktopSiteMode: !prefs?.desktopSiteMode }),
      },
      {
        id: 'js_sec',
        label: 'Otimização e segurança de JavaScript',
        sub:
          prefs?.jsSecurityMode !== false
            ? 'Alta proteção contra ataques de temporização ativa'
            : 'Os sites são mais rápidos, mas menos seguros',
        Icon: Shield,
        onClick: () => void updatePrefs({ jsSecurityMode: !(prefs?.jsSecurityMode ?? true) }),
      },
    ];

    return (
      <div className="space-y-5">
        <div>
          <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
            Autorizações do dispositivo (toque para alternar)
          </div>
          <div className="space-y-[2px]">
            {SITE_PERMISSION_ITEMS.map((item, idx) => {
              const Icon = item.Icon;
              const currentVal: SitePermissionSetting =
                (sitePerms[item.key] as SitePermissionSetting) || 'ask';
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    const nextVal = cyclePermission(currentVal);
                    void updatePrefs({
                      sitePermissions: { ...sitePerms, [item.key]: nextVal },
                    });
                  }}
                  className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3 flex items-center gap-3.5 cursor-pointer ${getCardCornerClass(
                    idx,
                    SITE_PERMISSION_ITEMS.length
                  )}`}
                >
                  <Icon className="w-5 h-5 text-[#9AA0A6] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-medium text-[#E3E3E3]">{item.label}</div>
                    <div className="text-[13px] text-[#9AA0A6]">
                      {formatPermissionLabel(currentVal)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">Conteúdo</div>
          <div className="space-y-[2px]">
            {contentItems.map((item, idx) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center gap-3.5 cursor-pointer ${getCardCornerClass(
                    idx,
                    contentItems.length
                  )}`}
                >
                  <Icon className="w-5 h-5 text-[#9AA0A6] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-medium text-[#E3E3E3]">{item.label}</div>
                    <div className="text-[13px] text-[#9AA0A6]">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto revoke switch matching bottom of Screenshot_20261124-211934_Chrome */}
        <div className="bg-[#2B2C2F] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium text-[#E3E3E3]">
              Remover automaticamente as autorizações
            </div>
            <div className="text-[13px] text-[#9AA0A6]">
              Para proteger os seus dados, permita que o Morph remova as autorizações de sites que
              não visitou recentemente
            </div>
          </div>
          <MaterialSwitch
            checked={prefs?.autoRevokePermissions ?? true}
            onChange={(v) => void updatePrefs({ autoRevokePermissions: v })}
            ariaLabel="Remover automaticamente as autorizações"
          />
        </div>

        {/* Per-domain Policy Rules */}
        <div>
          <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
            Regras por Domínio (Permitir / Perguntar / Bloquear)
          </div>
          <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newRuleHost}
                onChange={(e) => setNewRuleHost(e.target.value)}
                placeholder="ex.: site-suspeito.com"
                className="flex-1 rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[14px] text-[#E3E3E3] outline-none"
              />
              <select
                value={newRulePolicy}
                onChange={(e) => setNewRulePolicy(e.target.value as SitePolicyVerdict)}
                className="rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[14px] text-[#E3E3E3] outline-none"
              >
                <option value="block">Bloquear</option>
                <option value="ask">Perguntar primeiro</option>
                <option value="allow">Permitir sempre</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  if (!newRuleHost.trim()) return;
                  const res = await apiFetch('/api/pro/site-rules', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ hostPattern: newRuleHost.trim(), policy: newRulePolicy }),
                  });
                  if (res.ok) {
                    const data = await res.json();
                    if (data.proState) onProStateUpdated(data.proState);
                    setNewRuleHost('');
                    showToast('Regra de domínio adicionada.');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#A8C7FA] text-[#062E6F] font-semibold text-[13.5px] cursor-pointer"
              >
                Adicionar
              </button>
            </div>

            {(proState?.siteRules || []).length > 0 && (
              <div className="space-y-1.5 pt-1">
                {proState?.siteRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 bg-[#1F1F1F] rounded-xl px-3 py-2 text-[13.5px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[#E3E3E3]">{rule.hostPattern}</span>
                      <span
                        className={`ml-2 text-xs font-semibold ${
                          rule.policy === 'block'
                            ? 'text-[#F2B8B5]'
                            : rule.policy === 'ask'
                            ? 'text-amber-300'
                            : 'text-[#6DD58C]'
                        }`}
                      >
                        {rule.policy === 'block'
                          ? 'Bloqueado'
                          : rule.policy === 'ask'
                          ? 'Perguntar'
                          : 'Permitido'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await apiFetch(`/api/pro/site-rules/${encodeURIComponent(rule.id)}`, {
                          method: 'DELETE',
                        });
                        if (res.ok) {
                          const data = await res.json();
                          if (data.proState) onProStateUpdated(data.proState);
                        }
                      }}
                      className="p-1 text-[#9AA0A6] hover:text-[#F2B8B5] cursor-pointer"
                      aria-label={`Remover ${rule.hostPattern}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderLanguagesScreen = () => {
    const moveLang = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= preferredLangs.length) return;
      const copy = [...preferredLangs];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      void updatePrefs({ preferredLanguages: copy });
    };

    const removeLang = (code: string) => {
      if (preferredLangs.length <= 1) return;
      void updatePrefs({ preferredLanguages: preferredLangs.filter((l) => l !== code) });
    };

    return (
      <div className="space-y-5">
        <div>
          <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
            Idioma da app Morph
          </div>
          <div className="bg-[#2B2C2F] rounded-[18px] px-4 py-3.5">
            <div className="text-[15px] font-medium text-[#E3E3E3]">Idioma do dispositivo atual</div>
            <div className="text-[13px] text-[#9AA0A6]">
              {LANGUAGE_CATALOG.find((c) => c.code === preferredLangs[0])?.label || preferredLangs[0]}
            </div>
          </div>
        </div>

        <div>
          <div className="px-3 pb-1 text-[13px] font-medium text-[#A8C7FA]">Idiomas preferidos</div>
          <p className="px-3 pb-3 text-[12.5px] text-[#9AA0A6] leading-relaxed">
            Permita que os Websites conheçam os idiomas que fala. Vão apresentar conteúdo nesses
            idiomas, sempre que possível.
          </p>

          <div className="space-y-[2px]">
            {preferredLangs.map((code, idx) => {
              const info = LANGUAGE_CATALOG.find((c) => c.code === code) || {
                code,
                label: code,
              };
              return (
                <div
                  key={code}
                  className={`bg-[#2B2C2F] px-4 py-3 flex items-center gap-3 ${getCardCornerClass(
                    idx,
                    preferredLangs.length + 1
                  )}`}
                >
                  <div className="flex flex-col gap-0.5 text-[#9AA0A6]">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveLang(idx, -1)}
                      className="hover:text-white disabled:opacity-25 cursor-pointer"
                      aria-label="Subir idioma"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === preferredLangs.length - 1}
                      onClick={() => moveLang(idx, 1)}
                      className="hover:text-white disabled:opacity-25 cursor-pointer"
                      aria-label="Descer idioma"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-medium text-[#E3E3E3]">{info.label}</div>
                    {info.nativeLabel && (
                      <div className="text-[13px] text-[#9AA0A6]">{info.nativeLabel}</div>
                    )}
                  </div>
                  {preferredLangs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLang(code)}
                      className="p-1.5 text-[#9AA0A6] hover:text-[#F2B8B5] cursor-pointer"
                      aria-label={`Remover ${info.label}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setShowAddLangPicker((v) => !v)}
              className="w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center gap-3 cursor-pointer"
            >
              <Plus className="w-5 h-5 text-[#A8C7FA]" />
              <span className="text-[15px] font-medium text-[#A8C7FA]">Adicionar idioma</span>
            </button>
          </div>

          {showAddLangPicker && (
            <div className="mt-2 bg-[#2B2C2F] rounded-[18px] p-2 space-y-1 border border-white/10">
              {LANGUAGE_CATALOG.filter((c) => !preferredLangs.includes(c.code)).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => {
                    setShowAddLangPicker(false);
                    void updatePrefs({ preferredLanguages: [...preferredLangs, opt.code] });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#34363A] text-[14px] text-[#E3E3E3] cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="px-3 pb-2 text-[13px] font-medium text-[#A8C7FA]">
            Definições de tradução
          </div>
          <div className="bg-[#2B2C2F] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="text-[15px] font-medium text-[#E3E3E3]">
                Disponibilizar-se para traduzir páginas noutros idiomas
              </div>
              <div className="text-[13px] text-[#9AA0A6]">
                Idioma de destino predefinido: {prefs?.translateTargetLang || 'pt'}
              </div>
            </div>
            <MaterialSwitch
              checked={prefs?.translateOfferEnabled ?? true}
              onChange={(v) => void updatePrefs({ translateOfferEnabled: v })}
              ariaLabel="Tradução automática"
            />
          </div>
        </div>
      </div>
    );
  };

  const renderExtensionsScreen = () => (
    <div className="space-y-4">
      <div className="space-y-[2px]">
        {(proState?.extensions || []).map((ext, idx, arr) => (
          <div
            key={ext.id}
            className={`bg-[#2B2C2F] px-4 py-3.5 flex items-center justify-between gap-3 ${getCardCornerClass(
              idx,
              arr.length
            )}`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium text-[#E3E3E3]">{ext.name}</div>
              <div className="text-[13px] text-[#9AA0A6] leading-snug mt-0.5">
                {ext.description}
              </div>
              {ext.permissions?.length > 0 && (
                <div className="text-[11.5px] text-[#9AA0A6]/80 mt-1">
                  Permissões: {ext.permissions.join(', ')}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {ext.installed ? (
                <>
                  <MaterialSwitch
                    checked={ext.enabled}
                    onChange={async (v) => {
                      const res = await apiFetch(
                        `/api/pro/extensions/${encodeURIComponent(ext.id)}/toggle`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ enabled: v }),
                        }
                      );
                      if (res.ok) {
                        const d = await res.json();
                        if (d.proState) onProStateUpdated(d.proState);
                        if (d.observation) onObservationUpdated(d.observation);
                      }
                    }}
                    ariaLabel={`Ativar ${ext.name}`}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiFetch(
                        `/api/pro/extensions/${encodeURIComponent(ext.id)}/install`,
                        {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ installed: false }),
                        }
                      );
                      if (res.ok) {
                        const d = await res.json();
                        if (d.proState) onProStateUpdated(d.proState);
                      }
                    }}
                    className="p-1.5 text-[#9AA0A6] hover:text-[#F2B8B5] cursor-pointer"
                    title="Remover extensão"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await apiFetch(
                      `/api/pro/extensions/${encodeURIComponent(ext.id)}/install`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ installed: true }),
                      }
                    );
                    if (res.ok) {
                      const d = await res.json();
                      if (d.proState) onProStateUpdated(d.proState);
                      showToast(`${ext.name} instalada.`);
                    }
                  }}
                  className="px-4 py-1.5 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[13px] font-semibold cursor-pointer"
                >
                  Instalar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add Custom Extension */}
      <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3">
        <div className="text-[14.5px] font-medium text-[#E3E3E3]">Adicionar extensão personalizada</div>
        <input
          type="text"
          value={newExtName}
          onChange={(e) => setNewExtName(e.target.value)}
          placeholder="Nome da extensão"
          className="w-full rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[14px] text-[#E3E3E3] outline-none"
        />
        <input
          type="text"
          value={newExtDesc}
          onChange={(e) => setNewExtDesc(e.target.value)}
          placeholder="Descrição da função"
          className="w-full rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[14px] text-[#E3E3E3] outline-none"
        />
        <button
          type="button"
          onClick={async () => {
            if (!newExtName.trim()) return;
            const res = await apiFetch('/api/pro/extensions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: newExtName.trim(),
                description: newExtDesc.trim(),
                category: 'productivity',
              }),
            });
            if (res.ok) {
              const d = await res.json();
              if (d.proState) onProStateUpdated(d.proState);
              setNewExtName('');
              setNewExtDesc('');
              showToast('Extensão adicionada.');
            }
          }}
          className="px-5 py-2 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[13.5px] font-semibold cursor-pointer"
        >
          Instalar extensão
        </button>
      </div>
    </div>
  );

  const renderSectionBody = () => {
    switch (currentSection) {
      case 'main':
        return renderMainScreen();
      case 'security_check':
        return renderSecurityCheckScreen();
      case 'privacy':
        return renderPrivacyScreen();
      case 'clear_browsing_data':
        return renderClearBrowsingDataScreen();
      case 'privacy_guide':
        return renderPrivacyGuideScreen();
      case 'accessibility':
        return renderAccessibilityScreen();
      case 'site_settings':
        return renderSiteSettingsScreen();
      case 'languages':
        return renderLanguagesScreen();
      case 'extensions':
        return renderExtensionsScreen();
      case 'search_engine':
        return (
          <div className="space-y-[2px]">
            {(['google', 'duckduckgo', 'bing', 'brave'] as SearchEngineId[]).map((eng, idx, arr) => (
              <button
                key={eng}
                type="button"
                onClick={() => void updatePrefs({ searchEngine: eng }, `Motor alterado para ${activeSearchEngineLabel[eng]}`)}
                className={`w-full text-left bg-[#2B2C2F] hover:bg-[#34363A] px-4 py-3.5 flex items-center justify-between cursor-pointer ${getCardCornerClass(
                  idx,
                  arr.length
                )}`}
              >
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    {activeSearchEngineLabel[eng]}
                  </div>
                  <div className="text-[13px] text-[#9AA0A6]">
                    {eng === 'duckduckgo'
                      ? 'Pesquisa privada sem rastreamento'
                      : eng === 'brave'
                      ? 'Índice independente focado em privacidade'
                      : eng === 'bing'
                      ? 'Motor Microsoft Bing'
                      : 'Motor padrão Google'}
                  </div>
                </div>
                {(prefs?.searchEngine || 'google') === eng && (
                  <Check className="w-5 h-5 text-[#A8C7FA]" />
                )}
              </button>
            ))}
          </div>
        );
      case 'tabs':
        return (
          <div className="space-y-4">
            <div className="space-y-[2px]">
              <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    Modo Leve e Alta Velocidade
                  </div>
                  <div className="text-[13px] text-[#9AA0A6]">
                    Bloqueia pings de telemetria, acelera carregamento e mantém apenas 1 aba de fundo ativa
                  </div>
                </div>
                <MaterialSwitch
                  checked={prefs?.lightweightSpeedMode ?? true}
                  onChange={(v) => void updatePrefs({ lightweightSpeedMode: v })}
                  ariaLabel="Modo leve"
                />
              </div>

              <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    Poupança de memória automática
                  </div>
                  <div className="text-[13px] text-[#9AA0A6]">
                    Hiberna separadores inativos para libertar RAM imediatamente
                  </div>
                </div>
                <MaterialSwitch
                  checked={prefs?.lowMemoryMode ?? true}
                  onChange={(v) => void updatePrefs({ lowMemoryMode: v })}
                  ariaLabel="Poupança de memória"
                />
              </div>

              <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">Pré-carregar páginas</div>
                  <div className="text-[13px] text-[#9AA0A6] mb-2">
                    Controla o equilíbrio entre rapidez e menor tráfego em rede
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-[#2B2C2F] rounded-[18px] p-3 grid grid-cols-3 gap-2">
              {([
                { id: 'none', label: 'Sem pré-carregamento' },
                { id: 'standard', label: 'Padrão' },
                { id: 'extended', label: 'Acelerado' },
              ] as Array<{ id: PreloadPagesMode; label: string }>).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void updatePrefs({ preloadPages: p.id })}
                  className={`py-2 px-2 rounded-xl text-[13px] font-medium cursor-pointer ${
                    (prefs?.preloadPages || 'standard') === p.id
                      ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                      : 'bg-[#1F1F1F] text-[#E3E3E3]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        );
      case 'appearance':
        return (
          <div className="space-y-4">
            <div className="space-y-[2px]">
              <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] p-4">
                <div className="text-[15px] font-medium text-[#E3E3E3] mb-2.5">Tema do navegador</div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'dark', label: 'Escuro (Grafite)' },
                    { id: 'light', label: 'Claro' },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void updatePrefs({ theme: t.id }, `Tema ${t.label} aplicado`)}
                      className={`py-2.5 px-3 rounded-xl text-[14px] font-medium cursor-pointer ${
                        (prefs?.theme || 'dark') === t.id
                          ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                          : 'bg-[#1F1F1F] text-[#E3E3E3]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] p-4">
                <div className="text-[15px] font-medium text-[#E3E3E3] mb-2.5">
                  Organização dos separadores
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'list', label: 'Lista compacta' },
                    { id: 'grid', label: 'Grelha visual' },
                  ] as const).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => void updatePrefs({ tabLayout: l.id })}
                      className={`py-2.5 px-3 rounded-xl text-[14px] font-medium cursor-pointer ${
                        (prefs?.tabLayout || 'list') === l.id
                          ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                          : 'bg-[#1F1F1F] text-[#E3E3E3]'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      case 'homepage':
        return (
          <div className="space-y-4">
            <div className="bg-[#2B2C2F] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">Ativar página inicial</div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Exibe barra de pesquisa e atalhos reais ao abrir um novo separador
                </div>
              </div>
              <MaterialSwitch
                checked={prefs?.homePageEnabled ?? true}
                onChange={(v) => void updatePrefs({ homePageEnabled: v })}
                ariaLabel="Página inicial"
              />
            </div>

            <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3">
              <div className="text-[14.5px] font-medium text-[#E3E3E3]">Atalhos rápidos</div>
              <div className="space-y-1.5">
                {(prefs?.homeShortcuts || []).map((sc) => (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2 bg-[#1F1F1F] rounded-xl px-3 py-2 text-[13.5px]"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#E3E3E3]">{sc.label}</span>
                      <span className="ml-2 text-xs font-mono text-[#9AA0A6]">{sc.url}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void updatePrefs({
                          homeShortcuts: (prefs?.homeShortcuts || []).filter((x) => x.id !== sc.id),
                        })
                      }
                      className="p-1 text-[#9AA0A6] hover:text-[#F2B8B5] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={newShortcutLabel}
                  onChange={(e) => setNewShortcutLabel(e.target.value)}
                  placeholder="Nome (ex.: Notícias)"
                  className="flex-1 rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                />
                <input
                  type="text"
                  value={newShortcutUrl}
                  onChange={(e) => setNewShortcutUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newShortcutLabel.trim() || !newShortcutUrl.trim()) return;
                    const normalizedUrl = newShortcutUrl.trim().startsWith('http')
                      ? newShortcutUrl.trim()
                      : `https://${newShortcutUrl.trim()}`;
                    const next = [
                      ...(prefs?.homeShortcuts || []),
                      { id: `sc_${Date.now()}`, label: newShortcutLabel.trim(), url: normalizedUrl },
                    ];
                    setNewShortcutLabel('');
                    setNewShortcutUrl('');
                    void updatePrefs({ homeShortcuts: next });
                  }}
                  className="px-4 py-2 rounded-xl bg-[#A8C7FA] text-[#062E6F] font-semibold text-[13px] cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </div>
          </div>
        );
      case 'notifications':
        return (
          <div className="bg-[#2B2C2F] rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="text-[15px] font-medium text-[#E3E3E3]">Permitir notificações do navegador</div>
              <div className="text-[13px] text-[#9AA0A6]">
                Mostra alertas de tarefas em segundo plano e bloqueia pedidos invasivos de sites
              </div>
            </div>
            <MaterialSwitch
              checked={prefs?.notificationsEnabled ?? true}
              onChange={(v) => void updatePrefs({ notificationsEnabled: v })}
              ariaLabel="Notificações"
            />
          </div>
        );
      case 'google_services':
      case 'autofill': {
        const activeVoice = prefs?.voiceProfile || 'Aoede';
        const voiceOptions: Array<{ id: VoiceProfileId; title: string; desc: string }> = [
          { id: 'Aoede', title: 'Aoede · Expressiva & Natural (Recomendada)', desc: 'Entoação viva, pausas humanas e ritmo conversacional' },
          { id: 'Puck', title: 'Puck · Descontraída & Dinâmica', desc: 'Ágil, energética e próxima para tarefas rápidas' },
          { id: 'Kore', title: 'Kore · Clara & Empática', desc: 'Articulação suave e acolhedora em português' },
          { id: 'Fenrir', title: 'Fenrir · Firme & Grave', desc: 'Tom profundo e pausado para leituras longas' },
          { id: 'Zephyr', title: 'Zephyr · Neutra & Serena', desc: 'Equilibrada e estável' },
        ];

        return (
          <div className="space-y-4">
            {/* 1. Cofre Cifrado & Sessões Persistentes */}
            <div className="space-y-[2px]">
              <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    Guardar palavras-passe e logins automaticamente no cofre
                  </div>
                  <div className="text-[13px] text-[#9AA0A6]">
                    Encriptação AES-256-GCM sincronizada com a tua conta entre reinícios
                  </div>
                </div>
                <MaterialSwitch
                  checked={prefs?.autoSaveCredentials ?? true}
                  onChange={(v) =>
                    void updatePrefs(
                      { autoSaveCredentials: v },
                      v ? 'Guarda automática no cofre ativada' : 'Guarda automática desativada'
                    )
                  }
                  ariaLabel="Guardar credenciais automaticamente"
                />
              </div>

              <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    Iniciar sessão automática com Google quando autorizado
                  </div>
                  <div className="text-[13px] text-[#9AA0A6]">
                    Usa o seu email confirmado ({proState?.googleIdentity?.email || currentUser?.email || 'não definido'}) com sua aprovação
                  </div>
                </div>
                <MaterialSwitch
                  checked={proState?.googleIdentity?.autoSignInWithGoogle ?? true}
                  onChange={async (v) => {
                    const res = await apiFetch('/api/pro/google-identity', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ autoSignInWithGoogle: v }),
                    });
                    if (res.ok) {
                      const d = await res.json();
                      if (d.proState) onProStateUpdated(d.proState);
                    }
                  }}
                  ariaLabel="Início de sessão Google"
                />
              </div>

              <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    Alertas de violação de palavras-passe
                  </div>
                  <div className="text-[13px] text-[#9AA0A6]">
                    Monitoriza tentativas de exposição ou domínio diferente antes de preencher
                  </div>
                </div>
                <MaterialSwitch
                  checked={prefs?.breachAlerts ?? true}
                  onChange={(v) => void updatePrefs({ breachAlerts: v })}
                  ariaLabel="Alertas de palavras-passe"
                />
              </div>
            </div>

            {/* 2. Sessões Persistentes na Nuvem */}
            <div className="bg-[#2B2C2F] rounded-[18px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Sessões Persistentes (Cookies & Logins de Sites)
                </div>
                <div className="text-[13px] text-[#9AA0A6]">
                  Mantém as sessões iniciadas guardadas mesmo após limpar o app ou reiniciar o telemóvel
                </div>
              </div>
              <button
                type="button"
                disabled={isSyncingSessionVault}
                onClick={async () => {
                  setIsSyncingSessionVault(true);
                  try {
                    const res = await apiFetch('/api/vault/session/export');
                    if (res.ok) {
                      const data = await res.json();
                      if (data.envelope) {
                        if (currentUser?.emailVerified) {
                          await saveCloudSessionVault(currentUser, data.envelope);
                        }
                        showToast(
                          `Sessões sincronizadas (${data.envelope.cookiesCount} cookies cifrados).`
                        );
                      }
                    }
                  } catch {
                    showToast('Não foi possível sincronizar sessões.');
                  } finally {
                    setIsSyncingSessionVault(false);
                  }
                }}
                className="px-4 py-2 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[13px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isSyncingSessionVault ? 'A sincronizar...' : 'Sincronizar Sessões'}
              </button>
            </div>

            {/* 3. Proteção por PIN do Cofre Pessoal */}
            <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3 border border-white/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[15px] font-medium text-[#E3E3E3]">
                    PIN do Cofre Pessoal
                  </div>
                  <div className="text-[12.5px] text-[#9AA0A6]">
                    {vaultPinStatus.hasPin
                      ? vaultPinStatus.unlocked
                        ? 'Cofre desbloqueado temporariamente (10 min) para preenchimento com a tua aprovação.'
                        : 'Cofre trancado: palavras-passe, contas bancárias e documentos estão protegidos até inserires o PIN.'
                      : 'Define um PIN (4 a 12 caracteres) para impedir que qualquer script ou utilizador desbloqueie os teus dados pessoais.'}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-[12px] font-semibold px-2.5 py-1 rounded-md shrink-0 ${
                    !vaultPinStatus.hasPin
                      ? 'bg-amber-500/15 text-amber-300'
                      : vaultPinStatus.unlocked
                      ? 'bg-[#6DD58C]/15 text-[#6DD58C]'
                      : 'bg-sky-500/15 text-[#A8C7FA]'
                  }`}
                >
                  {vaultPinStatus.unlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {!vaultPinStatus.hasPin
                    ? 'Sem PIN'
                    : vaultPinStatus.unlocked
                    ? 'Desbloqueado'
                    : 'Trancado'}
                </span>
              </div>

              {vaultPinStatus.lockedUntilMs && vaultPinStatus.lockedUntilMs > Date.now() && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-[12.5px] text-rose-200 tabular-nums">
                  Demasiadas tentativas falhadas. Aguarda{' '}
                  {Math.max(1, Math.ceil((vaultPinStatus.lockedUntilMs - Date.now()) / 1000))}s antes de tentar novamente.
                </div>
              )}

              {pinNotice && (
                <div
                  className={`rounded-xl px-3 py-2 text-[12.5px] border ${
                    pinNotice.tone === 'ok'
                      ? 'bg-[#6DD58C]/15 border-[#6DD58C]/35 text-[#6DD58C]'
                      : 'bg-rose-500/15 border-rose-500/35 text-rose-200'
                  }`}
                >
                  {pinNotice.text}
                </div>
              )}

              {vaultPinStatus.hasPin ? (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row gap-2">
                    {!vaultPinStatus.unlocked ? (
                      <>
                        <input
                          type="password"
                          inputMode="numeric"
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
                          placeholder="Insere o PIN para desbloquear"
                          className="flex-1 rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                        />
                        <button
                          type="button"
                          disabled={isSubmittingPin || pinInput.trim().length < 4}
                          onClick={async () => {
                            setIsSubmittingPin(true);
                            setPinNotice(null);
                            try {
                              const res = await apiFetch('/api/vault/pin/verify', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ pin: pinInput.trim() }),
                              });
                              const d = await res.json().catch(() => ({}));
                              if (res.ok && d.status) {
                                setVaultPinStatus(d.status);
                                setPinInput('');
                                setPinNotice({ text: 'Cofre desbloqueado por 10 minutos.', tone: 'ok' });
                                showToast('Cofre desbloqueado.');
                              } else {
                                if (d.status) setVaultPinStatus(d.status);
                                setPinNotice({ text: d.error || 'PIN incorreto.', tone: 'err' });
                              }
                            } finally {
                              setIsSubmittingPin(false);
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-[#A8C7FA] text-[#062E6F] text-[13px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          {isSubmittingPin ? 'A verificar...' : 'Desbloquear Cofre'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isSubmittingPin}
                        onClick={async () => {
                          setIsSubmittingPin(true);
                          setPinNotice(null);
                          try {
                            const res = await apiFetch('/api/vault/pin/lock', { method: 'POST' });
                            const d = await res.json().catch(() => ({}));
                            if (res.ok && d.status) {
                              setVaultPinStatus(d.status);
                              setPinNotice({ text: 'Cofre trancado imediatamente.', tone: 'ok' });
                              showToast('Cofre trancado.');
                            }
                          } finally {
                            setIsSubmittingPin(false);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-[#1F1F1F] hover:bg-[#34363A] border border-white/10 text-[#E3E3E3] text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                      >
                        <Lock className="w-4 h-4 text-[#A8C7FA]" />
                        Trancar Cofre Agora
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="Novo PIN (mín. 4 dígitos/caract.)"
                      className="rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      value={confirmPinInput}
                      onChange={(e) => setConfirmPinInput(e.target.value)}
                      placeholder="Confirmar PIN"
                      className="rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isSubmittingPin || pinInput.trim().length < 4 || pinInput.trim() !== confirmPinInput.trim()}
                      onClick={async () => {
                        setIsSubmittingPin(true);
                        setPinNotice(null);
                        try {
                          const res = await apiFetch('/api/vault/pin/set', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              currentPin: currentPinInput || undefined,
                              newPin: pinInput.trim(),
                            }),
                          });
                          const d = await res.json().catch(() => ({}));
                          if (res.ok && d.status) {
                            setVaultPinStatus(d.status);
                            setPinInput('');
                            setConfirmPinInput('');
                            setCurrentPinInput('');
                            setPinNotice({ text: 'PIN do Cofre configurado e cofre ativo.', tone: 'ok' });
                            showToast('PIN de proteção do Cofre configurado.');
                          } else {
                            setPinNotice({ text: d.error || 'Erro ao definir PIN.', tone: 'err' });
                          }
                        } finally {
                          setIsSubmittingPin(false);
                        }
                      }}
                      className="px-4 py-2 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[13px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap"
                    >
                      {isSubmittingPin ? 'A guardar PIN...' : 'Ativar PIN do Cofre'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Dados e Contas Guardados no Cofre Pessoal */}
            <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[15px] font-medium text-[#E3E3E3]">
                  Cofre Pessoal Encriptado ({vaultCreds.length})
                </div>
                <span className="text-[12px] text-[#6DD58C] flex items-center gap-1 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  AES-256-GCM
                </span>
              </div>

              {isLoadingVault ? (
                <div className="text-[13px] text-[#9AA0A6] py-3">A carregar registos encriptados...</div>
              ) : vaultCreds.length === 0 ? (
                <div className="text-[13px] text-[#9AA0A6] py-2">
                  Ainda não tens registos guardados. Guarda contas web, IBANs bancários, cartões ou documentos abaixo com encriptação segura e aprovação por clique.
                </div>
              ) : (
                <div className="space-y-2">
                  {vaultCreds.map((cred) => {
                    const eType = cred.entryType || 'credential';
                    const typeLabel =
                      eType === 'bank_account'
                        ? 'Conta Bancária'
                        : eType === 'card'
                        ? 'Cartão'
                        : eType === 'identity'
                        ? 'Documento'
                        : 'Conta Web';
                    const EntryIcon =
                      eType === 'bank_account'
                        ? Landmark
                        : eType === 'card'
                        ? CreditCard
                        : eType === 'identity'
                        ? IdCard
                        : KeyRound;
                    return (
                      <div
                        key={cred.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#1F1F1F] rounded-xl px-3 py-2.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <EntryIcon className="w-4 h-4 text-[#A8C7FA] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium text-[#E3E3E3] truncate">
                              {cred.label || cred.domain}
                            </div>
                            <div className="text-[12.5px] text-[#9AA0A6] truncate">
                              {typeLabel} · {cred.accountHint}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextTrust = !cred.trusted;
                              const res = await apiFetch(`/api/vault/credentials/${encodeURIComponent(cred.id)}/trust`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ trusted: nextTrust }),
                              });
                              if (res.ok) {
                                const d = await res.json();
                                setVaultCreds((prev) =>
                                  prev.map((x) => (x.id === cred.id ? { ...x, trusted: nextTrust } : x))
                                );
                                if (d.envelope && currentUser?.emailVerified) {
                                  void upsertCloudCredentialVaultEntry(
                                    currentUser,
                                    d.envelope as EncryptedCredentialRecord
                                  ).catch(() => {});
                                }
                                showToast(
                                  nextTrust
                                    ? `${cred.label || cred.domain}: preenchimento automático ativado`
                                    : `${cred.label || cred.domain}: vai pedir clique em cada uso`
                                );
                              }
                            }}
                            className={`px-3 py-1 rounded-md text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                              cred.trusted
                                ? 'bg-[#6DD58C]/15 text-[#6DD58C] border border-[#6DD58C]/35'
                                : 'bg-amber-500/15 text-amber-300 border border-amber-400/35'
                            }`}
                          >
                            {cred.trusted ? 'Automático' : 'Pedir clique'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await apiFetch(`/api/vault/credentials/${encodeURIComponent(cred.id)}`, {
                                method: 'DELETE',
                              });
                              if (res.ok) {
                                const d = await res.json();
                                if (Array.isArray(d.credentials)) setVaultCreds(d.credentials);
                                if (currentUser?.emailVerified) {
                                  void deleteCloudCredentialVaultEntry(currentUser, cred.id).catch(() => {});
                                }
                                showToast(`Registo "${cred.label || cred.domain}" removido do cofre.`);
                              }
                            }}
                            className="p-1.5 text-[#9AA0A6] hover:text-[#F2B8B5] cursor-pointer"
                            title="Eliminar do cofre"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quick Add Personal Data / Account Form */}
              <div className="pt-3 border-t border-white/10 space-y-2.5">
                <div className="text-[13.5px] font-medium text-[#E3E3E3]">
                  Guardar novo dado pessoal ou conta no Cofre
                </div>

                {/* Segmented entryType selector */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'credential', label: 'Conta Web' },
                      { id: 'bank_account', label: 'Banco / IBAN' },
                      { id: 'card', label: 'Cartão' },
                      { id: 'identity', label: 'Documento' },
                    ] as Array<{ id: VaultEntryType; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setNewEntryType(opt.id);
                        setNewCredDomain('');
                        setNewCredUser('');
                        setNewCredPassword('');
                        setNewCredExpiry('');
                        setNewCredTrusted(false);
                      }}
                      className={`py-1.5 px-2.5 rounded-lg text-[12.5px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        newEntryType === opt.id
                          ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                          : 'bg-[#1F1F1F] text-[#E3E3E3] hover:bg-[#34363A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newCredDomain}
                    onChange={(e) => setNewCredDomain(e.target.value)}
                    placeholder={
                      newEntryType === 'bank_account'
                        ? 'Banco (ex.: Millennium / Wise)'
                        : newEntryType === 'card'
                        ? 'Banco / Emissor do cartão'
                        : newEntryType === 'identity'
                        ? 'Tipo (ex.: Passaporte / BI / NIF)'
                        : 'Site (ex.: hotmart.com)'
                    }
                    className="rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                  />
                  <input
                    type="text"
                    value={newCredUser}
                    onChange={(e) => setNewCredUser(e.target.value)}
                    placeholder={
                      newEntryType === 'bank_account' || newEntryType === 'card'
                        ? 'Nome do titular'
                        : newEntryType === 'identity'
                        ? 'Nome completo'
                        : 'E-mail ou utilizador'
                    }
                    className="rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                  />
                  <input
                    type="password"
                    value={newCredPassword}
                    onChange={(e) => setNewCredPassword(e.target.value)}
                    placeholder={
                      newEntryType === 'bank_account'
                        ? 'IBAN ou Nº da Conta'
                        : newEntryType === 'card'
                        ? 'Número do cartão'
                        : newEntryType === 'identity'
                        ? 'Número do documento'
                        : 'Palavra-passe'
                    }
                    className="rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                  />
                </div>

                {newEntryType === 'card' && (
                  <input
                    type="text"
                    value={newCredExpiry}
                    onChange={(e) => setNewCredExpiry(e.target.value)}
                    placeholder="Validade (MM/AA)"
                    className="w-full sm:w-48 rounded-xl bg-[#1F1F1F] border border-white/10 px-3 py-2 text-[13.5px] text-[#E3E3E3] outline-none"
                  />
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-[12.5px] text-[#9AA0A6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!newCredTrusted}
                      onChange={(e) => setNewCredTrusted(!e.target.checked)}
                      className="rounded accent-[#A8C7FA]"
                    />
                    Exigir confirmação no ecrã em cada utilização (Recomendado)
                  </label>
                  <button
                    type="button"
                    disabled={isSavingCred || !newCredDomain.trim() || !newCredUser.trim() || !newCredPassword}
                    onClick={async () => {
                      setIsSavingCred(true);
                      try {
                        const payload: Record<string, any> = {
                          entryType: newEntryType,
                          label: newCredDomain.trim(),
                          trusted: newCredTrusted,
                        };
                        if (newEntryType === 'credential') {
                          payload.domain = newCredDomain.trim();
                          payload.usernameOrEmail = newCredUser.trim();
                          payload.password = newCredPassword;
                        } else if (newEntryType === 'bank_account') {
                          payload.domain = `${newCredDomain.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'bank'}.local`;
                          payload.holderName = newCredUser.trim();
                          payload.accountNumber = newCredPassword.trim();
                        } else if (newEntryType === 'card') {
                          payload.domain = `${newCredDomain.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'card'}.local`;
                          payload.holderName = newCredUser.trim();
                          payload.accountNumber = newCredPassword.trim();
                          payload.expiry = newCredExpiry.trim();
                        } else {
                          payload.domain = `${newCredDomain.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'id'}.local`;
                          payload.holderName = newCredUser.trim();
                          payload.documentId = newCredPassword.trim();
                        }

                        const res = await apiFetch('/api/vault/credentials', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(payload),
                        });
                        if (res.ok) {
                          const d = await res.json();
                          if (d.meta) {
                            setVaultCreds((prev) => [d.meta, ...prev.filter((x) => x.id !== d.meta.id)]);
                          }
                          if (d.envelope && currentUser?.emailVerified) {
                            void upsertCloudCredentialVaultEntry(
                              currentUser,
                              d.envelope as EncryptedCredentialRecord
                            ).catch(() => {});
                          }
                          setNewCredDomain('');
                          setNewCredUser('');
                          setNewCredPassword('');
                          setNewCredExpiry('');
                          setNewCredTrusted(false);
                          showToast('Dado pessoal encriptado e guardado no Cofre.');
                        } else {
                          showToast('Preenche todos os campos obrigatórios.');
                        }
                      } finally {
                        setIsSavingCred(false);
                      }
                    }}
                    className="px-4 py-2 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[13px] font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap"
                  >
                    {isSavingCred ? 'A encriptar...' : 'Guardar no Cofre'}
                  </button>
                </div>
              </div>
            </div>

            {/* 4. Perfil de Voz Humana Live */}
            <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-2.5">
              <div className="text-[15px] font-medium text-[#E3E3E3]">
                Voz Humana Expressiva (Voz ao Vivo)
              </div>
              <div className="text-[13px] text-[#9AA0A6]">
                Escolhe o timbre e ritmo humano da assistente nas conversas em tempo real
              </div>
              <div className="space-y-1.5 pt-1">
                {voiceOptions.map((vo) => (
                  <button
                    key={vo.id}
                    type="button"
                    onClick={() =>
                      void updatePrefs({ voiceProfile: vo.id }, `Voz alterada para ${vo.id}`)
                    }
                    className={`w-full text-left rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      activeVoice === vo.id
                        ? 'bg-[#A8C7FA]/15 border border-[#A8C7FA]/50'
                        : 'bg-[#1F1F1F] border border-transparent hover:bg-[#25272B]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-[#E3E3E3]">{vo.title}</div>
                      <div className="text-[12.5px] text-[#9AA0A6]">{vo.desc}</div>
                    </div>
                    {activeVoice === vo.id && <Check className="w-4 h-4 text-[#A8C7FA] shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      }
      case 'downloads':
        return (
          <div className="bg-[#2B2C2F] rounded-[18px] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-[15px] font-medium text-[#E3E3E3]">
                Transferências recentes ({downloads.length})
              </div>
              <span className="text-[12.5px] text-[#6DD58C]">
                Verificação anti-malware ativa
              </span>
            </div>
            {downloads.length === 0 ? (
              <div className="text-[13.5px] text-[#9AA0A6] py-6 text-center">
                Nenhuma transferência realizada nesta sessão. Ficheiros executáveis de risco (.exe, .bat, .scr) são bloqueados na Navegação Segura Melhorada.
              </div>
            ) : (
              <div className="space-y-2">
                {downloads.map((d) => (
                  <div
                    key={d.id}
                    className="bg-[#1F1F1F] rounded-xl px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-[#E3E3E3] truncate">{d.filename}</div>
                      <div className="text-[12px] font-mono text-[#9AA0A6] truncate">{d.url}</div>
                    </div>
                    <span className="text-[12px] text-[#6DD58C] shrink-0">Concluído</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      case 'about':
        return (
          <div className="space-y-[2px]">
            <div className="bg-[#2B2C2F] rounded-t-[18px] rounded-b-[4px] px-4 py-4">
              <div className="text-[16px] font-semibold text-[#E3E3E3]">Morph Browser AI</div>
              <div className="text-[13.5px] text-[#9AA0A6] mt-1">
                Motor Chromium isolado com navegação humanizada, bloqueio de anúncios e proteção ativa contra rastreamento.
              </div>
            </div>
            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between text-[14px]">
              <span className="text-[#9AA0A6]">Anúncios bloqueados nesta sessão</span>
              <span className="font-semibold text-[#6DD58C] tabular-nums">
                {observation?.shield?.blockedAdsCount || 0}
              </span>
            </div>
            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between text-[14px]">
              <span className="text-[#9AA0A6]">Rastreadores neutralizados</span>
              <span className="font-semibold text-[#6DD58C] tabular-nums">
                {observation?.shield?.blockedTrackersCount || 0}
              </span>
            </div>
            <div className="bg-[#2B2C2F] rounded-[4px] px-4 py-3.5 flex items-center justify-between text-[14px]">
              <span className="text-[#9AA0A6]">Ameaças / pop-ups bloqueados</span>
              <span className="font-semibold text-[#A8C7FA] tabular-nums">
                {observation?.shield?.blockedThreatsCount || 0}
              </span>
            </div>
            <div className="bg-[#2B2C2F] rounded-t-[4px] rounded-b-[18px] px-4 py-3.5 flex items-center justify-between text-[14px]">
              <span className="text-[#9AA0A6]">Ligações promovidas para HTTPS</span>
              <span className="font-semibold text-[#A8C7FA] tabular-nums">
                {observation?.shield?.httpsUpgradesCount || 0}
              </span>
            </div>
          </div>
        );
      default:
        return renderMainScreen();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center sm:p-4">
      <div className="w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-[660px] bg-[#1F1F1F] text-[#E3E3E3] sm:rounded-[24px] sm:border sm:border-white/10 shadow-2xl flex flex-col overflow-hidden">
        {/* Material Top App Bar */}
        <div className="px-3 sm:px-4 h-14 flex items-center justify-between gap-3 shrink-0 bg-[#1F1F1F]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={goBack}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#E3E3E3] hover:bg-[#2B2C2F] transition-colors cursor-pointer shrink-0"
              aria-label="Voltar"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-[19px] font-medium tracking-tight text-[#E3E3E3] truncate">
              {sectionTitles[currentSection]}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowHelpPanel((v) => !v)}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#E3E3E3] hover:bg-[#2B2C2F] transition-colors cursor-pointer shrink-0"
            aria-label="Ajuda"
            title="Como funcionam estas definições"
          >
            <HelpCircle className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-5 pb-8 pt-1 space-y-4">
          {showHelpPanel && (
            <div className="bg-[#2B2C2F] border border-[#A8C7FA]/30 rounded-[18px] p-4 text-[13.5px] text-[#E3E3E3] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#A8C7FA]">Como o Morph protege a tua navegação</span>
                <button
                  type="button"
                  onClick={() => setShowHelpPanel(false)}
                  className="text-xs text-[#9AA0A6] hover:text-white cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <p className="text-[#9AA0A6] leading-relaxed">
                <strong>Bloqueio de anúncios & rastreadores:</strong> corta pedidos de rede a scripts
                de publicidade e telemetria antes mesmo de descarregarem, tornando o navegador mais leve.
              </p>
              <p className="text-[#9AA0A6] leading-relaxed">
                <strong>Regras por domínio e Definições de sites:</strong> permite bloquear sites
                suspeitos, restringir JavaScript ou pop-ups, controlar câmara/localização e gerir cookies de terceiros.
              </p>
              <p className="text-[#9AA0A6] leading-relaxed">
                <strong>Navegação humanizada:</strong> movimentos curvos reais do rato e cadência de
                escrita natural protegem a tua conta contra falsos positivos anti-robô.
              </p>
            </div>
          )}

          {toastMsg && (
            <div className="bg-[#2B2C2F] border border-[#6DD58C]/40 text-[#E3E3E3] px-4 py-2.5 rounded-xl text-[13.5px] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#6DD58C] shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}

          {isSaving && (
            <div className="text-[12px] text-[#A8C7FA] px-2">A aplicar alteração em tempo real...</div>
          )}

          {renderSectionBody()}
        </div>
      </div>
    </div>
  );
};
