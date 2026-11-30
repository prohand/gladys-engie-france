// -----------------------------------------------------------------------------
// Device type: Engie GAS CONTRACT.
// One per gas contract of the customer area; its platform id is the contract
// id Engie gives it.
//
// The gas consumption is deliberately NOT an `energy-sensor` feature: Gladys
// treats every energy-sensor consumption as electricity (it would hang it
// under the main electric meter and add it to the electricity dashboards),
// and its energy contracts only price electricity for now. It is a plain
// kWh sensor, dated per day, next to the cost Engie computed for that day.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import {
  CONTRACT_FEATURES,
  contractFeatures,
  contractStates,
  dailyCostStates,
  dayInstant,
  platformId,
  sensorFeature,
} from './common.js';

export const DEVICE_TYPE = 'gas';

export function gasIds(gladys, contract) {
  return gladys.externalIds(DEVICE_TYPE, platformId(contract.id));
}

export function buildGasDevice(gladys, contract) {
  const ids = gasIds(gladys, contract);
  return {
    name: `Engie – Gaz${contract.label ? ` (${contract.label})` : ''}`,
    external_id: ids.device,
    features: [
      sensorFeature({
        name: 'Consommation de gaz journalière',
        externalId: ids.feature(CONTRACT_FEATURES.CONSUMPTION),
        category: DEVICE_FEATURE_CATEGORIES.UNKNOWN,
        type: DEVICE_FEATURE_TYPES.UNKNOWN.UNKNOWN,
        unit: DEVICE_FEATURE_UNITS.KILOWATT_HOUR,
        min: 0,
        max: 2000,
      }),
      ...contractFeatures(ids),
    ],
  };
}

export function gasStates(gladys, contract) {
  return contractStates(gasIds(gladys, contract), contract);
}

/** Consumption and cost of the given days, dated, in the publishStates format. */
export function gasDailyStates(gladys, contract, days) {
  const ids = gasIds(gladys, contract);
  return [
    ...days.map((day) => ({
      device_feature_external_id: ids.feature(CONTRACT_FEATURES.CONSUMPTION),
      state: day.kwh,
      created_at: dayInstant(day.date),
    })),
    ...dailyCostStates(ids, days),
  ];
}
