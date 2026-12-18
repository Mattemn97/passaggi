import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitCents, rideShares, computeBalances, minimumCashFlow, formatEuro, paypalLink,
} from '../public/js/core/saldi.js';
import { userStats, toCsv } from '../public/js/core/statistiche.js';

test('divisione in centesimi senza perdite', () => {
  assert.deepEqual(splitCents(1000, 3), [334, 333, 333]);
  assert.equal(splitCents(1001, 4).reduce((a, b) => a + b), 1001);
});

test('quote: costo diviso tra autista e passeggeri', () => {
  const ride = { driverId: 'd', passengers: ['b', 'a'], totalCostCents: 900 };
  assert.deepEqual(rideShares(ride), { a: 300, b: 300 });
  assert.deepEqual(rideShares({ ...ride, passengers: [] }), {});
});

test('saldi: viaggi, annullati e settlements confermati', () => {
  const rides = [
    { driverId: 'd', passengers: ['a', 'b'], totalCostCents: 900 },
    { driverId: 'a', passengers: ['d'], totalCostCents: 400, status: 'annullato' },
  ];
  const settlements = [
    { fromUser: 'a', toUser: 'd', amountCents: 300, status: 'confirmed' },
    { fromUser: 'b', toUser: 'd', amountCents: 300, status: 'pending' },
  ];
  const s = computeBalances(rides, settlements);
  assert.deepEqual(s, { d: 300, a: 0, b: -300 });
  assert.equal(Object.values(s).reduce((x, y) => x + y), 0);
});

test('minimum cash flow riduce i trasferimenti', () => {
  // a deve 10 a b, b deve 10 a c: basta un solo trasferimento a -> c
  const t = minimumCashFlow({ a: -1000, b: 0, c: 1000 });
  assert.deepEqual(t, [{ from: 'a', to: 'c', amountCents: 1000 }]);
  const t2 = minimumCashFlow({ a: -500, b: -300, c: 600, d: 200 });
  assert.equal(t2.length, 3);
  assert.equal(t2.reduce((x, y) => x + y.amountCents, 0), 800);
});

test('formattazione e link PayPal', () => {
  assert.equal(formatEuro(-1234), '-12,34');
  assert.equal(formatEuro(5), '0,05');
  assert.equal(paypalLink('mario', 1250), 'https://www.paypal.me/mario/12.50');
});

test('statistiche utente e CSV', () => {
  const rides = [
    { driverId: 'u', passengers: ['x'], km: 10 },
    { driverId: 'x', passengers: ['u'], km: 5 },
  ];
  assert.deepEqual(userStats(rides, 'u'), { viaggi: 2, daAutista: 1, daPasseggero: 1, kmAutista: 10, kmPasseggero: 5 });
  const csv = toCsv([{ n: 'a;b' }], [{ label: 'Nome', value: (r) => r.n }]);
  assert.equal(csv, 'Nome\r\n"a;b"');
});

import { monthlyKm } from '../public/js/core/statistiche.js';
import { joinUrl, parseJoinUrl } from '../public/js/core/qr.js';

test('km mensili', () => {
  const rides = [
    { driverId: 'u', passengers: [], km: 10, date: '2026-01-05' },
    { driverId: 'x', passengers: ['u'], km: 4, date: '2026-01-20' },
    { driverId: 'u', passengers: [], km: 3, date: '2025-12-01' },
  ];
  assert.deepEqual(monthlyKm(rides, 'u').map((m) => m.mese), ['2025-12', '2026-01']);
  assert.equal(monthlyKm(rides, 'u')[1].kmPasseggero, 4);
});

test('link del QR', () => {
  const url = joinUrl('https://x.web.app', 'Ab12', 'a'.repeat(32));
  assert.deepEqual(parseJoinUrl(url), { rideId: 'Ab12', token: 'a'.repeat(32) });
  assert.equal(parseJoinUrl('https://altro.it'), null);
});

import { routeList, routeId, euroToCents } from '../public/js/core/tratte.js';

test('tratte fisse', () => {
  assert.equal(routeId('Trento - Rovereto (sede)'), 'trento-rovereto-sede');
  assert.equal(routeId('Città'), 'citta');
  assert.deepEqual(routeList({ b: { name: 'Zeta' }, a: { name: 'Alfa' } }).map((r) => r.id), ['a', 'b']);
  assert.equal(euroToCents('4,50'), 450);
  assert.equal(euroToCents('abc'), null);
});

import { normalizeRoute } from '../public/js/core/tratte.js';

test('validazione tratta', () => {
  const r = normalizeRoute({ name: ' Trento - Rovereto ', km: '25.04', costo: '6,00', from: 'Trento', active: false });
  assert.deepEqual(r, { ok: true, route: { name: 'Trento - Rovereto', km: 25, costCents: 600, from: 'Trento', to: '', note: '', active: false } });
  assert.equal(normalizeRoute({ name: '', km: 5, costo: '1' }).ok, false);
  assert.equal(normalizeRoute({ name: 'x', km: 0, costo: '1' }).ok, false);
  assert.equal(normalizeRoute({ name: 'x', km: 5, costo: 'abc' }).ok, false);
});

import { nuovoCodice, inviteUrl, formatCode, cleanCode } from '../public/js/core/inviti.js';

test('codici d\'invito', () => {
  const c = nuovoCodice((n) => new Uint8Array(n).fill(33));
  assert.equal(c, 'BBBBBBBBBBBB');
  assert.equal(formatCode('ABCDEFGHJKLM'), 'ABCD-EFGH-JKLM');
  assert.equal(cleanCode(' abcd-efgh-jklm '), 'ABCDEFGHJKLM');
  assert.equal(cleanCode(inviteUrl('ABCDEFGHJKLM', 'https://x.web.app')), 'ABCDEFGHJKLM');
});

import { groupStats } from '../public/js/core/statistiche.js';
import { returnRoute } from '../public/js/core/tratte.js';

test('classifica del gruppo e CO2', () => {
  const g = groupStats([
    { driverId: 'a', driverName: 'Anna', km: 50, passengers: ['b', 'c'] },
    { driverId: 'b', driverName: 'Bruno', km: 50, passengers: ['a'] },
    { driverId: 'a', driverName: 'Anna', km: 10, passengers: [] },
    { driverId: 'c', driverName: 'Carla', km: 99, passengers: ['a'], status: 'annullato' },
  ]);
  assert.equal(g.viaggi, 3);
  assert.equal(g.classifica[0].nome, 'Anna');
  assert.equal(g.kmPasseggeri, 150);
  assert.equal(g.co2Kg, 18);
});

test('tratta di ritorno', () => {
  const routes = { 'trento-bolzano': { name: 'Trento - Bolzano', km: 50, costCents: 1395 }, off: { name: 'A - B', active: false } };
  assert.deepEqual(returnRoute(routes, 'trento-bolzano'), { id: 'trento-bolzano', name: 'Bolzano - Trento', km: 50, costCents: 1395 });
  assert.equal(returnRoute(routes, 'off'), null);
  assert.equal(returnRoute(routes, 'nessuna'), null);
});

import { nextWorkingDay, dayLabel, normalizeTimes, pollOptions, pollMessage } from '../public/js/core/sondaggio.js';

test('sondaggio serale', () => {
  assert.equal(dayLabel(nextWorkingDay(new Date(2026, 11, 18))), 'lunedì 21/12'); // da venerdì a lunedì
  assert.equal(dayLabel(nextWorkingDay(new Date(2026, 11, 21))), 'martedì 22/12');
  assert.deepEqual(normalizeTimes(['8.00', '7:30', '25:00', 'x', '07:30']), ['07:30', '08:00']);
  const voci = pollOptions(['Trento - Bolzano'], ['07:30'], true);
  assert.deepEqual(voci, ['Trento - Bolzano - 07:30', 'Trento - Bolzano - Altro orario (scrivilo in chat)']);
  assert.match(pollMessage(new Date(2026, 11, 22), voci), /^\*Passaggi di martedì 22\/12\*\n/);
});
