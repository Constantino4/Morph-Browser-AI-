import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioJobStore } from './studio-jobs.js';
import type { StudioAgentResponse } from './studio-service.js';

function makeMockResult(title = 'App Oração'): StudioAgentResponse {
  return {
    title,
    runtime: 'web',
    code: '<!doctype html><html><body>ok</body></html>',
    entryFile: 'index.html',
    files: { 'index.html': '<!doctype html><html><body>ok</body></html>' },
    explanation: 'Gerado',
    autoRepairs: [],
  };
}

test('StudioJobStore keeps completed job result after subscriber disconnects', () => {
  const store = new StudioJobStore();
  const job = store.createJob({ sessionId: 'sess_a', prompt: 'SaaS oração em grupo' });

  const received: string[] = [];
  const unsub = store.subscribe(job.id, (ev) => {
    received.push(ev.type);
  });

  store.updateProgress(job.id, {
    phase: 'building',
    detail: 'A construir ficheiros...',
    steps: [{ title: 'Construir', status: 'in_progress' }],
  });

  // Simulate mobile SSE socket dropping before completion
  unsub();

  store.completeJob(job.id, makeMockResult('Grupo de Oração'));

  assert.deepEqual(received, ['progress']);

  const snap = store.getSnapshotForSession(job.id, 'sess_a');
  assert.equal(snap.ok, true);
  if (snap.ok) {
    assert.equal(snap.job.status, 'completed');
    assert.equal(snap.job.result?.title, 'Grupo de Oração');
  }
});

test('StudioJobStore enforces session isolation and returns 403 for other sessions', () => {
  const store = new StudioJobStore();
  const job = store.createJob({ sessionId: 'sess_owner', prompt: 'Projeto privado' });

  const cross = store.getSnapshotForSession(job.id, 'sess_attacker');
  assert.equal(cross.ok, false);
  if (!cross.ok) {
    assert.equal(cross.status, 403);
  }

  const missing = store.getSnapshotForSession('sjob_missing', 'sess_owner');
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.status, 404);
  }
});

test('StudioJobStore captures error state with status code', () => {
  const store = new StudioJobStore();
  const job = store.createJob({ sessionId: 'sess_err', prompt: 'Teste erro' });
  store.failJob(job.id, 'Falha de modelo', 503);

  const snap = store.getSnapshotForSession(job.id, 'sess_err');
  assert.equal(snap.ok, true);
  if (snap.ok) {
    assert.equal(snap.job.status, 'error');
    assert.equal(snap.job.error, 'Falha de modelo');
    assert.equal(snap.job.statusCode, 503);
    assert.equal(snap.job.result, undefined);
  }
});
