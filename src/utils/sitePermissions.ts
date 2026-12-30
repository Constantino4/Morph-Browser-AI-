import type { SitePermissionSetting } from '../types/agent';

export type SitePermissionKey =
  | 'location'
  | 'camera'
  | 'microphone'
  | 'notifications'
  | 'clipboard'
  | 'motion'
  | 'vr'
  | 'ar'
  | 'usb'
  | 'localNetwork'
  | 'deviceApps';

export function getEffectiveSitePermission(
  sitePermissions: Record<string, SitePermissionSetting> | undefined,
  key: SitePermissionKey | string
): SitePermissionSetting {
  const raw = sitePermissions?.[key];
  if (raw === 'allow' || raw === 'block' || raw === 'ask') {
    return raw;
  }
  return 'ask';
}

export function isMicrophoneBlocked(
  sitePermissions: Record<string, SitePermissionSetting> | undefined
): boolean {
  return getEffectiveSitePermission(sitePermissions, 'microphone') === 'block';
}

export function isMicrophoneBlockedSetting(
  setting: SitePermissionSetting | undefined
): boolean {
  return setting === 'block';
}

export function getMicrophoneBlockedMessage(): string {
  return 'Microfone bloqueado nas Definições. Altera para "Perguntar" ou "Permitir" em Definições → Definições de sites → Microfone.';
}

export function canSendBrowserNotification(params: {
  notificationsEnabled?: boolean;
  sitePermissions?: Record<string, SitePermissionSetting>;
}): boolean {
  if (params.notificationsEnabled === false) return false;
  return getEffectiveSitePermission(params.sitePermissions, 'notifications') !== 'block';
}

const CHROMIUM_PERMISSION_MAP: Record<string, string[]> = {
  microphone: ['microphone'],
  camera: ['camera'],
  location: ['geolocation'],
  notifications: ['notifications'],
  clipboard: ['clipboard-read', 'clipboard-write'],
};

export function toChromiumGrantedPermissions(
  sitePermissions: Record<string, SitePermissionSetting> | undefined
): string[] {
  const granted = new Set<string>();
  if (!sitePermissions) return [];
  for (const [key, permNames] of Object.entries(CHROMIUM_PERMISSION_MAP)) {
    if (sitePermissions[key] === 'allow') {
      for (const name of permNames) granted.add(name);
    }
  }
  return Array.from(granted);
}

export function toChromiumBlockedPermissionKeys(
  sitePermissions: Record<string, SitePermissionSetting> | undefined
): string[] {
  if (!sitePermissions) return [];
  return Object.entries(sitePermissions)
    .filter(([, value]) => value === 'block')
    .map(([key]) => key)
    .sort();
}
