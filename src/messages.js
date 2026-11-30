// -----------------------------------------------------------------------------
// Texts the integration shows to the user (action results, connection status,
// widget), in the four languages of the manifest. Gladys picks the user's
// language from these objects; `en` is the mandatory fallback.
// -----------------------------------------------------------------------------

/** A multi-language text with the same values in every language. */
export const same = (text) => ({ en: text, fr: text, de: text, es: text });

// Names of the contract templates of the manifest, per Engie offer.
const OFFER_NAMES = {
  base: {
    en: 'Engie Elec Référence – Base',
    fr: 'Engie Elec Référence – Base',
    de: 'Engie Elec Référence – Grundtarif',
    es: 'Engie Elec Référence – Base',
  },
  'peak-off-peak': {
    en: 'Engie Elec Référence – Off-peak hours',
    fr: 'Engie Elec Référence – Heures creuses',
    de: 'Engie Elec Référence – Nebenzeit',
    es: 'Engie Elec Référence – Horas valle',
  },
  'elec-car': {
    en: 'Engie Elec Car – Super off-peak hours',
    fr: 'Engie Elec Car – Super heures creuses',
    de: 'Engie Elec Car – Super-Nebenzeit',
    es: 'Engie Elec Car – Súper horas valle',
  },
};

export const TEXTS = {
  missingCredentials: {
    en: 'Fill in the e-mail and the password of your Engie customer area, then save.',
    fr: "Renseignez l'e-mail et le mot de passe de votre espace client Engie, puis enregistrez.",
    de: 'Gib die E-Mail-Adresse und das Passwort deines Engie-Kundenbereichs ein und speichere.',
    es: 'Introduzca el correo y la contraseña de su área de cliente Engie y guarde.',
  },
  codeNeeded: {
    en: 'Engie asks for a verification code: click "Log in" to receive it.',
    fr: 'Engie demande un code de vérification : cliquez sur « Se connecter » pour le recevoir.',
    de: 'Engie verlangt einen Bestätigungscode: Klicke auf „Anmelden“, um ihn zu erhalten.',
    es: 'Engie pide un código de verificación: pulse «Iniciar sesión» para recibirlo.',
  },
  sessionExpired: {
    en: 'The Engie session has expired: click "Log in" again.',
    fr: 'La session Engie a expiré : cliquez à nouveau sur « Se connecter ».',
    de: 'Die Engie-Sitzung ist abgelaufen: Klicke erneut auf „Anmelden“.',
    es: 'La sesión de Engie ha caducado: pulse de nuevo «Iniciar sesión».',
  },
  invalidCredentials: {
    en: 'Engie refused the e-mail or the password.',
    fr: "Engie a refusé l'e-mail ou le mot de passe.",
    de: 'Engie hat die E-Mail-Adresse oder das Passwort abgelehnt.',
    es: 'Engie ha rechazado el correo o la contraseña.',
  },
  lockedOut: {
    en: 'The Engie account is locked: unlock it on particuliers.engie.fr.',
    fr: 'Le compte Engie est bloqué : débloquez-le sur particuliers.engie.fr.',
    de: 'Das Engie-Konto ist gesperrt: Entsperre es auf particuliers.engie.fr.',
    es: 'La cuenta Engie está bloqueada: desbloquéela en particuliers.engie.fr.',
  },
  passwordExpired: {
    en: 'The Engie password has expired: change it on particuliers.engie.fr.',
    fr: 'Le mot de passe Engie a expiré : changez-le sur particuliers.engie.fr.',
    de: 'Das Engie-Passwort ist abgelaufen: Ändere es auf particuliers.engie.fr.',
    es: 'La contraseña de Engie ha caducado: cámbiela en particuliers.engie.fr.',
  },
  invalidCode: {
    en: 'Engie refused the code: check it, or click "Log in" to receive a new one.',
    fr: 'Engie a refusé le code : vérifiez-le, ou cliquez sur « Se connecter » pour en recevoir un nouveau.',
    de: 'Engie hat den Code abgelehnt: Prüfe ihn oder klicke auf „Anmelden“, um einen neuen zu erhalten.',
    es: 'Engie ha rechazado el código: compruébelo o pulse «Iniciar sesión» para recibir uno nuevo.',
  },
  noPendingLogin: {
    en: 'No login is waiting for a code: click "Log in" first.',
    fr: 'Aucune connexion n’attend de code : cliquez d’abord sur « Se connecter ».',
    de: 'Keine Anmeldung wartet auf einen Code: Klicke zuerst auf „Anmelden“.',
    es: 'Ningún inicio de sesión espera un código: pulse primero «Iniciar sesión».',
  },
  loginFailed: {
    en: 'The Engie login failed, check the integration logs.',
    fr: 'La connexion à Engie a échoué, consultez les logs de l’intégration.',
    de: 'Die Anmeldung bei Engie ist fehlgeschlagen, prüfe die Logs der Integration.',
    es: 'El inicio de sesión en Engie ha fallado, consulte los registros de la integración.',
  },
  refreshFailed: {
    en: 'Engie could not be read, retrying at the next refresh.',
    fr: 'Engie n’a pas pu être lu, nouvel essai au prochain rafraîchissement.',
    de: 'Engie konnte nicht gelesen werden, neuer Versuch bei der nächsten Aktualisierung.',
    es: 'No se ha podido leer Engie, se reintentará en la próxima actualización.',
  },
  loggedOut: {
    en: 'Logged out: the Engie session was deleted.',
    fr: 'Déconnecté : la session Engie a été supprimée.',
    de: 'Abgemeldet: Die Engie-Sitzung wurde gelöscht.',
    es: 'Sesión cerrada: se ha eliminado la sesión de Engie.',
  },
  noContract: {
    en: 'No electricity or gas contract on this Engie account.',
    fr: 'Aucun contrat d’électricité ou de gaz sur ce compte Engie.',
    de: 'Kein Strom- oder Gasvertrag in diesem Engie-Konto.',
    es: 'Ningún contrato de electricidad o gas en esta cuenta Engie.',
  },
};

/** The message of the authentication error `code` (see src/engie/errors.js). */
export function authMessage(code) {
  return (
    {
      mfa_required: TEXTS.codeNeeded,
      session_expired: TEXTS.sessionExpired,
      invalid_credentials: TEXTS.invalidCredentials,
      locked_out: TEXTS.lockedOut,
      password_expired: TEXTS.passwordExpired,
      invalid_code: TEXTS.invalidCode,
      no_pending_login: TEXTS.noPendingLogin,
    }[code] ?? TEXTS.loginFailed
  );
}

export function codeSentMessage(factor) {
  const to = factor?.destination ? ` (${factor.destination})` : '';
  if (factor?.type === 'sms' || factor?.type === 'call' || factor?.type === 'email') {
    return {
      en: `Engie sent a verification code${to}: type it in "Validate the code".`,
      fr: `Engie a envoyé un code de vérification${to} : saisissez-le dans « Valider le code ».`,
      de: `Engie hat einen Bestätigungscode gesendet${to}: Gib ihn unter „Code bestätigen“ ein.`,
      es: `Engie ha enviado un código de verificación${to}: introdúzcalo en «Validar el código».`,
    };
  }
  return {
    en: 'Type the code of your authenticator app in "Validate the code".',
    fr: 'Saisissez le code de votre application d’authentification dans « Valider le code ».',
    de: 'Gib den Code deiner Authentifizierungs-App unter „Code bestätigen“ ein.',
    es: 'Introduzca el código de su aplicación de autenticación en «Validar el código».',
  };
}

export function connectedMessage(snapshot) {
  const contracts = snapshot.accounts.reduce((sum, account) => sum + account.contracts.length, 0);
  if (contracts === 0) {
    return TEXTS.noContract;
  }
  return {
    en: `Connected to Engie: ${contracts} contract(s) read. Add them from the Discovery tab.`,
    fr: `Connecté à Engie : ${contracts} contrat(s) lu(s). Ajoutez-les depuis l'onglet Découverte.`,
    de: `Mit Engie verbunden: ${contracts} Vertrag/Verträge gelesen. Füge sie im Tab „Erkennung“ hinzu.`,
    es: `Conectado a Engie: ${contracts} contrato(s) leído(s). Añádalos desde la pestaña Descubrimiento.`,
  };
}

const formatEuro = (value, digits = 4) =>
  value === null || value === undefined ? '?' : `${Number(value).toFixed(digits)} €`;

/**
 * What to type in the Gladys energy contract wizard, per contract: the
 * template to pick and the prices Engie reports.
 */
export function pricesMessage(snapshot) {
  const contracts = snapshot.accounts.flatMap((account) => account.contracts);
  if (contracts.length === 0) {
    return TEXTS.noContract;
  }
  const result = {};
  for (const lang of ['en', 'fr', 'de', 'es']) {
    result[lang] = contracts
      .map((contract) => {
        const bands =
          contract.bands.length > 0
            ? contract.bands.map((band) => `${band.name} ${formatEuro(band.price)}`).join(', ')
            : formatEuro(contract.price);
        const subscription = formatEuro(contract.subscription, 2);
        const template = OFFER_NAMES[contract.offer]?.[lang];
        const name = contract.label || contract.id;
        if (!template) {
          // Gladys energy contracts only price electricity for now.
          return {
            en: `${name} (gas): kWh ${bands}, subscription ${subscription}/month, no Gladys contract template`,
            fr: `${name} (gaz) : kWh ${bands}, abonnement ${subscription}/mois, pas de modèle de contrat Gladys`,
            de: `${name} (Gas): kWh ${bands}, Grundpreis ${subscription}/Monat, keine Gladys-Vertragsvorlage`,
            es: `${name} (gas): kWh ${bands}, suscripción ${subscription}/mes, sin plantilla de contrato Gladys`,
          }[lang];
        }
        return {
          en: `${name} → template "${template}": kWh ${bands}, subscription ${subscription}/month`,
          fr: `${name} → modèle « ${template} » : kWh ${bands}, abonnement ${subscription}/mois`,
          de: `${name} → Vorlage „${template}“: kWh ${bands}, Grundpreis ${subscription}/Monat`,
          es: `${name} → plantilla «${template}»: kWh ${bands}, suscripción ${subscription}/mes`,
        }[lang];
      })
      .join(' · ');
  }
  return result;
}

export function refreshedMessage(snapshot) {
  const days = snapshot.accounts
    .flatMap((account) => account.contracts)
    .map((contract) => contract.lastDay?.date)
    .filter(Boolean)
    .sort();
  const last = days[days.length - 1] ?? '–';
  return {
    en: `Engie data refreshed (latest day: ${last}).`,
    fr: `Données Engie rafraîchies (dernier jour : ${last}).`,
    de: `Engie-Daten aktualisiert (letzter Tag: ${last}).`,
    es: `Datos de Engie actualizados (último día: ${last}).`,
  };
}
