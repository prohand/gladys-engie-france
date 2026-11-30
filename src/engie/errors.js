// Errors of the Engie customer area client. The integration reacts to their
// class: an AuthenticationError means "the user must log in again", an
// ApiError a refused or failed request that the next refresh may get through.

export class EngieError extends Error {
  constructor(message) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class AuthenticationError extends EngieError {
  /**
   * @param {string} message
   * @param {string} [code] machine-readable reason: 'locked_out',
   *   'password_expired', 'session_expired', 'invalid_credentials'...
   */
  constructor(message, code = 'authentication_failed') {
    super(message);
    this.code = code;
  }
}

// The password was accepted, a second factor (code sent by SMS, e-mail or
// read in an authenticator app) is needed to finish the login.
export class MfaRequiredError extends AuthenticationError {
  /** @param {{ stateToken: string, factors: object[] }} pending */
  constructor(pending) {
    super('A verification code is required to finish the login', 'mfa_required');
    this.pending = pending;
  }
}

export class ApiError extends EngieError {
  constructor(status, message = '') {
    super(message ? `Engie API ${status}: ${message}` : `Engie API ${status}`);
    this.status = status;
  }
}
