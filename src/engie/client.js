// -----------------------------------------------------------------------------
// Client of the Engie customer area (ENGIE Particuliers, France).
//
// Engie publishes no public API: this client talks to the backends of the
// official mobile app, like the Home Assistant integration this one reproduces
// (`ha-engie` and its Python client `ha-engie-api`). The login goes through
// Engie's Okta identity provider (password, then a verification code when
// Engie asks for one), the session is an OAuth access token renewed with its
// refresh token, so the code is only typed once.
//
// Every network call goes through the injected `fetch`, so the tests replay
// recorded answers and never touch the network.
//
// Never log a token, a password or a cookie value: the logs of the container
// are shown in Gladys and pasted in forum posts.
// -----------------------------------------------------------------------------

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { ApiError, AuthenticationError, MfaRequiredError } from './errors.js';

export const OKTA_ORG = 'https://identite-prd.engie.fr';
export const API_BASE = 'https://particuliers.engie.fr';
export const OIDC_DISCOVERY =
  'https://api.dgp.engie.fr/oauth/v1/authorize/.well-known/openid-configuration';
// Public identifier of the mobile app on Engie's identity provider (a public
// OAuth client: there is no secret).
const CLIENT_ID = '5xpLtGiEUhB5tkv8hjPASrfodOyAPOGJ';
const REDIRECT_URI = 'engie:/loginCallback';
const CUSTOM_SCHEME = 'engie:';
const SCOPES = 'openid profile offline_access idb2c apihour:read apihour:write';
const USER_AGENT = 'Mozilla/10.28.0 (Linux; Android 14; Pixel 8 Build/AP2A)';
const REQUEST_TIMEOUT_MS = 30_000;
// Renew the access token a minute before it expires.
const TOKEN_MARGIN_MS = 60_000;
const MAX_REDIRECTS = 8;

// Second factors whose code is only sent once asked for (the others, an
// authenticator app, already show one).
const OUT_OF_BAND_FACTORS = new Set(['sms', 'email', 'call']);

export const HISTORY_PATHS = {
  'electricity:month': '/dvmobile-ws/api/private/maConso/v7/histoElecMois',
  'gas:month': '/dvmobile-ws/api/private/maConso/v7/histoGazMois',
  'electricity:day': '/dvmobile-ws/api/private/maConso/v3/histoElecJours',
  'gas:day': '/dvmobile-ws/api/private/maConso/v3/histoGazJours',
};

const base64url = (buffer) => buffer.toString('base64url');

/** A second factor as the integration shows it: never the full phone number. */
export function describeFactor(factor) {
  const profile = factor?.profile ?? {};
  return {
    id: String(factor?.id ?? ''),
    type: String(factor?.factorType ?? '').toLowerCase(),
    destination: String(profile.phoneNumber ?? profile.email ?? ''),
  };
}

export function factorNeedsChallenge(factor) {
  return OUT_OF_BAND_FACTORS.has(String(factor?.type ?? '').toLowerCase());
}

// -----------------------------------------------------------------------------
// Minimal cookie jar: the mobile API reads the access token and a client id
// from cookies, and the identity provider keeps its login state in cookies
// across the authorize redirects.
// -----------------------------------------------------------------------------
export class CookieJar {
  constructor() {
    this.cookies = [];
  }

  set(host, name, value, { domain, hostOnly = true } = {}) {
    const cookieDomain = (domain ?? host).replace(/^\./, '').toLowerCase();
    this.cookies = this.cookies.filter((c) => !(c.name === name && c.domain === cookieDomain));
    if (value !== null) {
      this.cookies.push({ name, value, domain: cookieDomain, hostOnly });
    }
  }

  /** Store the `Set-Cookie` headers of a response to `url`. */
  store(url, response) {
    const host = new URL(url).hostname.toLowerCase();
    const headers = response.headers;
    const lines =
      typeof headers?.getSetCookie === 'function'
        ? headers.getSetCookie()
        : (headers?.raw?.() ?? []);
    for (const line of lines) {
      const [pair, ...attributes] = line.split(';');
      const index = pair.indexOf('=');
      if (index <= 0) {
        continue;
      }
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      let domain;
      let expired = false;
      for (const attribute of attributes) {
        const [key, ...rest] = attribute.split('=');
        const attrName = key.trim().toLowerCase();
        const attrValue = rest.join('=').trim();
        if (attrName === 'domain' && attrValue) {
          domain = attrValue;
        } else if (attrName === 'max-age' && Number(attrValue) <= 0) {
          expired = true;
        } else if (attrName === 'expires' && Date.parse(attrValue) < Date.now()) {
          expired = true;
        }
      }
      this.set(host, name, expired ? null : value, { domain, hostOnly: domain === undefined });
    }
  }

  /** The `Cookie` header to send to `url`, or undefined. */
  header(url) {
    const host = new URL(url).hostname.toLowerCase();
    const matching = this.cookies.filter(
      (c) => c.domain === host || (!c.hostOnly && host.endsWith(`.${c.domain}`)),
    );
    return matching.length > 0 ? matching.map((c) => `${c.name}=${c.value}`).join('; ') : undefined;
  }
}

export class EngieClient {
  /**
   * @param {{ fetch?: typeof fetch }} [options]
   */
  constructor({ fetch: fetchImpl = globalThis.fetch } = {}) {
    this.fetch = fetchImpl;
    this.jar = new CookieJar();
    this.session = null;
    this.oidc = null;
    this.clientCookieReady = false;
  }

  get loggedIn() {
    return Boolean(this.session?.access_token);
  }

  /** The session to persist (in /data) so the code is not asked again. */
  getSession() {
    return this.session ? { ...this.session } : null;
  }

  /** Reuse a session saved by a previous run. */
  restoreSession(session) {
    if (!session?.access_token && !session?.refresh_token) {
      throw new AuthenticationError('No saved session', 'session_expired');
    }
    this.session = {
      access_token: String(session.access_token ?? ''),
      refresh_token: String(session.refresh_token ?? ''),
      expires_at: Number(session.expires_at ?? 0),
    };
    this.clientCookieReady = false;
  }

  logout() {
    this.session = null;
    this.jar = new CookieJar();
    this.clientCookieReady = false;
  }

  // --- Login ------------------------------------------------------------------

  /**
   * Log in with the credentials of the customer area. Resolves once logged
   * in; throws MfaRequiredError when Engie asks for a verification code (its
   * `pending` state is then passed to sendCode / verifyCode).
   */
  async login(email, password) {
    this.logout();
    const data = await this.authn('/api/v1/authn', {
      username: email,
      password,
      options: { multiOptionalFactorEnroll: true, warnBeforePasswordExpired: true },
    });
    await this.finishAuthn(data);
  }

  /**
   * Ask Engie to send the verification code (SMS, e-mail or call). A code
   * read in an authenticator app needs no sending.
   * @returns {Promise<object>} the updated pending state
   */
  async sendCode(pending, factorId) {
    const factor = pickFactor(pending, factorId);
    if (!factorNeedsChallenge(factor)) {
      return pending;
    }
    const data = await this.authn(`/api/v1/authn/factors/${encodeURIComponent(factor.id)}/verify`, {
      stateToken: pending.stateToken,
    });
    const status = String(data.status ?? '');
    if (status !== 'MFA_CHALLENGE' && status !== 'MFA_REQUIRED') {
      throw new AuthenticationError(`Unexpected answer when sending the code (${status})`);
    }
    return pendingFrom(data, pending, factor.id);
  }

  /** Finish the login with the code the user received. */
  async verifyCode(pending, code, factorId) {
    const factor = pickFactor(pending, factorId);
    const data = await this.authn(`/api/v1/authn/factors/${encodeURIComponent(factor.id)}/verify`, {
      stateToken: pending.stateToken,
      passCode: String(code).trim(),
    });
    if (data.status === 'MFA_CHALLENGE') {
      throw new AuthenticationError('The verification code was refused', 'invalid_code');
    }
    await this.finishAuthn(data);
  }

  async finishAuthn(data) {
    const status = String(data.status ?? '');
    if (status === 'SUCCESS') {
      if (!data.sessionToken) {
        throw new AuthenticationError('Login succeeded without a session token');
      }
      await this.exchangeSessionToken(String(data.sessionToken));
      return;
    }
    if (status === 'MFA_REQUIRED' || status === 'MFA_CHALLENGE') {
      throw new MfaRequiredError(pendingFrom(data));
    }
    if (status === 'LOCKED_OUT') {
      throw new AuthenticationError('The Engie account is locked', 'locked_out');
    }
    if (status === 'PASSWORD_EXPIRED') {
      throw new AuthenticationError('The Engie password has expired', 'password_expired');
    }
    throw new AuthenticationError(`Unexpected login status (${status || 'none'})`);
  }

  async authn(path, body) {
    const url = `${OKTA_ORG}${path}`;
    const response = await this.request(url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = await readJson(response);
    if (response.status === 401) {
      throw new AuthenticationError('Wrong e-mail or password', 'invalid_credentials');
    }
    if (response.status === 403 && path.includes('/factors/')) {
      throw new AuthenticationError('The verification code was refused', 'invalid_code');
    }
    if (response.status >= 400) {
      const summary = payload?.errorSummary ?? payload?.errorCode ?? '';
      throw new AuthenticationError(`Login refused (${response.status}) ${summary}`.trim());
    }
    return payload ?? {};
  }

  async provider() {
    if (!this.oidc) {
      const response = await this.request(OIDC_DISCOVERY, {
        headers: { Accept: 'application/json' },
      });
      if (response.status >= 400) {
        throw new AuthenticationError(`OpenID discovery failed (${response.status})`);
      }
      this.oidc = await readJson(response);
    }
    return this.oidc;
  }

  // The app's native flow: the session token opens an authorization-code
  // request with PKCE, whose redirect to the app's custom scheme carries the
  // code. It is followed by hand, the custom scheme cannot be fetched.
  async exchangeSessionToken(sessionToken) {
    const oidc = await this.provider();
    const verifier = base64url(randomBytes(48));
    const challenge = base64url(createHash('sha256').update(verifier).digest());
    const state = base64url(randomBytes(24));
    const url = new URL(oidc.authorization_endpoint);
    url.search = new URLSearchParams({
      client_id: CLIENT_ID,
      response_type: 'code',
      scope: SCOPES,
      redirect_uri: REDIRECT_URI,
      sessionToken,
      state,
      nonce: base64url(randomBytes(24)),
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();

    let current = url.toString();
    let location = '';
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await this.request(current, { redirect: 'manual' });
      location = response.headers.get('location') ?? '';
      if (!location || location.startsWith(CUSTOM_SCHEME) || response.status < 300) {
        break;
      }
      current = new URL(location, current).toString();
    }
    if (!location.startsWith(CUSTOM_SCHEME)) {
      throw new AuthenticationError('The login did not return an authorization code');
    }
    const query = new URLSearchParams(location.slice(location.indexOf('?') + 1));
    if (query.get('error')) {
      throw new AuthenticationError(`Authorization refused: ${query.get('error')}`);
    }
    if (query.get('state') && query.get('state') !== state) {
      throw new AuthenticationError('Authorization state mismatch');
    }
    const code = query.get('code');
    if (!code) {
      throw new AuthenticationError('The login did not return an authorization code');
    }
    await this.tokenRequest({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code,
      code_verifier: verifier,
    });
  }

  async refreshTokens() {
    if (!this.session?.refresh_token) {
      throw new AuthenticationError('The Engie session has expired', 'session_expired');
    }
    await this.tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: this.session.refresh_token,
      client_id: CLIENT_ID,
      scope: SCOPES,
    });
  }

  async tokenRequest(form) {
    const oidc = await this.provider();
    const response = await this.request(oidc.token_endpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(form).toString(),
    });
    const payload = await readJson(response);
    if (response.status >= 400 || !payload?.access_token) {
      // A refused refresh token is a lost session: the user logs in again.
      throw new AuthenticationError(
        `Token request refused (${response.status})`,
        form.grant_type === 'refresh_token' ? 'session_expired' : 'authentication_failed',
      );
    }
    const expiresIn = Number(payload.expires_in);
    this.session = {
      access_token: String(payload.access_token),
      refresh_token: String(payload.refresh_token ?? this.session?.refresh_token ?? ''),
      expires_at: Number.isFinite(expiresIn) && expiresIn > 0 ? Date.now() + expiresIn * 1000 : 0,
    };
    this.clientCookieReady = false;
  }

  // --- Customer area API ------------------------------------------------------

  async ensureSession() {
    if (!this.session) {
      throw new AuthenticationError('Not logged in to Engie', 'session_expired');
    }
    const expired =
      !this.session.access_token ||
      (this.session.expires_at > 0 && this.session.expires_at - TOKEN_MARGIN_MS <= Date.now());
    if (expired) {
      await this.refreshTokens();
    }
    if (!this.clientCookieReady) {
      // The API answers "client unknown" without the client id cookie the app
      // creates once per session.
      await this.apiRequest('POST', '/digital-common-ws/api-management/creation-cookie', {
        demandeur: 'PARTICULIERS_ANDROID',
        skipSession: true,
      });
      this.clientCookieReady = true;
    }
  }

  async apiRequest(
    method,
    path,
    { params, demandeur = 'MOBILE_ANDROID', skipSession, retried } = {},
  ) {
    if (!skipSession) {
      await this.ensureSession();
    }
    const url = new URL(path, API_BASE);
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
    // The mobile API reads the access token from a cookie too.
    this.jar.set(url.hostname, 'access_token', this.session.access_token);
    const response = await this.request(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${this.session.access_token}`,
        Accept: '*/*',
        'Content-Type': 'application/json',
        'X-Correlation-ID': randomUUID(),
        demandeur,
      },
    });
    if (response.status === 401) {
      if (!retried && this.session?.refresh_token) {
        await this.refreshTokens();
        return this.apiRequest(method, path, { params, demandeur, skipSession, retried: true });
      }
      throw new AuthenticationError('The Engie session has expired', 'session_expired');
    }
    if (response.status >= 400) {
      const payload = await readJson(response);
      throw new ApiError(response.status, String(payload?.message ?? payload?.error ?? ''));
    }
    return readJson(response);
  }

  async apiJson(path, params) {
    const payload = await this.apiRequest('GET', path, { params });
    return payload && typeof payload === 'object' ? payload : {};
  }

  /** Business partners, their contract accounts and the energy contracts. */
  getAccount() {
    return this.apiJson('/dvmobile-ws/api/private/espaceClient/v2/getInfoUsers');
  }

  /** Cookies the app sets before reading the consumption of an account. */
  selectAccount({ refBp, accountNumber, personId }) {
    const host = new URL(API_BASE).hostname;
    this.jar.set(host, 'Cel_Cc', accountNumber || null);
    this.jar.set(host, 'Cel_Bp', refBp || null);
    this.jar.set(host, 'idPersonne', personId || null);
  }

  getMeterReadings(refBp, accountNumber) {
    return this.apiJson('/dvmobile-ws/api/private/releve/recupererDonneesReleveV2', {
      refBP: refBp,
      compteContrat: accountNumber,
    });
  }

  getEcoGestures(refBp, accountNumber, personId) {
    return this.apiJson('/dvmobile-ws/api/private/maConso/v2/ecoGestesDynamiques', {
      refBP: refBp,
      compteContrat: accountNumber,
      idPersonne: personId,
    });
  }

  getEstimation(energy, refBp, accountNumber) {
    const path =
      energy === 'gas'
        ? '/dvmobile-ws/api/private/maConso/v2/estimationConsoGazMois'
        : '/dvmobile-ws/api/private/maConso/v2/estimationConsoElecMois';
    return this.apiJson(path, { refBP: refBp, compteContrat: accountNumber });
  }

  /**
   * Consumption history of one energy, `day` or `month` rows between two
   * instants (milliseconds).
   */
  getHistory(energy, granularity, { refBp, accountNumber, postalCode, start, end, communicant }) {
    const path = HISTORY_PATHS[`${energy}:${granularity}`];
    if (!path) {
      throw new ApiError(400, `No ${granularity} history for ${energy}`);
    }
    return this.apiJson(path, {
      refBP: refBp,
      compteContrat: accountNumber,
      startDate: start,
      endDate: end,
      communicant: granularity === 'month' ? String(communicant !== false) : undefined,
      codePostal: postalCode,
    });
  }

  getInvoices(refBp, accountNumber) {
    return this.apiJson('/dvmobile-ws/api/private/infolistefacture/listeFacture', {
      refBP: refBp,
      compteContrat: accountNumber,
    });
  }

  getBalance(refBp, accountNumber) {
    return this.apiJson('/dvmobile-ws/api/private/facture/soldeApayerV2', {
      refBP: refBp,
      compteContrat: accountNumber,
    });
  }

  // --- HTTP -------------------------------------------------------------------

  async request(url, { headers = {}, ...init } = {}) {
    const cookie = this.jar.header(url);
    const response = await this.fetch(url, {
      redirect: 'manual',
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        ...headers,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    this.jar.store(url, response);
    return response;
  }
}

function pendingFrom(data, previous = {}, factorId) {
  const embedded = data._embedded ?? {};
  let factors = Array.isArray(embedded.factors) ? embedded.factors.map(describeFactor) : [];
  if (embedded.factor) {
    const single = describeFactor(embedded.factor);
    factors = [single, ...factors.filter((f) => f.id !== single.id)];
  }
  if (factors.length === 0) {
    factors = previous.factors ?? [];
  }
  return {
    stateToken: String(data.stateToken ?? previous.stateToken ?? ''),
    factorId: factorId ?? previous.factorId ?? factors[0]?.id ?? '',
    factors,
  };
}

function pickFactor(pending, factorId) {
  const wanted = factorId ?? pending?.factorId;
  const factor = pending?.factors?.find((f) => f.id === wanted) ?? pending?.factors?.[0];
  if (!pending?.stateToken || !factor) {
    throw new AuthenticationError('No login waiting for a code: log in again', 'no_pending_login');
  }
  return factor;
}

async function readJson(response) {
  const text = await response.text();
  if (!text) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
