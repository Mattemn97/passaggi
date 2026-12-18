// Tema chiaro/scuro e colore d'accento, salvati su questo dispositivo.

export const ACCENTI = [
  { id: 'blu', nome: 'Blu', colore: '#005ac1' },
  { id: 'verde', nome: 'Verde', colore: '#006e2c' },
  { id: 'petrolio', nome: 'Petrolio', colore: '#006a62' },
  { id: 'viola', nome: 'Viola', colore: '#7438d9' },
  { id: 'rosa', nome: 'Rosa', colore: '#b0205f' },
  { id: 'arancio', nome: 'Arancio', colore: '#a73a00' },
];

export const TEMI = [
  { id: 'auto', nome: 'Automatico' },
  { id: 'light', nome: 'Chiaro' },
  { id: 'dark', nome: 'Scuro' },
];

export function leggiAspetto() {
  return {
    tema: localStorage.getItem('tema') ?? 'auto',
    accento: localStorage.getItem('accento') ?? 'blu',
  };
}

/** Applica e salva; 'auto' segue il tema del sistema. */
export function applicaAspetto({ tema, accento }) {
  const root = document.documentElement;
  if (tema === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', tema);
  root.setAttribute('data-accent', accento);
  localStorage.setItem('tema', tema);
  localStorage.setItem('accento', accento);
  aggiornaColoreBarra();
}

/** Allinea il colore della barra di stato del sistema alla superficie del tema corrente. */
export function aggiornaColoreBarra() {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.append(meta); }
  meta.content = getComputedStyle(document.documentElement).getPropertyValue('--md-surface').trim() || '#f9f9ff';
}
// Con il tema automatico segue anche i cambi del sistema
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => aggiornaColoreBarra());

/** Colore d'accento effettivo, per i grafici. */
export function coloreAccento() {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#005ac1';
}
