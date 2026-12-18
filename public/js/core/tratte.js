// Tratte fisse: ogni tratta ha km e costo stabiliti dall'admin.
// In settings/global.routes sono una mappa { id: { name, km, costCents } }, così le regole
// di Firestore possono verificare il costo di un viaggio leggendo routes[routeId].

/** Elenco ordinato per nome, con l'id dentro ogni voce. */
export function routeList(routes) {
  return Object.entries(routes ?? {})
    .map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/** Id leggibile e stabile dal nome, es. "Trento - Rovereto" -> "trento-rovereto". */
export function routeId(name) {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tratta';
}

/** Da elenco (UI) a mappa (Firestore), scartando le righe incomplete e gli id doppi. */
export function routeMap(list) {
  const out = {};
  for (const r of list) {
    const name = String(r.name ?? '').trim();
    const km = Math.round(Number(r.km) * 10) / 10;
    const costCents = Math.round(Number(r.costCents));
    if (!name || !(km > 0) || !(costCents >= 0)) continue;
    let id = r.id || routeId(name);
    while (out[id]) id = `${id}-2`;
    out[id] = { name, km, costCents };
  }
  return out;
}

/** Euro scritti dall'utente ("4,50" o "4.5") in centesimi; null se non è un numero. */
export function euroToCents(text) {
  const n = Number(String(text).replace(',', '.').trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/**
 * Valida e normalizza una tratta scritta dall'admin.
 * Restituisce { ok: true, route } oppure { ok: false, error }.
 */
export function normalizeRoute(input) {
  const testo = (v, max) => String(v ?? '').trim().slice(0, max);
  const name = testo(input.name, 80);
  if (!name) return { ok: false, error: 'Inserisci il nome della tratta.' };
  const km = Math.round(Number(input.km) * 10) / 10;
  if (!(km > 0 && km <= 2000)) return { ok: false, error: 'Km non validi (tra 0,1 e 2000).' };
  const costCents = typeof input.costo === 'string' ? euroToCents(input.costo) : Math.round(Number(input.costCents));
  if (costCents === null || !(costCents >= 0)) return { ok: false, error: 'Costo non valido.' };
  return {
    ok: true,
    route: {
      name, km, costCents,
      from: testo(input.from, 80),
      to: testo(input.to, 80),
      note: testo(input.note, 200),
      active: input.active !== false,
    },
  };
}
