<p align="center"><img src="assets/logo.svg" alt="IncidentDeck" width="420"></p>

<p align="center"><b>From hundreds of alerts to the few incidents that matter, and what to tell customers meanwhile.</b><br>An incident response console for technical support and operations teams.</p>

<p align="center">
  <a href="https://github.com/timtou15/incident-deck/actions/workflows/ci.yml"><img src="https://github.com/timtou15/incident-deck/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/timtou15/incident-deck/actions/workflows/pages.yml"><img src="https://github.com/timtou15/incident-deck/actions/workflows/pages.yml/badge.svg" alt="Pages"></a>
  <img src="https://img.shields.io/badge/dependencies-0-0b7544" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/license-MIT-33423c" alt="MIT">
</p>

<h3 align="center"><a href="https://timtou15.github.io/incident-deck/">Live demo</a> · <a href="README.pt-BR.md">Português</a></h3>

<p align="center"><img src="docs/demo.gif" alt="Walk-through: the service city, an alert group, a risky step refused, a blocked public update, the lab and a generated post-mortem" width="900"></p>

> **All data is fictional.** The company, services, people and incidents come from a seeded random generator.

## The problem

When something breaks, every layer complains at once. One slow database can fire eighty alerts in half an hour. Support has to find out what is really broken, how serious it is, who fixes it and what to tell the customers who are already writing in.

IncidentDeck covers that first hour, and the lesson afterwards.

## What it does

| Screen | What you can do |
|---|---|
| **Deck** | Read the situation in one sentence. The city shows every service: the sunken block is down and the wave reaches what depends on it. Response times against target and against the previous 30 days. |
| **Triage** | See how raw alerts become a few groups, why each alert is in its group and which service is the probable origin. Declare, merge or dismiss. |
| **Incident** | Acknowledge, follow the runbook, record cause and mitigation. Three clocks run: acknowledge, next public update and resolve. |
| **Public updates** | Write to customers with a check that blocks internal names and blame, and warns about promises. Answer all open tickets with one macro. |
| **Status page** | Read it as a customer would, with 90 days of uptime. |
| **Services** | SLO, error budget and what each service can take down. |
| **Post-mortem** | Generated from the record without naming people. Copy or download the Markdown. |
| **Lab** | Change the grouping rules and replay seven days. It warns when "quieter" means missing real failures. |
| **Command line** | On every page: `ack 2292`, `blast payments-db`, `postmortem generate INC-2290 --format=markdown`. |

Controls: risky runbook steps need an incident commander, lowering a severity needs a reason, and every action goes to an audit trail with CSV export.

## Screens

![Deck](docs/screenshots/deck.png)

| Triage | Incident |
|---|---|
| ![Triage](docs/screenshots/triage.png) | ![Incident](docs/screenshots/incident.png) |
| **Tuning lab** | **Public status page, light** |
| ![Lab](docs/screenshots/lab.png) | ![Status page](docs/screenshots/status.png) |
| **Command line, Portuguese** | **Reports** |
| ![Terminal](docs/screenshots/terminal.png) | ![Reports](docs/screenshots/reports.png) |

<p align="center"><img src="docs/screenshots/mobile-deck.png" alt="Deck on a phone" width="260"> <img src="docs/screenshots/mobile-incident.png" alt="Incident on a phone, light" width="260"></p>

## Three-minute tour

Open **[About](https://timtou15.github.io/incident-deck/#/about)** and follow the seven steps. They go from the broken service to the post-mortem.

## How it is built

- **Plain JavaScript modules.** No framework, no build step, nothing to install.
- **Rules as pure functions** in `src/engine/`, explained in [docs/INCIDENT_RULES.md](docs/INCIDENT_RULES.md).
- **Tested:** 59 unit tests, a gate for translations and unsafe HTML, and a browser test that visits every screen in both languages, both themes and two widths, then works an incident from alert to post-mortem.
- **Safe:** strict content policy, text nodes only, no third-party requests, protected CSV.
- **For everyone:** English and Portuguese, dark and light, keyboard, reduced motion, AA contrast, phones from 375 px.
- **Its own look:** [docs/DESIGN.md](docs/DESIGN.md) and a [living design system](https://timtou15.github.io/incident-deck/design-system.html).

```bash
git clone https://github.com/timtou15/incident-deck.git
cd incident-deck
npm start        # http://localhost:5175, Node.js 22 or newer
npm test
npm run check
npm run smoke    # needs Chrome or Edge
```

More: [architecture](docs/ARCHITECTURE.md), [decisions](docs/adr), [changelog](CHANGELOG.md).

## Author

**Luiz Carlos Gomes Cabral**, computer engineer in São Paulo with a background in Trust & Safety operations. [LinkedIn](https://www.linkedin.com/in/luiz-carlos-g-431472240)

MIT licence. Fonts: Archivo and JetBrains Mono, SIL Open Font License.
