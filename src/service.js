// -----------------------------------------------------------------------------
// The Engie service: login, periodic read of the customer account, and
// publication of what it reads to Gladys (devices, states, dated consumption,
// scene events, widget nudges).
//
// One instance lives for the whole container; index.js wires it to the SDK.
// Everything it needs is injected, so the tests drive it with the SDK's fake
// Gladys, a fake `fetch` and a temporary data directory.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { hasCredentials, normalizeConfig } from './config.js';
import {
  buildDiscoveredDevices,
  contractIds,
  currentStates,
  dailyStates,
  electricityConsumption,
} from './devices/index.js';
import { CONTRACT_FEATURES } from './devices/common.js';
import { EngieClient } from './engie/client.js';
import { AuthenticationError, MfaRequiredError } from './engie/errors.js';
import { ENERGIES, fetchSnapshot } from './engie/snapshot.js';
import { SCENE_TRIGGERS, detectEvents } from './events.js';
import { TEXTS, authMessage, codeSentMessage, connectedMessage } from './messages.js';
import { Store } from './store.js';

const logger = createLogger({ name: 'engie-service' });

const HOUR_MS = 60 * 60 * 1000;
// Gladys accepts at most 100 states per request.
const STATES_PER_REQUEST = 100;
const STORE_KEYS = { SESSION: 'session', MARKERS: 'markers', PUBLISHED_DAYS: 'publishedDays' };

export const STATUS = {
  DISCONNECTED: 'disconnected',
  CONNECTED: 'connected',
  CODE_REQUIRED: 'code_required',
  ERROR: 'error',
};

export class EngieService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {{ client?: EngieClient, store?: Store, now?: () => Date, onRefreshed?: () => void }} [options]
   */
  constructor(
    gladys,
    { client = new EngieClient(), store = new Store(), now = () => new Date(), onRefreshed } = {},
  ) {
    this.gladys = gladys;
    this.client = client;
    this.store = store;
    this.now = now;
    this.onRefreshed = onRefreshed ?? (() => {});
    this.config = normalizeConfig();
    this.snapshot = null;
    this.status = STATUS.DISCONNECTED;
    this.statusMessage = null;
    this.pending = null;
    this.timer = null;
    this.running = null;
    this.publishing = null;
    this.lastPublishedDevices = null;
  }

  // --- Lifecycle --------------------------------------------------------------

  /**
   * (Re)start with a configuration: reuse the saved session, else log in
   * with the credentials. A login that needs a code waits for the user (the
   * "Log in" action): a restart never sends an SMS by itself.
   */
  async start(config) {
    this.config = normalizeConfig(config);
    const session = await this.store.get(STORE_KEYS.SESSION);
    if (session?.email !== undefined && session.email !== this.config.email) {
      // Another Engie account: the session and the markers were the old one's.
      await this.forget();
    }
    this.schedule();
    if (!this.client.loggedIn) {
      const saved = await this.store.get(STORE_KEYS.SESSION);
      if (saved) {
        this.client.restoreSession(saved);
      } else if (hasCredentials(this.config)) {
        try {
          await this.login();
        } catch (err) {
          await this.handleAuthError(err, { emitEvents: false });
          return;
        }
      } else {
        await this.setStatus(STATUS.DISCONNECTED, TEXTS.missingCredentials);
        return;
      }
    }
    await this.refresh().catch(() => {});
  }

  /** Re-arm the periodic read at the configured interval. */
  schedule() {
    this.stop();
    this.timer = setInterval(() => {
      this.refresh().catch(() => {});
    }, this.config.refresh_hours * HOUR_MS);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async forget() {
    this.client.logout();
    this.pending = null;
    this.snapshot = null;
    this.lastPublishedDevices = null;
    await this.store.clear();
  }

  // --- Login ------------------------------------------------------------------

  async login() {
    this.pending = null;
    await this.client.login(this.config.email, this.config.password);
    await this.saveSession();
  }

  async saveSession() {
    const session = this.client.getSession();
    await this.store.set(
      STORE_KEYS.SESSION,
      session ? { ...session, email: this.config.email } : undefined,
    );
  }

  /**
   * Manifest action "Log in": log in with the configured credentials, and
   * have the verification code sent when Engie asks for one.
   */
  async connect() {
    if (!hasCredentials(this.config)) {
      return TEXTS.missingCredentials;
    }
    try {
      await this.login();
    } catch (err) {
      if (!(err instanceof MfaRequiredError)) {
        await this.handleAuthError(err, { emitEvents: false });
        return authMessage(err.code);
      }
      this.pending = await this.client.sendCode(err.pending);
      await this.setStatus(STATUS.CODE_REQUIRED, TEXTS.codeNeeded);
      const factor = this.pending.factors.find((f) => f.id === this.pending.factorId);
      return codeSentMessage(factor);
    }
    const snapshot = await this.refresh();
    return connectedMessage(snapshot);
  }

  /** Manifest action "Validate the code". */
  async verifyCode(code) {
    if (!this.pending) {
      return authMessage('no_pending_login');
    }
    try {
      await this.client.verifyCode(this.pending, code);
    } catch (err) {
      if (err instanceof AuthenticationError) {
        logger.warn(`Verification code refused (${err.code})`);
        return authMessage(err.code);
      }
      throw err;
    }
    this.pending = null;
    await this.saveSession();
    const snapshot = await this.refresh();
    return connectedMessage(snapshot);
  }

  /** Manifest action "Log out": forget the session (and the markers). */
  async logout() {
    await this.forget();
    await this.setStatus(STATUS.DISCONNECTED, TEXTS.loggedOut);
    return TEXTS.loggedOut;
  }

  // --- Refresh ----------------------------------------------------------------

  /**
   * Read the account and publish it. Concurrent calls share one read.
   * `emitEvents: false` (a refresh asked by a scene) publishes the values but
   * leaves the scene triggers for the next scheduled read: an action never
   * fires an event, or a scene bound to it would loop.
   * @returns {Promise<object>} the snapshot
   */
  refresh({ emitEvents = true } = {}) {
    if (!this.running) {
      this.running = this.doRefresh({ emitEvents }).finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  async doRefresh({ emitEvents }) {
    if (!this.client.loggedIn) {
      const code = this.pending ? 'mfa_required' : 'session_expired';
      await this.setStatus(
        this.pending ? STATUS.CODE_REQUIRED : STATUS.DISCONNECTED,
        hasCredentials(this.config) ? authMessage(code) : TEXTS.missingCredentials,
      );
      throw new AuthenticationError('Not logged in to Engie', code);
    }
    let snapshot;
    try {
      snapshot = await fetchSnapshot(this.client, { now: this.now() });
    } catch (err) {
      if (err instanceof AuthenticationError) {
        await this.handleAuthError(err, { emitEvents });
      } else {
        logger.error('Reading the Engie account failed', err);
        await this.setStatus(STATUS.ERROR, TEXTS.refreshFailed);
      }
      throw err;
    }
    // The access token may have been renewed during the read.
    await this.saveSession();
    this.snapshot = snapshot;
    await this.publish(snapshot);
    if (emitEvents) {
      await this.publishEvents(snapshot);
    }
    await this.setStatus(STATUS.CONNECTED);
    this.onRefreshed();
    logger.info(`Engie account read: ${snapshot.accounts.length} account(s)`);
    return snapshot;
  }

  async handleAuthError(err, { emitEvents }) {
    if (err instanceof MfaRequiredError) {
      this.pending = err.pending;
      await this.setStatus(STATUS.CODE_REQUIRED, TEXTS.codeNeeded);
      return;
    }
    if (!(err instanceof AuthenticationError)) {
      logger.error('Engie login failed', err);
      await this.setStatus(STATUS.ERROR, TEXTS.loginFailed);
      return;
    }
    logger.warn(`Engie authentication lost (${err.code})`);
    const wasConnected = this.status === STATUS.CONNECTED;
    if (err.code === 'session_expired') {
      this.client.logout();
      await this.store.set(STORE_KEYS.SESSION, undefined);
    }
    await this.setStatus(STATUS.DISCONNECTED, authMessage(err.code));
    if (emitEvents && wasConnected) {
      await this.fireEvent(SCENE_TRIGGERS.SESSION_EXPIRED, { reason: err.code });
    }
  }

  async setStatus(status, message) {
    this.status = status;
    this.statusMessage = message ?? null;
    await this.gladys
      .setConnectionStatus(status === STATUS.CONNECTED, message)
      .catch((err) => logger.warn(`Connection status not published: ${err.message}`));
    this.onRefreshed();
  }

  // --- Publication ------------------------------------------------------------

  /** True when the user added this device in Gladys (its states are kept). */
  isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  /**
   * Publish a snapshot. Publications run one after the other: a device added
   * during a read must not publish the same dated states twice.
   */
  publish(snapshot) {
    const run = (this.publishing ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.doPublish(snapshot));
    this.publishing = run;
    return run;
  }

  async doPublish(snapshot) {
    const devices = buildDiscoveredDevices(this.gladys, snapshot);
    const serialized = JSON.stringify(devices);
    if (serialized !== this.lastPublishedDevices) {
      await this.gladys.publishDiscoveredDevices(devices);
      this.lastPublishedDevices = serialized;
    }
    await this.gladys.publishChangedStates(currentStates(this.gladys, snapshot));

    const published = { ...(await this.store.get(STORE_KEYS.PUBLISHED_DAYS)) };
    for (const contract of snapshot.accounts.flatMap((account) => account.contracts)) {
      const ids = contractIds(this.gladys, contract);
      // Gladys drops the states of a device not added yet: they are published
      // once it exists (a device-created event triggers a new read).
      if (!this.isCreated(ids.device) || contract.days.length === 0) {
        continue;
      }
      if (contract.energy === ENERGIES.ELECTRICITY) {
        // Upserted by date: re-sending the window is free and fills the gaps.
        await this.gladys
          .publishEnergyConsumption(
            ids.feature(CONTRACT_FEATURES.CONSUMPTION),
            electricityConsumption(contract),
          )
          .catch((err) =>
            logger.warn(`Consumption of ${contract.id} not published: ${err.message}`),
          );
      }
      const newDays = contract.days.filter(
        (day) => !published[ids.device] || day.date > published[ids.device],
      );
      const states = dailyStates(this.gladys, contract, newDays);
      for (let i = 0; i < states.length; i += STATES_PER_REQUEST) {
        await this.gladys.publishStates(states.slice(i, i + STATES_PER_REQUEST));
      }
      if (newDays.length > 0) {
        published[ids.device] = newDays[newDays.length - 1].date;
      }
    }
    await this.store.set(STORE_KEYS.PUBLISHED_DAYS, published);
  }

  async publishEvents(snapshot) {
    const previous = (await this.store.get(STORE_KEYS.MARKERS)) ?? {};
    const { events, markers } = detectEvents(this.gladys, snapshot, previous);
    for (const event of events) {
      await this.fireEvent(event.key, event.data);
    }
    await this.store.set(STORE_KEYS.MARKERS, markers);
  }

  async fireEvent(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.warn(`Scene event ${key} not published: ${err.message}`);
    }
  }

  // --- Reads for the scene actions and the widget -----------------------------

  /** The snapshot, read first when none is known yet. */
  async getSnapshot() {
    return this.snapshot ?? this.refresh({ emitEvents: false });
  }
}
