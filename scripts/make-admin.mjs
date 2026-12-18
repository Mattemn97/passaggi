// Rende admin un utente già registrato, senza passare dalla console Firebase.
// Uso: npm run admin -- <email>
// Usa il login di firebase-tools (lo stesso di npm run setup) e l'API REST di Firestore.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const WINDOWS = process.platform === 'win32';
const email = (process.argv[2] ?? '').trim().toLowerCase();

function fail(msg) { console.error(`Errore: ${msg}`); process.exit(1); }
if (!email.includes('@')) fail('indica l\'email: npm run admin -- nome@esempio.it');

const project = JSON.parse(readFileSync(resolve(ROOT, '.firebaserc'), 'utf8')).projects?.default;
if (!project) fail('nessun progetto collegato: lancia prima npm run setup.');

// Stessa cartella di configurazione usata da setup-and-deploy.mjs quando quella standard è bloccata
const candidati = [
  process.env.XDG_CONFIG_HOME,
  join(process.env.LOCALAPPDATA ?? homedir(), 'passaggi', 'firebase-tools'),
  join(homedir(), '.config'),
].filter(Boolean);

// Un comando qualsiasi della CLI rinnova il token di accesso scaduto
for (const dir of candidati) {
  const file = join(dir, 'configstore', 'firebase-tools.json');
  if (!existsSync(file)) continue;
  spawnSync('npx', ['--yes', 'firebase-tools@15.34', 'projects:list', '--json'], {
    shell: WINDOWS, stdio: 'ignore', env: { ...process.env, XDG_CONFIG_HOME: dir },
  });
  let token;
  try { token = JSON.parse(readFileSync(file, 'utf8')).tokens?.access_token; } catch { continue; }
  if (!token) continue;
  await promuovi(token);
  process.exit(0);
}
fail('login a Firebase non trovato: lancia prima npm run setup.');

async function promuovi(token) {
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${base}:runQuery`, {
    method: 'POST', headers,
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'users' }],
      where: { fieldFilter: { field: { fieldPath: 'email' }, op: 'EQUAL', value: { stringValue: email } } },
    } }),
  });
  const docs = (await res.json()).filter?.((r) => r.document) ?? [];
  if (!docs.length) {
    // Primo admin: ha fatto il login ma non ha ancora un profilo (manca l'invito). Lo crea qui.
    const look = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
      method: 'POST', headers: { ...headers, 'x-goog-user-project': project }, body: JSON.stringify({ email: [email] }),
    });
    const acc = (await look.json()).users?.[0];
    if (!acc) fail(`nessun account con email ${email}: entra prima nel sito almeno una volta.`);
    const crea = await fetch(`${base}/users?documentId=${acc.localId}`, {
      method: 'POST', headers,
      body: JSON.stringify({ fields: {
        name: { stringValue: acc.displayName || email }, email: { stringValue: acc.email },
        role: { stringValue: 'admin' }, disabled: { booleanValue: false }, invite: { stringValue: 'primo-admin' },
        paypalMeUsername: { stringValue: '' }, phone: { stringValue: '' }, iban: { stringValue: '' },
        createdAt: { timestampValue: new Date().toISOString() },
      } }),
    });
    if (!crea.ok) fail(`creazione profilo non riuscita (${crea.status}).`);
    console.log(`${email} ora è admin di ${project}.`);
    return;
  }
  const name = docs[0].document.name;
  const upd = await fetch(`https://firestore.googleapis.com/v1/${name}?updateMask.fieldPaths=role`, {
    method: 'PATCH', headers, body: JSON.stringify({ fields: { role: { stringValue: 'admin' } } }),
  });
  if (!upd.ok) fail(`aggiornamento non riuscito (${upd.status}).`);
  console.log(`${email} ora è admin di ${project}.`);
}
