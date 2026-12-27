// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`): `engie_overview`, the essentials of
// the Engie account on one card.
//
//   - tiles: latest electricity and gas day (kWh), balance to pay;
//   - chart: daily consumption of the last two weeks;
//   - status: last invoice, next invoice, kWh price, connection;
//   - button: refresh now.
//
// The content is computed from the last read of the account (no network call
// on a dashboard load); the service nudges the widget after every read.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS, createLogger } from '@gladysassistant/integration-sdk';
import { ENERGIES, allContracts } from './engie/snapshot.js';
import { STATUS } from './service.js';
import { TEXTS, authMessage, refreshedMessage } from './messages.js';
import { AuthenticationError } from './engie/errors.js';
import { dateFormatter } from './dateFormatter.js';

const logger = createLogger({ name: 'widgets' });

export const OVERVIEW_WIDGET = 'engie_overview';
const OVERVIEW_ACTIONS = { REFRESH: 'refresh' };
const CHART_DAYS = 14;

const LABELS = {
  electricity: { en: 'Electricity', fr: 'Électricité', de: 'Strom', es: 'Electricidad' },
  gas: { en: 'Gas', fr: 'Gaz', de: 'Gas', es: 'Gas' },
  balance: { en: 'Balance due', fr: 'Solde à payer', de: 'Offener Betrag', es: 'Saldo pendiente' },
  lastInvoice: {
    en: 'Last invoice',
    fr: 'Dernière facture',
    de: 'Letzte Rechnung',
    es: 'Última factura',
  },
  nextInvoice: {
    en: 'Next invoice',
    fr: 'Prochaine facture',
    de: 'Nächste Rechnung',
    es: 'Próxima factura',
  },
  price: {
    en: 'Electricity kWh price',
    fr: 'Prix du kWh électricité',
    de: 'Strompreis pro kWh',
    es: 'Precio kWh electricidad',
  },
  connection: {
    en: 'Engie connection',
    fr: 'Connexion Engie',
    de: 'Engie-Verbindung',
    es: 'Conexión Engie',
  },
  chart: {
    en: 'Daily consumption (kWh)',
    fr: 'Consommation par jour (kWh)',
    de: 'Tagesverbrauch (kWh)',
    es: 'Consumo diario (kWh)',
  },
  refresh: { en: 'Refresh', fr: 'Rafraîchir', de: 'Aktualisieren', es: 'Actualizar' },
};

const CONNECTION = {
  [STATUS.CONNECTED]: {
    value: { en: 'Connected', fr: 'Connecté', de: 'Verbunden', es: 'Conectado' },
    color: WIDGET_COLORS.SUCCESS,
  },
  [STATUS.CODE_REQUIRED]: {
    value: {
      en: 'Code required',
      fr: 'Code requis',
      de: 'Code erforderlich',
      es: 'Código requerido',
    },
    color: WIDGET_COLORS.WARNING,
  },
  [STATUS.ERROR]: {
    value: { en: 'Read error', fr: 'Erreur de lecture', de: 'Lesefehler', es: 'Error de lectura' },
    color: WIDGET_COLORS.DANGER,
  },
  [STATUS.DISCONNECTED]: {
    value: { en: 'Disconnected', fr: 'Déconnecté', de: 'Getrennt', es: 'Desconectado' },
    color: WIDGET_COLORS.DANGER,
  },
};

const euro = (value, digits = 2) =>
  value === null || value === undefined ? '–' : `${Number(value).toFixed(digits)} €`;

/** Turn a YYYY-MM-DD date into the user's format (31/12/2026, 12/31/2026...). */
function formatDate(date, language) {
  if (!date) {
    return '–';
  }
  const [year, month, day] = date.split('-').map(Number);
  return dateFormatter(language || 'en', { timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

function energyTile(contract, energy) {
  return {
    type: 'value',
    label: LABELS[energy],
    icon: energy === ENERGIES.GAS ? 'thermometer' : 'zap',
    value: contract?.lastDay ? contract.lastDay.kwh : '–',
    unit: 'kWh',
    color: energy === ENERGIES.GAS ? WIDGET_COLORS.WARNING : WIDGET_COLORS.PRIMARY,
  };
}

function chart(contracts) {
  const series = contracts
    .filter((contract) => contract.days.length > 0)
    .slice(0, 4)
    .map((contract) => ({
      name: LABELS[contract.energy],
      points: contract.days
        .slice(-CHART_DAYS)
        .map((day) => ({ t: `${day.date}T12:00:00.000Z`, v: day.kwh })),
    }));
  return series.length > 0
    ? [{ type: 'chart', chart_type: 'bar', title: LABELS.chart, unit: 'kWh', series }]
    : [];
}

/**
 * The content of the overview widget.
 * @param {import('./service.js').EngieService} service
 * @param {{ language?: string }} request
 */
export function overviewContent(service, { language } = {}) {
  const snapshot = service.snapshot;
  const connection = CONNECTION[service.status] ?? CONNECTION[STATUS.DISCONNECTED];
  const connectionRow = { label: LABELS.connection, icon: 'wifi', ...connection };
  const refreshButton = {
    type: 'button',
    label: LABELS.refresh,
    icon: 'refresh-cw',
    style: 'secondary',
    action: { key: OVERVIEW_ACTIONS.REFRESH },
  };

  if (!snapshot) {
    return {
      ttl_seconds: 600,
      components: [
        { type: 'text', variant: 'body', text: service.statusMessage ?? TEXTS.missingCredentials },
        { type: 'status', items: [connectionRow] },
        refreshButton,
      ],
    };
  }

  const contracts = allContracts(snapshot);
  const electricity = contracts.find((contract) => contract.energy === ENERGIES.ELECTRICITY);
  const gas = contracts.find((contract) => contract.energy === ENERGIES.GAS);
  const account = snapshot.accounts[0];
  const tiles = [];
  if (electricity) {
    tiles.push(energyTile(electricity, ENERGIES.ELECTRICITY));
  }
  if (gas) {
    tiles.push(energyTile(gas, ENERGIES.GAS));
  }
  if (account) {
    tiles.push({
      type: 'value',
      label: LABELS.balance,
      icon: 'credit-card',
      value: account.balance.amount ?? '–',
      unit: '€',
      color: account.balance.amount > 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
    });
  }

  const lastInvoice = account?.lastInvoice;
  const items = [
    {
      label: LABELS.lastInvoice,
      icon: 'file-text',
      value: lastInvoice
        ? `${euro(lastInvoice.amount)} · ${formatDate(lastInvoice.date, language)}`
        : '–',
      color: WIDGET_COLORS.NEUTRAL,
    },
    {
      label: LABELS.nextInvoice,
      icon: 'calendar',
      value: formatDate(account?.balance.nextInvoiceDate, language),
      color: WIDGET_COLORS.NEUTRAL,
    },
  ];
  if (electricity?.price !== null && electricity?.price !== undefined) {
    items.push({
      label: LABELS.price,
      icon: 'tag',
      value: `${euro(electricity.price, 4)}/kWh`,
      color: WIDGET_COLORS.INFO,
    });
  }
  items.push(connectionRow);

  return {
    // Engie publishes once a day: the nudge after every read is what
    // refreshes the card, the TTL is a safety net.
    ttl_seconds: 3600,
    components: [...tiles, ...chart(contracts), { type: 'status', items }, refreshButton],
  };
}

export const WIDGETS = {
  [OVERVIEW_WIDGET]: {
    async get(service, request) {
      logger.debug(`onWidgetGet <- ${OVERVIEW_WIDGET}`);
      return overviewContent(service, request);
    },

    async action(service, { actionKey }) {
      if (actionKey !== OVERVIEW_ACTIONS.REFRESH) {
        // Throwing acks the action as failed: the message reaches the user.
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      try {
        return refreshedMessage(await service.refresh({ emitEvents: false }));
      } catch (err) {
        if (err instanceof AuthenticationError) {
          return authMessage(err.code);
        }
        logger.error('Widget refresh failed', err);
        return TEXTS.refreshFailed;
      }
    },
  },
};

/** Ask the core to re-pull every widget now (rate-limited core-side). */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
