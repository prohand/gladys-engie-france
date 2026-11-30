// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (manifest
// `actions`), keyed by their `key`. index.js registers each one with
// `gladys.onAction(key, ...)`; the resolved message is shown under the button.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { AuthenticationError } from './engie/errors.js';
import { TEXTS, authMessage, pricesMessage, refreshedMessage } from './messages.js';

const logger = createLogger({ name: 'actions' });

export const ACTION_KEYS = {
  LOGIN: 'login',
  VERIFY_CODE: 'verify_code',
  REFRESH: 'refresh',
  SHOW_PRICES: 'show_prices',
  LOGOUT: 'logout',
};

// A refresh that fails on the session says so in words, not as an error.
async function withSession(call) {
  try {
    return await call();
  } catch (err) {
    if (err instanceof AuthenticationError) {
      return authMessage(err.code);
    }
    logger.error('Engie action failed', err);
    return TEXTS.refreshFailed;
  }
}

/** @type {Record<string, (service: import('./service.js').EngieService, fields: object) => Promise<object>>} */
export const ACTIONS = {
  [ACTION_KEYS.LOGIN]: (service) => service.connect(),

  [ACTION_KEYS.VERIFY_CODE]: (service, fields) => service.verifyCode(String(fields.code ?? '')),

  [ACTION_KEYS.REFRESH]: (service) =>
    withSession(async () => refreshedMessage(await service.refresh({ emitEvents: false }))),

  [ACTION_KEYS.SHOW_PRICES]: (service) =>
    withSession(async () => pricesMessage(await service.getSnapshot())),

  [ACTION_KEYS.LOGOUT]: (service) => service.logout(),
};
