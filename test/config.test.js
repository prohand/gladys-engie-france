import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, hasCredentials, normalizeConfig } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values and trims the e-mail', () => {
  const config = normalizeConfig({
    email: ' me@example.com ',
    password: ' p@ss ',
    refresh_hours: 12,
  });
  assert.equal(config.email, 'me@example.com');
  assert.equal(config.password, ' p@ss ', 'a password is never altered');
  assert.equal(config.refresh_hours, 12);
});

test('normalizeConfig coerces and bounds the refresh interval', () => {
  assert.equal(normalizeConfig({ refresh_hours: '3' }).refresh_hours, 3);
  assert.equal(normalizeConfig({ refresh_hours: 0 }).refresh_hours, 1);
  assert.equal(normalizeConfig({ refresh_hours: 100 }).refresh_hours, 24);
  assert.equal(
    normalizeConfig({ refresh_hours: 'abc' }).refresh_hours,
    DEFAULT_CONFIG.refresh_hours,
  );
});

test('hasCredentials needs both the e-mail and the password', () => {
  assert.equal(hasCredentials(normalizeConfig()), false);
  assert.equal(hasCredentials(normalizeConfig({ email: 'me@example.com' })), false);
  assert.equal(hasCredentials(normalizeConfig({ email: 'me@example.com', password: 'x' })), true);
});
