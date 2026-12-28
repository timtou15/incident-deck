/**
 * Three clocks per severity: acknowledge the page, resolve the incident, and tell
 * customers something new. Times in minutes; null = no commitment.
 */
const MIN = 60_000;
export const SLA = Object.freeze({
  1: { ack: 5, resolve: 60, update: 30 },
  2: { ack: 15, resolve: 240, update: 30 },
  3: { ack: 60, resolve: 1440, update: null },
  4: { ack: 480, resolve: 4320, update: null },
});
const AT_RISK = 0.75;

function clock(kind, start, end, limitMin, now) {
  if (limitMin == null) return null;
  const due = start + limitMin * MIN;
  const used = ((end ?? now) - start) / (limitMin * MIN);
  const state = end != null ? (end <= due ? 'met' : 'breached') : now > due ? 'breached' : used >= AT_RISK ? 'at_risk' : 'on_track';
  return { kind, start, due, end: end ?? null, used: Math.max(0, used), state };
}

export const ackClock = (inc, now) => clock('ack', inc.detectedAt, inc.ackAt, SLA[inc.severity].ack, now);
export const resolveClock = (inc, now) => clock('resolve', inc.detectedAt, inc.resolvedAt, SLA[inc.severity].resolve, now);

/** Next public update. Runs from the last update (or the declaration) until resolved. */
export function updateClock(inc, now) {
  const limit = SLA[inc.severity].update;
  if (limit == null || inc.resolvedAt != null || inc.ackAt == null) return null;
  return clock('update', inc.updates.at(-1)?.ts ?? inc.ackAt, null, limit, now);
}

/** Largest silence between public updates compared with the promise. true/false, or null when none applies. */
export function cadenceMet(inc) {
  const limit = SLA[inc.severity].update;
  if (limit == null || inc.resolvedAt == null) return null;
  const marks = [inc.ackAt ?? inc.detectedAt, ...inc.updates.map((u) => u.ts), inc.resolvedAt].sort((a, b) => a - b);
  return marks.slice(1).every((ts, i) => ts - marks[i] <= limit * MIN * 1.05);
}

const RANK = { breached: 0, at_risk: 1, on_track: 2, met: 3 };
/** The clock that needs attention first. */
export function urgentClock(inc, now) {
  const running = [ackClock(inc, now), updateClock(inc, now), resolveClock(inc, now)].filter((c) => c && c.end == null);
  return running.sort((a, b) => RANK[a.state] - RANK[b.state] || a.due - b.due)[0] ?? null;
}
