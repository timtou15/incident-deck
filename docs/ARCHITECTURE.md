# Architecture

A static site: HTML, CSS and JavaScript modules. No framework, no build, no runtime dependency.

```
index.html ─ src/main.js        shell, routing, shortcuts, live clocks
              ├─ src/views/     one file per screen: state in, DOM out
              ├─ src/ui/        DOM helper, charts, city (WebGL), terminal, shared parts
              ├─ src/store.js   the only writer: actions, guards, audit, localStorage
              ├─ src/engine/    the rules: pure functions, no DOM, no clock
              ├─ src/data/      services, scenarios, seeded generator
              └─ src/i18n/      en.js and pt.js with the same keys
```

## Flow

1. A view reads selectors from the store and returns DOM nodes.
2. A button or a terminal command calls a store action.
3. The action asks the engine whether it is allowed. A refusal is a `GuardError` with a code, translated on screen.
4. The store changes the state, writes the audit entry, saves and notifies. The page renders again.

Rendering replaces the whole view. Focus, caret, scroll position and open details are restored, drafts live in `viewState`, and the terminal and the WebGL canvas are created once and moved, never rebuilt. Counters that tick every second update their own text node.

## Decisions worth knowing

- **Time is a parameter.** Engine functions receive `now`. Tests never sleep or mock the clock.
- **Data follows the visitor.** On a visit more than 45 minutes later, every timestamp moves forward together, so the live incident is still live.
- **Groups are derived, never stored.** Declaring an incident tags its alerts. Changing the tuning regroups everything and the links survive.
- **Text is stored as keys.** Timelines keep an event type and parameters, so history changes language with the interface. What people type is stored as typed.
- **The city is a chart.** `layoutCity` is pure and tested: one block per service, height by traffic, only the service that is down is sunk. The page works without WebGL and draws a still frame with reduced motion.

## Quality

| Check | What it covers |
|---|---|
| `npm test` | engine, data and store guards |
| `npm run check` | same keys and placeholders in both languages, no missing or unused key, syntax, no raw HTML |
| `npm run smoke` | headless Chrome over the DevTools Protocol: 16 routes × 2 languages × 2 themes × 2 widths, checking console errors, horizontal overflow, untranslated text, contrast and control names; then a full incident through the interface, the terminal guards, reduced motion and no WebGL |

See the decision records in [adr/](adr/).
