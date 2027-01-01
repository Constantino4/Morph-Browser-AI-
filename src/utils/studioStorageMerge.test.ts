import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidStudioProjectId,
  sanitizeStorageSnapshot,
  mergeStoredStateSafely,
  hydrateStorageFromServer,
} from './studioStorageMerge.ts';

test('isValidStudioProjectId accepts valid project IDs and rejects traversal/invalid chars', () => {
  assert.equal(isValidStudioProjectId('proj_1735584000_ab12'), true);
  assert.equal(isValidStudioProjectId('demo-app-1'), true);
  assert.equal(isValidStudioProjectId('../etc/passwd'), false);
  assert.equal(isValidStudioProjectId('proj/sub'), false);
  assert.equal(isValidStudioProjectId('a'), false);
  assert.equal(isValidStudioProjectId(''), false);
  assert.equal(isValidStudioProjectId(null), false);
});

test('sanitizeStorageSnapshot strips internal keys and non-string values', () => {
  const clean = sanitizeStorageSnapshot({
    __morph_storage_probe__: '1',
    __morph_pub_vid__: 'v_123',
    crm_clients_v1: '[{"id":"1","name":"Ana"}]',
    badCount: 42 as unknown as string,
  });
  assert.deepEqual(clean, { crm_clients_v1: '[{"id":"1","name":"Ana"}]' });
});

test('mergeStoredStateSafely never wipes existing saved data on accidental empty snapshot', () => {
  const prev = { crm_clients_v1: '[{"id":"1","name":"Ana"}]', theme: 'dark' };
  const afterBoot = mergeStoredStateSafely(prev, {});
  assert.deepEqual(afterBoot, prev);
});

test('mergeStoredStateSafely merges subset updates while keeping untouched keys', () => {
  const prev = { crm_clients_v1: '[{"id":"1"}]', cart_v1: '[{"sku":"A"}]' };
  const incoming = { cart_v1: '[{"sku":"A"},{"sku":"B"}]' };
  assert.deepEqual(mergeStoredStateSafely(prev, incoming), {
    crm_clients_v1: '[{"id":"1"}]',
    cart_v1: '[{"sku":"A"},{"sku":"B"}]',
  });
});

test('mergeStoredStateSafely respects explicitClear and removedKeys', () => {
  const prev = { a: '1', b: '2' };
  assert.deepEqual(mergeStoredStateSafely(prev, {}, { explicitClear: true }), {});
  assert.deepEqual(mergeStoredStateSafely(prev, {}, { removedKeys: ['a'] }), { b: '2' });
});

test('hydrateStorageFromServer fills missing keys from server while letting local keys win', () => {
  const srv = { clients: '[{"id":"1"}]', settings: '{"lang":"pt"}' };
  const loc = { clients: '[{"id":"1"},{"id":"2"}]' };
  assert.deepEqual(hydrateStorageFromServer(srv, loc), {
    clients: '[{"id":"1"},{"id":"2"}]',
    settings: '{"lang":"pt"}',
  });
});

test('sanitizeStorageSnapshot rejects snapshots larger than cap', () => {
  const huge = 'x'.repeat(200);
  assert.equal(sanitizeStorageSnapshot({ big: huge }, 50), null);
});
