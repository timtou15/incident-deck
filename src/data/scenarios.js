/**
 * Failure scenarios of the fictional platform. Words live in src/i18n; here is the
 * shape: which services alert, how loudly, what it means for customers, and which
 * runbook applies. `risky` marks runbook steps that need an incident commander.
 */
export const STEP_COUNT = 4;

export const SCENARIOS = {
  db_pool: {
    cause: 'capacity', symptom: 'latency', runbook: 'RB-PAY-04', risky: [3], services: ['payments-api'], impact: [18, 36],
    signals: [
      { service: 'payments-db', monitor: 'conn-pool', symptom: 'saturation', level: 'warning', unit: '%', limit: 85, peak: 97, count: 14 },
      { service: 'payments-api', monitor: 'p99-latency', symptom: 'latency', level: 'critical', unit: 's', limit: 2, peak: 4.2, count: 34 },
      { service: 'pix-gateway', monitor: 'error-rate', symptom: 'errors', level: 'critical', unit: '%', limit: 2, peak: 7.8, count: 22 },
    ],
  },
  bad_deploy: {
    cause: 'change', symptom: 'errors', runbook: 'RB-DEP-01', risky: [2], services: ['auth-service', 'cart-service', 'accounts-api'], impact: [8, 24],
    signals: [
      { service: '$', monitor: 'error-rate', symptom: 'errors', level: 'critical', unit: '%', limit: 1, peak: 6.4, count: 30 },
      { service: '$', monitor: 'pod-restarts', symptom: 'availability', level: 'warning', unit: 'x', limit: 3, peak: 11, count: 12 },
    ],
  },
  queue_backlog: {
    cause: 'capacity', symptom: 'lag', runbook: 'RB-BUS-02', risky: [3], services: ['webhooks', 'notifications'], impact: [2, 10],
    signals: [
      { service: 'event-bus', monitor: 'consumer-lag', symptom: 'lag', level: 'warning', unit: 's', limit: 60, peak: 340, count: 9 },
      { service: '$', monitor: 'delivery-delay', symptom: 'lag', level: 'warning', unit: 's', limit: 120, peak: 610, count: 12 },
    ],
  },
  provider_errors: {
    cause: 'provider', symptom: 'errors', runbook: 'RB-EXT-03', risky: [2], services: ['notifications', 'card-processor'], impact: [6, 16],
    signals: [
      { service: '$', monitor: 'provider-errors', symptom: 'errors', level: 'critical', unit: '%', limit: 3, peak: 18, count: 20 },
    ],
  },
  cache_miss: {
    cause: 'config', symptom: 'latency', runbook: 'RB-CAC-01', risky: [1], services: ['catalog-api', 'cart-service'], impact: [6, 20],
    signals: [
      { service: 'redis-cache', monitor: 'hit-ratio', symptom: 'saturation', level: 'warning', unit: '%', limit: 80, peak: 41, below: true, count: 7 },
      { service: 'catalog-api', monitor: 'p99-latency', symptom: 'latency', level: 'critical', unit: 's', limit: 1, peak: 2.6, count: 13 },
      { service: 'cart-service', monitor: 'p99-latency', symptom: 'latency', level: 'warning', unit: 's', limit: 1, peak: 1.7, count: 6 },
    ],
  },
  index_lag: {
    cause: 'capacity', symptom: 'lag', runbook: 'RB-SRC-02', risky: [3], services: ['search-index'], impact: [3, 9],
    signals: [{ service: 'search-index', monitor: 'index-lag', symptom: 'lag', level: 'warning', unit: 's', limit: 30, peak: 38, count: 9 }],
  },
  job_failure: {
    cause: 'bug', symptom: 'job', runbook: 'RB-ETL-01', risky: [], services: ['reporting-etl'], impact: [0, 1],
    signals: [{ service: 'reporting-etl', monitor: 'job-status', symptom: 'job', level: 'warning', unit: 'x', limit: 1, peak: 3, count: 3 }],
  },
  cert_expiry: {
    cause: 'config', symptom: 'errors', runbook: 'RB-TLS-01', risky: [2], services: ['partner-portal', 'webhooks'], impact: [2, 6],
    signals: [{ service: '$', monitor: 'tls-handshake', symptom: 'errors', level: 'critical', unit: '%', limit: 1, peak: 22, count: 12 }],
  },
  flag_rollout: {
    cause: 'change', symptom: 'errors', runbook: 'RB-FLG-01', risky: [1], services: ['fraud-score'], impact: [5, 15],
    signals: [
      { service: 'feature-flags', monitor: 'config-errors', symptom: 'errors', level: 'warning', unit: '%', limit: 1, peak: 3.1, count: 5 },
      { service: 'fraud-score', monitor: 'error-rate', symptom: 'errors', level: 'critical', unit: '%', limit: 1, peak: 5.2, count: 14 },
    ],
  },
};
export const SCENARIO_IDS = Object.keys(SCENARIOS);

/** Signals of a scenario with "$" replaced by the service that failed. */
export const signalsFor = (scenario, service) => SCENARIOS[scenario].signals.map((x) => ({ ...x, service: x.service === '$' ? service : x.service }));

/** The scenario that best matches an alert group (same monitors on the origin service). */
export function guessScenario(group) {
  const seen = new Set(group.signals.map((x) => x.monitor));
  const ranked = SCENARIO_IDS.map((id) => {
    const wanted = new Set(SCENARIOS[id].signals.map((x) => x.monitor));
    const hits = [...wanted].filter((m) => seen.has(m)).length;
    return { id, fit: hits / wanted.size, hits };
  }).sort((a, b) => b.hits - a.hits || b.fit - a.fit);
  return ranked[0].hits ? ranked[0].id : 'job_failure';
}
