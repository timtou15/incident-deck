/**
 * Explainable severity. Every point comes from a factor the responder can read,
 * and the sum is compared with thresholds the team can tune.
 */
export const DEFAULT_THRESHOLDS = Object.freeze({ sev1: 70, sev2: 48, sev3: 25 });
export const THRESHOLD_LIMITS = Object.freeze({ sev1: [55, 95], sev2: [35, 69], sev3: [10, 47] });
const TIER = { 1: 30, 2: 18, 3: 8 };
const SYMPTOM = { errors: 15, availability: 15, latency: 10, lag: 6, saturation: 4, job: 3 };
/** Share of a service's customers who feel each symptom. */
export const SYMPTOM_REACH = Object.freeze({ errors: 0.5, availability: 0.6, latency: 0.55, lag: 0.25, saturation: 0.1, job: 0 });
export const SYMPTOMS = Object.keys(SYMPTOM);

export function mergeThresholds(value) {
  const out = { ...DEFAULT_THRESHOLDS };
  for (const [key, [min, max]] of Object.entries(THRESHOLD_LIMITS)) {
    const n = Number(value?.[key]);
    if (value?.[key] != null && Number.isFinite(n)) out[key] = Math.min(max, Math.max(min, Math.round(n)));
  }
  return out;
}

/** @param {{ tier, impactPct, symptom, money, affected, workaround }} facts */
export function scoreSeverity(facts, thresholds = DEFAULT_THRESHOLDS) {
  const factors = [
    { id: 'tier', points: TIER[facts.tier] ?? 0, value: facts.tier },
    { id: 'impact', points: Math.min(35, Math.round((facts.impactPct ?? 0) * 0.7)), value: Math.round(facts.impactPct ?? 0) },
    { id: 'symptom', points: SYMPTOM[facts.symptom] ?? 0, value: facts.symptom },
    { id: 'money', points: facts.money ? 10 : 0, value: !!facts.money },
    { id: 'spread', points: Math.min(10, 2 * Math.max(0, (facts.affected ?? 1) - 1)), value: facts.affected ?? 1 },
    { id: 'workaround', points: facts.workaround ? -10 : 0, value: !!facts.workaround },
  ];
  const score = Math.max(0, factors.reduce((sum, f) => sum + f.points, 0));
  const level = score >= thresholds.sev1 ? 1 : score >= thresholds.sev2 ? 2 : score >= thresholds.sev3 ? 3 : 4;
  return { score, level, factors };
}

/** Facts of an alert group, taken from the service catalogue. */
export function factsFromGroup(group, serviceById) {
  const parts = group.signals.map((x) => ({ service: serviceById(x.service), symptom: x.alerts[0].symptom, critical: x.critical }));
  const reachOf = (p) => p.service.reach * (SYMPTOM_REACH[p.symptom] ?? 0) * (p.critical ? 1 : 0.4);
  const worst = parts.reduce((a, b) => (reachOf(b) > reachOf(a) ? b : a));
  return {
    service: worst.service.id,
    tier: worst.service.tier,
    impactPct: Math.round(reachOf(worst)),
    symptom: worst.symptom,
    money: parts.some((p) => p.service.money),
    affected: group.services.length,
    workaround: false,
  };
}
