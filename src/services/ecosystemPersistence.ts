import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureFirestoreOnline,
  handleFirestoreError,
  isFirestoreOfflineError,
  OperationType,
} from '../firebase';
import { sanitizeDocId } from './cloudPersistence';
import type {
  AgentManifest,
  AiMemoryProfile,
  EcosystemActivityItem,
  EcosystemProjectItem,
  EcosystemReportItem,
  EcosystemWorkflowItem,
} from '../types/ecosystem';
import { NATIVE_AGENTS, STARTER_WORKFLOWS } from '../data/ecosystemCatalog';

const STORAGE_KEYS = {
  projects: 'morph_eco_projects_v1',
  reports: 'morph_eco_reports_v1',
  workflows: 'morph_eco_workflows_v1',
  memory: 'morph_eco_memory_v1',
  activity: 'morph_eco_activity_v1',
  customAgents: 'morph_eco_custom_agents_v1',
};

function readJsonLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function isAuthedMatch(user: User | null): user is User {
  return Boolean(
    user &&
      user.emailVerified &&
      auth.currentUser &&
      auth.currentUser.uid === user.uid
  );
}

export function getDefaultMemoryProfile(): AiMemoryProfile {
  return {
    selectedGoals: [],
    useMemoryInAgents: true,
    activeAgentIds: NATIVE_AGENTS.map((a) => a.id),
    entries: [],
    updatedAtMs: Date.now(),
  };
}

export function loadLocalEcosystemState(): {
  projects: EcosystemProjectItem[];
  reports: EcosystemReportItem[];
  workflows: EcosystemWorkflowItem[];
  memory: AiMemoryProfile;
  activity: EcosystemActivityItem[];
  customAgents: AgentManifest[];
} {
  const savedWorkflows = readJsonLocal<EcosystemWorkflowItem[]>(STORAGE_KEYS.workflows, []);
  const mergedWorkflows = mergeWorkflowsWithTemplates(savedWorkflows);
  return {
    projects: readJsonLocal<EcosystemProjectItem[]>(STORAGE_KEYS.projects, []),
    reports: readJsonLocal<EcosystemReportItem[]>(STORAGE_KEYS.reports, []),
    workflows: mergedWorkflows,
    memory: {
      ...getDefaultMemoryProfile(),
      ...readJsonLocal<Partial<AiMemoryProfile>>(STORAGE_KEYS.memory, {}),
    },
    activity: readJsonLocal<EcosystemActivityItem[]>(STORAGE_KEYS.activity, []).slice(0, 80),
    customAgents: readJsonLocal<AgentManifest[]>(STORAGE_KEYS.customAgents, []),
  };
}

export function mergeWorkflowsWithTemplates(
  saved: EcosystemWorkflowItem[]
): EcosystemWorkflowItem[] {
  const byId = new Map<string, EcosystemWorkflowItem>();
  for (const tpl of STARTER_WORKFLOWS) {
    byId.set(tpl.id, tpl);
  }
  for (const wf of saved || []) {
    if (wf && wf.id) {
      byId.set(wf.id, wf);
    }
  }
  return Array.from(byId.values()).sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

export function saveLocalProjects(items: EcosystemProjectItem[]) {
  writeJsonLocal(STORAGE_KEYS.projects, items.slice(0, 100));
}
export function saveLocalReports(items: EcosystemReportItem[]) {
  writeJsonLocal(STORAGE_KEYS.reports, items.slice(0, 80));
}
export function saveLocalWorkflows(items: EcosystemWorkflowItem[]) {
  writeJsonLocal(STORAGE_KEYS.workflows, items.slice(0, 60));
}
export function saveLocalMemory(memory: AiMemoryProfile) {
  writeJsonLocal(STORAGE_KEYS.memory, memory);
}
export function saveLocalActivity(items: EcosystemActivityItem[]) {
  writeJsonLocal(STORAGE_KEYS.activity, items.slice(0, 80));
}
export function saveLocalCustomAgents(items: AgentManifest[]) {
  writeJsonLocal(STORAGE_KEYS.customAgents, items.slice(0, 40));
}

export async function fetchCloudEcosystemAll(user: User | null): Promise<{
  projects: EcosystemProjectItem[];
  reports: EcosystemReportItem[];
  workflows: EcosystemWorkflowItem[];
  memory: AiMemoryProfile | null;
  activity: EcosystemActivityItem[];
} | null> {
  if (!isAuthedMatch(user)) return null;
  const uid = sanitizeDocId(user.uid);
  try {
    const [projSnap, repSnap, wfSnap, memSnap, actSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'ecosystemProjects'), where('userId', '==', uid), limit(80))),
      getDocs(query(collection(db, 'users', uid, 'ecosystemReports'), where('userId', '==', uid), limit(60))),
      getDocs(query(collection(db, 'users', uid, 'ecosystemWorkflows'), where('userId', '==', uid), limit(60))),
      getDoc(doc(db, 'users', uid, 'aiMemoryProfile', 'main')),
      getDocs(query(collection(db, 'users', uid, 'ecosystemActivityLog'), where('userId', '==', uid), limit(80))),
    ]);

    const projects: EcosystemProjectItem[] = [];
    projSnap.forEach((ds) => {
      const d = ds.data();
      let tags: string[] = [];
      let links: { noteIds?: string[]; reportIds?: string[]; taskIds?: string[] } = {};
      try { tags = JSON.parse(String(d.tagsJson || '[]')); } catch {}
      try { links = JSON.parse(String(d.linksJson || '{}')); } catch {}
      projects.push({
        id: sanitizeDocId(String(d.id || ds.id)),
        title: String(d.title || 'Projeto'),
        description: String(d.description || ''),
        ...(d.goal ? { goal: d.goal } : {}),
        status: d.status === 'paused' || d.status === 'completed' ? d.status : 'active',
        tags: Array.isArray(tags) ? tags : [],
        savedNoteIds: Array.isArray(links.noteIds) ? links.noteIds : [],
        savedReportIds: Array.isArray(links.reportIds) ? links.reportIds : [],
        savedTaskIds: Array.isArray(links.taskIds) ? links.taskIds : [],
        savedResearchCount: Number(d.savedResearchCount) || 0,
        ...(d.lastSummary ? { lastSummary: String(d.lastSummary) } : {}),
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });

    const reports: EcosystemReportItem[] = [];
    repSnap.forEach((ds) => {
      const d = ds.data();
      let payload: Partial<EcosystemReportItem> = {};
      try { payload = JSON.parse(String(d.payloadJson || '{}')); } catch {}
      reports.push({
        id: sanitizeDocId(String(d.id || ds.id)),
        title: String(d.title || 'Relatório'),
        objective: String(d.objective || ''),
        executiveSummary: String(d.executiveSummary || ''),
        collectedInfo: Array.isArray(payload.collectedInfo) ? payload.collectedInfo : [],
        comparisons: Array.isArray(payload.comparisons) ? payload.comparisons : [],
        tables: Array.isArray(payload.tables) ? payload.tables : [],
        sources: Array.isArray(payload.sources) ? payload.sources : [],
        conclusions: Array.isArray(payload.conclusions) ? payload.conclusions : [],
        recommendations: Array.isArray(payload.recommendations) ? payload.recommendations : [],
        originKind: d.originKind,
        originName: d.originName ? String(d.originName) : undefined,
        projectId: d.projectId ? String(d.projectId) : undefined,
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });

    const workflows: EcosystemWorkflowItem[] = [];
    wfSnap.forEach((ds) => {
      const d = ds.data();
      let steps = [];
      try { steps = JSON.parse(String(d.stepsJson || '[]')); } catch {}
      workflows.push({
        id: sanitizeDocId(String(d.id || ds.id)),
        title: String(d.title || 'Workflow'),
        category: String(d.category || 'productivity') as EcosystemWorkflowItem['category'],
        description: String(d.description || ''),
        steps: Array.isArray(steps) ? steps : [],
        ...(typeof d.lastRunAtMs === 'number' ? { lastRunAtMs: d.lastRunAtMs } : {}),
        ...(typeof d.lastSummary === 'string' ? { lastSummary: d.lastSummary } : {}),
        runCount: Number(d.runCount) || 0,
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });

    let memory: AiMemoryProfile | null = null;
    if (memSnap.exists()) {
      const md = memSnap.data();
      let payload: Partial<AiMemoryProfile> = {};
      try { payload = JSON.parse(String(md.payloadJson || '{}')); } catch {}
      memory = {
        selectedGoals: Array.isArray(payload.selectedGoals) ? payload.selectedGoals : [],
        useMemoryInAgents: Boolean(md.useMemoryInAgents),
        activeAgentIds: Array.isArray(payload.activeAgentIds)
          ? payload.activeAgentIds
          : NATIVE_AGENTS.map((a) => a.id),
        entries: Array.isArray(payload.entries) ? payload.entries : [],
        updatedAtMs: md.updatedAt?.toMillis ? md.updatedAt.toMillis() : Date.now(),
      };
    }

    const activity: EcosystemActivityItem[] = [];
    actSnap.forEach((ds) => {
      const d = ds.data();
      activity.push({
        id: sanitizeDocId(String(d.id || ds.id)),
        kind: d.kind,
        title: String(d.title || ''),
        detail: String(d.detail || ''),
        status: d.status === 'failed' || d.status === 'running' ? d.status : 'completed',
        ...(d.projectId ? { projectId: String(d.projectId) } : {}),
        createdAtMs: Number(d.createdAtMs) || Date.now(),
      });
    });

    return {
      projects: projects.sort((a, b) => b.updatedAtMs - a.updatedAtMs),
      reports: reports.sort((a, b) => b.updatedAtMs - a.updatedAtMs),
      workflows: mergeWorkflowsWithTemplates(workflows),
      memory,
      activity: activity.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 80),
    };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return null;
    }
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/ecosystemProjects`);
  }
}

export async function upsertCloudProject(user: User | null, proj: EcosystemProjectItem): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(proj.id);
  const ref = doc(db, 'users', uid, 'ecosystemProjects', safeId);
  const data = {
    title: proj.title.slice(0, 160),
    description: proj.description.slice(0, 2000),
    ...(proj.goal ? { goal: String(proj.goal).slice(0, 64) } : {}),
    status: proj.status,
    tagsJson: JSON.stringify(proj.tags.slice(0, 12)).slice(0, 2000),
    linksJson: JSON.stringify({
      noteIds: proj.savedNoteIds.slice(0, 40),
      reportIds: proj.savedReportIds.slice(0, 40),
      taskIds: proj.savedTaskIds.slice(0, 40),
    }).slice(0, 8000),
    savedResearchCount: Math.max(0, Math.round(proj.savedResearchCount || 0)),
    ...(proj.lastSummary ? { lastSummary: proj.lastSummary.slice(0, 4000) } : {}),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id: safeId, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ecosystemProjects/${safeId}`);
  }
}

export async function deleteCloudProject(user: User | null, projectId: string): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(projectId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'ecosystemProjects', safeId));
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/ecosystemProjects/${safeId}`);
  }
}

export async function upsertCloudReport(user: User | null, report: EcosystemReportItem): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(report.id);
  const ref = doc(db, 'users', uid, 'ecosystemReports', safeId);
  const payloadJson = JSON.stringify({
    collectedInfo: report.collectedInfo,
    comparisons: report.comparisons,
    tables: report.tables,
    sources: report.sources,
    conclusions: report.conclusions,
    recommendations: report.recommendations,
  }).slice(0, 96000);
  const data = {
    title: report.title.slice(0, 180),
    objective: report.objective.slice(0, 1200),
    executiveSummary: report.executiveSummary.slice(0, 4000),
    payloadJson,
    ...(report.originKind ? { originKind: report.originKind } : {}),
    ...(report.originName ? { originName: report.originName.slice(0, 120) } : {}),
    ...(report.projectId ? { projectId: sanitizeDocId(report.projectId) } : {}),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id: safeId, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ecosystemReports/${safeId}`);
  }
}

export async function deleteCloudReport(user: User | null, reportId: string): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(reportId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'ecosystemReports', safeId));
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/ecosystemReports/${safeId}`);
  }
}

export async function upsertCloudWorkflow(user: User | null, wf: EcosystemWorkflowItem): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(wf.id);
  const ref = doc(db, 'users', uid, 'ecosystemWorkflows', safeId);
  const data = {
    title: wf.title.slice(0, 180),
    category: String(wf.category || 'productivity').slice(0, 40),
    description: wf.description.slice(0, 1000),
    stepsJson: JSON.stringify(wf.steps.slice(0, 12)).slice(0, 24000),
    ...(typeof wf.lastRunAtMs === 'number' ? { lastRunAtMs: wf.lastRunAtMs } : {}),
    ...(wf.lastSummary ? { lastSummary: wf.lastSummary.slice(0, 8000) } : {}),
    runCount: Math.max(0, Math.round(wf.runCount || 0)),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id: safeId, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ecosystemWorkflows/${safeId}`);
  }
}

export async function deleteCloudWorkflow(user: User | null, workflowId: string): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(workflowId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'ecosystemWorkflows', safeId));
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/ecosystemWorkflows/${safeId}`);
  }
}

export async function upsertCloudMemoryProfile(user: User | null, profile: AiMemoryProfile): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const ref = doc(db, 'users', uid, 'aiMemoryProfile', 'main');
  const payloadJson = JSON.stringify({
    selectedGoals: profile.selectedGoals.slice(0, 12),
    activeAgentIds: profile.activeAgentIds.slice(0, 40),
    entries: profile.entries.slice(0, 50),
  }).slice(0, 48000);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        id: 'main',
        useMemoryInAgents: Boolean(profile.useMemoryInAgents),
        payloadJson,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        useMemoryInAgents: Boolean(profile.useMemoryInAgents),
        payloadJson,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/aiMemoryProfile/main`);
  }
}

export async function appendCloudActivity(user: User | null, item: EcosystemActivityItem): Promise<void> {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const safeId = sanitizeDocId(item.id);
  const ref = doc(db, 'users', uid, 'ecosystemActivityLog', safeId);
  try {
    await setDoc(ref, {
      userId: uid,
      id: safeId,
      kind: item.kind,
      title: item.title.slice(0, 180),
      detail: item.detail.slice(0, 600),
      status: item.status,
      ...(item.projectId ? { projectId: sanitizeDocId(item.projectId) } : {}),
      createdAtMs: Number(item.createdAtMs) || Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/ecosystemActivityLog/${safeId}`);
  }
}
