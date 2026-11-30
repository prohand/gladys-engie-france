// -----------------------------------------------------------------------------
// SDK wiring: every handler of the integration, registered on the Gladys
// client before connect(). Kept out of index.js so the tests run the very same
// wiring against the SDK's fake Gladys.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './actions.js';
import { buildDiscoveredDevices } from './devices/index.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS } from './widgets.js';

const logger = createLogger({ name: 'handlers' });

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {import('./service.js').EngieService} service
 */
export function registerHandlers(gladys, service) {
  // --- Discovery: Gladys asks for the list of devices ------------------------
  // The devices come from the Engie account: re-publish the last read, or
  // read the account when none is known yet.
  gladys.onScanRequest(async () => {
    logger.info('onScanRequest -> publishing the Engie devices');
    if (service.snapshot) {
      await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, service.snapshot));
    } else {
      await service.refresh().catch(() => {});
    }
  });

  // --- A device was added: publish its history right away --------------------
  // Gladys drops the states of a device that does not exist yet, so the dated
  // consumption waits for this moment.
  gladys.onDeviceCreated(async () => {
    if (service.snapshot) {
      await service.publish(service.snapshot);
    }
  });

  // --- Manifest actions: buttons of the Configuration screen -----------------
  for (const [key, handler] of Object.entries(ACTIONS)) {
    gladys.onAction(key, (fields) => handler(service, fields));
  }

  // --- Scene actions ---------------------------------------------------------
  // Scene TRIGGERS need no handler: the service fires them (src/events.js).
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(service, fields));
  }

  // --- Dashboard widgets -----------------------------------------------------
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(service, request));
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(service, { actionKey, params, settings }),
    );
  }

  // --- Configuration updated by the user -------------------------------------
  gladys.onConfigUpdated(async (config) => {
    logger.info('onConfigUpdated -> restarting the Engie service');
    await service.start(config);
  });

  // --- Connection lifecycle --------------------------------------------------
  // Every (re)connection re-reads the configuration and the account.
  gladys.on('connected', async () => {
    try {
      await service.start(await gladys.getConfig());
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
      await gladys
        .setConnectionStatus(false, {
          en: 'Initialization failed, check the integration logs.',
          fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
          de: 'Die Initialisierung ist fehlgeschlagen, prüfe die Logs der Integration.',
          es: 'La inicialización ha fallado, consulte los registros de la integración.',
        })
        .catch(() => {});
    }
  });
}
