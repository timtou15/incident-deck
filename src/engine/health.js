/**
 * State of every service, from open incidents and the service graph:
 *   down        primary service of a SEV-1 that is not mitigated
 *   degraded    named in another open incident, or recovering from one
 *   impacted    healthy itself, but calls something that is down (`hops` away)
 *   ok
 */
import { createRandom } from './prng.js';

const RANK = { down: 0, degraded: 1, impacted: 2, ok: 3 };
export const IMPACT_HOPS = 2;

export function serviceHealth(services, incidents, topology) {
  const health = new Map(services.map((s) => [s.id, { state: 'ok', incidentId: null, from: null, hops: 0, recovering: false }]));
  const set = (id, next) => { if (health.has(id) && RANK[next.state] < RANK[health.get(id).state]) health.set(id, { incidentId: null, from: null, hops: 0, recovering: false, ...next }); };
  const active = incidents.filter((i) => i.state !== 'resolved');
  for (const inc of active) {
    const recovering = inc.state === 'monitoring';
    if (inc.severity === 1 && !recovering) set(inc.service, { state: 'down', incidentId: inc.id });
    else if (inc.severity <= 3) set(inc.service, { state: 'degraded', incidentId: inc.id, recovering });
    if (!recovering && inc.severity <= 2) for (const id of inc.services) set(id, { state: 'degraded', incidentId: inc.id });
  }
  for (const [id, h] of [...health]) if (h.state === 'down') {
    for (const [other, hops] of topology.blastRadius(id)) if (hops > 0 && hops <= IMPACT_HOPS) set(other, { state: 'impacted', incidentId: h.incidentId, from: id, hops });
  }
  return health;
}

export function countStates(health) {
  const out = { down: 0, degraded: 0, impacted: 0, ok: 0 };
  for (const h of health.values()) out[h.state] += 1;
  return out;
}

const NORMAL = { availability: [99.93, 99.99], latency: [0.18, 0.42], errors: [0.04, 0.22], lag: [2, 9], saturation: [38, 61] };
const BAD = { availability: [96.2, 98.4], latency: [3.6, 4.4], errors: [5.2, 7.9], lag: [280, 420], saturation: [94, 98] };
const SOFT = { availability: [99.1, 99.5], latency: [1.1, 1.8], errors: [1.1, 2.3], lag: [34, 58], saturation: [86, 93] };

/** Simulated live reading for a service: current value and the last `points` samples. */
export function telemetry(service, health, points = 24) {
  const rnd = createRandom([...service.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7));
  const kind = service.metric;
  const [lo, hi] = NORMAL[kind];
  const calm = Array.from({ length: points }, () => rnd.float(lo, hi));
  const range = { down: BAD, degraded: SOFT, impacted: null, ok: null }[health.state];
  if (!range) return { kind, value: calm.at(-1), series: calm };
  const target = rnd.float(...range[kind]);
  const from = Math.round(points * (health.state === 'down' ? 0.55 : 0.4));
  const series = calm.map((v, i) => (i < from ? v : v + (target - v) * Math.min(1, ((i - from + 1) / (points - from)) ** 0.7) * rnd.float(0.94, 1)));
  series[points - 1] = target;
  if (health.recovering) for (let i = points - 6; i < points; i++) series[i] = target + (calm[i] - target) * ((i - points + 7) / 9);
  return { kind, value: series.at(-1), series };
}
