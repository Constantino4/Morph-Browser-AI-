import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findBackendFiles,
  extractStorageKeysFromCode,
  extractBackendExports,
  buildBackendPersistenceContractBlock,
  auditBackendPersistenceAfterEdit,
  restoreDroppedBackendFiles,
} from './studio-persistence-guard.ts';

test('findBackendFiles detects backend/api/storage modules and skips media/protected registry', () => {
  const found = findBackendFiles({
    'index.html': '<html></html>',
    'src/api/localServer.js': 'export function list(){}',
    'src/store/db.js': 'export const db = {};',
    'src/assets/media.js': 'export const STUDIO_ASSETS = {};',
    'src/game/protected-features.json': '{}',
  });
  assert.deepEqual(found, ['src/api/localServer.js', 'src/store/db.js']);
});

test('extractStorageKeysFromCode finds direct localStorage calls and key constants', () => {
  const code = `
    const STORAGE_KEY = 'crm_clients_v1';
    const ORDERS_KEY = "crm_orders_v1";
    localStorage.getItem('crm_prefs');
    localStorage.setItem("crm_draft", "{}");
    localStorage.getItem('__morph_storage_probe__');
  `;
  assert.deepEqual(extractStorageKeysFromCode(code), [
    'crm_clients_v1',
    'crm_draft',
    'crm_orders_v1',
    'crm_prefs',
  ]);
});

test('extractBackendExports detects declared and grouped exports', () => {
  const code = `
    export function listClients() {}
    export async function createClient(data) {}
    export const removeClient = (id) => id;
    function helper() {}
    export { helper, helper as findClient };
  `;
  assert.deepEqual(extractBackendExports(code), [
    'createClient',
    'findClient',
    'helper',
    'listClients',
    'removeClient',
  ]);
});

test('auditBackendPersistenceAfterEdit flags renamed storage keys and dropped CRUD exports', () => {
  const before = {
    'src/api/localServer.js': `
      const STORAGE_KEY = 'loja_pedidos_v1';
      export function listOrders() { return JSON.parse(localStorage.getItem('loja_pedidos_v1') || '[]'); }
      export function createOrder(o) { return o; }
    `,
  };
  const after = {
    'src/api/localServer.js': `
      const STORAGE_KEY = 'loja_pedidos_v2';
      export function listOrders() { return JSON.parse(localStorage.getItem('loja_pedidos_v2') || '[]'); }
    `,
  };
  const audit = auditBackendPersistenceAfterEdit(before, after);
  assert.equal(audit.ok, false);
  assert.deepEqual(audit.missingStorageKeys, ['loja_pedidos_v1']);
  assert.deepEqual(audit.missingExports, ['src/api/localServer.js:createOrder']);
});

test('restoreDroppedBackendFiles restores deleted or emptied backend module', () => {
  const originalBackend = `const STORAGE_KEY = 'crm_v1';\nexport function listItems() { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }\n`;
  const before = {
    'index.html': '<html></html>',
    'src/api/localServer.js': originalBackend,
  };
  const afterDeleted = { 'index.html': '<html><!-- edited --></html>' };
  const res1 = restoreDroppedBackendFiles(before, afterDeleted);
  assert.deepEqual(res1.restoredPaths, ['src/api/localServer.js']);
  assert.equal(res1.files['src/api/localServer.js'], originalBackend);

  const afterEmptied = { 'index.html': '<html></html>', 'src/api/localServer.js': '// todo' };
  const res2 = restoreDroppedBackendFiles(before, afterEmptied);
  assert.deepEqual(res2.restoredPaths, ['src/api/localServer.js']);
  assert.equal(res2.files['src/api/localServer.js'], originalBackend);
});

test('buildBackendPersistenceContractBlock lists keys and exported API functions', () => {
  const block = buildBackendPersistenceContractBlock({
    'src/api/localServer.js': `
      const STORAGE_KEY = 'app_records_v1';
      export function listRecords() {}
      export function saveRecord() {}
    `,
  });
  assert.ok(block.includes('src/api/localServer.js'));
  assert.ok(block.includes('app_records_v1'));
  assert.ok(block.includes('listRecords'));
  assert.ok(block.includes('saveRecord'));
});
