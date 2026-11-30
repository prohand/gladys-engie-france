# Engie France

Engie customer account in [Gladys Assistant](https://gladysassistant.com): Elec Référence and Elec Car (super off-peak hours) contract templates, daily electricity and gas consumption, kWh prices, invoices and balance.

_Intégration Engie France pour Gladys Assistant : modèles de contrat Elec Référence et Elec Car (super heures creuses), consommation d'électricité et de gaz, prix, factures et solde du compte client._

An external integration built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js). It reproduces the Home Assistant integration for ENGIE Particuliers: Engie publishes no API, so it talks to the backends of the Engie mobile app (cloud access, France only).

## Install

From Gladys: **Integrations** → external integrations store → **Engie France** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Layout

```
index.js                 starts the SDK and the Engie service
src/handlers.js          every SDK handler (scan, actions, scenes, widgets, config, connection)
src/service.js           login, periodic read, publication to Gladys
src/engie/client.js      Engie identity provider (login, code, tokens) and customer area API
src/engie/snapshot.js    account read and parsing (contracts, prices, days, invoices, balance)
src/devices/             account, electricity and gas devices
src/events.js            scene triggers (what is new since the previous read)
src/scenes.js            scene actions
src/widgets.js           engie_overview dashboard widget
src/actions.js           buttons of the Configuration screen
src/store.js             state kept in /data (session, already announced events)
```

The Engie offers become contract templates of the manifest (`energy_contracts`), priced by the Gladys rule engine.

## Develop

```bash
npm install
npm test               # node --test, against the SDK's fake Gladys and a fake Engie backend: no network
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-engie-france · Open in a codespace: https://codespaces.new/prohand/gladys-engie-france

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-engie-france:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
