// Utilità comuni alle viste.

/** Traduce i codici d'errore Firebase più comuni. */
export function messaggio(e) {
  const map = {
    'auth/invalid-credential': 'Email o password errate.',
    'auth/email-already-in-use': 'Email già registrata.',
    'auth/weak-password': 'Password troppo corta (minimo 6 caratteri).',
    'auth/popup-closed-by-user': 'Accesso annullato.',
    'permission-denied': 'Operazione non permessa (QR non valido o dati non ammessi).',
  };
  return map[e?.code] ?? e?.message ?? String(e);
}

/** Valore per <input type="datetime-local"> in ora locale. */
export function toInputDateTime(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Valore per <input type="date">. */
export function toInputDate(d) {
  return toInputDateTime(d).slice(0, 10);
}

export function formatDate(v) {
  const d = typeof v?.toDate === 'function' ? v.toDate() : new Date(v);
  return d.toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
}

/** Scarica un testo come file (BOM per far leggere gli accenti a Excel). */
export function downloadText(filename, text) {
  const blob = new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
