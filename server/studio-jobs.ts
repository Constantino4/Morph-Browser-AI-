import type { StudioAgentResponse, StudioBuildStep, StudioProgressEvent } from './studio-service.js';

export type StudioJobStatus = 'running' | 'completed' | 'error';

export interface StudioJobRecord {
  id: string;
  sessionId: string;
  prompt: string;
  status: StudioJobStatus;
  phase: string;
  detail: string;
  steps: StudioBuildStep[];
  result?: StudioAgentResponse;
  error?: string;
  statusCode?: number;
  createdAt: number;
  updatedAt: number;
}

export interface StudioJobSnapshot {
  id: string;
  status: StudioJobStatus;
  phase: string;
  detail: string;
  steps: StudioBuildStep[];
  createdAt: number;
  updatedAt: number;
  result?: StudioAgentResponse;
  error?: string;
  statusCode?: number;
}

type StudioJobEvent =
  | { type: 'progress'; ev: StudioProgressEvent }
  | { type: 'completed'; result: StudioAgentResponse }
  | { type: 'error'; error: string; statusCode: number };

const MAX_STUDIO_JOBS = 40;
const COMPLETED_JOB_TTL_MS = 30 * 60 * 1000;
const RUNNING_JOB_STALE_MS = 20 * 60 * 1000;

export class StudioJobStore {
  private readonly jobs = new Map<string, StudioJobRecord>();
  private readonly listeners = new Map<string, Set<(event: StudioJobEvent) => void>>();

  private prune(now = Date.now()): void {
    for (const [id, job] of this.jobs.entries()) {
      const age = now - job.updatedAt;
      if (job.status !== 'running' && age > COMPLETED_JOB_TTL_MS) {
        this.jobs.delete(id);
        this.listeners.delete(id);
      } else if (job.status === 'running' && age > RUNNING_JOB_STALE_MS) {
        this.jobs.delete(id);
        this.listeners.delete(id);
      }
    }

    if (this.jobs.size <= MAX_STUDIO_JOBS) return;

    const sorted = Array.from(this.jobs.values()).sort((a, b) => {
      if (a.status === 'running' && b.status !== 'running') return 1;
      if (a.status !== 'running' && b.status === 'running') return -1;
      return a.updatedAt - b.updatedAt;
    });

    while (this.jobs.size > MAX_STUDIO_JOBS && sorted.length > 0) {
      const victim = sorted.shift()!;
      this.jobs.delete(victim.id);
      this.listeners.delete(victim.id);
    }
  }

  public createJob(params: { sessionId: string; prompt: string; initialSteps?: StudioBuildStep[] }): StudioJobRecord {
    this.prune();
    const now = Date.now();
    const id = `sjob_${now}_${Math.random().toString(36).slice(2, 10)}`;
    const record: StudioJobRecord = {
      id,
      sessionId: String(params.sessionId || ''),
      prompt: String(params.prompt || '').slice(0, 500),
      status: 'running',
      phase: 'planning',
      detail: 'A iniciar geração no servidor...',
      steps: params.initialSteps || [
        { title: 'Planear arquitetura e design', status: 'in_progress' },
        { title: 'Construir sistemas e código real', status: 'pending' },
        { title: 'Compilar e validar preview', status: 'pending' },
      ],
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(id, record);
    return record;
  }

  public updateProgress(jobId: string, ev: StudioProgressEvent): void {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== 'running') return;
    job.phase = ev.phase || job.phase;
    if (ev.detail) job.detail = ev.detail;
    if (Array.isArray(ev.steps) && ev.steps.length > 0) {
      job.steps = ev.steps;
    }
    job.updatedAt = Date.now();
    this.emit(jobId, { type: 'progress', ev });
  }

  public completeJob(jobId: string, result: StudioAgentResponse): void {
    const job = this.jobs.get(jobId);
    if (!job) return;
    job.status = 'completed';
    job.phase = 'done';
    job.detail = 'Concluído.';
    if (Array.isArray(result.steps) && result.steps.length > 0) {
      job.steps = result.steps;
    }
    job.result = result;
    job.updatedAt = Date.now();
    this.emit(jobId, { type: 'completed', result });
    this.listeners.delete(jobId);
  }

  public failJob(jobId: string, error: string, statusCode = 500): void {
    const job = this.jobs.get(jobId);
    if (!job) return;
    job.status = 'error';
    job.phase = 'error';
    job.error = String(error || 'Erro ao gerar projeto no Estúdio.');
    job.detail = job.error;
    job.statusCode = statusCode;
    job.updatedAt = Date.now();
    this.emit(jobId, { type: 'error', error: job.error, statusCode });
    this.listeners.delete(jobId);
  }

  public getSnapshotForSession(
    jobId: string,
    sessionId: string
  ): { ok: true; job: StudioJobSnapshot } | { ok: false; status: 403 | 404 } {
    this.prune();
    const job = this.jobs.get(String(jobId || '').trim());
    if (!job) return { ok: false, status: 404 };
    if (job.sessionId !== String(sessionId || '')) return { ok: false, status: 403 };
    return {
      ok: true,
      job: {
        id: job.id,
        status: job.status,
        phase: job.phase,
        detail: job.detail,
        steps: job.steps,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
        ...(job.status === 'completed' && job.result ? { result: job.result } : {}),
        ...(job.status === 'error'
          ? { error: job.error || 'Erro ao gerar projeto.', statusCode: job.statusCode || 500 }
          : {}),
      },
    };
  }

  public subscribe(jobId: string, listener: (event: StudioJobEvent) => void): () => void {
    let set = this.listeners.get(jobId);
    if (!set) {
      set = new Set();
      this.listeners.set(jobId, set);
    }
    set.add(listener);
    return () => {
      const current = this.listeners.get(jobId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listeners.delete(jobId);
      }
    };
  }

  private emit(jobId: string, event: StudioJobEvent): void {
    const set = this.listeners.get(jobId);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(event);
      } catch {}
    }
  }
}

export const studioJobStore = new StudioJobStore();
