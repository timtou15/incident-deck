# Security policy

IncidentDeck is a static demo. It runs in the browser, talks to no server and stores data only in the visitor's `localStorage`. There is no real personal data: every company, person, service and incident is generated.

Please report security issues through **GitHub, Security, Report a vulnerability** instead of a public issue.

## Defences in place

- Strict Content-Security-Policy: `default-src 'none'`, no inline scripts or styles, same-origin files only, `form-action 'none'`.
- The DOM is built from text nodes. `npm run check` fails if a raw-HTML API appears in `src/`. The Markdown preview of post-mortems follows the same rule.
- The command line parses a fixed list of commands. It never evaluates input, and it goes through the same guards as the buttons.
- CSV exports neutralise formula injection (`=`, `+`, `-`, `@`, tab, carriage return).
- Fonts are self-hosted. The page makes no third-party request.
- Every action is added to an audit trail that the interface cannot edit.
