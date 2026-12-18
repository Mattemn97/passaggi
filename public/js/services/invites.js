// Inviti per entrare nel sito: codice casuale valido 24 ore, creato da un admin.
import {
  db, doc, getDoc, setDoc, deleteDoc, collection, onSnapshot, query, orderBy, Timestamp, serverTimestamp,
} from '../firebase.js';
import { nuovoCodice } from '../core/inviti.js';

export { inviteUrl, formatCode, cleanCode } from '../core/inviti.js';

export async function createInvite(admin) {
  const code = nuovoCodice();
  await setDoc(doc(db, 'invites', code), {
    createdBy: admin.id, createdByName: admin.name, createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 24 * 3600 * 1000 - 60 * 1000),
  });
  return code;
}

export function watchInvites(cb, onErr) {
  return onSnapshot(query(collection(db, 'invites'), orderBy('expiresAt', 'desc')),
    (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr);
}

export function deleteInvite(code) {
  return deleteDoc(doc(db, 'invites', code));
}

/** Controlla un invito prima di usarlo: 'ok', 'scaduto' o 'inesistente'. */
export async function checkInvite(code) {
  const s = await getDoc(doc(db, 'invites', code));
  if (!s.exists()) return 'inesistente';
  return s.data().expiresAt.toMillis() > Date.now() ? 'ok' : 'scaduto';
}
