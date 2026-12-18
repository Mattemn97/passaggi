// Funzioni pure usate da setup-and-deploy.mjs (testate in tests/setup-lib.test.mjs).

/** Legge --project <id>, --location <loc>, --deploy-only dagli argomenti. */
export function parseArgs(argv) {
  const out = { project: null, location: 'eur3', deployOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--project') out.project = argv[++i] ?? null;
    else if (a.startsWith('--project=')) out.project = a.slice(10);
    else if (a === '--location') out.location = argv[++i] ?? out.location;
    else if (a === '--deploy-only') out.deployOnly = true;
  }
  return out;
}

/** Regole Google per l'ID progetto: 6-30 caratteri, minuscole, cifre e trattini. */
export function isValidProjectId(id) {
  return typeof id === 'string' && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(id);
}

/** Propone un ID progetto unico, es. "passaggi-4f2a9c". */
export function suggestProjectId(base, randomHex) {
  return `${base}-${randomHex.slice(0, 6)}`.toLowerCase();
}

/** Estrae il JSON dall'output di firebase-tools --json (può avere righe di log prima). */
export function parseCliJson(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  try {
    const obj = JSON.parse(text.slice(start));
    return obj.result ?? obj;
  } catch {
    return null;
  }
}

/** Sceglie la web app con il nome indicato, altrimenti la prima. */
export function pickWebApp(apps, name) {
  if (!Array.isArray(apps) || apps.length === 0) return null;
  return apps.find((a) => a.displayName === name) ?? apps[0];
}

/** Il database Firestore (default) esiste già? */
export function hasDefaultDatabase(databases) {
  return Array.isArray(databases) && databases.some((d) => String(d.name).endsWith('/databases/(default)'));
}

/** Contenuto di public/js/firebase-config.js. */
export function renderConfig(sdkConfig) {
  const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
  const conf = Object.fromEntries(keys.filter((k) => sdkConfig[k]).map((k) => [k, sdkConfig[k]]));
  return `// File generato da npm run setup. Non va nel repository.\nexport const firebaseConfig = ${JSON.stringify(conf, null, 2)};\n`;
}
