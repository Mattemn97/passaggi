import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rideCostCents, splitCents, rideShares, computeBalances, minimumCashFlow, formatEuro, paypalLink,
} from '../public/js/core/saldi.js';
import { userStats, toCsv } from '../public/js/core/statistiche.js';

test('costo e divisione in centesimi senza perdite', () => {
  assert.equal(rideCostCents(33.3, 25), 833);
  assert.deepEqual(splitCents(1000, 3), [334, 333, 333]);
  assert.equal(splitCents(1001, 4).reduce((a, b) => a + b), 1001);
});

test('quote: autista incluso o escluso', () => {
  const ride = { driverId: 'd', passengers: ['b', 'a'], totalCostCents: 900 };
  assert.deepEqual(rideShares(ride, 'tutti'), { a: 300, b: 300 });
  assert.deepEqual(rideShares(ride, 'passeggeri'), { a: 450, b: 450 });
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

test('km mensili e regola di divisione salvata nel viaggio', () => {
  const rides = [
    { driverId: 'u', passengers: [], km: 10, date: '2026-01-05' },
    { driverId: 'x', passengers: ['u'], km: 4, date: '2026-01-20' },
    { driverId: 'u', passengers: [], km: 3, date: '2025-12-01' },
  ];
  assert.deepEqual(monthlyKm(rides, 'u').map((m) => m.mese), ['2025-12', '2026-01']);
  assert.equal(monthlyKm(rides, 'u')[1].kmPasseggero, 4);
  const s = computeBalances([{ driverId: 'd', passengers: ['a'], totalCostCents: 1000, splitMode: 'passeggeri' }], [], 'tutti');
  assert.deepEqual(s, { a: -1000, d: 1000 });
});

test('link del QR', () => {
  const url = joinUrl('https://x.web.app', 'Ab12', 'a'.repeat(32));
  assert.deepEqual(parseJoinUrl(url), { rideId: 'Ab12', token: 'a'.repeat(32) });
  assert.equal(parseJoinUrl('https://altro.it'), null);
});

import { routeList, routeId, routeMap, euroToCents } from '../public/js/core/tratte.js';

test('tratte fisse', () => {
  assert.equal(routeId('Trento - Rovereto (sede)'), 'trento-rovereto-sede');
  assert.equal(routeId('Città'), 'citta');
  const m = routeMap([
    { name: 'Trento - Rovereto', km: 25.04, costCents: 500 },
    { name: 'Trento - Rovereto', km: 30, costCents: 600 },
    { name: '', km: 5, costCents: 100 },
  ]);
  assert.deepEqual(Object.keys(m), ['trento-rovereto', 'trento-rovereto-2']);
  assert.equal(m['trento-rovereto'].km, 25);
  assert.equal(routeList(m)[0].id, 'trento-rovereto');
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
