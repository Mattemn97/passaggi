// Sondaggio serale per i passaggi del giorno dopo: funzioni pure.

const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

/** Prossimo giorno lavorativo (lunedì-venerdì) dopo la data indicata. */
export function nextWorkingDay(from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}

/** "martedì 22/12" */
export function dayLabel(d) {
  return `${GIORNI[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Orari "7:30" -> "07:30", scarta quelli non validi, ordina e toglie i doppioni. */
export function normalizeTimes(list) {
  const ok = list.map((t) => String(t).trim().replace('.', ':'))
    .map((t) => /^(\d{1,2}):(\d{2})$/.exec(t))
    .filter((m) => m && Number(m[1]) < 24 && Number(m[2]) < 60)
    .map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
  return [...new Set(ok)].sort();
}

/** Voci del sondaggio: ogni tratta per ogni orario, più "Altro" per tratta se richiesto. */
export function pollOptions(tratte, orari, altro = true) {
  const voci = [];
  for (const t of tratte) {
    for (const o of orari) voci.push(`${t} - ${o}`);
    if (altro) voci.push(`${t} - Altro orario (scrivilo in chat)`);
  }
  return voci;
}

/** Testo completo da incollare in WhatsApp. */
export function pollMessage(giorno, voci) {
  return [
    `*Passaggi di ${dayLabel(giorno)}*`,
    'Vota le voci che ti interessano e scrivi se guidi tu e quanti posti hai.',
    '',
    ...voci.map((v, i) => `${i + 1}. ${v}`),
  ].join('\n');
}
