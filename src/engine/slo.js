/**
 * Error budgets and uptime. Severity decides how much of an outage counts:
 * a SEV-1 is a major outage (100% of its minutes), a SEV-2 a partial one (30%),
 * a SEV-3 is degraded performance (5%). SEV-4 does not count.
 */
const MIN = 60_000;
export const DAY = 86_400_000;
export const DOWNTIME_WEIGHT = Object.freeze({ 1: 1, 2: 0.3, 3: 0.05, 4: 0 });

/** Weighted downtime in ms inside [from, to). Impact ends when mitigated. */
export function downtime(incidents, from, to, now = to) {
  return incidents.reduce((sum, inc) => {
    const end = inc.mitigatedAt ?? inc.resolvedAt ?? now;
    return sum + Math.max(0, Math.min(end, to) - Math.max(inc.startedAt, from)) * DOWNTIME_WEIGHT[inc.severity];
  }, 0);
}

export function errorBudget(service, incidents, now, windowDays = 30) {
  const from = now - windowDays * DAY;
  const own = incidents.filter((i) => i.service === service.id);
  const down = downtime(own, from, now, now);
  const budget = windowDays * DAY * (1 - service.slo / 100);
  return {
    budgetMin: budget / MIN,
    spentMin: down / MIN,
    remaining: 1 - down / budget,
    availability: 100 * (1 - down / (windowDays * DAY)),
    met: down <= budget,
  };
}

/** One entry per day, oldest first: { day, uptime, worst } for the public status page. */
export function uptimeDays(incidents, now, days = 90) {
  const today = new Date(now);
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  return Array.from({ length: days }, (_, i) => {
    const from = end - (days - i) * DAY;
    const to = Math.min(from + DAY, now);
    const hit = incidents.filter((x) => x.startedAt < to && (x.mitigatedAt ?? x.resolvedAt ?? now) > from && DOWNTIME_WEIGHT[x.severity] > 0);
    return { day: from, uptime: 100 * (1 - Math.min(1, downtime(hit, from, to, now) / Math.max(1, to - from))), worst: hit.length ? Math.min(...hit.map((x) => x.severity)) : null };
  });
}

export const averageUptime = (list) => (list.length ? list.reduce((s, d) => s + d.uptime, 0) / list.length : 100);
