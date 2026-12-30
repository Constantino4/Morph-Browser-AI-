import type express from 'express';

export interface UserGeoContext {
  ip: string;
  country: string;
  countryCode: string;
  countryNamePt: string;
  city?: string;
  region?: string;
  timezone?: string;
  source: 'ip' | 'timezone' | 'default';
}

const geoCache = new Map<string, { ts: number; data: UserGeoContext }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

const COUNTRY_PT_MAP: Record<string, { name: string; namePt: string; code: string; city?: string }> = {
  MZ: { name: 'Mozambique', namePt: 'Moçambique', code: 'MZ', city: 'Maputo' },
  PT: { name: 'Portugal', namePt: 'Portugal', code: 'PT', city: 'Lisboa' },
  BR: { name: 'Brazil', namePt: 'Brasil', code: 'BR', city: 'São Paulo' },
  AO: { name: 'Angola', namePt: 'Angola', code: 'AO', city: 'Luanda' },
  CV: { name: 'Cabo Verde', namePt: 'Cabo Verde', code: 'CV', city: 'Praia' },
  US: { name: 'United States', namePt: 'Estados Unidos', code: 'US' },
  GB: { name: 'United Kingdom', namePt: 'Reino Unido', code: 'GB' },
  ES: { name: 'Spain', namePt: 'Espanha', code: 'ES' },
  FR: { name: 'France', namePt: 'França', code: 'FR' },
  ZA: { name: 'South Africa', namePt: 'África do Sul', code: 'ZA' },
};

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Africa/Maputo': 'MZ',
  'Europe/Lisbon': 'PT',
  'Atlantic/Azores': 'PT',
  'Atlantic/Madeira': 'PT',
  'America/Sao_Paulo': 'BR',
  'America/Fortaleza': 'BR',
  'America/Recife': 'BR',
  'America/Bahia': 'BR',
  'America/Manaus': 'BR',
  'Africa/Luanda': 'AO',
  'Atlantic/Cape_Verde': 'CV',
  'Africa/Johannesburg': 'ZA',
};

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, '').trim();
  if (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === 'localhost' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(clean)
  ) {
    return true;
  }
  return false;
}

export function extractClientIp(req: express.Request): string {
  const candidates = [
    req.headers['cf-connecting-ip'],
    req.headers['x-real-ip'],
    req.headers['x-forwarded-for'],
    req.socket?.remoteAddress,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const str = Array.isArray(raw) ? raw[0] : String(raw);
    const first = str.split(',')[0]?.trim().replace(/^::ffff:/i, '');
    if (first && !isPrivateOrLoopbackIp(first)) {
      return first;
    }
  }
  const fallback = req.socket?.remoteAddress?.replace(/^::ffff:/i, '') || '127.0.0.1';
  return fallback;
}

function inferFromTimezoneAndLanguage(timezone?: string, acceptLanguage?: string): UserGeoContext {
  const tz = (timezone || '').trim();
  const codeFromTz = TIMEZONE_TO_COUNTRY[tz];
  if (codeFromTz && COUNTRY_PT_MAP[codeFromTz]) {
    const info = COUNTRY_PT_MAP[codeFromTz];
    return {
      ip: 'local',
      country: info.name,
      countryCode: info.code,
      countryNamePt: info.namePt,
      city: info.city,
      timezone: tz,
      source: 'timezone',
    };
  }

  const lang = (acceptLanguage || '').toLowerCase();
  if (lang.includes('pt-mz')) {
    return { ip: 'local', country: 'Mozambique', countryCode: 'MZ', countryNamePt: 'Moçambique', city: 'Maputo', source: 'default' };
  }
  if (lang.includes('pt-ao')) {
    return { ip: 'local', country: 'Angola', countryCode: 'AO', countryNamePt: 'Angola', city: 'Luanda', source: 'default' };
  }
  if (lang.includes('pt-br')) {
    return { ip: 'local', country: 'Brazil', countryCode: 'BR', countryNamePt: 'Brasil', city: 'São Paulo', source: 'default' };
  }
  return {
    ip: 'local',
    country: 'Portugal',
    countryCode: 'PT',
    countryNamePt: 'Portugal',
    city: 'Lisboa',
    timezone: tz || undefined,
    source: 'default',
  };
}

export async function resolveUserGeoFromRequest(
  req: express.Request,
  clientTimezone?: string
): Promise<UserGeoContext> {
  const ip = extractClientIp(req);
  const tz = clientTimezone || (req.headers['x-user-timezone'] as string | undefined);
  const acceptLang = req.headers['accept-language'] as string | undefined;

  if (isPrivateOrLoopbackIp(ip)) {
    return inferFromTimezoneAndLanguage(tz, acceptLang);
  }

  const cached = geoCache.get(ip);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { ...cached.data, timezone: tz || cached.data.timezone };
  }

  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(1400),
    });
    if (res.ok) {
      const json = (await res.json()) as any;
      if (json && json.success !== false && json.country_code) {
        const code = String(json.country_code).toUpperCase();
        const ptInfo = COUNTRY_PT_MAP[code];
        const geo: UserGeoContext = {
          ip,
          country: String(json.country || ptInfo?.name || code),
          countryCode: code,
          countryNamePt: ptInfo?.namePt || String(json.country || code),
          city: json.city ? String(json.city) : ptInfo?.city,
          region: json.region ? String(json.region) : undefined,
          timezone: tz || (json.timezone?.id ? String(json.timezone.id) : undefined),
          source: 'ip',
        };
        geoCache.set(ip, { ts: Date.now(), data: geo });
        return geo;
      }
    }
  } catch {
    // Fall back silently to secondary IP lookup or timezone
  }

  try {
    const res2 = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,timezone`,
      { signal: AbortSignal.timeout(1400) }
    );
    if (res2.ok) {
      const json = (await res2.json()) as any;
      if (json && json.status === 'success' && json.countryCode) {
        const code = String(json.countryCode).toUpperCase();
        const ptInfo = COUNTRY_PT_MAP[code];
        const geo: UserGeoContext = {
          ip,
          country: String(json.country || ptInfo?.name || code),
          countryCode: code,
          countryNamePt: ptInfo?.namePt || String(json.country || code),
          city: json.city ? String(json.city) : ptInfo?.city,
          region: json.regionName ? String(json.regionName) : undefined,
          timezone: tz || (json.timezone ? String(json.timezone) : undefined),
          source: 'ip',
        };
        geoCache.set(ip, { ts: Date.now(), data: geo });
        return geo;
      }
    }
  } catch {
    // Silent fallback
  }

  return inferFromTimezoneAndLanguage(tz, acceptLang);
}
