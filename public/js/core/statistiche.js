// Statistiche personali e export CSV. Funzioni pure.

/** Data JS da Timestamp Firestore, Date o stringa ISO. */
export function toDate(v) {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  return new Date(v);
}

/** Filtra i viaggi nell'intervallo [from, to] (estremi Date opzionali). */
export function filterByRange(rides, from, to) {
  return rides.filter((r) => {
    const d = toDate(r.date);
    return (!from || d >= from) && (!to || d <= to);
  });
}

/** Intervallo del mese che contiene la data indicata. */
export function monthRange(ref = new Date()) {
  return {
    from: new Date(ref.getFullYear(), ref.getMonth(), 1),
    to: new Date(ref.getFullYear(), ref.getMonth() + 1, 0, 23, 59, 59, 999),
  };
}

/** Conteggi per un utente: viaggi, ruoli e km. */
export function userStats(rides, uid) {
  const s = { viaggi: 0, daAutista: 0, daPasseggero: 0, kmAutista: 0, kmPasseggero: 0 };
  for (const r of rides) {
    if (r.status === 'annullato') continue;
    if (r.driverId === uid) {
      s.viaggi++; s.daAutista++; s.kmAutista += Number(r.km) || 0;
    } else if ((r.passengers ?? []).includes(uid)) {
      s.viaggi++; s.daPasseggero++; s.kmPasseggero += Number(r.km) || 0;
    }
  }
  return s;
}

/** CSV con separatore ';' e campi tra virgolette quando serve. */
export function toCsv(rows, columns) {
  const cella = (v) => {
    const t = v == null ? '' : String(v);
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const righe = [columns.map((c) => cella(c.label)).join(';')];
  for (const row of rows) righe.push(columns.map((c) => cella(c.value(row))).join(';'));
  return righe.join('\r\n');
}

/** Km per mese (chiave "AAAA-MM") da autista e da passeggero, in ordine cronologico. */
export function monthlyKm(rides, uid) {
  const mesi = {};
  for (const r of rides) {
    if (r.status === 'annullato') continue;
    const daAutista = r.driverId === uid;
    if (!daAutista && !(r.passengers ?? []).includes(uid)) continue;
    const d = toDate(r.date);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    mesi[k] ??= { mese: k, kmAutista: 0, kmPasseggero: 0 };
    mesi[k][daAutista ? 'kmAutista' : 'kmPasseggero'] += Number(r.km) || 0;
  }
  return Object.values(mesi).sort((a, b) => a.mese.localeCompare(b.mese));
}
