// -----------------------------------------------------------------------------
// Device type: Engie ELECTRICITY CONTRACT (Elec Référence, Elec Car...).
// One per electricity contract of the customer area; its platform id is the
// contract id Engie gives it.
//
// The daily consumption is a real `energy-sensor` / `daily-consumption`
// feature: Engie serves a day the next day (Linky D+1), so it is published
// dated with `publishEnergyConsumption`, never through the live index path.
// Gladys then prices it with the energy contract the user attaches to this
// device, built from one of the templates of the manifest.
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
  platformId,
  sensorFeature,
} from './common.js';

export const DEVICE_TYPE = 'electricity';

export function electricityIds(gladys, contract) {
  return gladys.externalIds(DEVICE_TYPE, platformId(contract.id));
}

export function buildElectricityDevice(gladys, contract) {
  const ids = electricityIds(gladys, contract);
  return {
    name: `Engie – Électricité${contract.label ? ` (${contract.label})` : ''}`,
    external_id: ids.device,
    features: [
      sensorFeature({
        name: 'Consommation journalière',
        externalId: ids.feature(CONTRACT_FEATURES.CONSUMPTION),
        category: DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR,
        type: DEVICE_FEATURE_TYPES.ENERGY_SENSOR.DAILY_CONSUMPTION,
        unit: DEVICE_FEATURE_UNITS.KILOWATT_HOUR,
        min: 0,
        max: 1000,
      }),
      ...contractFeatures(ids),
    ],
  };
}

/** The dated consumption intervals of `publishEnergyConsumption`. */
export function electricityConsumption(contract) {
  return contract.days.map((day) => ({ date: day.date, kwh: day.kwh }));
}

export function electricityStates(gladys, contract) {
  return contractStates(electricityIds(gladys, contract), contract);
}

export function electricityDailyStates(gladys, contract, days) {
  return dailyCostStates(electricityIds(gladys, contract), days);
}
