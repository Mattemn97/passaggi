// Codici d'invito: funzioni pure.

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // senza 0/O e 1/I, per dettarlo a voce

/** Codice di 12 caratteri dall'alfabeto sopra; random(n) restituisce n byte casuali. */
export function nuovoCodice(random = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  return [...random(12)].map((b) => ALFABETO[b % ALFABETO.length]).join('');
}

export function inviteUrl(code, origin = location.origin) {
  return `${origin}/#/invito/${code}`;
}

/** Mostra il codice a gruppi di 4 per leggerlo meglio. */
export function formatCode(code) {
  return code.match(/.{1,4}/g).join('-');
}

/** Normalizza un codice scritto a mano o incollato (anche come link intero). */
export function cleanCode(text) {
  const t = String(text ?? '').trim().split('/').pop();
  return t.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
