/**
 * Synthetic data: 90 days of incidents and 7 days of raw alerts, from a seeded
 * generator. Times are relative to `now`, so there is always an incident running.
 */
import { createRandom } from '../engine/prng.js';
import { scoreSeverity } from '../engine/severity.js';
import { SLA } from '../engine/sla.js';
import { SCENARIOS, signalsFor } from './scenarios.js';
import { serviceById, ACTIVE_CUSTOMERS } from './services.js';

export const DATA_VERSION = 1;
export const DEFAULT_SEED = 2291;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

let alertSeq = 0;

/** Alerts of one failure. Loud at the start, then the monitor repeats itself. */
export function stormAlerts(rnd, { scenario, service, start, minutes, truth, incidentId = null, volume = 1, seq }) {
  const out = [];
  signalsFor(scenario, service).forEach((sig, index) => {
    const total = Math.max(1, Math.round(sig.count * volume));
    for (let i = 0; i < total; i++) {
      const at = i === 0 ? index * rnd.float(0.2, 1.1) : minutes * (i / total) ** 1.25 + rnd.float(0, 0.6);
      const heat = Math.min(1, 0.45 + i / Math.max(4, total * 0.5));
      const value = sig.limit + (sig.peak - sig.limit) * heat * rnd.float(0.86, 1);
      out.push({
        id: `A${seq ? seq() : ++alertSeq}`, ts: Math.round(start + Math.min(at, minutes) * MIN), service: sig.service, monitor: sig.monitor, symptom: sig.symptom, level: sig.level,
        host: `${sig.service}-${rnd.int(1, 12)}`, value: Math.round(value * 10) / 10, limit: sig.limit, unit: sig.unit, below: !!sig.below,
        clearedAfter: null, truth, incidentId, dismissed: null,
      });
    }
  });
  return out;
}

const NOISE = [
  ['object-disk', 'ledger-db', 'disk-usage', 'saturation', '%', 80, 83],
  ['cpu-spike', 'pricing-engine', 'cpu-usage', 'saturation', '%', 85, 91],
  ['probe', 'edge-cdn', 'synthetic-check', 'availability', 'x', 1, 1],
  ['gc-pause', 'accounts-api', 'gc-pause', 'latency', 's', 0.5, 0.8],
  ['retry', 'webhooks', 'retry-rate', 'errors', '%', 5, 7],
  ['pod', 'mobile-bff', 'pod-restarts', 'availability', 'x', 2, 3],
];

function noiseAlerts(rnd, now) {
  const out = [];
  const push = (n, ts, clearedAfter, truth) => {
    const [, service, monitor, symptom, unit, limit, peak] = n;
    out.push({
      id: `A${++alertSeq}`, ts: Math.round(ts), service, monitor, symptom, level: 'warning', host: `${service}-${rnd.int(1, 12)}`,
      value: Math.round(rnd.float(limit, peak) * 10) / 10, limit, unit, below: false, clearedAfter: Math.round(clearedAfter), truth, incidentId: null, dismissed: 'noise',
    });
  };
  // Short blips: most clear inside two minutes, some hang around and do page.
  for (let i = 0; i < 230; i++) {
    const n = rnd.pick(NOISE);
    push(n, now - rnd.float(1.2 * HOUR, 7 * DAY), rnd.chance(0.8) ? rnd.float(0.3, 1.9) * MIN : rnd.float(2.2, 9) * MIN, `noise-${i}`);
  }
  // Flapping monitors: fire and clear again and again for an hour or so.
  for (let i = 0; i < 9; i++) {
    const n = NOISE[i % 2 ? 0 : 4];
    const start = i === 0 ? now - 75 * MIN : now - rnd.float(6 * HOUR, 7 * DAY);
    for (let k = 0; k < rnd.int(9, 14); k++) push(n, start + k * rnd.float(4, 6) * MIN, rnd.float(1.2, 3.6) * MIN, `noise-flap-${i}`);
  }
  return out.filter((a) => a.ts < now - 5 * MIN);
}

/** Short but real failures: customers felt them, then the platform healed itself. */
function briefFailures(rnd, now) {
  return [1.6, 3.3, 5.8].flatMap((days, i) => {
    const service = ['pix-gateway', 'auth-service', 'card-processor'][i];
    return Array.from({ length: 6 }, (_, k) => ({
      id: `A${++alertSeq}`, ts: Math.round(now - days * DAY + k * 40_000), service, monitor: 'error-rate', symptom: 'errors', level: 'critical', host: `${service}-${rnd.int(1, 12)}`,
      value: Math.round(rnd.float(3, 7) * 10) / 10, limit: 2, unit: '%', below: false, clearedAfter: Math.round(rnd.float(4.2, 6.8) * MIN), truth: `brief-${i}`, incidentId: null, dismissed: 'self_healed',
    }));
  });
}

export function impactFacts(inc) {
  const service = serviceById(inc.service);
  return { tier: service.tier, impactPct: inc.impactPct, symptom: SCENARIOS[inc.scenario].symptom, money: !!service.money, affected: inc.services.length, workaround: inc.workaround };
}

const ENGINEERS = ['iris', 'noel', 'me'];

function pastIncident(rnd, now, ageDays, id) {
  const scenario = rnd.weighted([['bad_deploy', 24], ['db_pool', 8], ['queue_backlog', 16], ['provider_errors', 14], ['cache_miss', 11], ['index_lag', 9], ['job_failure', 9], ['cert_expiry', 5], ['flag_rollout', 8]]);
  const def = SCENARIOS[scenario];
  const service = rnd.pick(def.services);
  const [lo, hi] = def.impact;
  const inc = {
    id, scenario, service, services: [...new Set([service, ...signalsFor(scenario, service).map((x) => x.service)])],
    impactPct: Math.round(rnd.float(lo, hi)), workaround: rnd.chance(0.3),
  };
  inc.severity = scoreSeverity(impactFacts(inc)).level;
  const recent = ageDays <= 30;
  const paging = inc.severity <= 2;
  const startedAt = Math.round(now - ageDays * DAY + rnd.float(-5, 5) * HOUR);
  const detect = rnd.normal(recent ? 2.6 : 3.4, 1.6, 0.4, 12);
  const ack = paging ? rnd.normal(recent ? 3.1 : 4.3, 1.5, 0.6, recent ? 9 : 13) : SLA[inc.severity].ack * rnd.normal(0.45, 0.25, 0.05, 1.3);
  const fix = { 1: rnd.normal(recent ? 41 : 47, 13, 18, 95), 2: rnd.normal(recent ? 43 : 52, 15, 14, 120), 3: rnd.normal(210, 90, 40, 900), 4: rnd.normal(900, 400, 90, 2600) }[inc.severity];
  Object.assign(inc, {
    startedAt, detectedAt: Math.round(startedAt + detect * MIN),
    state: 'resolved', cause: def.cause, assignee: rnd.pick(ENGINEERS), commander: paging ? rnd.pick(['bea', 'davi']) : null,
  });
  inc.ackAt = Math.round(inc.detectedAt + ack * MIN);
  inc.resolvedAt = Math.round(inc.ackAt + fix * MIN);
  inc.mitigatedAt = Math.round(inc.ackAt + fix * MIN * rnd.float(0.62, 0.82));
  if (inc.resolvedAt > now - 6 * HOUR) return null;
  inc.customers = Math.round((ACTIVE_CUSTOMERS * inc.impactPct) / 100 * rnd.float(0.85, 1.12));
  inc.tickets = Math.round(inc.customers * rnd.float(0.03, 0.16));
  inc.macroSent = inc.severity <= 2 ? rnd.chance(0.85) : rnd.chance(0.3);
  inc.steps = rnd.chance(0.88) ? [0, 1, 2] : [];
  inc.updates = [];
  if (paging) {
    const gap = SLA[inc.severity].update * MIN * (rnd.chance(recent ? 0.78 : 0.62) ? 0.85 : 1.6);
    const names = ['investigating', 'identified', 'monitoring'];
    let ts = inc.ackAt + 4 * MIN;
    for (let i = 0; ts < inc.resolvedAt - 2 * MIN && i < 8; i++, ts += gap) inc.updates.push({ ts: Math.round(ts), state: ts > inc.mitigatedAt ? 'monitoring' : names[Math.min(i, 1)], text: null });
    inc.updates.push({ ts: inc.resolvedAt - MIN, state: 'resolved', text: null });
  }
  const age = now - inc.resolvedAt;
  inc.postmortemAt = paging && age > 3 * DAY && rnd.chance(0.92) ? Math.round(inc.resolvedAt + rnd.normal(2.8, 1.1, 0.5, 6.5) * DAY) : null;
  if (inc.postmortemAt > now) inc.postmortemAt = null;
  inc.timeline = pastTimeline(inc);
  return inc;
}

function pastTimeline(inc) {
  const sig = signalsFor(inc.scenario, inc.service).at(-1);
  const who = inc.assignee;
  const span = inc.mitigatedAt - inc.ackAt;
  const list = [
    { ts: inc.detectedAt, type: 'fired', actor: 'monitor', p: { monitor: sig.monitor, service: sig.service } },
    { ts: inc.detectedAt + 5000, type: 'paged', actor: 'monitor', p: {} },
    { ts: inc.ackAt, type: 'acked', actor: who, p: {} },
    { ts: inc.ackAt + 40_000, type: 'declared', actor: who, p: { severity: inc.severity } },
    ...inc.steps.map((step, i) => ({ ts: Math.round(inc.ackAt + span * (0.2 + i * 0.25)), type: 'step', actor: who, p: { step } })),
    { ts: Math.round(inc.ackAt + span * 0.5), type: 'identified', actor: who, p: { cause: inc.cause } },
    ...inc.updates.map((u) => ({ ts: u.ts, type: 'update', actor: 'rute', p: { state: u.state } })),
    { ts: inc.mitigatedAt, type: 'monitoring', actor: who, p: {} },
    { ts: inc.resolvedAt, type: 'resolved', actor: who, p: {} },
  ];
  if (inc.macroSent) list.push({ ts: Math.round(inc.ackAt + span * 0.6), type: 'macro', actor: 'rute', p: { tickets: inc.tickets } });
  if (inc.postmortemAt) list.push({ ts: inc.postmortemAt, type: 'postmortem', actor: who, p: {} });
  return list.sort((a, b) => a.ts - b.ts);
}

/** The situation the visitor walks into. */
function openIncidents(now) {
  const at = (min, sec = 0) => now - min * MIN + sec * 1000;
  const base = { workaround: false, mitigatedAt: null, resolvedAt: null, macroSent: false, updates: [], steps: [], postmortemAt: null, commander: null };
  return [
    {
      ...base, id: 'INC-2292', scenario: 'queue_backlog', service: 'webhooks', services: ['webhooks', 'event-bus'], severity: 3, impactPct: 7, state: 'triggered', cause: null,
      startedAt: at(53), detectedAt: at(49), ackAt: null, assignee: null, customers: 371, tickets: 19,
      timeline: [
        { ts: at(49), type: 'fired', actor: 'monitor', p: { monitor: 'delivery-delay', service: 'webhooks' } },
        { ts: at(49, 5), type: 'paged', actor: 'monitor', p: {} },
      ],
    },
    {
      ...base, id: 'INC-2291', scenario: 'db_pool', service: 'payments-api', services: ['payments-api', 'payments-db', 'pix-gateway'], severity: 1, impactPct: 34, state: 'identified', cause: 'capacity',
      startedAt: at(29), detectedAt: at(27), ackAt: at(27, 88), assignee: 'me', commander: 'bea', customers: 1842, tickets: 312, steps: [0, 1],
      updates: [{ ts: at(23), state: 'investigating', text: null }],
      timeline: [
        { ts: at(27), type: 'fired', actor: 'monitor', p: { monitor: 'p99-latency', service: 'payments-api' } },
        { ts: at(27, 6), type: 'paged', actor: 'monitor', p: {} },
        { ts: at(27, 88), type: 'acked', actor: 'me', p: {} },
        { ts: at(25, 20), type: 'declared', actor: 'me', p: { severity: 1 } },
        { ts: at(23), type: 'update', actor: 'rute', p: { state: 'investigating' } },
        { ts: at(19), type: 'step', actor: 'me', p: { step: 0 } },
        { ts: at(14), type: 'identified', actor: 'iris', p: { cause: 'capacity' } },
        { ts: at(9), type: 'step', actor: 'me', p: { step: 1 } },
      ],
    },
    {
      ...base, id: 'INC-2290', scenario: 'bad_deploy', service: 'auth-service', services: ['auth-service'], severity: 2, impactPct: 14, state: 'monitoring', cause: 'change',
      startedAt: at(54), detectedAt: at(51), ackAt: at(47), mitigatedAt: at(22), assignee: 'iris', commander: 'davi', customers: 756, tickets: 88, macroSent: true, steps: [0, 1, 2],
      updates: [{ ts: at(44), state: 'investigating', text: null }, { ts: at(21), state: 'monitoring', text: null }],
      timeline: [
        { ts: at(51), type: 'fired', actor: 'monitor', p: { monitor: 'error-rate', service: 'auth-service' } },
        { ts: at(51, 5), type: 'paged', actor: 'monitor', p: {} },
        { ts: at(47), type: 'acked', actor: 'iris', p: {} },
        { ts: at(46), type: 'declared', actor: 'iris', p: { severity: 2 } },
        { ts: at(44), type: 'update', actor: 'rute', p: { state: 'investigating' } },
        { ts: at(38), type: 'step', actor: 'iris', p: { step: 0 } },
        { ts: at(34), type: 'identified', actor: 'iris', p: { cause: 'change' } },
        { ts: at(33), type: 'step', actor: 'iris', p: { step: 1 } },
        { ts: at(30), type: 'macro', actor: 'rute', p: { tickets: 88 } },
        { ts: at(26), type: 'step', actor: 'iris', p: { step: 2, approver: 'davi' } },
        { ts: at(22), type: 'monitoring', actor: 'iris', p: {} },
        { ts: at(21), type: 'update', actor: 'rute', p: { state: 'monitoring' } },
      ],
    },
    {
      ...base, id: 'INC-2288', scenario: 'index_lag', service: 'search-index', services: ['search-index'], severity: 3, impactPct: 8, workaround: false, state: 'investigating', cause: null,
      startedAt: at(214), detectedAt: at(210), ackAt: at(192), assignee: 'noel', customers: 432, tickets: 11, steps: [0],
      timeline: [
        { ts: at(210), type: 'fired', actor: 'monitor', p: { monitor: 'index-lag', service: 'search-index' } },
        { ts: at(192), type: 'acked', actor: 'noel', p: {} },
        { ts: at(190), type: 'declared', actor: 'noel', p: { severity: 3 } },
        { ts: at(150), type: 'step', actor: 'noel', p: { step: 0 } },
      ],
    },
  ];
}

export function generateDataset({ now = Date.now(), seed = DEFAULT_SEED } = {}) {
  const rnd = createRandom(seed);
  alertSeq = 40_000;
  const past = [];
  let number = 2287;
  for (let day = 0.35; day < 90; day += rnd.float(0.45, 1.35)) {
    const inc = pastIncident(rnd, now, day, `INC-${number}`);
    if (inc) { past.push(inc); number -= 1; }
  }
  const open = openIncidents(now);
  const alerts = [...noiseAlerts(rnd, now), ...briefFailures(rnd, now)];
  for (const inc of past.filter((i) => i.detectedAt > now - 7 * DAY)) {
    alerts.push(...stormAlerts(rnd, { scenario: inc.scenario, service: inc.service, start: inc.detectedAt, minutes: Math.min(50, (inc.mitigatedAt - inc.detectedAt) / MIN), truth: inc.id, incidentId: inc.id, volume: rnd.float(0.5, 1) }));
  }
  // [incident, minutes the monitors kept firing, volume]
  for (const [id, minutes, volume] of [['INC-2292', 17, 1], ['INC-2291', 25, 1.15], ['INC-2290', 20, 1], ['INC-2288', 45, 1]]) {
    const inc = open.find((i) => i.id === id);
    alerts.push(...stormAlerts(rnd, { scenario: inc.scenario, service: inc.service, start: inc.detectedAt, minutes, truth: id, incidentId: id, volume }));
  }
  // Two failures nobody has looked at yet.
  alerts.push(...stormAlerts(rnd, { scenario: 'cache_miss', service: 'catalog-api', start: now - 9 * MIN, minutes: 8, truth: 'open-cache' }));
  alerts.push(...stormAlerts(rnd, { scenario: 'job_failure', service: 'reporting-etl', start: now - 72 * MIN, minutes: 4, truth: 'open-job' }));
  alerts.sort((a, b) => a.ts - b.ts);
  const incidents = [...open, ...past];
  const audit = incidents.flatMap((i) => i.timeline.filter((e) => e.actor !== 'monitor' && e.ts > now - 14 * DAY).map((e) => ({ ...e, incidentId: i.id }))).sort((a, b) => a.ts - b.ts)
    .map((e, i) => ({ id: `EV-${1000 + i}`, ...e }));
  return { version: DATA_VERSION, seed, generatedAt: now, incidents, alerts, audit, nextIncident: 2293, nextAlert: alertSeq + 1 };
}

const TIMES = ['startedAt', 'detectedAt', 'ackAt', 'mitigatedAt', 'resolvedAt', 'postmortemAt'];
/** Moves the whole dataset forward so the live incident is still live on the next visit. */
export function rebaseDataset(data, now) {
  const by = now - data.generatedAt;
  const move = (e) => ({ ...e, ts: e.ts + by });
  return {
    ...data, generatedAt: now,
    incidents: data.incidents.map((i) => {
      const next = { ...i, timeline: i.timeline.map(move), updates: i.updates.map(move) };
      for (const key of TIMES) if (next[key] != null) next[key] += by;
      return next;
    }),
    alerts: data.alerts.map(move),
    audit: data.audit.map(move),
  };
}
