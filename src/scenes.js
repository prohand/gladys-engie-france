// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), keyed by their `key`; index.js
// registers each one with `gladys.onSceneAction(key, ...)`.
//
//   - refresh_data            read the Engie account now;
//   - get_daily_consumption   the latest complete day of an energy, as outputs
//                             the next actions of the scene can use.
//
// The fields arrive resolved and validated by the core; the handler resolves
// the declared `outputs` (scalars). A refresh asked by a scene never fires the
// scene triggers itself (no loop): the next scheduled read does.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ENERGIES, allContracts } from './engie/snapshot.js';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTION_KEYS = {
  REFRESH_DATA: 'refresh_data',
  GET_DAILY_CONSUMPTION: 'get_daily_consumption',
};

// An unknown value is left out rather than sent as null: the outputs are
// scalars, and a missing output reads as empty in the next actions.
const compact = (outputs) =>
  Object.fromEntries(
    Object.entries(outputs).filter(([, value]) => value !== null && value !== undefined),
  );

const firstContract = (snapshot, energy) =>
  allContracts(snapshot).find((contract) => contract.energy === energy) ?? null;

export const SCENE_ACTIONS = {
  async [SCENE_ACTION_KEYS.REFRESH_DATA](service) {
    logger.info('Scene action refresh_data');
    const snapshot = await service.refresh({ emitEvents: false });
    const account = snapshot.accounts[0];
    return compact({
      balance: account?.balance.amount ?? null,
      last_invoice_amount: account?.lastInvoice?.amount ?? null,
      last_invoice_date: account?.lastInvoice?.date ?? null,
      contracts: allContracts(snapshot).length,
    });
  },

  async [SCENE_ACTION_KEYS.GET_DAILY_CONSUMPTION](service, fields) {
    const energy = fields.energy === ENERGIES.GAS ? ENERGIES.GAS : ENERGIES.ELECTRICITY;
    const snapshot = await service.getSnapshot();
    const contract = firstContract(snapshot, energy);
    if (!contract) {
      // Fails this action only: the scene logs it and goes on.
      throw new Error(`No ${energy} contract on the Engie account`);
    }
    const day = contract.lastDay;
    return compact({
      date: day?.date ?? null,
      kwh: day?.kwh ?? null,
      cost: day?.cost ?? null,
      price: contract.price,
    });
  },
};
