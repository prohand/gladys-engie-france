import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EngieClient } from '../src/engie/client.js';
import { EngieService, STATUS } from '../src/service.js';
import { Store } from '../src/store.js';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { ACCOUNT_NUMBER, ELEC_ID, GAS_ID, dayOffset } from './helpers/fakeEngie.js';
import { CONFIG, createAllDevices, setup } from './helpers/setup.js';

const deviceId = (gladys, type, id) => gladys.externalIds(type, id).device;

test('start logs in, publishes the account devices and reports the connection', async (t) => {
  const { gladys, service, nudges } = await setup(t);
  await service.start(CONFIG);

  assert.equal(service.status, STATUS.CONNECTED);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  const ids = gladys.fake.discoveredDevices.map((d) => d.external_id);
  assert.deepEqual(ids, [
    deviceId(gladys, 'account', ACCOUNT_NUMBER),
    deviceId(gladys, 'electricity', ELEC_ID),
    deviceId(gladys, 'gas', GAS_ID),
  ]);
  const account = deviceId(gladys, 'account', ACCOUNT_NUMBER);
  assert.equal(gladys.fake.lastState(`${account}:balance`), 42.5);
  assert.equal(gladys.fake.lastState(`${account}:last-invoice-amount`), 95.4);
  assert.equal(gladys.fake.lastState(`${deviceId(gladys, 'electricity', ELEC_ID)}:price`), 0.2668);
  assert.ok(nudges() > 0, 'the widget was nudged');
});

test('without credentials the service waits for them', async (t) => {
  const { gladys, service, engie } = await setup(t, { config: {} });
  await service.start({});
  assert.equal(service.status, STATUS.DISCONNECTED);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /mot de passe/);
  assert.equal(engie.state.requests.length, 0);
});

test('a restart never sends a code by itself; "Log in" does, "Validate the code" finishes', async (t) => {
  const { gladys, service, engie } = await setup(t, { mfa: 'sms' });
  await service.start(CONFIG);
  assert.equal(service.status, STATUS.CODE_REQUIRED);
  assert.equal(engie.state.codesSent, 0);

  const sent = await service.connect();
  assert.equal(engie.state.codesSent, 1);
  assert.match(sent.fr, /\+33 6 XX XX XX 12/);

  const refused = await service.verifyCode('999999');
  assert.match(refused.en, /refused the code/);
  const done = await service.verifyCode('123456');
  assert.match(done.fr, /2 contrat/);
  assert.equal(service.status, STATUS.CONNECTED);
  assert.equal(gladys.fake.discoveredDevices.length, 3);
});

test('the session is saved in the data directory and reused after a restart', async (t) => {
  const { service, dataDir, engie } = await setup(t, { mfa: 'sms' });
  await service.start(CONFIG);
  await service.connect();
  await service.verifyCode('123456');

  // A new container: new client, same /data, no code asked.
  const gladys = createFakeGladys({ config: CONFIG });
  await gladys.connect();
  const restarted = new EngieService(gladys, {
    client: new EngieClient({ fetch: engie.fetch }),
    store: new Store(dataDir),
  });
  t.after(() => restarted.stop());
  await restarted.start(CONFIG);
  assert.equal(restarted.status, STATUS.CONNECTED);
  assert.equal(engie.state.codesSent, 1, 'no new code');
});

test('another e-mail forgets the saved session of the previous account', async (t) => {
  const { service, dataDir } = await setup(t);
  await service.start(CONFIG);
  const store = new Store(dataDir);
  assert.equal((await store.get('session')).email, CONFIG.email);

  const other = { ...CONFIG, email: 'other@example.com', password: 'wrong' };
  await service.start(other);
  assert.equal(service.status, STATUS.DISCONNECTED);
  assert.equal(await new Store(dataDir).get('session'), undefined);
});

test('the daily history is published once the devices exist, and only once', async (t) => {
  const { gladys, service } = await setup(t);
  await service.start(CONFIG);
  assert.equal(gladys.fake.publishedEnergyConsumption.length, 0, 'devices not created yet');

  await createAllDevices(gladys);
  await service.publish(service.snapshot);

  const elec = deviceId(gladys, 'electricity', ELEC_ID);
  assert.equal(gladys.fake.publishedEnergyConsumption.length, 1);
  assert.equal(
    gladys.fake.publishedEnergyConsumption[0].device_feature_external_id,
    `${elec}:consumption`,
  );
  const stored = gladys.fake.energyConsumption[`${elec}:consumption`];
  assert.equal(stored.length, 5, 'five complete days');

  const gas = deviceId(gladys, 'gas', GAS_ID);
  const gasStates = gladys.fake.states.filter(
    (s) => s.device_feature_external_id === `${gas}:consumption`,
  );
  assert.equal(gasStates.length, 5);
  assert.equal(gasStates[0].created_at, `${dayOffset(-6)}T12:00:00.000Z`);
  const costs = gladys.fake.states.filter((s) => s.device_feature_external_id === `${elec}:cost`);
  assert.equal(costs.length, 5);

  // A second read publishes no dated state again.
  const before = gladys.fake.states.length;
  await service.refresh();
  const dated = gladys.fake.states.slice(before).filter((s) => s.created_at);
  assert.equal(dated.length, 0);
});

test('the first read only records the markers; new data then fires the scene triggers', async (t) => {
  const { gladys, service, engie } = await setup(t);
  await service.start(CONFIG);
  assert.deepEqual(gladys.fake.sceneEvents, [], 'nothing is new on the first read');

  const data = engie.state.data;
  data.invoices.derniereFacture = {
    numeroFacture: 'F-3',
    dateFacture: dayOffset(-1),
    montantTTC: '120.00',
  };
  data.balance.solde = '120';
  data.daily.electricity.historiquesElec.push({
    dateDebut: dayOffset(-1),
    conso: '20',
    consoEuroTTC: '4',
  });
  await service.refresh();

  const byKey = Object.fromEntries(gladys.fake.sceneEvents.map((e) => [e.key, e.data]));
  assert.deepEqual(byKey.new_invoice, {
    device: deviceId(gladys, 'account', ACCOUNT_NUMBER),
    account: ACCOUNT_NUMBER,
    amount: 120,
    date: dayOffset(-1),
    due_date: null,
    number: 'F-3',
  });
  assert.deepEqual(byKey.balance_changed, {
    device: deviceId(gladys, 'account', ACCOUNT_NUMBER),
    account: ACCOUNT_NUMBER,
    balance: 120,
    previous_balance: 42.5,
  });
  assert.deepEqual(byKey.new_daily_consumption, {
    device: deviceId(gladys, 'electricity', ELEC_ID),
    energy: 'electricity',
    date: dayOffset(-1),
    kwh: 20,
    cost: 4,
  });

  // Nothing new: nothing fired again.
  const count = gladys.fake.sceneEvents.length;
  await service.refresh();
  assert.equal(gladys.fake.sceneEvents.length, count);
});

test('a refresh asked by a scene leaves the triggers to the next scheduled read', async (t) => {
  const { gladys, service, engie } = await setup(t);
  await service.start(CONFIG);
  engie.state.data.invoices.derniereFacture = {
    numeroFacture: 'F-9',
    dateFacture: dayOffset(-1),
    montantTTC: '10',
  };
  await service.refresh({ emitEvents: false });
  assert.equal(gladys.fake.sceneEvents.length, 0);
  await service.refresh();
  assert.deepEqual(
    gladys.fake.sceneEvents.map((e) => e.key),
    ['new_invoice'],
  );
});

test('a lost session is reported, fires session_expired once and is forgotten', async (t) => {
  const { gladys, service, engie, dataDir } = await setup(t);
  await service.start(CONFIG);
  engie.state.revokeAll();

  await assert.rejects(service.refresh(), (e) => e.code === 'session_expired');
  assert.equal(service.status, STATUS.DISCONNECTED);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /expired/);
  assert.deepEqual(
    gladys.fake.sceneEvents.map((e) => e.key),
    ['session_expired'],
  );
  assert.equal(await new Store(dataDir).get('session'), undefined);

  await assert.rejects(service.refresh());
  assert.equal(gladys.fake.sceneEvents.length, 1, 'not fired again while disconnected');
});

test('a failing Engie backend is reported without losing the session', async (t) => {
  const { gladys, service, engie } = await setup(t);
  await service.start(CONFIG);
  engie.state.failures = { '/getInfoUsers': 503 };
  await assert.rejects(service.refresh(), (e) => e.status === 503);
  assert.equal(service.status, STATUS.ERROR);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  engie.state.failures = {};
  await service.refresh();
  assert.equal(service.status, STATUS.CONNECTED);
});

test('concurrent refreshes share one read of the account', async (t) => {
  const { service, engie } = await setup(t);
  await service.start(CONFIG);
  const before = engie.state.requests.filter((r) => r.url.includes('getInfoUsers')).length;
  await Promise.all([service.refresh(), service.refresh(), service.refresh()]);
  const after = engie.state.requests.filter((r) => r.url.includes('getInfoUsers')).length;
  assert.equal(after - before, 1);
});

test('logout forgets the session and the markers', async (t) => {
  const { service, dataDir } = await setup(t);
  await service.start(CONFIG);
  const message = await service.logout();
  assert.match(message.en, /Logged out/);
  assert.equal(service.client.loggedIn, false);
  assert.deepEqual(await new Store(dataDir).load(), {});
});

test('the periodic read follows the configured interval', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { service, engie } = await setup(t);
  await service.start({ ...CONFIG, refresh_hours: 2 });
  const reads = () => engie.state.requests.filter((r) => r.url.includes('getInfoUsers')).length;
  const first = reads();
  t.mock.timers.tick(2 * 60 * 60 * 1000);
  await new Promise((resolve) => setImmediate(resolve));
  await service.running;
  assert.equal(reads(), first + 1);
  service.stop();
});

test('concurrent publications never send the same dated states twice', async (t) => {
  const { gladys, service } = await setup(t);
  await service.start(CONFIG);
  await createAllDevices(gladys);
  await Promise.all([service.publish(service.snapshot), service.publish(service.snapshot)]);
  const gas = deviceId(gladys, 'gas', GAS_ID);
  const states = gladys.fake.states.filter(
    (s) => s.device_feature_external_id === `${gas}:consumption`,
  );
  assert.equal(states.length, 5);
});
