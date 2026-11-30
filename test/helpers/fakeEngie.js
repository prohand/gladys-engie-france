// -----------------------------------------------------------------------------
// A fake Engie backend for the tests: a `fetch` replacement that answers like
// the identity provider and the customer area API, from in-memory data. No
// test ever touches the network.
// -----------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

const parisDate = (instant) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);

/** The French date `offset` days from now (negative: in the past). */
export function dayOffset(offset, now = new Date()) {
  return parisDate(new Date(now.getTime() + offset * DAY_MS));
}

export const ACCOUNT_NUMBER = '300000000001';
export const ELEC_ID = 'ELEC-0001';
export const GAS_ID = 'GAZ-0001';

/** Data of a customer with an Elec Car contract and a gas contract. */
export function defaultData(now = new Date()) {
  // Days 6 to 2 days ago, plus today (partial, to be left out): far enough in
  // the past to be elapsed for the fake Gladys whatever the hour.
  const elecDays = [-6, -5, -4, -3, -2, 0].map((offset, i) => ({
    dateDebut: dayOffset(offset, now),
    conso: String(8 + i),
    consoEuroTTC: String((8 + i) * 0.2),
  }));
  const gasDays = [-6, -5, -4, -3, -2].map((offset, i) => ({
    dateDebut: dayOffset(offset, now),
    conso: 30 + i,
    consoEuroTTC: (30 + i) * 0.1,
  }));
  return {
    account: {
      infosUsers: [
        {
          refBP: '1000000001',
          idPersonne: 'P-1',
          listeCC: [
            {
              numeroCC: ACCOUNT_NUMBER,
              adresse: { nVoie: '1', libelleVoie: 'rue de la Paix', cp: '75002', ville: 'Paris' },
              listeContrat: [
                {
                  id: ELEC_ID,
                  type: 'ELEC',
                  typeEnergie: 'ELECTRICITE',
                  libelle: 'Elec Car',
                  puissance: '9',
                  typeComptage: 'HP/HC',
                  statut: 'ACTIF',
                },
                { id: GAS_ID, type: 'GAZ', libelle: 'Gaz Référence', statut: 'ACTIF' },
              ],
            },
          ],
        },
      ],
    },
    readings: { contratElec: { compteurCommuniquant: true }, contratGaz: {} },
    estimationElec: {
      cadrans: [
        { HP: { prixKwh: 0.25, prixMois: '2026-10' } },
        {
          HP: { prixKwh: 0.2668, prixMois: '2026-11' },
          HC: { prixKwh: 0.1518, prixMois: '2026-11' },
        },
      ],
    },
    estimationGas: { prixKwh: 0.1123, prixMois: '2026-11' },
    eco: { prixKwh: 0.2 },
    monthly: {
      electricity: {
        historiquesElec: [
          { dateFin: dayOffset(-40, now), conso: 300, consoEuroTTC: 60, abonnementTTC: 15.5 },
          { dateFin: dayOffset(-10, now), conso: 280, consoEuroTTC: 56, abonnementTTC: 16.25 },
        ],
      },
      gas: {
        historiquesGaz: [
          { dateFin: dayOffset(-10, now), conso: 900, consoEuroTTC: 99, abonnementTTC: 21 },
        ],
      },
    },
    daily: { electricity: { historiquesElec: elecDays }, gas: { historiquesGaz: gasDays } },
    invoices: {
      listeFactures: [
        {
          numeroFacture: 'F-1',
          dateFacture: dayOffset(-60, now),
          montantTTC: '80.10',
          statutPaiement: 'PAYE',
        },
      ],
      derniereFacture: {
        numeroFacture: 'F-2',
        dateFacture: dayOffset(-30, now),
        dateEcheance: dayOffset(-15, now),
        montantTTC: '95.40',
      },
    },
    balance: { solde: '42.5', dateProchaineFacture: dayOffset(30, now), energieCoupee: 'false' },
  };
}

function json(body, { status = 200, headers = {} } = {}) {
  const h = new Headers({ 'content-type': 'application/json' });
  for (const [name, value] of Object.entries(headers)) {
    if (Array.isArray(value)) {
      value.forEach((v) => h.append(name, v));
    } else {
      h.set(name, value);
    }
  }
  return new Response(JSON.stringify(body), { status, headers: h });
}

/**
 * Build the fake backend.
 * @param {{ mfa?: 'sms' | 'totp' | null, password?: string, data?: object }} [options]
 */
export function createFakeEngie({ mfa = null, password = 'secret', data = defaultData() } = {}) {
  const state = {
    data,
    requests: [],
    codesSent: 0,
    accessTokens: new Set(),
    refreshTokens: new Set(),
    tokenCounter: 0,
    // Paths answering an error status, e.g. { '/facture/soldeApayerV2': 403 }.
    failures: {},
    revokeAll() {
      this.accessTokens.clear();
      this.refreshTokens.clear();
    },
    expireAccessTokens() {
      this.accessTokens.clear();
    },
  };

  const issueTokens = () => {
    state.tokenCounter += 1;
    const access = `access-${state.tokenCounter}`;
    const refresh = `refresh-${state.tokenCounter}`;
    state.accessTokens.add(access);
    state.refreshTokens.add(refresh);
    return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: 'Bearer' };
  };

  const factor =
    mfa === 'sms'
      ? { id: 'sms-factor', factorType: 'sms', profile: { phoneNumber: '+33 6 XX XX XX 12' } }
      : { id: 'totp-factor', factorType: 'token:software:totp', profile: {} };

  async function fetchImpl(url, init = {}) {
    const u = new URL(url);
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? init.body : '';
    state.requests.push({ method, url: u.toString(), headers: init.headers ?? {} });

    // --- Identity provider ---------------------------------------------------
    if (u.hostname === 'identite-prd.engie.fr' && u.pathname === '/api/v1/authn') {
      const credentials = JSON.parse(body);
      if (credentials.password !== password) {
        return json(
          { errorCode: 'E0000004', errorSummary: 'Authentication failed' },
          { status: 401 },
        );
      }
      if (mfa) {
        return json({
          status: 'MFA_REQUIRED',
          stateToken: 'state-1',
          _embedded: { factors: [factor] },
        });
      }
      return json({ status: 'SUCCESS', sessionToken: 'session-token' });
    }
    if (u.hostname === 'identite-prd.engie.fr' && u.pathname.startsWith('/api/v1/authn/factors/')) {
      const payload = JSON.parse(body);
      if (payload.passCode === undefined) {
        state.codesSent += 1;
        return json({ status: 'MFA_CHALLENGE', stateToken: 'state-2', _embedded: { factor } });
      }
      if (payload.passCode !== '123456') {
        return json({ errorCode: 'E0000068', errorSummary: 'Invalid Passcode' }, { status: 403 });
      }
      return json({ status: 'SUCCESS', sessionToken: 'session-token-mfa' });
    }
    if (
      u.hostname === 'api.dgp.engie.fr' &&
      u.pathname.endsWith('/.well-known/openid-configuration')
    ) {
      return json({
        authorization_endpoint: 'https://api.dgp.engie.fr/oauth/v1/authorize',
        token_endpoint: 'https://api.dgp.engie.fr/oauth/v1/token',
      });
    }
    if (u.hostname === 'api.dgp.engie.fr' && u.pathname === '/oauth/v1/authorize') {
      // One hop through the identity provider, which sets a cookie, then the
      // redirect to the app's custom scheme carrying the code.
      return new Response(null, {
        status: 302,
        headers: {
          location: `https://api.dgp.engie.fr/oauth/v1/authorize/resume?state=${u.searchParams.get('state')}`,
          'set-cookie': 'idp-session=abc; Domain=.engie.fr; Path=/',
        },
      });
    }
    if (u.hostname === 'api.dgp.engie.fr' && u.pathname === '/oauth/v1/authorize/resume') {
      const cookie = init.headers?.Cookie ?? '';
      if (!cookie.includes('idp-session=abc')) {
        return json({ error: 'no session cookie' }, { status: 400 });
      }
      return new Response(null, {
        status: 302,
        headers: {
          location: `engie:/loginCallback?code=the-code&state=${u.searchParams.get('state')}`,
        },
      });
    }
    if (u.hostname === 'api.dgp.engie.fr' && u.pathname === '/oauth/v1/token') {
      const form = new URLSearchParams(body);
      if (form.get('grant_type') === 'authorization_code' && form.get('code') === 'the-code') {
        return json(issueTokens());
      }
      if (
        form.get('grant_type') === 'refresh_token' &&
        state.refreshTokens.has(form.get('refresh_token'))
      ) {
        return json(issueTokens());
      }
      return json({ error: 'invalid_grant' }, { status: 400 });
    }

    // --- Customer area API ---------------------------------------------------
    if (u.hostname === 'particuliers.engie.fr') {
      const token = (init.headers?.Authorization ?? '').replace('Bearer ', '');
      if (!state.accessTokens.has(token)) {
        return json({ message: 'Acces Token not exist' }, { status: 401 });
      }
      const path = u.pathname;
      if (path === '/digital-common-ws/api-management/creation-cookie') {
        return json({}, { headers: { 'set-cookie': 'client_id=xyz; Path=/' } });
      }
      const cookie = init.headers?.Cookie ?? '';
      if (!cookie.includes('client_id=xyz')) {
        return json({ message: 'client unknown' }, { status: 403 });
      }
      for (const [suffix, status] of Object.entries(state.failures)) {
        if (path.endsWith(suffix)) {
          return json({ message: 'failure' }, { status });
        }
      }
      const d = state.data;
      const routes = {
        '/dvmobile-ws/api/private/espaceClient/v2/getInfoUsers': d.account,
        '/dvmobile-ws/api/private/releve/recupererDonneesReleveV2': d.readings,
        '/dvmobile-ws/api/private/maConso/v2/ecoGestesDynamiques': d.eco,
        '/dvmobile-ws/api/private/maConso/v2/estimationConsoElecMois': d.estimationElec,
        '/dvmobile-ws/api/private/maConso/v2/estimationConsoGazMois': d.estimationGas,
        '/dvmobile-ws/api/private/maConso/v7/histoElecMois': d.monthly.electricity,
        '/dvmobile-ws/api/private/maConso/v7/histoGazMois': d.monthly.gas,
        '/dvmobile-ws/api/private/maConso/v3/histoElecJours': d.daily.electricity,
        '/dvmobile-ws/api/private/maConso/v3/histoGazJours': d.daily.gas,
        '/dvmobile-ws/api/private/infolistefacture/listeFacture': d.invoices,
        '/dvmobile-ws/api/private/facture/soldeApayerV2': d.balance,
      };
      if (path in routes) {
        return json(routes[path] ?? {});
      }
      return json({ message: 'not found' }, { status: 404 });
    }
    throw new Error(`Unexpected request in a test: ${method} ${url}`);
  }

  return { fetch: fetchImpl, state };
}
