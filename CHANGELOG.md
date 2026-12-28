# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-28

### Added

- Alert pipeline: waiting time, repeat window, flapping detection and correlation by time and service graph, with the reason for every link and the probable origin of each group.
- Explainable severity (SEV-1 to SEV-4) with thresholds the team can tune.
- Incident room: lifecycle with guards, acknowledge, resolve and public-update clocks, runbooks with four-eyes approval for risky steps, timeline and notes.
- Public updates with a language check that blocks internal names and blame, and a public status page with 90 days of uptime.
- Blameless post-mortems generated from the record, exported as Markdown.
- Service catalogue with SLOs, 30-day error budgets and blast radius.
- Tuning lab that replays seven days of alerts and scores split, mixed, missed and false groups.
- Reports, audit trail, CSV export, a command line on every page, a command palette and drills.
- Isometric service city in plain WebGL, one block per service.
- English and Brazilian Portuguese, dark and light themes, layouts from 375 px.
- Unit tests, a quality gate, a browser smoke test, CI and GitHub Pages deployment.
