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
