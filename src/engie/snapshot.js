// -----------------------------------------------------------------------------
// Snapshot of the Engie customer account: contracts, prices, daily
// consumption, invoices and balance, read through the client and normalized
// into plain objects the rest of the integration works with.
//
// The parsing functions are pure and exported: the tests feed them recorded
// payloads of the Engie API.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ApiError } from './errors.js';

const logger = createLogger({ name: 'engie' });

export const ENERGIES = { ELECTRICITY: 'electricity', GAS: 'gas' };

// Engie offers the contract templates of the manifest stand for.
export const OFFERS = {
  BASE: 'base',
  PEAK_OFF_PEAK: 'peak-off-peak',
  ELEC_CAR: 'elec-car',
  GAS: 'gas',
};

const PARIS = 'Europe/Paris';
const DAY_MS = 24 * 60 * 60 * 1000;
// Days of daily history read on every refresh: enough to fill a gap of a
// few weeks (Gladys stopped, Engie late), small enough for the API.
export const HISTORY_DAYS = 35;
// Months of monthly history read for the subscription and the implied price.
const MONTH_HISTORY_DAYS = 400;

const parisDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: PARIS,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The local date (YYYY-MM-DD) in France of an instant. */
export function parisDateOf(instant) {
  return parisDateFormat.format(instant);
}

/**
 * The French civil day of an Engie date: an epoch (milliseconds or seconds),
 * an ISO date or date-time, or a `DD/MM/YYYY` date. Null when unreadable.
 */
export function toParisDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number' || /^\d+$/.test(String(value).trim())) {
    let epoch = Number(value);
    if (epoch < 10_000_000_000) {
      epoch *= 1000;
    }
    return parisDateOf(new Date(epoch));
  }
  const text = String(value).trim();
  const french = text.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (french) {
    return `${french[3]}-${french[2]}-${french[1]}`;
  }
  // A date without a time is already a French civil day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) {
    return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
  }
  // A date-time without an offset is a French local time: its date is the day.
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(text)) {
    return text.slice(0, 10);
  }
  return parisDateOf(new Date(parsed));
}

export function toNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

function toBoolean(value) {
  if (typeof value === 'boolean') {
    return value;
  }
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (['true', '1', 'yes', 'oui'].includes(text)) {
    return true;
  }
  if (['false', '0', 'no', 'non'].includes(text)) {
    return false;
  }
  return null;
}

const round = (value, digits) =>
  value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits;

/** Electricity or gas, from the type fields of an Engie contract. */
export function energyOf(contract) {
  const blob = `${contract?.type ?? ''} ${contract?.typeEnergie ?? ''}`.toUpperCase();
  if (/[EÉ]LEC/.test(blob)) {
    return ENERGIES.ELECTRICITY;
  }
  if (blob.includes('GAZ') || blob.includes('GAS')) {
    return ENERGIES.GAS;
  }
  return null;
}

/**
 * Which offer a contract is, from its label and metering: the contract
 * template of the manifest the user should pick in the Gladys wizard.
 */
export function offerOf(contract, energy = energyOf(contract)) {
  if (energy === ENERGIES.GAS) {
    return OFFERS.GAS;
  }
  const label = `${contract?.libelle ?? ''} ${contract?.idOffre ?? ''}`.toUpperCase();
  if (/ELEC.?CAR/.test(label)) {
    return OFFERS.ELEC_CAR;
  }
  const metering = `${contract?.typeComptage ?? ''} ${label}`.toUpperCase();
  if (/HPHC|HP\/HC|HP-HC|HEURES? CREUSES|\bHC\b|DOUBLE/.test(metering)) {
    return OFFERS.PEAK_OFF_PEAK;
  }
  return OFFERS.BASE;
}

/** The history rows of one energy in an Engie history payload. */
function historyRows(payload, energy) {
  const rows = payload?.[energy === ENERGIES.GAS ? 'historiquesGaz' : 'historiquesElec'];
  return Array.isArray(rows) ? rows.filter((row) => row && typeof row === 'object') : [];
}

/**
 * The complete days of a daily history payload, oldest first: the current
 * day is partial (Engie publishes a day the next day) and left out.
 * @returns {{ date: string, kwh: number, cost: number|null }[]}
 */
export function parseDays(payload, energy, today) {
  const byDate = new Map();
  for (const row of historyRows(payload, energy)) {
    const date = toParisDate(row.dateDebut ?? row.valeurDate ?? row.date);
    const kwh = toNumber(row.conso);
    if (!date || kwh === null || kwh < 0 || date >= today) {
      continue;
    }
    byDate.set(date, { date, kwh: round(kwh, 3), cost: round(toNumber(row.consoEuroTTC), 2) });
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The latest monthly row carrying a consumption and its cost. */
export function latestPricedRow(payload, energy) {
  const usable = historyRows(payload, energy).filter(
    (row) => toNumber(row.conso) > 0 && toNumber(row.consoEuroTTC) !== null,
  );
  const key = (row) => toParisDate(row.dateFin ?? row.valeurDate ?? row.dateDebut) ?? '';
  return usable.reduce((latest, row) => (!latest || key(row) > key(latest) ? row : latest), null);
}

/** The per-band prices (BASE, HP, HC...) of the electricity estimation. */
export function parseBands(estimation) {
  const periods = estimation?.cadrans;
  if (!Array.isArray(periods) || periods.length === 0) {
    return [];
  }
  const latest = periods[periods.length - 1];
  if (!latest || typeof latest !== 'object') {
    return [];
  }
  return Object.entries(latest)
    .filter(([, data]) => data && typeof data === 'object' && toNumber(data.prixKwh) !== null)
    .map(([name, data]) => ({
      name: String(name).toUpperCase(),
      price: round(toNumber(data.prixKwh), 6),
    }));
}

/**
 * The kWh price (taxes included) of a contract: the contractual price the app
 * shows, else the one implied by the last billed month (its cost divided by
 * its consumption, subscription excluded).
 */
export function priceOf(energy, { estimation, eco, monthly }) {
  const bands = energy === ENERGIES.ELECTRICITY ? parseBands(estimation) : [];
  const row = latestPricedRow(monthly, energy);
  const implied = row ? round(toNumber(row.consoEuroTTC) / toNumber(row.conso), 6) : null;
  let price;
  if (bands.length > 0) {
    price = (bands.find((band) => band.name === 'HP' || band.name === 'BASE') ?? bands[0]).price;
  } else if (energy === ENERGIES.ELECTRICITY && toNumber(eco?.prixKwh) !== null) {
    price = round(toNumber(eco.prixKwh), 6);
  } else if (energy === ENERGIES.GAS && toNumber(estimation?.prixKwh) !== null) {
    price = round(toNumber(estimation.prixKwh), 6);
  } else {
    price = implied;
  }
  return {
    price,
    bands,
    subscription: row ? round(toNumber(row.abonnementTTC), 2) : null,
  };
}

function parseInvoice(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }
  const invoice = {
    number:
      item.numeroFacture === undefined || item.numeroFacture === null
        ? ''
        : String(item.numeroFacture),
    date: toParisDate(item.dateFacture),
    dueDate: toParisDate(item.dateEcheance),
    amount: round(toNumber(item.montantTTC), 2),
    label: String(item.libelle ?? ''),
    paymentStatus: String(item.statutPaiement ?? ''),
  };
  return invoice.number || invoice.date || invoice.amount !== null ? invoice : null;
}

/** The invoices of an account, newest first, the last one included once. */
export function parseInvoices(payload) {
  const invoices = (Array.isArray(payload?.listeFactures) ? payload.listeFactures : [])
    .map(parseInvoice)
    .filter(Boolean);
  const last = parseInvoice(payload?.derniereFacture);
  if (last && !invoices.some((invoice) => invoice.number && invoice.number === last.number)) {
    invoices.push(last);
  }
  const key = (invoice) => invoice.date ?? invoice.dueDate ?? '';
  return invoices.sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
}

export function parseBalance(payload) {
  return {
    amount: round(toNumber(payload?.solde), 2),
    nextInvoiceDate: toParisDate(payload?.dateProchaineFacture),
    supplyCut: toBoolean(payload?.energieCoupee),
  };
}

// A failed secondary read (a 403 on an estimation the contract does not have,
// a history not available yet) leaves its part empty instead of failing the
// whole refresh.
async function optional(call, what) {
  try {
    return await call();
  } catch (err) {
    if (err instanceof ApiError) {
      logger.debug(`${what} unavailable (${err.status})`);
      return {};
    }
    throw err;
  }
}

/**
 * Read the whole customer account.
 * @param {import('./client.js').EngieClient} client a logged-in client
 * @param {{ now?: Date }} [options]
 */
export async function fetchSnapshot(client, { now = new Date() } = {}) {
  const today = parisDateOf(now);
  const end = now.getTime();
  const account = await client.getAccount();
  const partners = Array.isArray(account?.infosUsers) ? account.infosUsers : [];
  const accounts = [];

  for (const partner of partners) {
    const refBp = String(partner?.refBP ?? '');
    const personId = String(partner?.idPersonne ?? '');
    for (const cc of Array.isArray(partner?.listeCC) ? partner.listeCC : []) {
      const accountNumber = String(cc?.numeroCC ?? '');
      if (!accountNumber) {
        continue;
      }
      client.selectAccount({ refBp, accountNumber, personId });
      const postalCode = String(cc?.adresse?.cp ?? '');
      const rawContracts = (Array.isArray(cc?.listeContrat) ? cc.listeContrat : []).filter(
        (contract) => contract?.id && energyOf(contract),
      );
      const energies = new Set(rawContracts.map((contract) => energyOf(contract)));

      const readings = await optional(
        () => client.getMeterReadings(refBp, accountNumber),
        'meter readings',
      );
      const eco = energies.has(ENERGIES.ELECTRICITY)
        ? await optional(() => client.getEcoGestures(refBp, accountNumber, personId), 'kWh price')
        : {};
      const perEnergy = {};
      for (const energy of energies) {
        const estimation = await optional(
          () => client.getEstimation(energy, refBp, accountNumber),
          `${energy} estimation`,
        );
        const meter = readings?.[energy === ENERGIES.GAS ? 'contratGaz' : 'contratElec'] ?? {};
        const communicant = toBoolean(meter.compteurCommuniquant) ?? true;
        const query = { refBp, accountNumber, postalCode, end };
        let monthly = await optional(
          () =>
            client.getHistory(energy, 'month', {
              ...query,
              start: end - MONTH_HISTORY_DAYS * DAY_MS,
              communicant,
            }),
          `${energy} monthly history`,
        );
        if (!latestPricedRow(monthly, energy)) {
          // The flag of the meter readings is not always right: the other one.
          monthly = await optional(
            () =>
              client.getHistory(energy, 'month', {
                ...query,
                start: end - MONTH_HISTORY_DAYS * DAY_MS,
                communicant: !communicant,
              }),
            `${energy} monthly history`,
          );
        }
        const daily = await optional(
          () => client.getHistory(energy, 'day', { ...query, start: end - HISTORY_DAYS * DAY_MS }),
          `${energy} daily history`,
        );
        perEnergy[energy] = {
          ...priceOf(energy, { estimation, eco, monthly }),
          days: parseDays(daily, energy, today),
        };
      }

      const invoices = parseInvoices(
        await optional(() => client.getInvoices(refBp, accountNumber), 'invoices'),
      );
      const balance = parseBalance(
        await optional(() => client.getBalance(refBp, accountNumber), 'balance'),
      );

      accounts.push({
        number: accountNumber,
        address: [cc?.adresse?.nVoie, cc?.adresse?.libelleVoie, postalCode, cc?.adresse?.ville]
          .filter(Boolean)
          .join(' '),
        balance,
        invoices,
        lastInvoice: invoices[0] ?? null,
        contracts: rawContracts.map((contract) => {
          const energy = energyOf(contract);
          const data = perEnergy[energy];
          return {
            id: String(contract.id),
            accountNumber,
            energy,
            offer: offerOf(contract, energy),
            label: String(contract.libelle ?? ''),
            power: toNumber(contract.puissance),
            metering: String(contract.typeComptage ?? ''),
            status: String(contract.statut ?? contract.etat ?? ''),
            price: data.price,
            bands: data.bands,
            subscription: data.subscription,
            days: data.days,
            lastDay: data.days[data.days.length - 1] ?? null,
          };
        }),
      });
    }
  }
  return { fetchedAt: now.toISOString(), today, accounts };
}

/** Every contract of a snapshot, all accounts together. */
export function allContracts(snapshot) {
  return (snapshot?.accounts ?? []).flatMap((account) => account.contracts);
}
