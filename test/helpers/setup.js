// Shared setup of the tests: the SDK's fake Gladys, the fake Engie backend
// and a temporary data directory, wired into an EngieService.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { EngieClient } from '../../src/engie/client.js';
import { EngieService } from '../../src/service.js';
import { Store } from '../../src/store.js';
import { createFakeEngie } from './fakeEngie.js';

export const CONFIG = { email: 'me@example.com', password: 'secret', refresh_hours: 6 };

/**
 * @param {import('node:test').TestContext} t
 * @param {{ mfa?: string|null, config?: object, dir?: string }} [options]
 */
export async function setup(t, { mfa = null, config = CONFIG, dir } = {}) {
  const dataDir = dir ?? (await mkdtemp(join(tmpdir(), 'engie-test-')));
  if (!dir) {
    t.after(() => rm(dataDir, { recursive: true, force: true }));
  }
  const engie = createFakeEngie({ mfa });
  const gladys = createFakeGladys({ config });
  await gladys.connect();
  let nudges = 0;
  const service = new EngieService(gladys, {
    client: new EngieClient({ fetch: engie.fetch }),
    store: new Store(dataDir),
    onRefreshed: () => {
      nudges += 1;
    },
  });
  t.after(() => service.stop());
  return { gladys, engie, service, dataDir, nudges: () => nudges };
}

/** Simulate the user adding every discovered device in Gladys. */
export async function createAllDevices(gladys) {
  gladys.fake.devices = gladys.fake.discoveredDevices.map((device) => ({ ...device }));
  await gladys.getDevices();
}
