// Accesso a rides, al token del QR e ai settlements.
import {
  db, collection, doc, writeBatch, runTransaction, onSnapshot, query, orderBy, Timestamp,
  serverTimestamp, updateDoc, getDoc, arrayUnion, addDoc, deleteDoc,
} from '../firebase.js';
import { rideCostCents } from '../core/saldi.js';

const lista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

export function watchRides(cb, onErr) {
  return onSnapshot(query(collection(db, 'rides'), orderBy('date', 'desc')), (s) => cb(lista(s)), onErr);
}

export function watchSettlements(cb, onErr) {
  return onSnapshot(query(collection(db, 'settlements'), orderBy('createdAt', 'desc')), (s) => cb(lista(s)), onErr);
}

/** Token casuale di 32 caratteri esadecimali. */
function newToken() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Crea il viaggio e, nello stesso batch, il token segreto del QR.
 * tratta: { id, name, km, costCents } per una tratta fissa, oppure { name, km } per km manuali.
 */
export async function createRide({ driver, date, tratta, settings, hours = 4 }) {
  const kmR = tratta.id ? tratta.km : Math.round(Number(tratta.km) * 10) / 10;
  const ref = doc(collection(db, 'rides'));
  const b = writeBatch(db);
  b.set(ref, {
    driverId: driver.id,
    driverName: driver.name,
    date: Timestamp.fromDate(date),
    route: tratta.name || '',
    routeId: tratta.id || '',
    km: kmR,
    costPerKmCents: settings.costPerKmCents,
    totalCostCents: tratta.id ? tratta.costCents : rideCostCents(kmR, settings.costPerKmCents),
    splitMode: settings.splitMode ?? 'tutti',
    passengers: [],
    passengerNames: {},
    status: 'open',
    expiresAt: Timestamp.fromMillis(Date.now() + hours * 3600 * 1000),
    auditLog: [],
    createdAt: serverTimestamp(),
  });
  b.set(doc(db, 'rides', ref.id, 'private', 'join'), { token: newToken() });
  await b.commit();
  return ref.id;
}

/** Solo autista e admin possono leggerlo. */
export async function getJoinToken(rideId) {
  const s = await getDoc(doc(db, 'rides', rideId, 'private', 'join'));
  return s.data()?.token ?? null;
}

/** Check-in del passeggero: prova col token + aggiunta a passengers, in una transazione. */
export async function joinRide(rideId, token, me) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, 'rides', rideId);
    const s = await tx.get(ref);
    if (!s.exists()) throw new Error('Viaggio non trovato.');
    const r = s.data();
    if (r.driverId === me.id) throw new Error('Sei l\'autista di questo viaggio.');
    if (r.passengers.includes(me.id)) throw new Error('Sei già registrato su questo viaggio.');
    if (r.status !== 'open') throw new Error('Il viaggio è chiuso.');
    if (r.expiresAt.toMillis() < Date.now()) throw new Error('Il QR è scaduto.');
    tx.set(doc(db, 'rides', rideId, 'joins', me.id), { token, at: serverTimestamp() });
    tx.update(ref, { passengers: [...r.passengers, me.id], [`passengerNames.${me.id}`]: me.name });
  });
}

export function closeRide(rideId) {
  return updateDoc(doc(db, 'rides', rideId), { status: 'closed' });
}

/** Solo admin: modifica con voce nel registro modifiche. */
export function adminUpdateRide(rideId, changes, admin, what) {
  return updateDoc(doc(db, 'rides', rideId), {
    ...changes,
    auditLog: arrayUnion({ at: Timestamp.now(), byId: admin.id, by: admin.name, what }),
  });
}

export function deleteRide(rideId) {
  return deleteDoc(doc(db, 'rides', rideId));
}

/** Il pagatore registra un pagamento in attesa di conferma. */
export function createSettlement(fromUser, toUser, amountCents) {
  return addDoc(collection(db, 'settlements'), {
    fromUser, toUser, amountCents, status: 'pending', createdAt: serverTimestamp(), confirmedAt: null,
  });
}

export function confirmSettlement(id) {
  return updateDoc(doc(db, 'settlements', id), { status: 'confirmed', confirmedAt: serverTimestamp() });
}

export function deleteSettlement(id) {
  return deleteDoc(doc(db, 'settlements', id));
}
