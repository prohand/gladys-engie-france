import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { OVERVIEW_WIDGET } from '../src/widgets.js';
import { SCENE_TRIGGERS } from '../src/events.js';
import { ACCOUNT_NUMBER, ELEC_ID, dayOffset } from './helpers/fakeEngie.js';
import { startApp } from './helpers/app.js';
import { createAllDevices } from './helpers/setup.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declaration = (list, key) => manifest[list].find((entry) => entry.key === key);

test('connecting to Gladys starts the service and publishes the devices', async (t) => {
  const { gladys } = await startApp(t);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(gladys.fake.discoveredDevices.length, 3);
  assert.ok(gladys.fake.widgetRefreshes.includes(OVERVIEW_WIDGET), 'the widget was nudged');
});

test('a scan re-publishes the devices of the last read', async (t) => {
  const { gladys, engie } = await startApp(t);
  const reads = engie.state.requests.length;
  gladys.fake.discoveredDevices.length = 0;
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 3);
  assert.equal(engie.state.requests.length, reads, 'no new call to Engie');
});

test('adding a device publishes its history', async (t) => {
  const { gladys } = await startApp(t);
  await createAllDevices(gladys);
  await gladys.fake.deviceCreated(gladys.fake.devices[1]);
  const elec = gladys.externalIds('electricity', ELEC_ID);
  assert.equal(gladys.fake.energyConsumption[elec.feature('consumption')].length, 5);
});

test('the login actions walk the user through the verification code', async (t) => {
  const { gladys, engie } = await startApp(t, { mfa: 'sms' });
  assert.equal(gladys.fake.connectionStatus.connected, false);

  const login = await gladys.fake.action('login', {});
  assert.equal(login.success, true);
  assert.match(login.data.message.en, /Validate the code/);
  assert.equal(engie.state.codesSent, 1);

  const verify = await gladys.fake.action('verify_code', { code: '123456' });
  assert.equal(verify.success, true);
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('the refresh, prices and logout actions answer in words', async (t) => {
  const { gladys } = await startApp(t);
  const text = (ack) => ack.data.message.en;

  const refresh = await gladys.fake.action('refresh', {});
  assert.match(text(refresh), new RegExp(dayOffset(-2)));

  const prices = await gladys.fake.action('show_prices', {});
  assert.match(text(prices), /Elec Car → template "Engie Elec Car – Super off-peak hours"/);
  assert.match(text(prices), /Gaz Référence \(gas\): kWh 0\.1123 €.*no Gladys contract template/);
  assert.match(text(prices), /HP 0\.2668 €, HC 0\.1518 €/);
  assert.match(text(prices), /16\.25 €/);

  const logout = await gladys.fake.action('logout', {});
  assert.match(text(logout), /Logged out/);
  const after = await gladys.fake.action('refresh', {});
  assert.match(text(after), /Log in/, 'a refresh without session says what to do');
});

test('the refresh_data scene action returns the declared outputs, and fires no trigger', async (t) => {
  const { gladys, engie } = await startApp(t);
  engie.state.data.invoices.derniereFacture = {
    numeroFacture: 'F-7',
    dateFacture: dayOffset(-1),
    montantTTC: '70',
  };

  const ack = await gladys.fake.sceneAction('refresh_data', {});
  assert.equal(ack.success, true);
  const { outputs } = ack.data;
  assert.deepEqual(outputs, {
    balance: 42.5,
    last_invoice_amount: 70,
    last_invoice_date: dayOffset(-1),
    contracts: 2,
  });
  const declared = declaration('scene_actions', 'refresh_data').outputs.map((o) => o.key);
  for (const key of Object.keys(outputs)) {
    assert.ok(declared.includes(key), `output ${key} is declared`);
  }
  assert.deepEqual(gladys.fake.sceneEvents, [], 'no event from an action');
});

test('the get_daily_consumption scene action reads the latest day of an energy', async (t) => {
  const { gladys } = await startApp(t);
  const elec = await gladys.fake.sceneAction('get_daily_consumption', { energy: 'electricity' });
  assert.deepEqual(elec.data.outputs, { date: dayOffset(-2), kwh: 12, cost: 2.4, price: 0.2668 });
  const gas = await gladys.fake.sceneAction('get_daily_consumption', { energy: 'gas' });
  assert.deepEqual(gas.data.outputs, { date: dayOffset(-2), kwh: 34, cost: 3.4, price: 0.1123 });
});

test('the get_daily_consumption action fails alone when the energy has no contract', async (t) => {
  const { gladys, engie, service } = await startApp(t);
  engie.state.data.account.infosUsers[0].listeCC[0].listeContrat.pop();
  await service.refresh();
  const ack = await gladys.fake.sceneAction('get_daily_consumption', { energy: 'gas' });
  assert.equal(ack.success, false);
  assert.match(ack.error, /No gas contract/);
});

test('the fired scene events only carry declared fields and variables', async (t) => {
  const { gladys, engie, service } = await startApp(t);
  engie.state.data.invoices.derniereFacture = {
    numeroFacture: 'F-8',
    dateFacture: dayOffset(-1),
    montantTTC: '1',
  };
  engie.state.data.balance.solde = '1';
  engie.state.data.daily.gas.historiquesGaz.push({ dateDebut: dayOffset(-1), conso: 40 });
  await service.refresh();
  engie.state.revokeAll();
  await service.refresh().catch(() => {});

  const fired = new Set(gladys.fake.sceneEvents.map((e) => e.key));
  assert.deepEqual(
    [...fired].sort(),
    Object.values(SCENE_TRIGGERS).sort(),
    'every trigger is fired',
  );
  for (const event of gladys.fake.sceneEvents) {
    const trigger = declaration('scene_triggers', event.key);
    const allowed = [...(trigger.fields ?? []), ...(trigger.variables ?? [])].map((f) => f.key);
    for (const key of Object.keys(event.data)) {
      assert.ok(allowed.includes(key), `${event.key}.${key} is declared`);
    }
    for (const field of trigger.fields ?? []) {
      assert.ok(field.key in event.data, `${event.key} carries its filter ${field.key}`);
    }
  }
  const account = gladys.externalIds('account', ACCOUNT_NUMBER).device;
  assert.equal(gladys.fake.sceneEvents.find((e) => e.key === 'new_invoice').data.device, account);
});

test('the overview widget is rendered exactly as sent, in every state', async (t) => {
  const { gladys } = await startApp(t);
  for (const language of ['en', 'fr', 'de', 'es']) {
    const ack = await gladys.fake.widgetGet(OVERVIEW_WIDGET, {
      settings: {},
      language,
      units: 'metric',
    });
    assert.equal(ack.success, true);
    const content = ack.data.content;
    assert.deepEqual(validateWidgetContent(content), [], language);
    const types = content.components.map((c) => c.type);
    assert.deepEqual(types, ['value', 'value', 'value', 'chart', 'status', 'button']);
  }
  const fr = (
    await gladys.fake.widgetGet(OVERVIEW_WIDGET, { settings: {}, language: 'fr', units: 'metric' })
  ).data.content;
  const status = fr.components.find((c) => c.type === 'status');
  assert.match(status.items[0].value, /95\.40 € · \d{2}\/\d{2}\/\d{4}/);
  const chart = fr.components.find((c) => c.type === 'chart');
  assert.equal(chart.series.length, 2);
  assert.equal(chart.series[0].points.length, 5);
});

test('the overview widget explains what to do before the first read', async (t) => {
  const { gladys } = await startApp(t, { config: {} });
  const ack = await gladys.fake.widgetGet(OVERVIEW_WIDGET, {
    settings: {},
    language: 'en',
    units: 'metric',
  });
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  assert.match(JSON.stringify(ack.data.content), /e-mail and the password/);
});

test('the widget refresh button reads the account and answers with a toast', async (t) => {
  const { gladys, engie } = await startApp(t);
  const reads = engie.state.requests.filter((r) => r.url.includes('getInfoUsers')).length;
  const ack = await gladys.fake.widgetAction(OVERVIEW_WIDGET, 'refresh', {}, { settings: {} });
  assert.match(ack.data.message.fr, /Données Engie rafraîchies/);
  assert.equal(
    engie.state.requests.filter((r) => r.url.includes('getInfoUsers')).length,
    reads + 1,
  );
  const unknown = await gladys.fake.widgetAction(OVERVIEW_WIDGET, 'nope', {}, { settings: {} });
  assert.equal(unknown.success, false);
});

test('a configuration update restarts the service with the new values', async (t) => {
  const { gladys, service } = await startApp(t);
  await gladys.fake.configUpdated({
    email: 'me@example.com',
    password: 'secret',
    refresh_hours: 12,
  });
  assert.equal(service.config.refresh_hours, 12);
  assert.equal(gladys.fake.connectionStatus.connected, true);
});
