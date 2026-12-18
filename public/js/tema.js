// Tema chiaro/scuro e colore d'accento, salvati su questo dispositivo.

export const ACCENTI = [
  { id: 'blu', nome: 'Blu', colore: '#2f6fe4' },
  { id: 'verde', nome: 'Verde', colore: '#15803d' },
  { id: 'petrolio', nome: 'Petrolio', colore: '#0f766e' },
  { id: 'viola', nome: 'Viola', colore: '#7c3aed' },
  { id: 'rosa', nome: 'Rosa', colore: '#be185d' },
  { id: 'arancio', nome: 'Arancio', colore: '#c2410c' },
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
}

/** Colore d'accento effettivo, per i grafici. */
export function coloreAccento() {
  return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2f6fe4';
}
