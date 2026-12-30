import * as fs from 'fs';
import * as path from 'path';

export interface CloudJobRecord {
  id: string;
  sessionId: string;
  objective: string;
  status: 'running' | 'completed' | 'failed';
  summary: string;
  alertRead: boolean;
  startedAt: number;
  finishedAt?: number;
}

const SESSIONS_DIR = path.resolve(process.cwd(), '.morph-sessions');
const MAX_JOBS_PER_SESSION = 25;

function getSafeSid(sessionId: string): string {
  return (sessionId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
}

function getJobsFilePath(sessionId: string): string {
  return path.join(SESSIONS_DIR, `jobs_${getSafeSid(sessionId)}.json`);
}

function ensureDir(): void {
  try {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('[cloud-jobs] Failed creating sessions dir:', err);
  }
}

function readJobsFile(sessionId: string): CloudJobRecord[] {
  try {
    const file = getJobsFilePath(sessionId);
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CloudJobRecord[]) : [];
  } catch {
    return [];
  }
}

function writeJobsFile(sessionId: string, jobs: CloudJobRecord[]): void {
  try {
    ensureDir();
    const sorted = [...jobs]
      .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
      .slice(0, MAX_JOBS_PER_SESSION);
    fs.writeFileSync(getJobsFilePath(sessionId), JSON.stringify(sorted, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[cloud-jobs] Failed writing jobs file:', err);
  }
}

export function upsertServerJob(
  sessionId: string,
  job: Omit<CloudJobRecord, 'sessionId'>
): CloudJobRecord {
  const jobs = readJobsFile(sessionId);
  const idx = jobs.findIndex((j) => j.id === job.id);
  const fullRecord: CloudJobRecord = {
    ...job,
    sessionId,
  };
  if (idx >= 0) {
    jobs[idx] = {
      ...jobs[idx],
      ...fullRecord,
    };
  } else {
    jobs.unshift(fullRecord);
  }
  writeJobsFile(sessionId, jobs);
  return fullRecord;
}

export function listServerJobs(sessionId: string): CloudJobRecord[] {
  return readJobsFile(sessionId);
}

export function markServerJobRead(sessionId: string, jobId: string): CloudJobRecord | null {
  const jobs = readJobsFile(sessionId);
  const idx = jobs.findIndex((j) => j.id === jobId);
  if (idx < 0) return null;
  jobs[idx] = {
    ...jobs[idx],
    alertRead: true,
  };
  writeJobsFile(sessionId, jobs);
  return jobs[idx];
}
