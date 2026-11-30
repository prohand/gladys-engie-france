// The integration as index.js wires it, on the SDK's fake Gladys and the fake
// Engie backend.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { EngieClient } from '../../src/engie/client.js';
import { registerHandlers } from '../../src/handlers.js';
import { EngieService } from '../../src/service.js';
import { Store } from '../../src/store.js';
import { refreshWidgets } from '../../src/widgets.js';
import { createFakeEngie } from './fakeEngie.js';
import { CONFIG } from './setup.js';

export async function startApp(t, { mfa = null, config = CONFIG } = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'engie-app-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const engie = createFakeEngie({ mfa });
  const gladys = createFakeGladys({ config });
  const service = new EngieService(gladys, {
    client: new EngieClient({ fetch: engie.fetch }),
    store: new Store(dataDir),
    onRefreshed: () => refreshWidgets(gladys),
  });
  t.after(() => service.stop());
  registerHandlers(gladys, service);
  await gladys.connect(); // runs the 'connected' handler: the service starts
  return { gladys, engie, service };
}
