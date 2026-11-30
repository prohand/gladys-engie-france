import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CookieJar,
  EngieClient,
  describeFactor,
  factorNeedsChallenge,
} from '../src/engie/client.js';
import { AuthenticationError, MfaRequiredError } from '../src/engie/errors.js';
import { createFakeEngie } from './helpers/fakeEngie.js';

test('login without a second factor ends with a usable session', async () => {
  const engie = createFakeEngie();
  const client = new EngieClient({ fetch: engie.fetch });
  await client.login('me@example.com', 'secret');
  assert.equal(client.loggedIn, true);
  const session = client.getSession();
  assert.equal(session.access_token, 'access-1');
  assert.equal(session.refresh_token, 'refresh-1');
  assert.ok(session.expires_at > Date.now());

  const account = await client.getAccount();
  assert.equal(account.infosUsers[0].refBP, '1000000001');
  // The token travels as a bearer and as a cookie, with the client id cookie.
  const call = engie.state.requests.find((r) => r.url.includes('getInfoUsers'));
  assert.equal(call.headers.Authorization, 'Bearer access-1');
  assert.match(call.headers.Cookie, /access_token=access-1/);
  assert.match(call.headers.Cookie, /client_id=xyz/);
  assert.equal(call.headers.demandeur, 'MOBILE_ANDROID');
});

test('a wrong password is an authentication error', async () => {
  const client = new EngieClient({ fetch: createFakeEngie().fetch });
  await assert.rejects(client.login('me@example.com', 'wrong'), (err) => {
    assert.ok(err instanceof AuthenticationError);
    assert.equal(err.code, 'invalid_credentials');
    return true;
  });
  assert.equal(client.loggedIn, false);
});

test('an SMS second factor is sent on demand, then the code finishes the login', async () => {
  const engie = createFakeEngie({ mfa: 'sms' });
  const client = new EngieClient({ fetch: engie.fetch });
  const err = await client.login('me@example.com', 'secret').catch((e) => e);
  assert.ok(err instanceof MfaRequiredError);
  assert.equal(engie.state.codesSent, 0, 'the password step alone sends no SMS');
  assert.equal(err.pending.factors[0].type, 'sms');

  const pending = await client.sendCode(err.pending);
  assert.equal(engie.state.codesSent, 1);
  assert.equal(pending.stateToken, 'state-2');

  await assert.rejects(client.verifyCode(pending, '000000'), (e) => e.code === 'invalid_code');
  await client.verifyCode(pending, ' 123456 ');
  assert.equal(client.loggedIn, true);
});

test('an authenticator app code needs no sending', async () => {
  const engie = createFakeEngie({ mfa: 'totp' });
  const client = new EngieClient({ fetch: engie.fetch });
  const err = await client.login('me@example.com', 'secret').catch((e) => e);
  const pending = await client.sendCode(err.pending);
  assert.equal(engie.state.codesSent, 0);
  await client.verifyCode(pending, '123456');
  assert.equal(client.loggedIn, true);
});

test('verifying a code without a pending login is refused', async () => {
  const client = new EngieClient({ fetch: createFakeEngie().fetch });
  await assert.rejects(client.verifyCode(null, '123456'), (e) => e.code === 'no_pending_login');
});

test('an expired access token is renewed with the refresh token', async () => {
  const engie = createFakeEngie();
  const client = new EngieClient({ fetch: engie.fetch });
  await client.login('me@example.com', 'secret');
  engie.state.expireAccessTokens();
  const account = await client.getAccount();
  assert.ok(account.infosUsers);
  assert.equal(client.getSession().access_token, 'access-2');
});

test('a session saved by a previous run is restored, and renewed once outdated', async () => {
  const engie = createFakeEngie();
  const first = new EngieClient({ fetch: engie.fetch });
  await first.login('me@example.com', 'secret');
  const saved = { ...first.getSession(), expires_at: Date.now() - 1000 };

  const second = new EngieClient({ fetch: engie.fetch });
  second.restoreSession(saved);
  await second.getAccount();
  assert.equal(second.getSession().access_token, 'access-2', 'renewed before the call');
});

test('a revoked refresh token is a lost session', async () => {
  const engie = createFakeEngie();
  const client = new EngieClient({ fetch: engie.fetch });
  await client.login('me@example.com', 'secret');
  engie.state.revokeAll();
  await assert.rejects(
    client.getAccount(),
    (e) => e instanceof AuthenticationError && e.code === 'session_expired',
  );
});

test('an API call without any session is refused before reaching the network', async () => {
  const engie = createFakeEngie();
  const client = new EngieClient({ fetch: engie.fetch });
  await assert.rejects(client.getAccount(), (e) => e.code === 'session_expired');
  assert.equal(engie.state.requests.length, 0);
  assert.throws(() => client.restoreSession({}), AuthenticationError);
});

test('the cookie jar follows Domain, Max-Age and host-only cookies', () => {
  const jar = new CookieJar();
  const response = (cookies) => ({ headers: { getSetCookie: () => cookies } });
  jar.store(
    'https://a.engie.fr/x',
    response(['shared=1; Domain=.engie.fr; Path=/', 'own=2; Path=/']),
  );
  assert.equal(jar.header('https://b.engie.fr/'), 'shared=1');
  assert.equal(jar.header('https://a.engie.fr/'), 'shared=1; own=2');
  assert.equal(jar.header('https://example.com/'), undefined);
  jar.store('https://a.engie.fr/x', response(['own=; Max-Age=0']));
  assert.equal(jar.header('https://a.engie.fr/'), 'shared=1');
});

test('second factors are described without their secrets', () => {
  const factor = describeFactor({
    id: 'f1',
    factorType: 'SMS',
    profile: { phoneNumber: '+33 6 XX' },
  });
  assert.deepEqual(factor, { id: 'f1', type: 'sms', destination: '+33 6 XX' });
  assert.equal(factorNeedsChallenge(factor), true);
  assert.equal(factorNeedsChallenge({ type: 'token:software:totp' }), false);
});
