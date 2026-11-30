// -----------------------------------------------------------------------------
// Device registry: what the Engie customer account becomes in Gladys.
//
//   - one ACCOUNT device per contract account (balance, invoices);
//   - one ELECTRICITY device per electricity contract;
//   - one GAS device per gas contract.
//
// The devices are built from the account snapshot (src/engie/snapshot.js):
// nothing is published before the first successful read of the account.
// Every feature carries `name`, `min`, `max`, `read_only` and `has_feedback`
// (see src/devices/common.js).
// -----------------------------------------------------------------------------

import { ENERGIES } from '../engie/snapshot.js';
import { accountIds, accountStates, buildAccountDevice } from './account.js';
import {
  buildElectricityDevice,
  electricityDailyStates,
  electricityIds,
  electricityStates,
} from './electricity.js';
import { buildGasDevice, gasDailyStates, gasIds, gasStates } from './gas.js';

export { electricityConsumption } from './electricity.js';
export { accountIds };

/** The external ids of a contract device, whatever its energy. */
export function contractIds(gladys, contract) {
  return contract.energy === ENERGIES.GAS
    ? gasIds(gladys, contract)
    : electricityIds(gladys, contract);
}

/** Build the discovery payload: every device of the account snapshot. */
export function buildDiscoveredDevices(gladys, snapshot) {
  const devices = [];
  for (const account of snapshot?.accounts ?? []) {
    devices.push(buildAccountDevice(gladys, account));
    for (const contract of account.contracts) {
      devices.push(
        contract.energy === ENERGIES.GAS
          ? buildGasDevice(gladys, contract)
          : buildElectricityDevice(gladys, contract),
      );
    }
  }
  return devices;
}

/** The current values of every device (balance, prices...), undated. */
export function currentStates(gladys, snapshot) {
  return (snapshot?.accounts ?? []).flatMap((account) => [
    ...accountStates(gladys, account),
    ...account.contracts.flatMap((contract) =>
      contract.energy === ENERGIES.GAS
        ? gasStates(gladys, contract)
        : electricityStates(gladys, contract),
    ),
  ]);
}

/** The dated states of some days of a contract (cost, and gas consumption). */
export function dailyStates(gladys, contract, days) {
  return contract.energy === ENERGIES.GAS
    ? gasDailyStates(gladys, contract, days)
    : electricityDailyStates(gladys, contract, days);
}
