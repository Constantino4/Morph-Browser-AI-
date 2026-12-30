import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { upsertServerJob } from './cloud-jobs.js';

export type VaultNoteSource = 'manual' | 'chat' | 'scheduler' | 'workspace';

export interface VaultNoteRecord {
  id: string;
  title: string;
  folder: string;
  content: string;
  tags: string[];
  links: string[];
  pinned: boolean;
  source: VaultNoteSource;
  createdAtMs: number;
  updatedAtMs: number;
}

export type VaultTaskPriority = 'low' | 'medium' | 'high';

export interface VaultTaskRecord {
  id: string;
  title: string;
  completed: boolean;
  priority: VaultTaskPriority;
  noteId?: string;
  dueAt?: number;
  scheduledJobId?: string;
  tags: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type ScheduledTaskMode = 'once' | 'recurring';
export type ScheduledTaskStatus = 'scheduled' | 'running' | 'completed' | 'paused' | 'failed';

export interface ScheduledTaskRecord {
  id: string;
  title: string;
  objective: string;
  mode: ScheduledTaskMode;
  runAtMs: number;
  intervalMinutes: number;
  status: ScheduledTaskStatus;
  saveToVault: boolean;
  lastRunAtMs?: number;
  lastSummary?: string;
  resultNoteId?: string;
  runCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

interface SessionVaultStore {
  sessionId: string;
  seeded?: boolean;
  notes: VaultNoteRecord[];
  tasks: VaultTaskRecord[];
}

interface SessionSchedulerStore {
  sessionId: string;
  tasks: ScheduledTaskRecord[];
}

const SESSIONS_DIR = path.resolve(process.cwd(), '.morph-sessions');
const MAX_VAULT_NOTES = 400;
const MAX_VAULT_TASKS = 400;
const MAX_SCHEDULED_TASKS = 120;

function ensureDir(): void {
  try {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('[vault-scheduler] Failed creating sessions dir:', err);
  }
}

function getSafeSid(sessionId: string): string {
  return (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'default';
}

function getVaultFilePath(sessionId: string): string {
  return path.join(SESSIONS_DIR, `vault_${getSafeSid(sessionId)}.json`);
}

function getSchedFilePath(sessionId: string): string {
  return path.join(SESSIONS_DIR, `sched_${getSafeSid(sessionId)}.json`);
}

export function extractVaultMetadataFromMarkdown(content: string): {
  tags: string[];
  links: string[];
} {
  const text = String(content || '');
  const linkSet = new Set<string>();
  const tagSet = new Set<string>();

  const wikiRegex = /\[\[([^[\]|#\n]{1,160})(?:\|[^[\]\n]{1,160})?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = wikiRegex.exec(text)) !== null) {
    const clean = m[1].trim();
    if (clean) linkSet.add(clean.slice(0, 160));
    if (linkSet.size >= 40) break;
  }

  // Match hashtags like #mercado, #projeto-ai, #relatorio (not inside URLs/hex colors or markdown headings)
  const tagRegex = /(?:^|[\s(])#([a-zA-Z0-9áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ][a-zA-Z0-9áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ_-]{0,48})/g;
  while ((m = tagRegex.exec(text)) !== null) {
    const cleanTag = m[1].trim().toLowerCase().slice(0, 60);
    if (cleanTag && !/^[0-9a-f]{3,6}$/i.test(cleanTag)) {
      tagSet.add(cleanTag);
    }
    if (tagSet.size >= 25) break;
  }

  return {
    tags: Array.from(tagSet),
    links: Array.from(linkSet),
  };
}

function loadVaultStore(sessionId: string): SessionVaultStore {
  ensureDir();
  const sid = getSafeSid(sessionId);
  const file = getVaultFilePath(sid);
  try {
    if (!fs.existsSync(file)) {
      const seeded = createSeedVaultStore(sid);
      saveVaultStore(seeded);
      return seeded;
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<SessionVaultStore>;
    return {
      sessionId: parsed.sessionId || sid,
      seeded: Boolean(parsed.seeded),
      notes: Array.isArray(parsed.notes) ? parsed.notes.slice(0, MAX_VAULT_NOTES) : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, MAX_VAULT_TASKS) : [],
    };
  } catch {
    return { sessionId: sid, seeded: true, notes: [], tasks: [] };
  }
}

function saveVaultStore(store: SessionVaultStore): void {
  try {
    ensureDir();
    const bounded: SessionVaultStore = {
      sessionId: store.sessionId,
      seeded: true,
      notes: (store.notes || []).slice(0, MAX_VAULT_NOTES),
      tasks: (store.tasks || []).slice(0, MAX_VAULT_TASKS),
    };
    fs.writeFileSync(getVaultFilePath(bounded.sessionId), JSON.stringify(bounded, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[vault-scheduler] Failed saving vault store:', err);
  }
}

function createSeedVaultStore(sessionId: string): SessionVaultStore {
  const now = Date.now();
  const welcomeContent = `# Bem-vindo a Notas e Tarefas

Este espaço guarda as tuas **notas persistentes em Markdown**, ligações \`[[wikilinks]]\`, etiquetas \`#tags\` e tarefas acionáveis ligadas ao agente.

## Como tirar o máximo proveito
- Escreve \`[[\` no editor para ligar notas entre si (ex.: [[Plano de Longo Prazo]]).
- Usa etiquetas como \`#mercado\`, \`#projeto\` ou \`#ideias\` para filtrar rapidamente.
- Guarda respostas do Chat com 1 clique ou pede ao agente para ler e criar notas por ti.
- Liga tarefas agendadas no **Sininho** para gravar relatórios automáticos aqui mesmo quando estiveres offline.

- [ ] Explorar a vista de Ligações e Tarefas à direita #notas
- [ ] Agendar uma monitorização de longo prazo no servidor #automacao`;

  const meta1 = extractVaultMetadataFromMarkdown(welcomeContent);

  const longTermContent = `# Plano de Longo Prazo

Ligado a [[Bem-vindo a Notas e Tarefas]].

Todas as tarefas que agendes para daqui a **3 dias, 10 dias ou em ciclos recorrentes** correm no servidor mesmo com o navegador fechado e geram notas em \`#relatorio\`.

- [ ] Definir alertas semanais de preços ou mercado #mercado`;
  const meta2 = extractVaultMetadataFromMarkdown(longTermContent);

  return {
    sessionId,
    seeded: true,
    notes: [
      {
        id: `vnote_welcome_${now}`,
        title: 'Bem-vindo a Notas e Tarefas',
        folder: 'Notas',
        content: welcomeContent,
        tags: meta1.tags,
        links: meta1.links,
        pinned: true,
        source: 'manual',
        createdAtMs: now,
        updatedAtMs: now,
      },
      {
        id: `vnote_longterm_${now + 1}`,
        title: 'Plano de Longo Prazo',
        folder: 'Projetos',
        content: longTermContent,
        tags: meta2.tags,
        links: meta2.links,
        pinned: false,
        source: 'manual',
        createdAtMs: now + 1,
        updatedAtMs: now + 1,
      },
    ],
    tasks: [
      {
        id: `vtask_welcome_${now}`,
        title: 'Explorar o painel de ligações e tarefas em Notas e Tarefas',
        completed: false,
        priority: 'medium',
        noteId: `vnote_welcome_${now}`,
        tags: ['notas'],
        createdAtMs: now,
        updatedAtMs: now,
      },
    ],
  };
}

export function listVaultNotes(
  sessionId: string,
  options?: { query?: string; folder?: string; tag?: string }
): VaultNoteRecord[] {
  const store = loadVaultStore(sessionId);
  let notes = [...store.notes];
  if (options?.folder && options.folder !== 'Todas') {
    notes = notes.filter((n) => n.folder.toLowerCase() === options.folder!.toLowerCase());
  }
  if (options?.tag) {
    const cleanTag = options.tag.replace(/^#/, '').toLowerCase();
    notes = notes.filter((n) => n.tags.some((t) => t.toLowerCase() === cleanTag));
  }
  if (options?.query && options.query.trim()) {
    const q = options.query.trim().toLowerCase();
    notes = notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }
  return notes.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAtMs - a.updatedAtMs;
  });
}

export function upsertVaultNote(
  sessionId: string,
  input: {
    id?: string;
    title: string;
    folder?: string;
    content: string;
    pinned?: boolean;
    source?: VaultNoteSource;
    tags?: string[];
    links?: string[];
    createdAtMs?: number;
    updatedAtMs?: number;
  }
): VaultNoteRecord {
  const store = loadVaultStore(sessionId);
  const now = Date.now();
  const title = String(input.title || 'Nota Sem Título').trim().slice(0, 160) || 'Nota Sem Título';
  const folder = String(input.folder || 'Notas').trim().slice(0, 120) || 'Notas';
  const content = String(input.content || '').slice(0, 64000);
  const extracted = extractVaultMetadataFromMarkdown(content);
  const mergedTags = Array.from(
    new Set([
      ...extracted.tags,
      ...(Array.isArray(input.tags)
        ? input.tags.map((t) => String(t).replace(/^#/, '').trim().toLowerCase().slice(0, 60)).filter(Boolean)
        : []),
    ])
  ).slice(0, 25);
  const mergedLinks = Array.from(
    new Set([
      ...extracted.links,
      ...(Array.isArray(input.links)
        ? input.links.map((l) => String(l).trim().slice(0, 160)).filter(Boolean)
        : []),
    ])
  ).slice(0, 40);

  const safeId = input.id ? String(input.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) : '';
  const existingIdx = safeId ? store.notes.findIndex((n) => n.id === safeId) : -1;

  if (existingIdx >= 0) {
    const existing = store.notes[existingIdx];
    const updated: VaultNoteRecord = {
      ...existing,
      title,
      folder,
      content,
      tags: mergedTags,
      links: mergedLinks,
      pinned: input.pinned !== undefined ? Boolean(input.pinned) : existing.pinned,
      source: input.source || existing.source || 'manual',
      updatedAtMs: typeof input.updatedAtMs === 'number' ? input.updatedAtMs : now,
    };
    store.notes[existingIdx] = updated;
    saveVaultStore(store);
    return updated;
  }

  const created: VaultNoteRecord = {
    id: safeId || `vnote_${now}_${crypto.randomBytes(3).toString('hex')}`,
    title,
    folder,
    content,
    tags: mergedTags,
    links: mergedLinks,
    pinned: Boolean(input.pinned),
    source: input.source || 'manual',
    createdAtMs: typeof input.createdAtMs === 'number' ? input.createdAtMs : now,
    updatedAtMs: typeof input.updatedAtMs === 'number' ? input.updatedAtMs : now,
  };
  store.notes.unshift(created);
  saveVaultStore(store);
  return created;
}

export function deleteVaultNote(sessionId: string, noteId: string): boolean {
  const store = loadVaultStore(sessionId);
  const before = store.notes.length;
  store.notes = store.notes.filter((n) => n.id !== noteId);
  if (store.notes.length === before) return false;
  saveVaultStore(store);
  return true;
}

export function listVaultTasks(sessionId: string): VaultTaskRecord[] {
  const store = loadVaultStore(sessionId);
  return [...store.tasks].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const prioRank = { high: 0, medium: 1, low: 2 };
    if (prioRank[a.priority] !== prioRank[b.priority]) {
      return prioRank[a.priority] - prioRank[b.priority];
    }
    return b.updatedAtMs - a.updatedAtMs;
  });
}

export function upsertVaultTask(
  sessionId: string,
  input: {
    id?: string;
    title: string;
    completed?: boolean;
    priority?: VaultTaskPriority;
    noteId?: string;
    dueAt?: number;
    scheduledJobId?: string;
    tags?: string[];
    createdAtMs?: number;
    updatedAtMs?: number;
  }
): VaultTaskRecord {
  const store = loadVaultStore(sessionId);
  const now = Date.now();
  const safeId = input.id ? String(input.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) : '';
  const existingIdx = safeId ? store.tasks.findIndex((t) => t.id === safeId) : -1;
  const priority: VaultTaskPriority =
    input.priority === 'high' || input.priority === 'low' ? input.priority : 'medium';
  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => String(t).replace(/^#/, '').trim().toLowerCase().slice(0, 60)).filter(Boolean).slice(0, 15)
    : [];

  if (existingIdx >= 0) {
    const existing = store.tasks[existingIdx];
    const updated: VaultTaskRecord = {
      ...existing,
      title: input.title !== undefined ? String(input.title).trim().slice(0, 240) || existing.title : existing.title,
      completed: input.completed !== undefined ? Boolean(input.completed) : existing.completed,
      priority: input.priority !== undefined ? priority : existing.priority,
      noteId: input.noteId !== undefined ? String(input.noteId).slice(0, 128) : existing.noteId,
      dueAt: input.dueAt !== undefined ? Math.max(0, Number(input.dueAt) || 0) : existing.dueAt,
      scheduledJobId:
        input.scheduledJobId !== undefined
          ? String(input.scheduledJobId).slice(0, 128)
          : existing.scheduledJobId,
      tags: input.tags !== undefined ? tags : existing.tags,
      updatedAtMs: typeof input.updatedAtMs === 'number' ? input.updatedAtMs : now,
    };
    store.tasks[existingIdx] = updated;
    saveVaultStore(store);
    return updated;
  }

  const created: VaultTaskRecord = {
    id: safeId || `vtask_${now}_${crypto.randomBytes(3).toString('hex')}`,
    title: String(input.title || 'Nova tarefa').trim().slice(0, 240) || 'Nova tarefa',
    completed: Boolean(input.completed),
    priority,
    ...(input.noteId ? { noteId: String(input.noteId).slice(0, 128) } : {}),
    ...(typeof input.dueAt === 'number' && input.dueAt > 0 ? { dueAt: Math.round(input.dueAt) } : {}),
    ...(input.scheduledJobId ? { scheduledJobId: String(input.scheduledJobId).slice(0, 128) } : {}),
    tags,
    createdAtMs: typeof input.createdAtMs === 'number' ? input.createdAtMs : now,
    updatedAtMs: typeof input.updatedAtMs === 'number' ? input.updatedAtMs : now,
  };
  store.tasks.unshift(created);
  saveVaultStore(store);
  return created;
}

export function deleteVaultTask(sessionId: string, taskId: string): boolean {
  const store = loadVaultStore(sessionId);
  const before = store.tasks.length;
  store.tasks = store.tasks.filter((t) => t.id !== taskId);
  if (store.tasks.length === before) return false;
  saveVaultStore(store);
  return true;
}

export function syncCloudVaultToServer(
  sessionId: string,
  notes: VaultNoteRecord[],
  tasks: VaultTaskRecord[]
): { notes: VaultNoteRecord[]; tasks: VaultTaskRecord[] } {
  const store = loadVaultStore(sessionId);
  const noteMap = new Map<string, VaultNoteRecord>();
  for (const n of store.notes) noteMap.set(n.id, n);
  for (const cn of notes || []) {
    if (!cn?.id || !cn?.title) continue;
    const prev = noteMap.get(cn.id);
    if (!prev || (cn.updatedAtMs || 0) >= prev.updatedAtMs) {
      const meta = extractVaultMetadataFromMarkdown(cn.content || '');
      noteMap.set(cn.id, {
        ...cn,
        tags: cn.tags?.length ? cn.tags : meta.tags,
        links: cn.links?.length ? cn.links : meta.links,
        pinned: Boolean(cn.pinned),
        source: cn.source || 'manual',
      });
    }
  }

  const taskMap = new Map<string, VaultTaskRecord>();
  for (const t of store.tasks) taskMap.set(t.id, t);
  for (const ct of tasks || []) {
    if (!ct?.id || !ct?.title) continue;
    const prev = taskMap.get(ct.id);
    if (!prev || (ct.updatedAtMs || 0) >= prev.updatedAtMs) {
      taskMap.set(ct.id, {
        ...ct,
        completed: Boolean(ct.completed),
        priority: ct.priority === 'high' || ct.priority === 'low' ? ct.priority : 'medium',
        tags: Array.isArray(ct.tags) ? ct.tags : [],
      });
    }
  }

  store.notes = Array.from(noteMap.values())
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_VAULT_NOTES);
  store.tasks = Array.from(taskMap.values())
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .slice(0, MAX_VAULT_TASKS);
  saveVaultStore(store);
  return { notes: listVaultNotes(sessionId), tasks: listVaultTasks(sessionId) };
}

export function formatVaultSummaryForPrompt(sessionId: string): string {
  const notes = listVaultNotes(sessionId).slice(0, 6);
  const tasks = listVaultTasks(sessionId)
    .filter((t) => !t.completed)
    .slice(0, 6);
  const chunks: string[] = [];
  if (notes.length > 0) {
    chunks.push(
      `NOTAS EM NOTAS E TAREFAS DO UTILIZADOR (${notes.length} recentes):\n` +
        notes
          .map(
            (n) =>
              `- [[${n.title}]] (${n.folder}${n.tags.length ? ` · #${n.tags.slice(0, 4).join(' #')}` : ''}): ${n.content
                .replace(/\s+/g, ' ')
                .slice(0, 140)}`
          )
          .join('\n')
    );
  }
  if (tasks.length > 0) {
    chunks.push(
      `TAREFAS PENDENTES NO COFRE:\n` +
        tasks.map((t) => `- [ ] (${t.priority.toUpperCase()}) ${t.title}`).join('\n')
    );
  }
  return chunks.join('\n\n');
}

// ==================== PERSISTENT LONG-TERM SERVER SCHEDULER ====================

function loadSchedulerStore(sessionId: string): SessionSchedulerStore {
  ensureDir();
  const sid = getSafeSid(sessionId);
  const file = getSchedFilePath(sid);
  try {
    if (!fs.existsSync(file)) {
      return { sessionId: sid, tasks: [] };
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<SessionSchedulerStore>;
    return {
      sessionId: parsed.sessionId || sid,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, MAX_SCHEDULED_TASKS) : [],
    };
  } catch {
    return { sessionId: sid, tasks: [] };
  }
}

function saveSchedulerStore(store: SessionSchedulerStore): void {
  try {
    ensureDir();
    const bounded: SessionSchedulerStore = {
      sessionId: store.sessionId,
      tasks: (store.tasks || []).slice(0, MAX_SCHEDULED_TASKS),
    };
    fs.writeFileSync(getSchedFilePath(bounded.sessionId), JSON.stringify(bounded, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[vault-scheduler] Failed saving scheduler store:', err);
  }
}

export function listScheduledTasks(sessionId: string): ScheduledTaskRecord[] {
  const store = loadSchedulerStore(sessionId);
  return [...store.tasks].sort((a, b) => a.runAtMs - b.runAtMs);
}

export function createScheduledTask(
  sessionId: string,
  input: {
    id?: string;
    title: string;
    objective: string;
    mode?: ScheduledTaskMode;
    runAtMs?: number;
    delayDays?: number;
    delayHours?: number;
    intervalMinutes?: number;
    saveToVault?: boolean;
  }
): ScheduledTaskRecord {
  const store = loadSchedulerStore(sessionId);
  const now = Date.now();
  const mode: ScheduledTaskMode = input.mode === 'recurring' ? 'recurring' : 'once';

  let computedRunAtMs = typeof input.runAtMs === 'number' && input.runAtMs > 0 ? Math.round(input.runAtMs) : 0;
  if (!computedRunAtMs) {
    const days = Number(input.delayDays) || 0;
    const hours = Number(input.delayHours) || 0;
    if (days > 0 || hours > 0) {
      computedRunAtMs = now + Math.round((days * 24 + hours) * 3600_000);
    } else if (mode === 'recurring' && input.intervalMinutes) {
      computedRunAtMs = now + Math.max(5, Number(input.intervalMinutes)) * 60_000;
    } else {
      computedRunAtMs = now + 24 * 3600_000;
    }
  }

  const intervalMinutes =
    mode === 'recurring'
      ? Math.max(5, Math.min(525600, Math.round(Number(input.intervalMinutes) || 1440)))
      : 0;

  const safeId = input.id ? String(input.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) : '';
  const created: ScheduledTaskRecord = {
    id: safeId || `stask_${now}_${crypto.randomBytes(3).toString('hex')}`,
    title: String(input.title || input.objective || 'Tarefa Agendada').trim().slice(0, 180),
    objective: String(input.objective || input.title || '').trim().slice(0, 2000),
    mode,
    runAtMs: computedRunAtMs,
    intervalMinutes,
    status: 'scheduled',
    saveToVault: input.saveToVault !== false,
    runCount: 0,
    createdAtMs: now,
    updatedAtMs: now,
  };

  store.tasks = [created, ...store.tasks.filter((t) => t.id !== created.id)].slice(0, MAX_SCHEDULED_TASKS);
  saveSchedulerStore(store);
  return created;
}

export function updateScheduledTask(
  sessionId: string,
  taskId: string,
  updates: Partial<{
    title: string;
    objective: string;
    mode: ScheduledTaskMode;
    runAtMs: number;
    intervalMinutes: number;
    status: ScheduledTaskStatus;
    saveToVault: boolean;
  }>
): ScheduledTaskRecord | null {
  const store = loadSchedulerStore(sessionId);
  const idx = store.tasks.findIndex((t) => t.id === taskId);
  if (idx < 0) return null;
  const cur = store.tasks[idx];
  const nextMode = updates.mode === 'recurring' || updates.mode === 'once' ? updates.mode : cur.mode;
  const updated: ScheduledTaskRecord = {
    ...cur,
    ...(updates.title !== undefined ? { title: String(updates.title).trim().slice(0, 180) || cur.title } : {}),
    ...(updates.objective !== undefined
      ? { objective: String(updates.objective).trim().slice(0, 2000) || cur.objective }
      : {}),
    mode: nextMode,
    ...(typeof updates.runAtMs === 'number' && updates.runAtMs > 0
      ? { runAtMs: Math.round(updates.runAtMs) }
      : {}),
    ...(updates.intervalMinutes !== undefined
      ? {
          intervalMinutes:
            nextMode === 'recurring'
              ? Math.max(5, Math.min(525600, Math.round(Number(updates.intervalMinutes) || 1440)))
              : 0,
        }
      : {}),
    ...(updates.status ? { status: updates.status } : {}),
    ...(updates.saveToVault !== undefined ? { saveToVault: Boolean(updates.saveToVault) } : {}),
    updatedAtMs: Date.now(),
  };
  store.tasks[idx] = updated;
  saveSchedulerStore(store);
  return updated;
}

export function deleteScheduledTask(sessionId: string, taskId: string): boolean {
  const store = loadSchedulerStore(sessionId);
  const before = store.tasks.length;
  store.tasks = store.tasks.filter((t) => t.id !== taskId);
  if (store.tasks.length === before) return false;
  saveSchedulerStore(store);
  return true;
}

export function syncCloudScheduledTasksToServer(
  sessionId: string,
  cloudTasks: ScheduledTaskRecord[]
): ScheduledTaskRecord[] {
  const store = loadSchedulerStore(sessionId);
  const byId = new Map<string, ScheduledTaskRecord>();
  for (const t of store.tasks) byId.set(t.id, t);
  for (const ct of cloudTasks || []) {
    if (!ct?.id || !ct?.objective) continue;
    const local = byId.get(ct.id);
    if (!local || (ct.updatedAtMs || 0) > local.updatedAtMs) {
      byId.set(ct.id, ct);
    }
  }
  store.tasks = Array.from(byId.values())
    .sort((a, b) => a.runAtMs - b.runAtMs)
    .slice(0, MAX_SCHEDULED_TASKS);
  saveSchedulerStore(store);
  return listScheduledTasks(sessionId);
}

export type ScheduledTaskExecutor = (
  sessionId: string,
  task: ScheduledTaskRecord
) => Promise<string>;

export async function runScheduledTaskNow(
  sessionId: string,
  taskId: string,
  executor: ScheduledTaskExecutor
): Promise<{ ok: boolean; task?: ScheduledTaskRecord; note?: VaultNoteRecord; summary?: string; error?: string }> {
  const store = loadSchedulerStore(sessionId);
  const idx = store.tasks.findIndex((t) => t.id === taskId);
  if (idx < 0) return { ok: false, error: 'Tarefa agendada não encontrada.' };

  const startedAt = Date.now();
  const task = store.tasks[idx];
  store.tasks[idx] = { ...task, status: 'running', updatedAtMs: startedAt };
  saveSchedulerStore(store);

  upsertServerJob(sessionId, {
    id: `sched_${task.id}_${startedAt}`,
    objective: `[Agendada] ${task.title}`,
    status: 'running',
    summary: `A executar tarefa agendada: ${task.objective.slice(0, 160)}...`,
    alertRead: true,
    startedAt,
  });

  try {
    const rawSummary = await executor(sessionId, task);
    const finishedAt = Date.now();
    const summary = String(rawSummary || 'Execução concluída no servidor.').slice(0, 16000);

    let savedNote: VaultNoteRecord | undefined;
    if (task.saveToVault) {
      const dateStr = new Date(finishedAt).toLocaleString('pt-PT');
      const noteBody = `# Relatório Automático: ${task.title}

- **Executado em:** ${dateStr}
- **Objetivo:** ${task.objective}
- **Execução #:** ${task.runCount + 1}
- **Modo:** ${task.mode === 'recurring' ? `Recorrente (${task.intervalMinutes} min)` : 'Data Agendada Única'}

## Resultado
${summary}

#relatorio #agendada`;
      savedNote = upsertVaultNote(sessionId, {
        title: `Relatório — ${task.title} (${new Date(finishedAt).toISOString().slice(0, 10)})`,
        folder: 'Relatórios',
        content: noteBody,
        source: 'scheduler',
      });
    }

    const latestStore = loadSchedulerStore(sessionId);
    const curIdx = latestStore.tasks.findIndex((t) => t.id === taskId);
    let updatedTask: ScheduledTaskRecord | undefined;
    if (curIdx >= 0) {
      const cur = latestStore.tasks[curIdx];
      const nextStatus: ScheduledTaskStatus = cur.mode === 'recurring' ? 'scheduled' : 'completed';
      const nextRunAtMs =
        cur.mode === 'recurring'
          ? finishedAt + Math.max(5, cur.intervalMinutes || 1440) * 60_000
          : cur.runAtMs;
      updatedTask = {
        ...cur,
        status: nextStatus,
        runAtMs: nextRunAtMs,
        lastRunAtMs: finishedAt,
        lastSummary: summary,
        ...(savedNote ? { resultNoteId: savedNote.id } : {}),
        runCount: (cur.runCount || 0) + 1,
        updatedAtMs: finishedAt,
      };
      latestStore.tasks[curIdx] = updatedTask;
      saveSchedulerStore(latestStore);
    }

    upsertServerJob(sessionId, {
      id: `sched_${task.id}_${startedAt}`,
      objective: `[Agendada] ${task.title}`,
      status: 'completed',
      summary: summary.slice(0, 500),
      alertRead: false,
      startedAt,
      finishedAt,
    });

    return { ok: true, task: updatedTask, note: savedNote, summary };
  } catch (err: any) {
    const finishedAt = Date.now();
    const errMsg = err?.message || 'Erro ao executar tarefa agendada no servidor.';
    const latestStore = loadSchedulerStore(sessionId);
    const curIdx = latestStore.tasks.findIndex((t) => t.id === taskId);
    let updatedTask: ScheduledTaskRecord | undefined;
    if (curIdx >= 0) {
      const cur = latestStore.tasks[curIdx];
      updatedTask = {
        ...cur,
        status: cur.mode === 'recurring' ? 'scheduled' : 'failed',
        runAtMs:
          cur.mode === 'recurring'
            ? finishedAt + Math.max(5, cur.intervalMinutes || 1440) * 60_000
            : cur.runAtMs,
        lastRunAtMs: finishedAt,
        lastSummary: errMsg,
        updatedAtMs: finishedAt,
      };
      latestStore.tasks[curIdx] = updatedTask;
      saveSchedulerStore(latestStore);
    }

    upsertServerJob(sessionId, {
      id: `sched_${task.id}_${startedAt}`,
      objective: `[Agendada] ${task.title}`,
      status: 'failed',
      summary: errMsg.slice(0, 320),
      alertRead: false,
      startedAt,
      finishedAt,
    });

    return { ok: false, task: updatedTask, error: errMsg };
  }
}

function listAllScheduledSessions(): SessionSchedulerStore[] {
  ensureDir();
  try {
    const files = fs
      .readdirSync(SESSIONS_DIR)
      .filter((f) => f.startsWith('sched_') && f.endsWith('.json'));
    const out: SessionSchedulerStore[] = [];
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(SESSIONS_DIR, file), 'utf-8');
        const parsed = JSON.parse(raw) as SessionSchedulerStore;
        if (parsed && parsed.sessionId && Array.isArray(parsed.tasks)) {
          out.push(parsed);
        }
      } catch {}
    }
    return out;
  } catch {
    return [];
  }
}

let persistentSchedulerTimer: ReturnType<typeof setInterval> | null = null;
const activeScheduledExecutions = new Set<string>();

export function startPersistentLongTermScheduler(executor: ScheduledTaskExecutor): () => void {
  if (persistentSchedulerTimer) {
    clearInterval(persistentSchedulerTimer);
  }

  const tick = async () => {
    const now = Date.now();
    const stores = listAllScheduledSessions();
    for (const store of stores) {
      for (const task of store.tasks) {
        if (task.status !== 'scheduled') continue;
        if (task.runAtMs > now) continue;
        const lockKey = `${store.sessionId}:${task.id}`;
        if (activeScheduledExecutions.has(lockKey)) continue;
        activeScheduledExecutions.add(lockKey);
        runScheduledTaskNow(store.sessionId, task.id, executor)
          .catch((err) => console.warn('[vault-scheduler] Scheduled task error:', err))
          .finally(() => activeScheduledExecutions.delete(lockKey));
      }
    }
  };

  // Run first check quickly on server boot to catch tasks that became due while server/user was offline
  const bootTimer = setTimeout(() => {
    void tick();
  }, 4000);
  bootTimer.unref?.();

  persistentSchedulerTimer = setInterval(() => {
    void tick();
  }, 30_000);
  persistentSchedulerTimer.unref?.();

  return () => {
    clearTimeout(bootTimer);
    if (persistentSchedulerTimer) {
      clearInterval(persistentSchedulerTimer);
      persistentSchedulerTimer = null;
    }
  };
}
