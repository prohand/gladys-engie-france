# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.2] - 2026-12-27

### Fixed

- Memory growth: the date formatters are now reused instead of being created again for every date, which could fill the memory of the container over time.

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-11-30

### Added

- First version of the Engie France integration, created from the Gladys JavaScript template.
- Login to the Engie customer area with its verification code (SMS, e-mail or authenticator app), asked only once: the session is kept in `/data` and renewed automatically.
- Devices for every contract account (balance to pay, last and next invoice), electricity contract (daily consumption, cost of the day, kWh price, subscription, offer) and gas contract.
- Energy contract templates for the Engie offers Elec Référence (Base and off-peak hours) and Elec Car (super off-peak hours).
- Scene triggers `new_invoice`, `new_daily_consumption`, `balance_changed` and `session_expired`; scene actions `refresh_data` and `get_daily_consumption`; `engie_overview` dashboard widget.
- Configuration actions: log in, validate the code, refresh now, show my prices, log out.
- Documentation in English, French, German and Spanish, and a cover image drawn for the integration.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version, 0.16.1 (already the one of the template).

### Removed

- Example code of the template (demonstration devices, Open-Meteo weather station) and its manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-engie-france/compare/v1.1.2...HEAD
[1.1.2]: https://github.com/prohand/gladys-engie-france/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/prohand/gladys-engie-france/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-engie-france/releases/tag/v1.1.0
