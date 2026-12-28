/** Response metrics. MTTA/MTTR use SEV-1 and SEV-2 only: those are the ones that page people. */
import { ackClock, cadenceMet } from './sla.js';
import { DAY } from './slo.js';

const MIN = 60_000;
export const TARGETS = Object.freeze({ mtta: 5, mttr: 45, ackSla: 95, cadence: 90, noise: 85 });
export const POSTMORTEM_DAYS = 5;

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
const pct = (list) => (list.length ? (100 * list.filter(Boolean).length) / list.length : null);
export const inWindow = (incidents, from, to) => incidents.filter((i) => i.detectedAt >= from && i.detectedAt < to);

export function responseMetrics(incidents, now) {
  const paging = incidents.filter((i) => i.severity <= 2);
  return {
    count: incidents.length,
    paging: paging.length,
    mttd: mean(paging.map((i) => (i.detectedAt - i.startedAt) / MIN)),
    mtta: mean(paging.filter((i) => i.ackAt != null).map((i) => (i.ackAt - i.detectedAt) / MIN)),
    mttr: mean(paging.filter((i) => i.resolvedAt != null).map((i) => (i.resolvedAt - i.detectedAt) / MIN)),
    ackSla: pct(incidents.map((i) => ackClock(i, now)).filter((c) => c.end != null || c.state === 'breached').map((c) => c.state === 'met')),
    cadence: pct(incidents.map(cadenceMet).filter((x) => x != null)),
  };
}

/** Current window against the one before it. */
export function compareWindows(incidents, now, days = 30) {
  return {
    current: responseMetrics(inWindow(incidents, now - days * DAY, now + 1), now),
    previous: responseMetrics(inWindow(incidents, now - 2 * days * DAY, now - days * DAY), now),
  };
}

export function weeklyTrend(incidents, now, weeks = 12) {
  return Array.from({ length: weeks }, (_, i) => {
    const from = now - (weeks - i) * 7 * DAY;
    return { from, ...responseMetrics(inWindow(incidents, from, from + 7 * DAY), now) };
  });
}

/** Counts by a key, largest first, with minutes of customer impact. */
export function breakdown(incidents, key, now) {
  const map = new Map();
  for (const i of incidents) {
    const id = i[key] ?? 'unknown';
    const row = map.get(id) ?? { id, count: 0, minutes: 0 };
    row.count += 1;
    row.minutes += ((i.mitigatedAt ?? i.resolvedAt ?? now) - i.startedAt) / MIN;
    map.set(id, row);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.minutes - a.minutes);
}

/** SEV-1 and SEV-2 need a post-mortem within POSTMORTEM_DAYS of being resolved. */
export function postmortemState(inc, now) {
  if (inc.severity > 2 || inc.resolvedAt == null) return null;
  const due = inc.resolvedAt + POSTMORTEM_DAYS * DAY;
  if (inc.postmortemAt != null) return { state: inc.postmortemAt <= due ? 'published' : 'published_late', due };
  return { state: now > due ? 'overdue' : 'pending', due };
}

export function alertsPerBucket(alerts, now, buckets = 24, size = 3_600_000) {
  const out = Array.from({ length: buckets }, (_, i) => ({ from: now - (buckets - i) * size, warning: 0, critical: 0 }));
  for (const a of alerts) {
    const i = buckets - 1 - Math.floor((now - a.ts) / size);
    if (i >= 0 && i < buckets) out[i][a.level] += 1;
  }
  return out.map((b) => ({ ...b, total: b.warning + b.critical }));
}
