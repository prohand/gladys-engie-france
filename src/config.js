// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it
// (`gladys.getConfig()`) and notifies every change (`gladys.onConfigUpdated()`).
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined` or with numbers typed as
// strings.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // Login of the Engie customer area (particuliers.engie.fr / Engie app).
  email: '',
  password: '',
  // Hours between two reads of the customer account. Engie publishes the
  // consumption of a day the next day (Linky D+1): reading it more often only
  // loads its servers.
  refresh_hours: 6,
};

export const MIN_REFRESH_HOURS = 1;
export const MAX_REFRESH_HOURS = 24;

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const hours = Number(raw.refresh_hours ?? DEFAULT_CONFIG.refresh_hours);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    email: String(raw.email ?? '').trim(),
    password: String(raw.password ?? ''),
    // A form may send a string, an empty field or an out-of-range value: the
    // interval stays within what the manifest allows.
    refresh_hours: Number.isFinite(hours)
      ? Math.min(MAX_REFRESH_HOURS, Math.max(MIN_REFRESH_HOURS, hours))
      : DEFAULT_CONFIG.refresh_hours,
  };
}

/** True when the user filled in the credentials of the Engie customer area. */
export function hasCredentials(config) {
  return config.email !== '' && config.password !== '';
}
