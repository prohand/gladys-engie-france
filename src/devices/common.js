// Helpers shared by the device types.

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

/**
 * Engie identifiers become the platform id of an external id, whose parts
 * are separated by ':' — keep them to safe characters. The mapping is
 * deterministic: the same Engie id always gives the same external id.
 */
export function platformId(value) {
  return String(value).replace(/[^A-Za-z0-9_-]/g, '-');
}

/** A read-only numeric feature: every column Gladys stores NOT NULL is set. */
export function sensorFeature({ name, externalId, category, type, unit, min, max }) {
  return {
    name,
    external_id: externalId,
    category,
    type,
    ...(unit ? { unit } : {}),
    min,
    max,
    read_only: true,
    has_feedback: false,
    keep_history: true,
  };
}

/** A read-only text feature (no range: min and max 0). */
export function textFeature({ name, externalId }) {
  return {
    name,
    external_id: externalId,
    category: DEVICE_FEATURE_CATEGORIES.TEXT,
    type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
    min: 0,
    max: 0,
    read_only: true,
    has_feedback: false,
    keep_history: false,
  };
}

/**
 * The instant a state of a past day is dated at: noon UTC always falls within
 * the same French day, whatever the daylight saving time.
 */
export function dayInstant(date) {
  return `${date}T12:00:00.000Z`;
}

// Features every energy contract carries, besides its consumption.
export const CONTRACT_FEATURES = {
  CONSUMPTION: 'consumption',
  COST: 'cost',
  PRICE: 'price',
  SUBSCRIPTION: 'subscription',
  OFFER: 'offer',
};

function euroSensor(name, externalId, max) {
  return sensorFeature({
    name,
    externalId,
    category: DEVICE_FEATURE_CATEGORIES.CURRENCY,
    type: DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.EURO,
    min: 0,
    max,
  });
}

/** Cost of the day, kWh price, subscription and offer of a contract. */
export function contractFeatures(ids) {
  return [
    euroSensor('Coût de la journée (Engie)', ids.feature(CONTRACT_FEATURES.COST), 10000),
    euroSensor('Prix du kWh TTC', ids.feature(CONTRACT_FEATURES.PRICE), 10),
    euroSensor('Abonnement mensuel TTC', ids.feature(CONTRACT_FEATURES.SUBSCRIPTION), 10000),
    textFeature({ name: 'Offre', externalId: ids.feature(CONTRACT_FEATURES.OFFER) }),
  ];
}

/** The current (undated) values of a contract, in the publishStates format. */
export function contractStates(ids, contract) {
  const states = [];
  if (contract.price !== null) {
    states.push({
      device_feature_external_id: ids.feature(CONTRACT_FEATURES.PRICE),
      state: contract.price,
    });
  }
  if (contract.subscription !== null) {
    states.push({
      device_feature_external_id: ids.feature(CONTRACT_FEATURES.SUBSCRIPTION),
      state: contract.subscription,
    });
  }
  if (contract.label) {
    states.push({
      device_feature_external_id: ids.feature(CONTRACT_FEATURES.OFFER),
      text: contract.label,
    });
  }
  return states;
}

/** The daily cost of the given days, dated, in the publishStates format. */
export function dailyCostStates(ids, days) {
  return days
    .filter((day) => day.cost !== null)
    .map((day) => ({
      device_feature_external_id: ids.feature(CONTRACT_FEATURES.COST),
      state: day.cost,
      created_at: dayInstant(day.date),
    }));
}
