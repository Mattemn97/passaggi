// Setup e deploy di Passaggi su un progetto Firebase personale (piano Spark gratuito).
// Uso: npm run setup [-- --project <id>] [-- --location eur3]
//      npm run deploy  (solo deploy, progetto già configurato)
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import {
  hasDefaultDatabase, isValidProjectId, parseArgs, parseCliJson, pickWebApp, renderConfig, suggestProjectId,
} from './setup-lib.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const FIREBASERC = resolve(ROOT, '.firebaserc');
const CONFIG_OUT = resolve(ROOT, 'public/js/firebase-config.js');
const CLI = ['--yes', 'firebase-tools@15.34'];
const APP_NAME = 'Passaggi';
const WINDOWS = process.platform === 'win32';
const CONSOLE = 'https://console.firebase.google.com';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => rl.question(q);

/** Lancia firebase-tools via npx. capture=true restituisce l'output invece di mostrarlo. */
function firebase(args, { capture = false } = {}) {
  const quoted = WINDOWS ? args.map((a) => (/[\s()]/.test(a) ? `"${a}"` : a)) : args;
  const res = spawnSync('npx', [...CLI, ...quoted], {
    cwd: ROOT, shell: WINDOWS, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit',
  });
  return { ok: res.status === 0, out: `${res.stdout ?? ''}${res.stderr ?? ''}` };
}

function fail(msg) {
  console.error(`\nErrore: ${msg}`);
  rl.close();
  process.exit(1);
}

function step(msg) { console.log(`\n== ${msg}`); }

function checkNode() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 20) fail(`serve Node 20 o superiore (trovato ${process.versions.node}).`);
}

function ensureLogin() {
  step('Controllo login Firebase');
  if (firebase(['projects:list', '--json'], { capture: true }).ok) return;
  console.log('Non risulti collegato: si apre il browser per il login Google.');
  if (!firebase(['login']).ok) fail('login non riuscito.');
}

function savedProject() {
  if (!existsSync(FIREBASERC)) return null;
  try { return JSON.parse(readFileSync(FIREBASERC, 'utf8')).projects?.default ?? null; } catch { return null; }
}

async function chooseProject(fromArgs) {
  step('Progetto Firebase');
  if (fromArgs) {
    if (!isValidProjectId(fromArgs)) fail(`ID progetto non valido: ${fromArgs}`);
    return fromArgs;
  }
  const saved = savedProject();
  if (saved && (await ask(`Uso il progetto già collegato "${saved}"? [S/n] `)).trim().toLowerCase() !== 'n') return saved;

  const scelta = (await ask('Creo un [n]uovo progetto o ne collego uno [e]sistente? [n/e] ')).trim().toLowerCase();
  if (scelta === 'e') {
    const list = parseCliJson(firebase(['projects:list', '--json'], { capture: true }).out) ?? [];
    for (const p of list) console.log(`  - ${p.projectId}  (${p.displayName})`);
    const id = (await ask('ID del progetto: ')).trim();
    if (!isValidProjectId(id)) fail(`ID progetto non valido: ${id}`);
    return id;
  }
  const proposto = suggestProjectId('passaggi', randomBytes(4).toString('hex'));
  const id = (await ask(`ID del nuovo progetto [${proposto}]: `)).trim() || proposto;
  if (!isValidProjectId(id)) fail(`ID progetto non valido: ${id}`);
  if (!firebase(['projects:create', id, '--display-name', APP_NAME]).ok) {
    fail('creazione progetto non riuscita (ID già usato o limite di progetti raggiunto).');
  }
  return id;
}

async function ensureFirestore(project, location) {
  step('Database Firestore');
  const dbs = parseCliJson(firebase(['firestore:databases:list', '--project', project, '--json'], { capture: true }).out);
  if (hasDefaultDatabase(dbs)) return console.log('Database già presente.');
  const args = ['firestore:databases:create', '(default)', '--location', location, '--project', project];
  let res = firebase(args, { capture: true });
  // Su un progetto nuovo l'API di Firestore è spenta: va accesa una volta dalla console
  if (!res.ok && /has not been used|is disabled/.test(res.out)) {
    console.log('Attiva l\'API di Cloud Firestore (un clic su "Abilita"):');
    console.log(`  https://console.developers.google.com/apis/api/firestore.googleapis.com/overview?project=${project}`);
    await ask('Premi Invio quando hai fatto, poi attendi un minuto... ');
    res = firebase(args, { capture: true });
  }
  if (!res.ok && !/already exists/.test(res.out)) {
    fail(`creazione database non riuscita. Crealo dalla console: ${CONSOLE}/project/${project}/firestore`);
  }
}

/**
 * Se il file di configurazione di firebase-tools esiste ma è illeggibile (permessi di Windows rovinati),
 * la CLI si blocca all'avvio: in quel caso usa una cartella tutta sua. Il file originale non viene toccato.
 */
function useOwnConfigIfBlocked() {
  if (process.env.XDG_CONFIG_HOME) return;
  const stored = join(homedir(), '.config', 'configstore', 'firebase-tools.json');
  try {
    closeSync(openSync(stored, 'r'));
  } catch (e) {
    if (e.code !== 'EPERM' && e.code !== 'EACCES') return;
    const own = join(process.env.LOCALAPPDATA ?? homedir(), 'passaggi', 'firebase-tools');
    mkdirSync(own, { recursive: true });
    process.env.XDG_CONFIG_HOME = own;
    console.log(`Il file ${stored} non è leggibile: uso ${own}. Ti verrà chiesto di accedere a Google.`);
  }
}

async function writeWebConfig(project) {
  step('Configurazione web app');
  let apps = parseCliJson(firebase(['apps:list', 'WEB', '--project', project, '--json'], { capture: true }).out);
  let app = pickWebApp(apps, APP_NAME);
  if (!app) {
    if (!firebase(['apps:create', 'WEB', APP_NAME, '--project', project]).ok) fail('creazione web app non riuscita.');
    apps = parseCliJson(firebase(['apps:list', 'WEB', '--project', project, '--json'], { capture: true }).out);
    app = pickWebApp(apps, APP_NAME);
  }
  if (!app) fail('nessuna web app trovata.');
  // Subito dopo apps:create la config può non essere ancora pronta: qualche tentativo
  let config = null;
  for (let i = 0; i < 5 && !config?.apiKey; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 5000));
    const sdk = parseCliJson(firebase(['apps:sdkconfig', 'WEB', app.appId, '--project', project, '--json'], { capture: true }).out);
    config = sdk?.sdkConfig ?? sdk;
  }
  if (!config?.apiKey) fail('impossibile leggere la configurazione della web app.');
  writeFileSync(CONFIG_OUT, renderConfig(config));
  console.log('Scritto public/js/firebase-config.js');
}

async function authReminder(project) {
  step('Metodi di accesso');
  console.log('Firebase CLI non può attivarli: abilita "Google" ed "Email/Password" qui:');
  console.log(`  ${CONSOLE}/project/${project}/authentication/providers`);
  await ask('Premi Invio quando hai fatto (o se sono già attivi)... ');
}

function deploy(project) {
  step('Deploy di regole, indici e sito');
  if (!existsSync(CONFIG_OUT)) fail('manca public/js/firebase-config.js: lancia prima npm run setup.');
  if (!firebase(['deploy', '--only', 'firestore:rules,firestore:indexes,hosting', '--project', project]).ok) {
    fail('deploy non riuscito.');
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  checkNode();
  useOwnConfigIfBlocked();
  ensureLogin();

  if (args.deployOnly) {
    const project = args.project ?? savedProject();
    if (!project) fail('nessun progetto collegato: lancia npm run setup.');
    deploy(project);
  } else {
    const project = await chooseProject(args.project);
    writeFileSync(FIREBASERC, `${JSON.stringify({ projects: { default: project } }, null, 2)}\n`);
    await ensureFirestore(project, args.location);
    await writeWebConfig(project);
    await authReminder(project);
    deploy(project);
    console.log(`\nFatto. Sito: https://${project}.web.app`);
    console.log('Primo admin: entra nel sito una volta, poi in console apri Firestore > users > il tuo documento');
    console.log(`e cambia il campo role da "user" a "admin": ${CONSOLE}/project/${project}/firestore`);
    console.log('Da lì in poi ruoli e blocchi si gestiscono dalla sezione Admin del sito.');
  }
  rl.close();
}

main().catch((e) => fail(e.message));
