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
  CreatorAssetRecord,
  DataAnalysisSession,
  FinanceLedgerEntry,
  HubOrchestrationPlan,
  MeetingNoteRecord,
  PersonalAgendaItem,
} from '../types/superhub';

const KEYS = {
  hubPlans: 'morph_super_hub_plans_v1',
  agenda: 'morph_super_agenda_v1',
  finance: 'morph_super_finance_v1',
  meetings: 'morph_super_meetings_v1',
  dataSessions: 'morph_super_data_sessions_v1',
  creatorAssets: 'morph_super_creator_assets_v1',
  savingsGoal: 'morph_super_savings_goal_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function isAuthedMatch(user: User | null): user is User {
  return Boolean(
    user && user.emailVerified && auth.currentUser && auth.currentUser.uid === user.uid
  );
}

export function loadLocalSuperHubState() {
  return {
    hubPlans: readJson<HubOrchestrationPlan[]>(KEYS.hubPlans, []),
    agenda: readJson<PersonalAgendaItem[]>(KEYS.agenda, []),
    financeEntries: readJson<FinanceLedgerEntry[]>(KEYS.finance, []),
    meetings: readJson<MeetingNoteRecord[]>(KEYS.meetings, []),
    dataSessions: readJson<DataAnalysisSession[]>(KEYS.dataSessions, []),
    creatorAssets: readJson<CreatorAssetRecord[]>(KEYS.creatorAssets, []),
    savingsGoal: readJson<number>(KEYS.savingsGoal, 0),
  };
}

export const saveLocalHubPlans = (items: HubOrchestrationPlan[]) =>
  writeJson(KEYS.hubPlans, items.slice(0, 40));
export const saveLocalAgenda = (items: PersonalAgendaItem[]) =>
  writeJson(KEYS.agenda, items.slice(0, 120));
export const saveLocalFinance = (items: FinanceLedgerEntry[]) =>
  writeJson(KEYS.finance, items.slice(0, 400));
export const saveLocalMeetings = (items: MeetingNoteRecord[]) =>
  writeJson(KEYS.meetings, items.slice(0, 60));
export const saveLocalDataSessions = (items: DataAnalysisSession[]) =>
  writeJson(KEYS.dataSessions, items.slice(0, 40));
export const saveLocalCreatorAssets = (items: CreatorAssetRecord[]) =>
  writeJson(KEYS.creatorAssets, items.slice(0, 24).map((a) => ({
    ...a,
    // Keep large binary media out of localStorage quota if huge
    mediaDataUrl: a.mediaDataUrl && a.mediaDataUrl.length < 350_000 ? a.mediaDataUrl : undefined,
  })));
export const saveLocalSavingsGoal = (val: number) => writeJson(KEYS.savingsGoal, val);

export async function fetchCloudSuperHubAll(user: User | null) {
  if (!isAuthedMatch(user)) return null;
  const uid = sanitizeDocId(user.uid);
  try {
    const [planSnap, agendaSnap, finSnap, meetSnap, dataSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'hubPlans'), where('userId', '==', uid), limit(40))),
      getDocs(query(collection(db, 'users', uid, 'personalAgenda'), where('userId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'users', uid, 'financeEntries'), where('userId', '==', uid), limit(250))),
      getDocs(query(collection(db, 'users', uid, 'meetingNotes'), where('userId', '==', uid), limit(40))),
      getDocs(query(collection(db, 'users', uid, 'dataSessions'), where('userId', '==', uid), limit(30))),
    ]);

    const hubPlans: HubOrchestrationPlan[] = [];
    planSnap.forEach((ds) => {
      try {
        const d = ds.data();
        const parsed = JSON.parse(String(d.payloadJson || '{}')) as HubOrchestrationPlan;
        if (parsed && parsed.id) hubPlans.push(parsed);
      } catch {}
    });

    const agenda: PersonalAgendaItem[] = [];
    agendaSnap.forEach((ds) => {
      const d = ds.data();
      agenda.push({
        id: sanitizeDocId(String(d.id || ds.id)),
        title: String(d.title || ''),
        kind: d.kind === 'appointment' || d.kind === 'goal' ? d.kind : 'reminder',
        dateIso: String(d.dateIso || ''),
        ...(d.timeHint ? { timeHint: String(d.timeHint) } : {}),
        priority: d.priority === 'high' || d.priority === 'low' ? d.priority : 'medium',
        ...(d.notes ? { notes: String(d.notes) } : {}),
        completed: Boolean(d.completed),
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });

    const financeEntries: FinanceLedgerEntry[] = [];
    finSnap.forEach((ds) => {
      const d = ds.data();
      financeEntries.push({
        id: sanitizeDocId(String(d.id || ds.id)),
        kind: d.kind === 'income' ? 'income' : 'expense',
        title: String(d.title || ''),
        category: String(d.category || 'Outros'),
        amount: Number(d.amount) || 0,
        currency: ['MZN', 'EUR', 'USD', 'BRL'].includes(d.currency) ? d.currency : 'EUR',
        dateIso: String(d.dateIso || ''),
        ...(d.notes ? { notes: String(d.notes) } : {}),
        createdAtMs: d.createdAt?.toMillis ? d.createdAt.toMillis() : Date.now(),
        updatedAtMs: d.updatedAt?.toMillis ? d.updatedAt.toMillis() : Date.now(),
      });
    });

    const meetings: MeetingNoteRecord[] = [];
    meetSnap.forEach((ds) => {
      try {
        const d = ds.data();
        const parsed = JSON.parse(String(d.payloadJson || '{}')) as MeetingNoteRecord;
        if (parsed && parsed.id) meetings.push(parsed);
      } catch {}
    });

    const dataSessions: DataAnalysisSession[] = [];
    dataSnap.forEach((ds) => {
      try {
        const d = ds.data();
        const parsed = JSON.parse(String(d.payloadJson || '{}')) as DataAnalysisSession;
        if (parsed && parsed.id) dataSessions.push(parsed);
      } catch {}
    });

    return {
      hubPlans: hubPlans.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
      agenda: agenda.sort((a, b) => (a.dateIso || '').localeCompare(b.dateIso || '')),
      financeEntries: financeEntries.sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || '')),
      meetings: meetings.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
      dataSessions: dataSessions.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
    };
  } catch (err) {
    if (isFirestoreOfflineError(err)) {
      void ensureFirestoreOnline();
      return null;
    }
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/hubPlans`);
  }
}

export async function upsertCloudHubPlan(user: User | null, plan: HubOrchestrationPlan) {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const id = sanitizeDocId(plan.id);
  const ref = doc(db, 'users', uid, 'hubPlans', id);
  const data = {
    title: (plan.interpretedGoal || plan.userObjective || 'Plano AI Hub').slice(0, 200),
    status: plan.status,
    payloadJson: JSON.stringify(plan).slice(0, 95000),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/hubPlans/${id}`);
  }
}

export async function deleteCloudHubPlan(user: User | null, planId: string) {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const id = sanitizeDocId(planId);
  try { await deleteDoc(doc(db, 'users', uid, 'hubPlans', id)); } catch {}
}

export async function upsertCloudAgendaItem(user: User | null, item: PersonalAgendaItem) {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const id = sanitizeDocId(item.id);
  const ref = doc(db, 'users', uid, 'personalAgenda', id);
  const data = {
    title: item.title.slice(0, 200),
    kind: item.kind,
    dateIso: item.dateIso.slice(0, 32),
    ...(item.timeHint ? { timeHint: item.timeHint.slice(0, 32) } : {}),
    priority: item.priority,
    ...(item.notes ? { notes: item.notes.slice(0, 2000) } : {}),
    completed: Boolean(item.completed),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/personalAgenda/${id}`);
  }
}

export async function deleteCloudAgendaItem(user: User | null, itemId: string) {
  if (!isAuthedMatch(user)) return;
  try { await deleteDoc(doc(db, 'users', sanitizeDocId(user.uid), 'personalAgenda', sanitizeDocId(itemId))); } catch {}
}

export async function upsertCloudFinanceEntry(user: User | null, entry: FinanceLedgerEntry) {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const id = sanitizeDocId(entry.id);
  const ref = doc(db, 'users', uid, 'financeEntries', id);
  const data = {
    kind: entry.kind,
    title: entry.title.slice(0, 180),
    category: entry.category.slice(0, 80),
    amount: Math.max(0, Math.min(1_000_000_000, Number(entry.amount) || 0)),
    currency: entry.currency,
    dateIso: entry.dateIso.slice(0, 32),
    ...(entry.notes ? { notes: entry.notes.slice(0, 1000) } : {}),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/financeEntries/${id}`);
  }
}

export async function deleteCloudFinanceEntry(user: User | null, entryId: string) {
  if (!isAuthedMatch(user)) return;
  try { await deleteDoc(doc(db, 'users', sanitizeDocId(user.uid), 'financeEntries', sanitizeDocId(entryId))); } catch {}
}

export async function upsertCloudMeetingNote(user: User | null, meeting: MeetingNoteRecord) {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const id = sanitizeDocId(meeting.id);
  const ref = doc(db, 'users', uid, 'meetingNotes', id);
  const data = {
    title: meeting.title.slice(0, 200),
    dateIso: meeting.dateIso.slice(0, 32),
    consentConfirmed: Boolean(meeting.consentConfirmed),
    payloadJson: JSON.stringify(meeting).slice(0, 95000),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/meetingNotes/${id}`);
  }
}

export async function deleteCloudMeetingNote(user: User | null, meetingId: string) {
  if (!isAuthedMatch(user)) return;
  try { await deleteDoc(doc(db, 'users', sanitizeDocId(user.uid), 'meetingNotes', sanitizeDocId(meetingId))); } catch {}
}

export async function upsertCloudDataSession(user: User | null, session: DataAnalysisSession) {
  if (!isAuthedMatch(user)) return;
  const uid = sanitizeDocId(user.uid);
  const id = sanitizeDocId(session.id);
  const ref = doc(db, 'users', uid, 'dataSessions', id);
  const data = {
    name: session.name.slice(0, 160),
    rowCount: Math.max(0, Math.round(session.rowCount || 0)),
    payloadJson: JSON.stringify(session).slice(0, 47000),
  };
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { userId: uid, id, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else {
      await updateDoc(ref, { ...data, updatedAt: serverTimestamp() });
    }
  } catch (err) {
    if (isFirestoreOfflineError(err)) { void ensureFirestoreOnline(); return; }
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/dataSessions/${id}`);
  }
}
