import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as zlib from 'zlib';

const SESSIONS_DIR = path.resolve(process.cwd(), '.morph-sessions');
const MAX_VAULT_ENTRIES = 120;

// Runtime in-memory fallback secret when neither MORPH_VAULT_SECRET nor GEMINI_API_KEY is configured.
// Never hardcoded and never written to disk; when MORPH_VAULT_SECRET (or GEMINI_API_KEY) is set in Secrets,
// AES-256-GCM ciphertexts survive container restarts and phone reboots.
const RUNTIME_EPHEMERAL_KEY = crypto.randomBytes(32);

export interface EncryptedEnvelope {
  ciphertext: string;
  iv: string;
  authTag: string;
}

export type VaultEntryType = 'credential' | 'bank_account' | 'card' | 'identity';

export interface StoredCredentialEnvelope {
  id: string;
  entryType?: VaultEntryType;
  domain: string;
  rootDomain: string;
  label: string;
  accountHint: string;
  trusted: boolean;
  ciphertext: string;
  iv: string;
  authTag: string;
  lastUsedAt?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CredentialVaultMeta {
  id: string;
  entryType: VaultEntryType;
  domain: string;
  rootDomain: string;
  label: string;
  accountHint: string;
  trusted: boolean;
  lastUsedAt?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DecryptedCredentialSecret {
  entryType?: VaultEntryType;
  usernameOrEmail: string;
  password: string;
  accountNumber?: string;
  holderName?: string;
  expiry?: string;
  documentId?: string;
  notes?: string;
}

export interface VaultPinRecord {
  salt: string;
  hash: string;
  updatedAtMs: number;
}

export interface VaultPinStatus {
  hasPin: boolean;
  unlocked: boolean;
  unlockedUntilMs?: number;
  lockedUntilMs?: number;
  failedAttempts: number;
}

export interface EncryptedSessionVaultEnvelope {
  id: string;
  ciphertext: string;
  iv: string;
  authTag: string;
  cookiesCount: number;
  originsCount: number;
  updatedAtMs: number;
}

function getMasterKeyMaterial(): Buffer {
  const configured = (process.env.MORPH_VAULT_SECRET || '').trim();
  if (configured.length >= 16) {
    return crypto.createHash('sha256').update(`morph-master:${configured}`, 'utf8').digest();
  }
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (geminiKey.length >= 16) {
    return crypto.createHash('sha256').update(`morph-gemini-wrap:${geminiKey}`, 'utf8').digest();
  }
  return RUNTIME_EPHEMERAL_KEY;
}

function deriveUserScopedKey(ownerId: string): Buffer {
  const safeOwner = (ownerId || 'default').trim() || 'default';
  const master = getMasterKeyMaterial();
  const raw = crypto.hkdfSync(
    'sha256',
    master,
    Buffer.from(`morph-salt:${safeOwner}`, 'utf8'),
    Buffer.from('morph-aes256gcm-v1', 'utf8'),
    32
  );
  return Buffer.from(raw);
}

export function normalizeHostFromInput(rawUrlOrDomain: string): string {
  const cleaned = String(rawUrlOrDomain || '').trim().toLowerCase();
  if (!cleaned) return '';
  try {
    const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    const u = new URL(withScheme);
    return u.hostname.replace(/^www\./, '').slice(0, 255);
  } catch {
    return cleaned.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0].split(':')[0].slice(0, 255);
  }
}

export function extractRootDomain(host: string): string {
  const clean = normalizeHostFromInput(host);
  if (!clean) return '';
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join('.');
  const multiPartTlds = new Set(['com.br', 'co.uk', 'co.mz', 'com.mz', 'co.ao', 'com.pt', 'org.uk', 'net.br', 'com.au']);
  if (multiPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function maskAccountHint(usernameOrEmail: string): string {
  const val = String(usernameOrEmail || '').trim();
  if (!val) return 'conta guardada';
  const atIdx = val.indexOf('@');
  if (atIdx > 0) {
    const local = val.slice(0, atIdx);
    const domain = val.slice(atIdx + 1);
    const visiblePrefix = local.slice(0, Math.min(2, local.length));
    return `${visiblePrefix}***@${domain}`.slice(0, 160);
  }
  if (val.length <= 4) {
    return `${val[0] || '*'}***`;
  }
  return `${val.slice(0, 2)}***${val.slice(-2)}`.slice(0, 160);
}

function encryptAes256Gcm(ownerId: string, aadContext: string, plaintextUtf8: string): EncryptedEnvelope {
  const key = deriveUserScopedKey(ownerId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintextUtf8, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: enc.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

function decryptAes256Gcm(ownerId: string, aadContext: string, envelope: EncryptedEnvelope): string {
  const key = deriveUserScopedKey(ownerId);
  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const ciphertextBuf = Buffer.from(envelope.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(aadContext, 'utf8'));
  decipher.setAuthTag(authTag);
  const dec = Buffer.concat([decipher.update(ciphertextBuf), decipher.final()]);
  return dec.toString('utf8');
}

function getVaultFilePath(sessionId: string): string {
  const safe = (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
  return path.join(SESSIONS_DIR, `vault_${safe}.json`);
}

function loadVaultEntries(sessionId: string): StoredCredentialEnvelope[] {
  try {
    const file = getVaultFilePath(sessionId);
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_VAULT_ENTRIES) : [];
  } catch {
    return [];
  }
}

function saveVaultEntries(sessionId: string, entries: StoredCredentialEnvelope[]): void {
  try {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
    fs.writeFileSync(
      getVaultFilePath(sessionId),
      JSON.stringify(entries.slice(0, MAX_VAULT_ENTRIES), null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn('[VaultService] Failed persisting vault file:', err);
  }
}

export function maskSensitiveNumberHint(rawValue: string, entryType: VaultEntryType = 'credential'): string {
  const clean = String(rawValue || '').trim();
  if (!clean) return 'registo protegido';
  if (entryType === 'credential') {
    return maskAccountHint(clean);
  }
  const compact = clean.replace(/\s+/g, '');
  if (compact.length <= 4) return '••••';
  if (entryType === 'bank_account' && compact.length >= 8) {
    return `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`.slice(0, 160);
  }
  return `•••• ${compact.slice(-4)}`.slice(0, 160);
}

export function toCredentialMeta(entry: StoredCredentialEnvelope): CredentialVaultMeta {
  return {
    id: entry.id,
    entryType: entry.entryType || 'credential',
    domain: entry.domain,
    rootDomain: entry.rootDomain,
    label: entry.label,
    accountHint: entry.accountHint,
    trusted: entry.trusted,
    lastUsedAt: entry.lastUsedAt,
    createdAtMs: entry.createdAtMs,
    updatedAtMs: entry.updatedAtMs,
  };
}

export function listCredentialMetadata(sessionId: string): CredentialVaultMeta[] {
  return loadVaultEntries(sessionId).map(toCredentialMeta);
}

export function listCredentialEnvelopes(sessionId: string): StoredCredentialEnvelope[] {
  return loadVaultEntries(sessionId);
}

export function saveCredentialToVault(params: {
  sessionId: string;
  ownerId: string;
  entryType?: VaultEntryType;
  urlOrDomain: string;
  label?: string;
  usernameOrEmail: string;
  password: string;
  accountNumber?: string;
  holderName?: string;
  expiry?: string;
  documentId?: string;
  notes?: string;
  trusted?: boolean;
}): { meta: CredentialVaultMeta; envelope: StoredCredentialEnvelope } {
  const entryType: VaultEntryType = params.entryType || 'credential';
  const rawDomainInput =
    params.urlOrDomain?.trim() ||
    (entryType === 'bank_account'
      ? 'banco.pessoal.local'
      : entryType === 'card'
      ? 'cartao.pessoal.local'
      : entryType === 'identity'
      ? 'identidade.pessoal.local'
      : '');
  const domain = normalizeHostFromInput(rawDomainInput);
  const rootDomain = extractRootDomain(domain);
  if (!domain || !rootDomain) {
    throw new Error('Domínio ou referência inválida para guardar no cofre.');
  }

  const usernameOrEmail = String(params.usernameOrEmail || params.holderName || params.accountNumber || params.documentId || '')
    .trim()
    .slice(0, 320);
  const password = String(params.password || params.accountNumber || params.documentId || '').slice(0, 512);
  if (!usernameOrEmail || !password) {
    throw new Error('Dados obrigatórios em falta para cifrar no cofre.');
  }

  const secretPayload: DecryptedCredentialSecret = {
    entryType,
    usernameOrEmail,
    password,
    ...(params.accountNumber ? { accountNumber: String(params.accountNumber).trim().slice(0, 120) } : {}),
    ...(params.holderName ? { holderName: String(params.holderName).trim().slice(0, 140) } : {}),
    ...(params.expiry ? { expiry: String(params.expiry).trim().slice(0, 20) } : {}),
    ...(params.documentId ? { documentId: String(params.documentId).trim().slice(0, 120) } : {}),
    ...(params.notes ? { notes: String(params.notes).slice(0, 600) } : {}),
  };

  const aad = `${params.ownerId}:${rootDomain}`;
  const encrypted = encryptAes256Gcm(params.ownerId, aad, JSON.stringify(secretPayload));
  const entries = loadVaultEntries(params.sessionId);
  const now = Date.now();
  const hint =
    entryType === 'credential'
      ? maskAccountHint(usernameOrEmail)
      : maskSensitiveNumberHint(params.accountNumber || params.documentId || usernameOrEmail, entryType);

  const existingIdx = entries.findIndex(
    (e) =>
      (e.entryType || 'credential') === entryType &&
      e.rootDomain === rootDomain &&
      (e.domain === domain || e.accountHint === hint)
  );

  const id =
    existingIdx >= 0
      ? entries[existingIdx].id
      : `cred_${crypto.createHash('sha1').update(`${entryType}:${rootDomain}:${hint}:${now}`).digest('hex').slice(0, 14)}`;

  // Per-use security policy: newly saved items default to requiring explicit per-use confirmation
  const envelope: StoredCredentialEnvelope = {
    id,
    entryType,
    domain,
    rootDomain,
    label: String(params.label || rootDomain).trim().slice(0, 120) || rootDomain,
    accountHint: hint,
    trusted: params.trusted !== undefined ? Boolean(params.trusted) : false,
    ciphertext: encrypted.ciphertext.slice(0, 16000),
    iv: encrypted.iv.slice(0, 64),
    authTag: encrypted.authTag.slice(0, 64),
    lastUsedAt: existingIdx >= 0 ? entries[existingIdx].lastUsedAt : now,
    createdAtMs: existingIdx >= 0 ? entries[existingIdx].createdAtMs : now,
    updatedAtMs: now,
  };

  if (existingIdx >= 0) {
    entries[existingIdx] = envelope;
  } else {
    entries.unshift(envelope);
  }
  saveVaultEntries(params.sessionId, entries);

  return {
    meta: toCredentialMeta(envelope),
    envelope,
  };
}

// ==================== PIN-LOCKED VAULT VERIFICATION (scrypt + rate-limit) ====================

const pinUnlockSessions = new Map<
  string,
  { unlockedUntilMs: number; failedAttempts: number; lockedUntilMs?: number }
>();

function getPinFilePath(sessionId: string): string {
  const safe = (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
  return path.join(SESSIONS_DIR, `vault_pin_${safe}.json`);
}

function loadVaultPinRecord(sessionId: string): VaultPinRecord | null {
  try {
    const file = getPinFilePath(sessionId);
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return parsed as VaultPinRecord;
    }
    return null;
  } catch {
    return null;
  }
}

function saveVaultPinRecord(sessionId: string, record: VaultPinRecord): void {
  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  }
  fs.writeFileSync(getPinFilePath(sessionId), JSON.stringify(record, null, 2), 'utf-8');
}

function hashPinScrypt(pin: string, saltHex: string): string {
  return crypto.scryptSync(pin, Buffer.from(saltHex, 'hex'), 32).toString('hex');
}

function verifyPinAgainstRecord(pin: string, record: VaultPinRecord): boolean {
  const candidateHex = hashPinScrypt(pin, record.salt);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(record.hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getVaultPinStatus(sessionId: string): VaultPinStatus {
  const rec = loadVaultPinRecord(sessionId);
  const st = pinUnlockSessions.get(sessionId) || { unlockedUntilMs: 0, failedAttempts: 0 };
  const now = Date.now();
  const isLockedOut = Boolean(st.lockedUntilMs && st.lockedUntilMs > now);
  const unlocked = !rec ? true : !isLockedOut && st.unlockedUntilMs > now;
  return {
    hasPin: Boolean(rec),
    unlocked,
    unlockedUntilMs: unlocked && rec ? st.unlockedUntilMs : undefined,
    lockedUntilMs: isLockedOut ? st.lockedUntilMs : undefined,
    failedAttempts: st.failedAttempts,
  };
}

export function setVaultPin(params: {
  sessionId: string;
  currentPin?: string;
  newPin: string;
}): VaultPinStatus {
  const cleanNew = String(params.newPin || '').trim();
  if (!/^\d{4,8}$/.test(cleanNew)) {
    throw new Error('O PIN do Cofre deve conter entre 4 e 8 dígitos numéricos.');
  }
  const existing = loadVaultPinRecord(params.sessionId);
  if (existing) {
    const cleanCurr = String(params.currentPin || '').trim();
    if (!cleanCurr || !verifyPinAgainstRecord(cleanCurr, existing)) {
      throw new Error('PIN atual incorreto.');
    }
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPinScrypt(cleanNew, salt);
  saveVaultPinRecord(params.sessionId, {
    salt,
    hash,
    updatedAtMs: Date.now(),
  });
  pinUnlockSessions.set(params.sessionId, {
    unlockedUntilMs: Date.now() + 15 * 60 * 1000,
    failedAttempts: 0,
  });
  return getVaultPinStatus(params.sessionId);
}

export function verifyVaultPin(sessionId: string, pin: string, ttlMs: number = 15 * 60 * 1000): {
  ok: boolean;
  error?: string;
  status: VaultPinStatus;
} {
  const rec = loadVaultPinRecord(sessionId);
  if (!rec) {
    return { ok: true, status: getVaultPinStatus(sessionId) };
  }
  const now = Date.now();
  const st = pinUnlockSessions.get(sessionId) || { unlockedUntilMs: 0, failedAttempts: 0 };
  if (st.lockedUntilMs && st.lockedUntilMs > now) {
    const secs = Math.ceil((st.lockedUntilMs - now) / 1000);
    return {
      ok: false,
      error: `Demasiadas tentativas falhadas. Tenta novamente dentro de ${secs}s.`,
      status: getVaultPinStatus(sessionId),
    };
  }

  const cleanPin = String(pin || '').trim();
  if (!verifyPinAgainstRecord(cleanPin, rec)) {
    const nextFails = st.failedAttempts + 1;
    const lockedUntilMs = nextFails >= 5 ? now + 3 * 60 * 1000 : undefined;
    pinUnlockSessions.set(sessionId, {
      unlockedUntilMs: 0,
      failedAttempts: nextFails,
      lockedUntilMs,
    });
    return {
      ok: false,
      error: lockedUntilMs
        ? 'PIN incorreto 5 vezes. Cofre bloqueado temporariamente por 3 minutos.'
        : `PIN incorreto (${nextFails}/5 tentativas).`,
      status: getVaultPinStatus(sessionId),
    };
  }

  pinUnlockSessions.set(sessionId, {
    unlockedUntilMs: now + Math.max(60_000, Math.min(ttlMs, 60 * 60 * 1000)),
    failedAttempts: 0,
  });
  return { ok: true, status: getVaultPinStatus(sessionId) };
}

export function lockVaultSession(sessionId: string): VaultPinStatus {
  const prev = pinUnlockSessions.get(sessionId);
  pinUnlockSessions.set(sessionId, {
    unlockedUntilMs: 0,
    failedAttempts: prev?.failedAttempts || 0,
    lockedUntilMs: prev?.lockedUntilMs,
  });
  return getVaultPinStatus(sessionId);
}

export function decryptPersonalItemById(params: {
  sessionId: string;
  ownerId: string;
  itemId: string;
}): { meta: CredentialVaultMeta; secret: DecryptedCredentialSecret } | null {
  const pinStatus = getVaultPinStatus(params.sessionId);
  if (pinStatus.hasPin && !pinStatus.unlocked) {
    throw new Error('COFRE_BLOQUEADO_PIN');
  }
  const entries = loadVaultEntries(params.sessionId);
  const entry = entries.find((e) => e.id === params.itemId);
  if (!entry) return null;
  const decryptedJson = decryptAes256Gcm(
    params.ownerId,
    `${params.ownerId}:${entry.rootDomain}`,
    {
      ciphertext: entry.ciphertext,
      iv: entry.iv,
      authTag: entry.authTag,
    }
  );
  const secret = JSON.parse(decryptedJson) as DecryptedCredentialSecret;
  entry.lastUsedAt = Date.now();
  saveVaultEntries(params.sessionId, entries);
  return {
    meta: toCredentialMeta(entry),
    secret,
  };
}

export function setCredentialTrust(
  sessionId: string,
  credId: string,
  trusted: boolean
): StoredCredentialEnvelope | null {
  const entries = loadVaultEntries(sessionId);
  const idx = entries.findIndex((e) => e.id === credId);
  if (idx < 0) return null;
  entries[idx] = {
    ...entries[idx],
    trusted: Boolean(trusted),
    updatedAtMs: Date.now(),
  };
  saveVaultEntries(sessionId, entries);
  return entries[idx];
}

export function deleteCredentialFromVault(sessionId: string, credId: string): boolean {
  const entries = loadVaultEntries(sessionId);
  const filtered = entries.filter((e) => e.id !== credId);
  if (filtered.length === entries.length) return false;
  saveVaultEntries(sessionId, filtered);
  return true;
}

export function syncCloudCredentialEnvelopes(
  sessionId: string,
  cloudEnvelopes: StoredCredentialEnvelope[]
): CredentialVaultMeta[] {
  if (!Array.isArray(cloudEnvelopes)) return listCredentialMetadata(sessionId);
  const local = loadVaultEntries(sessionId);
  const merged = new Map<string, StoredCredentialEnvelope>();

  for (const item of local) {
    if (item && item.id && item.ciphertext && item.iv && item.authTag) {
      merged.set(item.id, item);
    }
  }
  for (const remote of cloudEnvelopes) {
    if (!remote || !remote.id || !remote.ciphertext || !remote.iv || !remote.authTag) continue;
    const prev = merged.get(remote.id);
    if (!prev || (remote.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
      merged.set(remote.id, {
        id: String(remote.id).slice(0, 128),
        entryType:
          remote.entryType === 'bank_account' ||
          remote.entryType === 'card' ||
          remote.entryType === 'identity'
            ? remote.entryType
            : 'credential',
        domain: normalizeHostFromInput(remote.domain),
        rootDomain: extractRootDomain(remote.rootDomain || remote.domain),
        label: String(remote.label || remote.rootDomain || remote.domain).slice(0, 120),
        accountHint: String(remote.accountHint || '').slice(0, 160),
        trusted: Boolean(remote.trusted),
        ciphertext: String(remote.ciphertext).slice(0, 16000),
        iv: String(remote.iv).slice(0, 64),
        authTag: String(remote.authTag).slice(0, 64),
        lastUsedAt: remote.lastUsedAt ? Number(remote.lastUsedAt) : undefined,
        createdAtMs: Number(remote.createdAtMs) || Date.now(),
        updatedAtMs: Number(remote.updatedAtMs) || Date.now(),
      });
    }
  }

  const list = Array.from(merged.values())
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
    .slice(0, MAX_VAULT_ENTRIES);
  saveVaultEntries(sessionId, list);
  return list.map(toCredentialMeta);
}

/**
 * Finds and decrypts a credential ONLY when the target page's host strictly matches
 * either the stored exact domain or the same root domain (prevents phishing subdomain/cross-origin leaks).
 */
export function decryptCredentialForUrl(params: {
  sessionId: string;
  ownerId: string;
  targetUrl: string;
}): {
  entry: StoredCredentialEnvelope;
  secret: DecryptedCredentialSecret;
  isExactHostMatch: boolean;
} | null {
  const pinStatus = getVaultPinStatus(params.sessionId);
  if (pinStatus.hasPin && !pinStatus.unlocked) {
    throw new Error('COFRE_BLOQUEADO_PIN');
  }

  const targetHost = normalizeHostFromInput(params.targetUrl);
  const targetRoot = extractRootDomain(targetHost);
  if (!targetHost || !targetRoot) return null;

  const entries = loadVaultEntries(params.sessionId);
  // Exact host match takes priority; otherwise require identical rootDomain
  const candidates = entries.filter(
    (e) =>
      e.domain === targetHost ||
      (e.rootDomain === targetRoot &&
        (targetHost === e.rootDomain || targetHost.endsWith(`.${e.rootDomain}`)))
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const aExact = a.domain === targetHost ? 1 : 0;
    const bExact = b.domain === targetHost ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return (b.lastUsedAt || b.updatedAtMs || 0) - (a.lastUsedAt || a.updatedAtMs || 0);
  });

  for (const entry of candidates) {
    try {
      const decryptedJson = decryptAes256Gcm(
        params.ownerId,
        `${params.ownerId}:${entry.rootDomain}`,
        {
          ciphertext: entry.ciphertext,
          iv: entry.iv,
          authTag: entry.authTag,
        }
      );
      const parsed = JSON.parse(decryptedJson) as DecryptedCredentialSecret;
      if (parsed && parsed.usernameOrEmail && parsed.password) {
        entry.lastUsedAt = Date.now();
        saveVaultEntries(params.sessionId, entries);
        return {
          entry,
          secret: parsed,
          isExactHostMatch: entry.domain === targetHost,
        };
      }
    } catch {
      // Ignore entry if encrypted under an unreachable ephemeral key or mismatched AAD
    }
  }
  return null;
}

export function encryptSessionStorageState(
  ownerId: string,
  storageStateObj: { cookies?: any[]; origins?: any[] }
): EncryptedSessionVaultEnvelope {
  const safeCookies = Array.isArray(storageStateObj?.cookies) ? storageStateObj.cookies.slice(0, 600) : [];
  const safeOrigins = Array.isArray(storageStateObj?.origins) ? storageStateObj.origins.slice(0, 200) : [];

  // Compress before encrypting so multi-site sessions easily fit well under Firestore 1 MiB limit
  let payloadJson = JSON.stringify({ cookies: safeCookies, origins: safeOrigins });
  let compressed = zlib.gzipSync(Buffer.from(payloadJson, 'utf8'));

  // Trim oldest origin localStorage blobs if needed to respect 500k base64 Firestore rule cap
  if (compressed.toString('base64').length > 340000) {
    payloadJson = JSON.stringify({ cookies: safeCookies.slice(0, 280), origins: safeOrigins.slice(0, 40) });
    compressed = zlib.gzipSync(Buffer.from(payloadJson, 'utf8'));
  }

  const envelope = encryptAes256Gcm(ownerId, `${ownerId}:session_vault`, compressed.toString('base64'));
  return {
    id: 'main',
    ciphertext: envelope.ciphertext.slice(0, 500000),
    iv: envelope.iv.slice(0, 64),
    authTag: envelope.authTag.slice(0, 64),
    cookiesCount: safeCookies.length,
    originsCount: safeOrigins.length,
    updatedAtMs: Date.now(),
  };
}

export function decryptSessionStorageState(
  ownerId: string,
  envelope: { ciphertext: string; iv: string; authTag: string }
): { cookies: any[]; origins: any[] } | null {
  try {
    const compressedB64 = decryptAes256Gcm(ownerId, `${ownerId}:session_vault`, envelope);
    const jsonBuf = zlib.gunzipSync(Buffer.from(compressedB64, 'base64'));
    const parsed = JSON.parse(jsonBuf.toString('utf8'));
    if (parsed && typeof parsed === 'object') {
      return {
        cookies: Array.isArray(parsed.cookies) ? parsed.cookies : [],
        origins: Array.isArray(parsed.origins) ? parsed.origins : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface ExtractedUserCredential {
  domainOrPlatform: string;
  usernameOrEmail: string;
  password: string;
}

/**
 * Extracts explicit login credentials when the user dictates or types them in chat/voice
 * (e.g. "meu email é ana@gmail.com e a senha é MinhaSenha123 na hotmart").
 */
export function extractCredentialsFromUserText(
  text: string,
  activePageUrl?: string
): ExtractedUserCredential | null {
  const raw = String(text || '').trim();
  if (!raw || raw.length < 8) return null;

  const emailMatch = raw.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  const userMatch = !emailMatch
    ? raw.match(/\b(?:utilizador|usu[áa]rio|username|login|user)\s*(?:[ée:]|=)\s*["“]?([^\s,;:"”]+)["”]?/i)
    : null;

  const passMatch = raw.match(
    /\b(?:palavra[\s-]?passe|senha|password|pass)\s*(?:[ée:]|=)\s*["“]?([^\s,;:"”\n]{4,128})["”]?/i
  );

  const usernameOrEmail = (emailMatch?.[1] || userMatch?.[1] || '').trim();
  const password = (passMatch?.[1] || '').trim();
  if (!usernameOrEmail || !password) return null;

  const urlMatch = raw.match(/https?:\/\/[^\s"'<>]+/i);
  const domainWordMatch = raw.match(
    /\b(?:n[oa]|em|para|do|da|site|conta)\s+(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+(?:\.[a-zA-Z]{2,})+|\b(?:hotmart|tiktok|instagram|facebook|youtube|google|github|uol|five|fiverr|lavoo|lavo|linkedin|canva|amazon|netflix|spotify|kiwify|eduzz|monetizze)\b)/i
  );

  const domainOrPlatform =
    urlMatch?.[0] ||
    domainWordMatch?.[1] ||
    (activePageUrl && activePageUrl.startsWith('http') ? activePageUrl : '');

  if (!domainOrPlatform) return null;

  return {
    domainOrPlatform,
    usernameOrEmail,
    password,
  };
}

export function redactPasswordInText(text: string, password: string): string {
  if (!password || password.length < 3) return text;
  return text.split(password).join('••••••••');
}
