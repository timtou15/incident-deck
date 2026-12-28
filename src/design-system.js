/** Living design system: colours and contrast are read from the real tokens, so it cannot drift. */
import { h, icon, mount } from './ui/dom.js';
import { token } from './ui/stage.js';
import { serviceCity } from './ui/city.js';
import { sparkline, ledColumns, ledBar } from './ui/charts.js';
import { sev, healthTag, ledger } from './ui/parts.js';
import { scoreSeverity } from './engine/severity.js';
import { serviceHealth } from './engine/health.js';
import { createTopology } from './engine/topology.js';
import { SERVICES } from './data/services.js';

export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const section = (title, note, ...body) => h('section', null, h('div', null, h('h2', null, title), h('p', null, note)), h('div', { class: 'ds__col' }, body));
const swatches = (names, on) => h('ul', { class: 'ds__swatches' }, names.map((name) => h('li', null, h('div', { class: 'ds__chip', style: { background: `var(${name})` } }), h('b', null, name), h('span', null, token(name), on ? ` ${contrast(token(name), token(on)).toFixed(1)}:1` : ''))));
const demo = [{ service: 'payments-api', services: ['payments-api', 'payments-db'], severity: 1, state: 'identified', id: 'INC-1' }];

function render() {
  const dark = document.documentElement.dataset.theme !== 'light';
  const health = serviceHealth(SERVICES, demo, createTopology(SERVICES));
  const city = serviceCity(SERVICES, health, { named: [{ id: 'payments-api', text: 'payments-api' }] });
  const leds = [3, 5, 2, 8, 14, 32, 41, 28, 12].map((total, i) => ({ from: Date.now() - (9 - i) * 600_000, total, critical: Math.max(0, total - 10) }));
  mount(document.getElementById('ds'),
    h('header', null, h('a', { class: 'brand', href: './' }, 'INCIDENT', h('span', null, '//'), 'DECK'), h('button', { class: 'btn', type: 'button', onClick: () => { document.documentElement.dataset.theme = dark ? 'light' : 'dark'; render(); } }, icon(dark ? 'sun' : 'moon'), 'Switch theme')),
    h('h1', null, 'If it glows, it means something.'),
    h('p', { class: 'ds__lead' }, 'IncidentDeck is a wall screen in an operations room. The room is nearly black so that state is the brightest thing in it. Green is healthy, amber is degraded, red is down. No other element may use them for decoration.'),
    section('Surfaces', 'Depth is a small step of lightness and a hairline.', swatches(['--bg', '--panel', '--raised', '--line', '--line-2'])),
    section('Ink', 'Contrast measured now, on a panel. Text needs 4.5:1.', swatches(['--ink', '--ink-2', '--ink-3'], '--panel')),
    section('State', 'Always with a word and a shape: diamond, square, hollow square.', swatches(['--ok', '--warn', '--crit'], '--panel'), h('div', { class: 'row' }, ['down', 'degraded', 'impacted', 'ok'].map(healthTag)), h('div', { class: 'row' }, [1, 2, 3, 4].map(sev))),
    section('Type', 'Archivo, condensed, for words. JetBrains Mono for whatever a machine said.', h('h1', null, 'payments-api is down.'), h('p', null, 'Body text runs at 90% width so dense panels stay readable.'), h('p', { class: 'mono' }, 'INC-2291  p99 4.2s > 2s  15:36:43')),
    section('Actions', 'One filled button per panel. It is neutral, never a state colour.', h('div', { class: 'row' }, h('button', { class: 'btn btn--main', type: 'button' }, 'Acknowledge'), h('button', { class: 'btn', type: 'button' }, 'Merge into…'), h('button', { class: 'btn', type: 'button', disabled: true }, 'Publish update'))),
    section('LED charts', 'Quantities are lit cells. Each cell is a fixed amount.', ledColumns(leds, { label: (b) => `${b.total} alerts, ${b.critical} critical` }), h('div', { class: 'row' }, ledBar(0.9, 'ok'), ledBar(0.2, 'warn'), sparkline([2, 2.1, 1.9, 2.4, 3.8, 4.1], 'down'))),
    section('Ledger', 'A decision made by rules shows every point.', ledger(scoreSeverity({ tier: 1, impactPct: 34, symptom: 'latency', money: true, affected: 3 }))),
    section('Service city', 'The signature is a chart: one block per service, height is traffic, the sunken block is down. It rests with reduced motion, off-screen and in background tabs.', city ? h('div', { class: 'city' }, city) : h('p', { class: 'dim' }, 'WebGL is not available here.')));
}
render();
