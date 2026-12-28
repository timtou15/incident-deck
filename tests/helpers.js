import { SERVICES } from '../src/data/services.js';
import { createTopology } from '../src/engine/topology.js';

export const NOW = Date.UTC(2026, 11, 28, 17, 0, 0);
export const MIN = 60_000;
export const DAY = 86_400_000;
export const topology = createTopology(SERVICES);
let n = 0;
export const alert = (min, service, extra = {}) => ({ id: `A${++n}`, ts: NOW - min * MIN, service, monitor: 'error-rate', symptom: 'errors', level: 'critical', host: `${service}-1`, clearedAfter: null, truth: 't1', incidentId: null, dismissed: null, ...extra });
export const incident = (extra = {}) => ({
  id: 'INC-9', scenario: 'db_pool', service: 'payments-api', services: ['payments-api'], severity: 1, state: 'investigating', cause: null, impactPct: 30, workaround: false,
  startedAt: NOW - 62 * MIN, detectedAt: NOW - 60 * MIN, ackAt: NOW - 57 * MIN, mitigatedAt: null, resolvedAt: null, updates: [], steps: [], timeline: [], customers: 100, tickets: 9, macroSent: false, postmortemAt: null, ...extra,
});
