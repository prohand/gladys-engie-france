// -----------------------------------------------------------------------------
// Scene triggers (manifest `scene_triggers`): what HAPPENED on the Engie
// account since the previous read.
//
//   - new_invoice             a new invoice was issued;
//   - new_daily_consumption   Engie published the consumption of a new day;
//   - balance_changed         the balance to pay changed;
//   - session_expired         Engie ended the session: log in again.
//
// What was already announced is remembered in /data (the "markers"), so a
// restart never fires the same event twice. The first read of an account only
// records where it stands: the invoices issued before the installation are
// not "new".
// -----------------------------------------------------------------------------

import { accountIds, contractIds } from './devices/index.js';

export const SCENE_TRIGGERS = {
  NEW_INVOICE: 'new_invoice',
  NEW_DAILY_CONSUMPTION: 'new_daily_consumption',
  BALANCE_CHANGED: 'balance_changed',
  SESSION_EXPIRED: 'session_expired',
};

export const SCENE_TRIGGER_KEYS = Object.values(SCENE_TRIGGERS);

const invoiceId = (invoice) => invoice?.number || invoice?.date || null;

/**
 * Compare a snapshot with the markers of the previous read.
 * @returns {{ events: { key: string, data: object }[], markers: object }}
 */
export function detectEvents(gladys, snapshot, previous = {}) {
  const markers = {
    invoices: { ...previous.invoices },
    days: { ...previous.days },
    balances: { ...previous.balances },
  };
  const events = [];

  for (const account of snapshot.accounts) {
    const device = accountIds(gladys, account).device;

    const lastInvoice = account.lastInvoice;
    const lastId = invoiceId(lastInvoice);
    if (lastId) {
      if (account.number in markers.invoices && markers.invoices[account.number] !== lastId) {
        events.push({
          key: SCENE_TRIGGERS.NEW_INVOICE,
          data: {
            device,
            account: account.number,
            amount: lastInvoice.amount,
            date: lastInvoice.date,
            due_date: lastInvoice.dueDate,
            number: lastInvoice.number,
          },
        });
      }
      markers.invoices[account.number] = lastId;
    }

    const balance = account.balance.amount;
    if (balance !== null) {
      const before = markers.balances[account.number];
      if (before !== undefined && before !== null && before !== balance) {
        events.push({
          key: SCENE_TRIGGERS.BALANCE_CHANGED,
          data: { device, account: account.number, balance, previous_balance: before },
        });
      }
      markers.balances[account.number] = balance;
    }

    for (const contract of account.contracts) {
      const lastDay = contract.lastDay;
      if (!lastDay) {
        continue;
      }
      const seen = markers.days[contract.id];
      if (seen !== undefined && lastDay.date > seen) {
        // One event for the newest day only: after a few days without a read,
        // a scene wants "the latest day", not a burst of past days.
        events.push({
          key: SCENE_TRIGGERS.NEW_DAILY_CONSUMPTION,
          data: {
            device: contractIds(gladys, contract).device,
            energy: contract.energy,
            date: lastDay.date,
            kwh: lastDay.kwh,
            cost: lastDay.cost,
          },
        });
      }
      if (seen === undefined || lastDay.date > seen) {
        markers.days[contract.id] = lastDay.date;
      }
    }
  }
  return { events, markers };
}
