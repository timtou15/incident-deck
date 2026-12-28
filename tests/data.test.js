import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDataset, rebaseDataset } from '../src/data/seed.js';
import { SERVICES, serviceById, personById } from '../src/data/services.js';
import { SCENARIOS, guessScenario } from '../src/data/scenarios.js';
import { triage } from '../src/engine/alerts.js';
import { serviceHealth, countStates, telemetry } from '../src/engine/health.js';
import { layoutCity, blockHeight, insideHull } from '../src/ui/city.js';
import { niceStep } from '../src/ui/charts.js';
import { hexToRgb } from '../src/ui/stage.js';
import { toMarkdown } from '../src/engine/postmortem.js';
import { setLang, t } from '../src/i18n.js';
import { fmt } from '../src/ui/dom.js';
import { createRandom } from '../src/engine/prng.js';
import { topology, NOW, DAY } from './helpers.js';

const data = generateDataset({ now: NOW });
const open = data.incidents.filter((i) => i.state !== 'resolved');
const health = serviceHealth(SERVICES, open, topology);

test('the same seed gives the same data, another seed does not', () => {
  assert.deepEqual(generateDataset({ now: NOW }), data);
  assert.notDeepEqual(generateDataset({ now: NOW, seed: 7 }).incidents, data.incidents);
});

test('ids are unique and nothing happens in the future', () => {
  for (const list of [data.incidents, data.alerts, data.audit]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.ok(data.alerts.every((a) => a.ts <= NOW));
  assert.ok(data.incidents.every((i) => i.timeline.every((e) => e.ts <= NOW)));
});

test('incident times are in order and references exist', () => {
  for (const i of data.incidents) {
    const marks = [i.startedAt, i.detectedAt, i.ackAt, i.mitigatedAt, i.resolvedAt, i.postmortemAt].filter((x) => x != null);
    assert.deepEqual(marks, [...marks].sort((a, b) => a - b), i.id);
    assert.ok(i.services.includes(i.service) && i.services.every(serviceById) && SCENARIOS[i.scenario], i.id);
    assert.ok(!i.assignee || personById(i.assignee), i.id);
  }
});

test('the visitor walks into one SEV-1, a page nobody took and two waiting groups', () => {
  assert.deepEqual(open.map((i) => i.severity).sort(), [1, 2, 3, 3]);
  assert.equal(open.filter((i) => i.ackAt == null).length, 1);
  const { groups } = triage(data.alerts.filter((a) => a.ts > NOW - DAY), topology);
  const waiting = groups.filter((g) => !g.incidentId && !g.dismissed);
  assert.deepEqual(waiting.map(guessScenario).sort(), ['cache_miss', 'job_failure']);
  assert.equal(groups.find((g) => g.incidentId === 'INC-2291').origin.id, 'payments-db');
});

test('rebasing moves every time by the same amount', () => {
  const later = rebaseDataset(data, NOW + 5 * DAY);
  assert.equal(later.incidents[1].ackAt - data.incidents[1].ackAt, 5 * DAY);
  assert.equal(later.incidents[1].updates[0].ts - data.incidents[1].updates[0].ts, 5 * DAY);
  assert.equal(later.alerts[0].ts - data.alerts[0].ts, 5 * DAY);
  assert.equal(later.incidents[0].ackAt, null);
});

test('health: down, degraded, impacted by distance, recovering', () => {
  assert.equal(health.get('payments-api').state, 'down');
  assert.equal(health.get('payments-db').state, 'degraded');
  assert.deepEqual([health.get('checkout-web').state, health.get('checkout-web').from], ['impacted', 'payments-api']);
  assert.equal(health.get('auth-service').recovering, true);
  assert.equal(Object.values(countStates(health)).reduce((a, b) => a + b, 0), SERVICES.length);
  assert.ok([...serviceHealth(SERVICES, [], topology).values()].every((h) => h.state === 'ok'));
});

test('telemetry is stable and worse when the service is worse', () => {
  const x = serviceById('payments-api');
  assert.deepEqual(telemetry(x, health.get(x.id)), telemetry(x, health.get(x.id)));
  assert.ok(telemetry(x, { state: 'down' }).value > telemetry(x, { state: 'degraded' }).value);
  assert.ok(telemetry(x, { state: 'degraded' }).value > telemetry(x, { state: 'ok' }).value);
});

test('the city has exactly one block per service, each on its own cell', () => {
  const blocks = layoutCity(SERVICES, health);
  assert.deepEqual(blocks.map((b) => b.id), SERVICES.map((x) => x.id));
  assert.equal(new Set(blocks.map((b) => `${b.x},${b.z}`)).size, SERVICES.length);
});

test('block height follows traffic and only the service that is down is sunk', () => {
  const blocks = layoutCity(SERVICES, health);
  const sorted = [...blocks].sort((a, b) => a.rps - b.rps);
  assert.ok(sorted.every((b, i) => !i || b.height > sorted[i - 1].height || b.rps === sorted[i - 1].rps));
  assert.deepEqual(blocks.filter((b) => b.top < 0).map((b) => b.id), ['payments-api']);
  assert.ok(blockHeight(0) > 0);
});

test('geometry helpers', () => {
  const square = [[0, 0], [2, 0], [2, 2], [0, 2]];
  assert.equal(insideHull(1, 1, square), true);
  assert.equal(insideHull(3, 1, square), false);
  assert.deepEqual([niceStep(6.9), niceStep(81), niceStep(0.9)], [5, 50, 0.5]);
  assert.deepEqual(hexToRgb(' #ff0000 '), [1, 0, 0]);
  assert.deepEqual(hexToRgb('red'), [0.5, 0.5, 0.5]);
});

test('post-mortems have every section and never name a person, in both languages', () => {
  const names = /Bea|Davi|Iris|Noel|Rute/;
  for (const lang of ['en', 'pt']) {
    setLang(lang);
    for (const inc of data.incidents.slice(0, 30)) {
      const md = toMarkdown(inc, { t, fmt, impactedServices: inc.services, describeEvent: (e) => t(`event.${e.type}`, e.p) });
      assert.equal(md.match(/^## /gm).length, 7, inc.id);
      assert.ok(!names.test(md) && !/undefined|NaN|\{\w+\}/.test(md), inc.id);
    }
  }
  setLang('en');
});

test('plural and missing keys', () => {
  assert.equal(t('incidents.count', { n: 1 }), '1 incident');
  assert.equal(t('incidents.count', { n: 2 }), '2 incidents');
  assert.equal(t('not.a.key'), 'not.a.key');
  assert.deepEqual([45_000, 192_000, 2_880_000, 12_600_000, 187_200_000, 600_000, null].map(fmt.duration), ['45s', '3m12s', '48m', '3h30m', '2d4h', '10m', '–']);
});

test('random helpers stay in range', () => {
  const r = createRandom(3);
  for (let i = 0; i < 300; i++) {
    const n = r.int(2, 4);
    assert.ok(n >= 2 && n <= 4 && r.normal(0, 1, -1, 1) <= 1 && r.float(5, 6) >= 5);
  }
  assert.equal(r.weighted([['a', 0], ['b', 1]]), 'b');
  assert.ok(['x', 'y'].includes(r.pick(['x', 'y'])));
});
