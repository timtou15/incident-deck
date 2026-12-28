# Design

Open the [living design system](https://timtou15.github.io/incident-deck/design-system.html). It reads the real tokens and measures contrast in the browser.

## Concept

A wall screen in a network operations room. People glance at it from across the room, then walk up to work. So the first screen answers one question in one sentence, *what is broken and what does it reach*, and everything else is dense, aligned and quiet.

**If it glows, it means something.** The room is nearly black so that state is the brightest thing in it.

## Colour

| Token | Dark | Light | Meaning |
|---|---|---|---|
| `--ok` | `#3fe08a` | `#0b7544` | healthy, and the command line that is listening |
| `--warn` | `#ffb224` | `#8c5600` | degraded or running out of time |
| `--crit` | `#ff5c6c` | `#c01f37` | down or late |
| `--bg`, `--panel` | `#07090b`, `#0c1110` | `#e6eae7`, `#f8faf8` | surfaces |

State never relies on colour alone: down is a diamond, degraded a square, at risk a hollow square, always next to the word. Buttons are neutral, because a green button beside a green status would lie. The light theme has its own deeper state colours, because the dark ones are unreadable on paper.

## Type

- **Archivo**, variable in width. Headlines run at 70% width, heavy and tight, like signage. Body text at 90% keeps dense panels readable.
- **JetBrains Mono** for whatever a machine said: ids, times, readings, commands.

Both are self-hosted under the OFL.

## Layout and components

- Numbered screens (`1:Deck`, `2:Triage`), like terminal windows. The number is also the shortcut.
- A command line fixed to the bottom of every page. It is a real interface, with completion, history and the same guards as the buttons.
- Panels 10 px apart with hairline borders, like screens on a wall. No shadows.
- **LED charts**: quantities are lit cells with a fixed value. Error budgets, alerts over time and sliders share this language.
- **Ledger**: any decision made by rules shows its points and its sum.
- **Tape**: incidents as marks on four lanes, one per severity.
- The public status page breaks the style on purpose. It is the customer's screen, so it uses normal-width type and rounded corners.

## Signature: the service city

An isometric city in plain WebGL with instanced boxes. One block per service, height is traffic. The service that is down sinks into a red pit, a ring travels outwards, and the services that call it dip when it arrives. Rack lights blink on healthy blocks and go dark on failing ones. Blocks open the service they stand for.

It is hidden from screen readers, and the same facts are in the sentence and the legend beside it. It stops off-screen and in background tabs, and shows a still frame with reduced motion.

## Motion

Only state moves: the wave, the SEV-1 marker, panels of output. Everything stops with `prefers-reduced-motion`.

## Compared with the other projects

CaseGuard is a graphite console with a sidebar and an indigo accent. ChargebackDesk is an editorial report on cream paper with a serif. IncidentDeck has no sidebar, no accent colour and no serif: condensed signage, LED cells and a command line.
