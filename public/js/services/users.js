// Accesso a users/{uid} e settings/global.
import {
  db, doc, getDoc, setDoc, updateDoc, deleteField, collection, getDocs, onSnapshot, serverTimestamp, orderBy, query,
} from '../firebase.js';

/** Crea il profilo alla prima entrata (ruolo 'user'), con il codice d'invito valido. */
export function createProfile(user, invite) {
  return setDoc(doc(db, 'users', user.uid), {
    name: (user.displayName || user.email || 'Utente').slice(0, 80),
    email: user.email ?? '',
    role: 'user',
    disabled: false,
    invite,
    paypalMeUsername: '',
    phone: '',
    iban: '',
    createdAt: serverTimestamp(),
  });
}

/** Ascolta il proprio profilo; restituisce la funzione per smettere. */
export function watchProfile(uid, cb) {
  return onSnapshot(doc(db, 'users', uid), (s) => cb(s.exists() ? { id: s.id, ...s.data() } : null));
}

/** Campi modificabili dall'utente stesso. */
export function updateMyProfile(uid, { name, paypalMeUsername, phone, iban }) {
  return updateDoc(doc(db, 'users', uid), { name, paypalMeUsername, phone, iban });
}

/** Tratte preferite dell'utente (id in settings/global.routes). */
export function setFavoriteRoutes(uid, ids) {
  return updateDoc(doc(db, 'users', uid), { favoriteRoutes: ids });
}

export async function listUsers() {
  const snap = await getDocs(query(collection(db, 'users'), orderBy('name')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Solo admin: ruolo e blocco. */
export function setUserAdminFields(uid, fields) {
  return updateDoc(doc(db, 'users', uid), fields);
}

export async function getSettings() {
  const snap = await getDoc(doc(db, 'settings', 'global'));
  return snap.exists() ? { routes: {}, ...snap.data() } : { routes: {} };
}

/** Solo admin: salva un singolo campo delle impostazioni (es. pollTimes). */
export function saveSettingsField(campo, valore) {
  return setDoc(doc(db, 'settings', 'global'), { [campo]: valore }, { merge: true });
}

/** Solo admin: crea o modifica una tratta. */
export function saveRoute(id, route) {
  return setDoc(doc(db, 'settings', 'global'), { routes: { [id]: route } }, { merge: true });
}

/** Solo admin: elimina una tratta (i viaggi già fatti la conservano nel proprio documento). */
export function deleteRoute(id) {
  return updateDoc(doc(db, 'settings', 'global'), { [`routes.${id}`]: deleteField() });
}
