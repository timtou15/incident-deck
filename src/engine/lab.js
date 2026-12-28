/**
 * Replays past alerts with other settings. The synthetic data knows which failure
 * caused each alert (`truth`), so a setting can be judged, not just counted:
 *   split   one failure paged people as several groups
 *   merged  one group mixed unrelated failures
 *   missed  a real failure never reached anyone
 */
import { triage } from './alerts.js';

const real = (alert) => alert.truth && !alert.truth.startsWith('noise');

export function replay(alerts, topology, tuning) {
  const { groups, funnel } = triage(alerts, topology, tuning);
  const seen = new Map();
  let merged = 0;
  let noisePages = 0;
  for (const group of groups) {
    const truths = new Set(group.alerts.filter(real).map((a) => a.truth));
    for (const t of truths) seen.set(t, (seen.get(t) ?? 0) + 1);
    if (truths.size > 1) merged += 1;
    if (!truths.size) noisePages += 1;
  }
  const failures = new Set(alerts.filter(real).map((a) => a.truth));
  return {
    alerts: alerts.length,
    groups: groups.length,
    reduction: funnel.reduction,
    failures: failures.size,
    split: [...seen.values()].filter((n) => n > 1).length,
    merged,
    missed: [...failures].filter((t) => !seen.has(t)).length,
    noisePages,
    exact: [...failures].filter((t) => seen.get(t) === 1).length,
  };
}

export function compareTuning(alerts, topology, current, draft) {
  const before = replay(alerts, topology, current);
  const after = replay(alerts, topology, draft);
  const better = (key, up) => Math.sign(up ? after[key] - before[key] : before[key] - after[key]);
  const verdict = after.missed > before.missed ? 'unsafe'
    : better('split') + better('merged') + better('noisePages') > 0 ? 'better'
      : better('split') + better('merged') + better('noisePages') < 0 ? 'worse' : 'same';
  return { before, after, verdict };
}
