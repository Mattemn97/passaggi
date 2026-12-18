// Calcolo costi, saldi e compensazione dei debiti.
// Funzioni pure: niente Firebase, niente DOM. Importi sempre in centesimi interi.

/** Divide un importo in n quote intere; il resto va alle prime quote. */
export function splitCents(totalCents, n) {
  if (n <= 0) return [];
  const base = Math.floor(totalCents / n);
  const resto = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}

/**
 * Quote dovute dai passeggeri all'autista per un viaggio.
 * Il costo si divide sempre in parti uguali tra autista e passeggeri: l'autista paga la sua parte.
 * Restituisce { [uid]: centesimi }.
 */
export function rideShares(ride) {
  const passeggeri = [...(ride.passengers ?? [])].sort();
  if (passeggeri.length === 0) return {};
  const persone = passeggeri.length + 1;
  const quote = splitCents(ride.totalCostCents ?? 0, persone);
  return Object.fromEntries(passeggeri.map((uid, i) => [uid, quote[i]]));
}

/**
 * Saldo netto per utente: positivo = deve ricevere, negativo = deve pagare.
 * Conta i viaggi non annullati e i soli settlements confermati.
 */
export function computeBalances(rides, settlements) {
  const saldo = {};
  const add = (uid, v) => { saldo[uid] = (saldo[uid] ?? 0) + v; };
  for (const ride of rides) {
    if (ride.status === 'annullato') continue;
    for (const [uid, quota] of Object.entries(rideShares(ride))) {
      add(uid, -quota);
      add(ride.driverId, quota);
    }
  }
  for (const s of settlements) {
    if (s.status !== 'confirmed') continue;
    add(s.fromUser, s.amountCents);
    add(s.toUser, -s.amountCents);
  }
  return saldo;
}

/**
 * Minimum Cash Flow (greedy): il debitore maggiore paga il creditore maggiore
 * finché tutti i saldi sono a zero. Deterministico a parità di importi (ordine per uid).
 * Restituisce [{ from, to, amountCents }].
 */
export function minimumCashFlow(balances) {
  const ordina = (a, b) => b.v - a.v || a.uid.localeCompare(b.uid);
  const crediti = Object.entries(balances).filter(([, v]) => v > 0).map(([uid, v]) => ({ uid, v }));
  const debiti = Object.entries(balances).filter(([, v]) => v < 0).map(([uid, v]) => ({ uid, v: -v }));
  const trasferimenti = [];
  while (crediti.length && debiti.length) {
    crediti.sort(ordina);
    debiti.sort(ordina);
    const c = crediti[0];
    const d = debiti[0];
    const importo = Math.min(c.v, d.v);
    trasferimenti.push({ from: d.uid, to: c.uid, amountCents: importo });
    c.v -= importo;
    d.v -= importo;
    if (c.v === 0) crediti.shift();
    if (d.v === 0) debiti.shift();
  }
  return trasferimenti;
}

/** Formatta centesimi in euro, es. 1234 -> "12,34". */
export function formatEuro(cents) {
  const segno = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${segno}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

/** Link PayPal.me con importo in euro (punto decimale, come richiesto da PayPal). */
export function paypalLink(username, cents) {
  return `https://www.paypal.me/${encodeURIComponent(username)}/${(cents / 100).toFixed(2)}`;
}
