// -----------------------------------------------------------------------------
// Entry point of the Engie France integration for Gladys.
//
// Role of this file: start the SDK and the Engie service. It holds no logic:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the handlers BEFORE connect() (src/handlers.js);
//   3. connects: the 'connected' handler starts the Engie service.
//
// Environment variables provided by the Gladys supervisor to the container:
//   - GLADYS_HOST_API_URL         (host API URL)
//   - GLADYS_INTEGRATION_TOKEN    (integration-scoped JWT)
//   - GLADYS_INTEGRATION_SELECTOR (integration identifier)
// The SDK reads them: `new GladysIntegration()` is enough. DATA_DIR (default
// /data, the only writable volume) is where the Engie session is kept.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { registerHandlers } from './src/handlers.js';
import { EngieService } from './src/service.js';
import { refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();
const service = new EngieService(gladys, { onRefreshed: () => refreshWidgets(gladys) });

registerHandlers(gladys, service);

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  service.stop();
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Engie France integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
