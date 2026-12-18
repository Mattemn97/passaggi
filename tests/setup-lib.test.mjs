import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseArgs, isValidProjectId, parseCliJson, pickWebApp, hasDefaultDatabase, renderConfig,
} from '../scripts/setup-lib.mjs';

test('argomenti da riga di comando', () => {
  assert.deepEqual(parseArgs(['--project', 'abc-def', '--deploy-only']), { project: 'abc-def', location: 'eur3', deployOnly: true });
  assert.equal(parseArgs(['--project=xyz123']).project, 'xyz123');
});

test('validazione ID progetto', () => {
  assert.ok(isValidProjectId('passaggi-4f2a9c'));
  assert.ok(!isValidProjectId('Passaggi'));
  assert.ok(!isValidProjectId('abc'));
  assert.ok(!isValidProjectId('fine-con-trattino-'));
});

test('output JSON della CLI con log iniziali', () => {
  assert.deepEqual(parseCliJson('log\n{"status":"success","result":[1]}'), [1]);
  assert.equal(parseCliJson('niente json'), null);
});

test('web app e database', () => {
  assert.equal(pickWebApp([{ displayName: 'X' }, { displayName: 'Passaggi', appId: 'a' }], 'Passaggi').appId, 'a');
  assert.equal(pickWebApp([], 'Passaggi'), null);
  assert.ok(hasDefaultDatabase([{ name: 'projects/p/databases/(default)' }]));
  assert.ok(!hasDefaultDatabase(null));
});

test('config generata senza campi vuoti', () => {
  const out = renderConfig({ apiKey: 'k', projectId: 'p', locationId: 'eur3' });
  assert.match(out, /export const firebaseConfig/);
  assert.ok(!out.includes('locationId'));
});
