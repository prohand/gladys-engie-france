import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { EngieClient } from '../src/engie/client.js';
import { fetchSnapshot } from '../src/engie/snapshot.js';
import { buildDiscoveredDevices, currentStates, dailyStates } from '../src/devices/index.js';
import { platformId } from '../src/devices/common.js';
import { ACCOUNT_NUMBER, ELEC_ID, GAS_ID, createFakeEngie } from './helpers/fakeEngie.js';

const engie = createFakeEngie();
const client = new EngieClient({ fetch: engie.fetch });
await client.login('me@example.com', 'secret');
const snapshot = await fetchSnapshot(client);
const gladys = createFakeGladys();

test('one device per account and per contract', () => {
  const devices = buildDiscoveredDevices(gladys, snapshot);
  assert.deepEqual(
    devices.map((d) => d.external_id),
    [
      gladys.externalIds('account', ACCOUNT_NUMBER).device,
      gladys.externalIds('electricity', ELEC_ID).device,
      gladys.externalIds('gas', GAS_ID).device,
    ],
  );
  assert.equal(devices[1].name, 'Engie – Électricité (Elec Car)');
  assert.deepEqual(buildDiscoveredDevices(gladys, null), []);
});

test('Gladys accepts the discovery payload', async () => {
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, snapshot));
  assert.equal(fresh.fake.discoveredDevices.length, 3);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, snapshot)) {
    assert.equal(device.poll_frequency, undefined, `${device.name}: read on a timer, never polled`);
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
      assert.equal(feature.read_only, true, `${where}: Engie data is read-only`);
    }
  }
});

test('only the electricity consumption is an energy-sensor consumption', () => {
  const [, elec, gas] = buildDiscoveredDevices(gladys, snapshot);
  const consumption = (device) =>
    device.features.find((f) => f.external_id.endsWith(':consumption'));
  assert.equal(consumption(elec).category, DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR);
  assert.equal(consumption(elec).type, DEVICE_FEATURE_TYPES.ENERGY_SENSOR.DAILY_CONSUMPTION);
  // Gas must not join the electric meter hierarchy of Gladys.
  assert.notEqual(consumption(gas).category, DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR);
});

test('external ids are unique and stable', () => {
  const ids = buildDiscoveredDevices(gladys, snapshot).flatMap((d) => [
    d.external_id,
    ...d.features.map((f) => f.external_id),
  ]);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(
    buildDiscoveredDevices(gladys, snapshot).map((d) => d.external_id),
    buildDiscoveredDevices(gladys, structuredClone(snapshot)).map((d) => d.external_id),
  );
  assert.equal(platformId('AB:12/34 x'), 'AB-12-34-x');
});

test('the current states and the dated states are accepted by Gladys', async () => {
  const fresh = createFakeGladys();
  await fresh.publishStates(currentStates(fresh, snapshot));
  const account = fresh.externalIds('account', ACCOUNT_NUMBER);
  assert.equal(fresh.fake.lastState(account.feature('balance')), 42.5);
  const text = fresh.fake.states.find(
    (s) => s.device_feature_external_id === account.feature('last-invoice-date'),
  );
  assert.match(text.text, /^\d{4}-\d{2}-\d{2}$/);

  const gas = snapshot.accounts[0].contracts.find((c) => c.id === GAS_ID);
  const states = dailyStates(fresh, gas, gas.days);
  assert.equal(states.length, gas.days.length * 2, 'consumption and cost of every day');
  await fresh.publishStates(states);
});
