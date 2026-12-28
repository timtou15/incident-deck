# Contributing

IncidentDeck is a portfolio project. Issues and pull requests are welcome.

```bash
npm start              # http://localhost:5175
npm test               # unit tests
npm run test:coverage
npm run check          # dictionaries, syntax, no raw HTML
npm run smoke          # headless Chrome: every page, language, theme and width
npm run smoke -- --shots   # the same, plus docs/screenshots
```

Node.js 22 or newer. There is nothing to install.

## Ground rules

- **No runtime dependencies and no build step.** The browser loads the modules as they are.
- **Rules live in `src/engine/`** and stay pure: no DOM, no storage, no clock. Pass `now` in. Every rule has a test.
- **Guards live in `src/store.js`**, so buttons and the command line obey the same ones.
- **Every visible string goes through `t()`** and exists in `src/i18n/en.js` and `src/i18n/pt.js`.
- **Never write HTML strings.** Build elements with `h()` and `s()`.
- **Green, amber and red mean state.** Read [docs/DESIGN.md](docs/DESIGN.md) before adding a colour or a component.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/).

## Pull requests

1. Branch from `main`.
2. `npm test && npm run check` must pass. CI runs both on Node 22 and 24.
3. For interface changes, run `npm run smoke` and attach a screenshot in dark and light.
