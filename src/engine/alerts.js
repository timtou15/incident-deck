/**
 * From raw alerts to things a person should look at, in four explainable steps:
 *   1. hold       alerts that clear by themselves within `graceMin` never page
 *   2. dedupe     same monitor on the same service within `dedupMin` = one signal
 *   3. flapping   a signal that fires, clears and fires again `flapCount`+ times in an hour is muted
 *   4. correlate  signals close in time (`correlateMin`) AND linked in the service
 *                 graph (`maxHops`) become one group
 */
const MIN = 60_000;

export const DEFAULT_TUNING = Object.freeze({ graceMin: 2, dedupMin: 10, flapCount: 4, correlateMin: 15, maxHops: 2 });
export const TUNING_LIMITS = Object.freeze({ graceMin: [0, 10], dedupMin: [1, 60], flapCount: [2, 12], correlateMin: [1, 60], maxHops: [0, 4] });

export function mergeTuning(value) {
  const out = { ...DEFAULT_TUNING };
  for (const [key, [min, max]] of Object.entries(TUNING_LIMITS)) {
    const n = Number(value?.[key]);
    if (value?.[key] != null && Number.isFinite(n)) out[key] = Math.min(max, Math.max(min, Math.round(n)));
  }
  return out;
}

/** The host is left out on purpose: 40 pods with the same problem are one problem. */
export const fingerprint = (alert) => `${alert.service}/${alert.monitor}`;
const cleared = (alert) => alert.clearedAfter != null;

/**
 * Most fire-and-clear cycles inside any hour. A new cycle starts only after the last
 * alert cleared: many hosts failing at the same moment is an outage, not flapping.
 */
function cycles(alerts) {
  const starts = [];
  let clearAt = -Infinity;
  for (const a of alerts) {
    if (a.ts > clearAt) starts.push(a.ts);
    clearAt = Math.max(clearAt, a.ts + a.clearedAfter);
  }
  return Math.max(0, ...starts.map((from) => starts.filter((ts) => ts >= from && ts - from <= 60 * MIN).length));
}

export function buildSignals(alerts, tuning = DEFAULT_TUNING) {
  const signals = [];
  const open = new Map();
  let held = 0;
  for (const alert of [...alerts].sort((a, b) => a.ts - b.ts)) {
    const key = fingerprint(alert);
    const current = open.get(key);
    const joins = current && alert.ts - current.last <= tuning.dedupMin * MIN;
    if (joins) {
      current.alerts.push(alert);
      current.last = alert.ts;
    } else {
      const signal = { key, service: alert.service, monitor: alert.monitor, first: alert.ts, last: alert.ts, alerts: [alert] };
      open.set(key, signal);
      signals.push(signal);
    }
  }
  const kept = [];
  for (const signal of signals) {
    const selfCleared = signal.alerts.filter(cleared);
    const all = selfCleared.length === signal.alerts.length;
    const quick = all && signal.alerts.every((a) => a.clearedAfter < tuning.graceMin * MIN);
    signal.critical = signal.alerts.some((a) => a.level === 'critical');
    signal.flapping = all && cycles(signal.alerts) >= tuning.flapCount;
    signal.muted = signal.flapping ? 'flapping' : quick ? 'transient' : null;
    if (signal.muted) held += signal.alerts.length;
    kept.push(signal);
  }
  return { signals: kept, held };
}

export function correlate(signals, topology, tuning = DEFAULT_TUNING) {
  const groups = [];
  for (const signal of signals.filter((x) => !x.muted).sort((a, b) => a.first - b.first)) {
    let best = null;
    for (const group of groups) {
      const gap = signal.first - group.last;
      if (gap > tuning.correlateMin * MIN) continue;
      for (const member of group.signals) {
        const hops = topology.distance(signal.service, member.service);
        if (hops <= tuning.maxHops && (!best || hops < best.hops || (hops === best.hops && group.last > best.group.last))) best = { group, hops, via: member.service, gapMin: Math.max(0, Math.round(gap / MIN)) };
      }
    }
    if (best) {
      best.group.signals.push(signal);
      best.group.last = Math.max(best.group.last, signal.last);
      best.group.links.push({ service: signal.service, monitor: signal.monitor, reason: best.hops === 0 ? 'same' : 'graph', via: best.via, hops: best.hops, gapMin: best.gapMin });
    } else {
      groups.push({ signals: [signal], first: signal.first, last: signal.last, links: [{ service: signal.service, monitor: signal.monitor, reason: 'first', via: null, hops: 0, gapMin: 0 }] });
    }
  }
  return groups.map((group) => describe(group, topology));
}

function describe(group, topology) {
  const alerts = group.signals.flatMap((x) => x.alerts);
  const services = [...new Set(group.signals.map((x) => x.service))];
  const votes = new Map();
  for (const a of alerts) if (a.incidentId) votes.set(a.incidentId, (votes.get(a.incidentId) ?? 0) + 1);
  const incidentId = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    ...group,
    id: `GRP-${alerts[0].id.replace(/^\D+/, '')}`,
    alerts,
    services,
    origin: topology.probableOrigin(services),
    critical: group.signals.some((x) => x.critical),
    incidentId,
    dismissed: !incidentId && alerts.every((a) => a.dismissed) ? alerts[0].dismissed : null,
  };
}

/** The whole pipeline, plus the funnel numbers shown on screen. */
export function triage(alerts, topology, tuning = DEFAULT_TUNING) {
  const { signals, held } = buildSignals(alerts, tuning);
  const groups = correlate(signals, topology, tuning);
  return {
    signals,
    groups,
    funnel: {
      alerts: alerts.length,
      held,
      signals: signals.filter((x) => !x.muted).length,
      groups: groups.length,
      reduction: alerts.length ? 100 * (1 - groups.length / alerts.length) : 0,
    },
  };
}
