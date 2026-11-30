import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngieClient } from '../src/engie/client.js';
import {
  ENERGIES,
  OFFERS,
  energyOf,
  fetchSnapshot,
  offerOf,
  parseBalance,
  parseBands,
  parseDays,
  parseInvoices,
  priceOf,
  toParisDate,
} from '../src/engie/snapshot.js';
import {
  ACCOUNT_NUMBER,
  ELEC_ID,
  GAS_ID,
  createFakeEngie,
  dayOffset,
} from './helpers/fakeEngie.js';

test('Engie dates become French civil days', () => {
  assert.equal(toParisDate('2026-09-17'), '2026-09-17');
  assert.equal(toParisDate('17/09/2026'), '2026-09-17');
  assert.equal(toParisDate('2026-09-17T00:00:00'), '2026-09-17');
  // Midnight in Paris (summer time) is 22:00 UTC the day before.
  assert.equal(toParisDate('2026-09-16T22:00:00Z'), '2026-09-17');
  assert.equal(toParisDate(Date.UTC(2026, 8, 17)), '2026-09-17');
  assert.equal(toParisDate(String(Date.UTC(2026, 8, 16, 22))), '2026-09-17');
  assert.equal(toParisDate(Date.UTC(2026, 8, 17) / 1000), '2026-09-17', 'an epoch in seconds');
  assert.equal(toParisDate(''), null);
  assert.equal(toParisDate('not a date'), null);
});

test('the energy and the offer of a contract are recognized', () => {
  assert.equal(energyOf({ type: 'ELEC' }), ENERGIES.ELECTRICITY);
  assert.equal(energyOf({ typeEnergie: 'Électricité' }), ENERGIES.ELECTRICITY);
  assert.equal(energyOf({ type: 'GAZ' }), ENERGIES.GAS);
  assert.equal(energyOf({ type: 'SERVICE' }), null);

  assert.equal(offerOf({ type: 'ELEC', libelle: "Elec'Car 1 an" }), OFFERS.ELEC_CAR);
  assert.equal(
    offerOf({ type: 'ELEC', libelle: 'Elec Référence 3 ans', typeComptage: 'HP/HC' }),
    OFFERS.PEAK_OFF_PEAK,
  );
  assert.equal(
    offerOf({ type: 'ELEC', libelle: 'Elec Référence 1 an Heures Creuses' }),
    OFFERS.PEAK_OFF_PEAK,
  );
  assert.equal(
    offerOf({ type: 'ELEC', libelle: 'Elec Référence 1 an', typeComptage: 'BASE' }),
    OFFERS.BASE,
  );
  assert.equal(offerOf({ type: 'GAZ', libelle: 'Gaz Référence' }), OFFERS.GAS);
});

test('only the complete days of a daily history are kept, oldest first', () => {
  const payload = {
    historiquesElec: [
      { dateDebut: '2026-11-29', conso: '12.5', consoEuroTTC: '3.1' },
      { dateDebut: '2026-11-27', conso: 10, consoEuroTTC: null },
      { dateDebut: '2026-11-30', conso: 2 }, // today: partial
      { dateDebut: '2026-11-28', conso: '' }, // no reading
      { dateDebut: '2026-11-26', conso: -1 },
      'garbage',
    ],
  };
  assert.deepEqual(parseDays(payload, ENERGIES.ELECTRICITY, '2026-11-30'), [
    { date: '2026-11-27', kwh: 10, cost: null },
    { date: '2026-11-29', kwh: 12.5, cost: 3.1 },
  ]);
  assert.deepEqual(parseDays({}, ENERGIES.GAS, '2026-11-30'), []);
});

test('the kWh price prefers the contractual one, then the billed month', () => {
  const monthly = {
    historiquesElec: [
      { dateFin: '2026-09-30', conso: 100, consoEuroTTC: 30, abonnementTTC: 14 },
      { dateFin: '2026-10-31', conso: 200, consoEuroTTC: 50, abonnementTTC: 15.123 },
      { dateFin: '2026-11-30', conso: 0, consoEuroTTC: 0 },
    ],
  };
  const estimation = { cadrans: [{ HC: { prixKwh: 0.15 }, HP: { prixKwh: 0.26 } }] };
  assert.deepEqual(parseBands(estimation), [
    { name: 'HC', price: 0.15 },
    { name: 'HP', price: 0.26 },
  ]);
  assert.deepEqual(priceOf(ENERGIES.ELECTRICITY, { estimation, eco: {}, monthly }), {
    price: 0.26,
    bands: [
      { name: 'HC', price: 0.15 },
      { name: 'HP', price: 0.26 },
    ],
    subscription: 15.12,
  });
  assert.equal(
    priceOf(ENERGIES.ELECTRICITY, { estimation: {}, eco: { prixKwh: '0.21' }, monthly }).price,
    0.21,
  );
  assert.equal(
    priceOf(ENERGIES.ELECTRICITY, { estimation: {}, eco: {}, monthly }).price,
    0.25,
    'implied: 50 / 200',
  );
  assert.equal(priceOf(ENERGIES.GAS, { estimation: { prixKwh: 0.11 }, monthly: {} }).price, 0.11);
  assert.deepEqual(priceOf(ENERGIES.GAS, { estimation: {}, monthly: {} }), {
    price: null,
    bands: [],
    subscription: null,
  });
});

test('invoices are sorted newest first, the last one counted once', () => {
  const invoices = parseInvoices({
    listeFactures: [
      { numeroFacture: 'F-1', dateFacture: '2026-08-01', montantTTC: '80.1' },
      { numeroFacture: 'F-2', dateFacture: '2026-10-01', montantTTC: '95.4' },
      {},
    ],
    derniereFacture: { numeroFacture: 'F-2', dateFacture: '2026-10-01', montantTTC: '95.4' },
  });
  assert.deepEqual(
    invoices.map((i) => [i.number, i.amount]),
    [
      ['F-2', 95.4],
      ['F-1', 80.1],
    ],
  );
  assert.deepEqual(
    parseInvoices({ derniereFacture: { numeroFacture: 7, dateFacture: '01/12/2026' } }).map(
      (i) => i.date,
    ),
    ['2026-12-01'],
  );
  assert.deepEqual(parseInvoices(undefined), []);
});

test('the balance reads its amount, next invoice and supply state', () => {
  assert.deepEqual(
    parseBalance({ solde: '-12.3', dateProchaineFacture: '2027-01-05', energieCoupee: 'false' }),
    {
      amount: -12.3,
      nextInvoiceDate: '2027-01-05',
      supplyCut: false,
    },
  );
  assert.deepEqual(parseBalance(null), { amount: null, nextInvoiceDate: null, supplyCut: null });
});

test('fetchSnapshot reads the whole account through the client', async () => {
  const engie = createFakeEngie();
  const client = new EngieClient({ fetch: engie.fetch });
  await client.login('me@example.com', 'secret');
  const snapshot = await fetchSnapshot(client);

  assert.equal(snapshot.accounts.length, 1);
  const [account] = snapshot.accounts;
  assert.equal(account.number, ACCOUNT_NUMBER);
  assert.equal(account.balance.amount, 42.5);
  assert.equal(account.lastInvoice.number, 'F-2');
  assert.equal(account.lastInvoice.amount, 95.4);

  const elec = account.contracts.find((c) => c.id === ELEC_ID);
  assert.equal(elec.energy, ENERGIES.ELECTRICITY);
  assert.equal(elec.offer, OFFERS.ELEC_CAR);
  assert.equal(elec.price, 0.2668, 'the HP band of the latest estimation');
  assert.equal(elec.subscription, 16.25, 'the subscription of the latest billed month');
  assert.equal(elec.days.length, 5, "today's partial day is left out");
  assert.equal(elec.lastDay.date, dayOffset(-2));

  const gas = account.contracts.find((c) => c.id === GAS_ID);
  assert.equal(gas.energy, ENERGIES.GAS);
  assert.equal(gas.price, 0.1123);
  assert.equal(gas.lastDay.kwh, 34);

  // The account was selected (cookies) before its consumption was read.
  const history = engie.state.requests.find((r) => r.url.includes('histoElecJours'));
  assert.match(history.headers.Cookie, /Cel_Cc=300000000001/);
  assert.match(history.url, /codePostal=75002/);
});

test('a refused secondary read leaves its part empty instead of failing', async () => {
  const engie = createFakeEngie();
  engie.state.failures = {
    '/estimationConsoElecMois': 403,
    '/soldeApayerV2': 500,
    '/histoGazJours': 404,
  };
  const client = new EngieClient({ fetch: engie.fetch });
  await client.login('me@example.com', 'secret');
  const snapshot = await fetchSnapshot(client);
  const [account] = snapshot.accounts;
  assert.equal(account.balance.amount, null);
  const elec = account.contracts.find((c) => c.energy === ENERGIES.ELECTRICITY);
  assert.equal(elec.price, 0.2, 'falls back on the eco-gestures price');
  assert.deepEqual(account.contracts.find((c) => c.energy === ENERGIES.GAS).days, []);
});

test('the other metering flag is tried when the monthly history is empty', async () => {
  const engie = createFakeEngie();
  const client = new EngieClient({ fetch: engie.fetch });
  await client.login('me@example.com', 'secret');
  const original = engie.fetch;
  client.fetch = async (url, init) => {
    if (url.includes('histoElecMois') && url.includes('communicant=true')) {
      return new Response(JSON.stringify({ historiquesElec: [] }), { status: 200 });
    }
    return original(url, init);
  };
  const snapshot = await fetchSnapshot(client);
  const monthlyCalls = engie.state.requests.filter((r) => r.url.includes('histoElecMois'));
  assert.equal(monthlyCalls.length, 1, 'the communicant=false call reached the backend');
  assert.match(monthlyCalls[0].url, /communicant=false/);
  assert.equal(
    snapshot.accounts[0].contracts.find((c) => c.energy === 'electricity').subscription,
    16.25,
  );
});
