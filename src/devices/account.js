// -----------------------------------------------------------------------------
// Device type: Engie CONTRACT ACCOUNT (compte contrat).
// One per account of the customer area: the balance to pay and the invoices.
// Its platform id is the account number Engie gives it.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { platformId, sensorFeature, textFeature } from './common.js';

export const DEVICE_TYPE = 'account';

export const FEATURES = {
  BALANCE: 'balance',
  LAST_INVOICE_AMOUNT: 'last-invoice-amount',
  LAST_INVOICE_DATE: 'last-invoice-date',
  NEXT_INVOICE_DATE: 'next-invoice-date',
};

export function accountIds(gladys, account) {
  return gladys.externalIds(DEVICE_TYPE, platformId(account.number));
}

function euroFeature(name, externalId, min, max) {
  return sensorFeature({
    name,
    externalId,
    category: DEVICE_FEATURE_CATEGORIES.CURRENCY,
    type: DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.EURO,
    min,
    max,
  });
}

export function buildAccountDevice(gladys, account) {
  const ids = accountIds(gladys, account);
  return {
    name: `Engie – Compte ${account.number}`,
    external_id: ids.device,
    features: [
      // A negative balance is a credit in the customer's favour.
      euroFeature('Solde à payer', ids.feature(FEATURES.BALANCE), -100000, 100000),
      euroFeature('Dernière facture', ids.feature(FEATURES.LAST_INVOICE_AMOUNT), -100000, 100000),
      textFeature({
        name: 'Date de la dernière facture',
        externalId: ids.feature(FEATURES.LAST_INVOICE_DATE),
      }),
      textFeature({
        name: 'Prochaine facture',
        externalId: ids.feature(FEATURES.NEXT_INVOICE_DATE),
      }),
    ],
  };
}

/** The current values of the account, in the publishStates format. */
export function accountStates(gladys, account) {
  const ids = accountIds(gladys, account);
  const states = [];
  if (account.balance.amount !== null) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.BALANCE),
      state: account.balance.amount,
    });
  }
  if (account.lastInvoice?.amount !== null && account.lastInvoice?.amount !== undefined) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.LAST_INVOICE_AMOUNT),
      state: account.lastInvoice.amount,
    });
  }
  if (account.lastInvoice?.date) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.LAST_INVOICE_DATE),
      text: account.lastInvoice.date,
    });
  }
  if (account.balance.nextInvoiceDate) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.NEXT_INVOICE_DATE),
      text: account.balance.nextInvoiceDate,
    });
  }
  return states;
}
