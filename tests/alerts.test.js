import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSignals, correlate, triage, mergeTuning, DEFAULT_TUNING } from '../src/engine/alerts.js';
import { createTopology } from '../src/engine/topology.js';
import { replay, compareTuning } from '../src/engine/lab.js';
import { alert, topology, MIN } from './helpers.js';

const blip = (min, service, clearMin, extra) => alert(min, service, { level: 'warning', clearedAfter: clearMin * MIN, truth: 'noise-1', ...extra });

test('the same monitor on many hosts is one signal', () => {
  const { signals } = buildSignals([alert(9, 'ledger', { host: 'a' }), alert(8, 'ledger', { host: 'b' }), alert(7, 'ledger', { host: 'c' })]);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].alerts.length, 3);
});

test('a repeat after the window starts a new signal; exactly on the window joins', () => {
  assert.equal(buildSignals([alert(20, 'ledger'), alert(10, 'ledger')]).signals.length, 1);
  assert.equal(buildSignals([alert(21, 'ledger'), alert(10, 'ledger')]).signals.length, 2);
});

test('alerts that clear quickly are held, critical or not', () => {
  const { signals, held } = buildSignals([blip(30, 'ledger', 1)]);
  assert.equal(signals[0].muted, 'transient');
  assert.equal(held, 1);
  assert.equal(buildSignals([blip(30, 'ledger', 2)]).signals[0].muted, null, 'clearing exactly at the limit still pages');
});

test('flapping needs fire-and-clear cycles, not many hosts at once', () => {
  const flap = [0, 5, 10, 15].map((k) => blip(60 - k, 'ledger-db', 3));
  assert.equal(buildSignals(flap).signals[0].muted, 'flapping');
  const outage = [0, 1, 2, 3, 4].map((k) => blip(60 - k, 'ledger-db', 7, { host: `h${k}` }));
  assert.equal(buildSignals(outage).signals[0].muted, null);
  assert.equal(buildSignals([...flap, alert(42, 'ledger-db')]).signals[0].muted, null, 'still firing is never muted');
});

test('dependent services close in time become one group with its probable origin', () => {
  const { groups } = triage([alert(10, 'payments-db'), alert(9, 'payments-api'), alert(8, 'pix-gateway')], topology);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].origin.id, 'payments-db');
  assert.deepEqual(groups[0].origin.explains.sort(), ['payments-api', 'pix-gateway']);
  assert.deepEqual(groups[0].links.map((l) => l.reason), ['first', 'graph', 'graph']);
});

test('services that only share a dependency stay apart', () => {
  assert.equal(topology.distance('notifications', 'webhooks'), Infinity);
  assert.equal(triage([alert(10, 'notifications'), alert(9, 'webhooks')], topology).groups.length, 2);
});

test('time and distance limits split groups', () => {
  const far = [alert(40, 'payments-db'), alert(9, 'payments-api')];
  assert.equal(triage(far, topology).groups.length, 2);
  const hops = [alert(10, 'payments-db'), alert(9, 'checkout-web')];
  assert.equal(triage(hops, topology).groups.length, 1);
  assert.equal(triage(hops, topology, { ...DEFAULT_TUNING, maxHops: 1 }).groups.length, 2);
});

test('a group follows the incident of its alerts, and dismissal needs all of them', () => {
  const linked = triage([alert(5, 'ledger', { incidentId: 'INC-1' }), alert(4, 'ledger')], topology).groups[0];
  assert.equal(linked.incidentId, 'INC-1');
  const half = triage([alert(5, 'ledger', { dismissed: 'noise' }), alert(4, 'ledger')], topology).groups[0];
  assert.equal(half.dismissed, null);
});

test('funnel adds up and an empty input is safe', () => {
  const { funnel } = triage([alert(10, 'ledger'), alert(9, 'ledger'), blip(50, 'edge-cdn', 1)], topology);
  assert.deepEqual([funnel.alerts, funnel.held, funnel.signals, funnel.groups], [3, 1, 1, 1]);
  assert.equal(triage([], topology).funnel.reduction, 0);
  assert.deepEqual(correlate([], topology), []);
});

test('saved tuning is clamped and bad values fall back', () => {
  assert.deepEqual(mergeTuning(null), { ...DEFAULT_TUNING });
  const t = mergeTuning({ graceMin: 999, dedupMin: 'x', maxHops: 0, flapCount: null });
  assert.deepEqual([t.graceMin, t.dedupMin, t.maxHops, t.flapCount], [10, 10, 0, 4]);
});

test('unknown dependencies are refused; unknown services are harmless', () => {
  assert.throws(() => createTopology([{ id: 'a', deps: ['ghost'] }]), /ghost/);
  assert.equal(topology.blastRadius('ghost').size, 0);
  assert.equal(topology.distance('ghost', 'ledger'), Infinity);
  assert.equal(topology.probableOrigin([]), null);
  assert.deepEqual(topology.callersOf('payments-db'), ['payments-api']);
});

test('replay scores split, mixed, missed and false alarms', () => {
  const list = [alert(100, 'ledger', { truth: 'x' }), alert(60, 'ledger', { truth: 'x' }), alert(30, 'payments-db', { truth: 'y' }), alert(29, 'payments-api', { truth: 'z' }), blip(200, 'edge-cdn', 5), blip(300, 'redis-cache', 1, { truth: 'real' })];
  const r = replay(list, topology, DEFAULT_TUNING);
  assert.deepEqual([r.failures, r.split, r.merged, r.missed, r.noisePages], [4, 1, 1, 1, 1]);
});

test('a quieter setting that loses a failure is unsafe', () => {
  const list = [blip(100, 'ledger', 5, { truth: 'real' }), blip(50, 'edge-cdn', 5)];
  assert.equal(compareTuning(list, topology, DEFAULT_TUNING, { ...DEFAULT_TUNING, graceMin: 8 }).verdict, 'unsafe');
  assert.equal(compareTuning(list.slice(1), topology, DEFAULT_TUNING, { ...DEFAULT_TUNING, graceMin: 8 }).verdict, 'better');
  assert.equal(compareTuning(list.slice(1), topology, { ...DEFAULT_TUNING, graceMin: 8 }, DEFAULT_TUNING).verdict, 'worse');
  assert.equal(compareTuning(list, topology, DEFAULT_TUNING, DEFAULT_TUNING).verdict, 'same');
});
