/**
 * Single source of truth, saved in localStorage, with pub/sub. Views read selectors
 * and change data only through actions. Guards run here, so neither the buttons nor
 * the terminal can skip them, and every action is written to the audit trail.
 */
import { generateDataset, rebaseDataset, stormAlerts, impactFacts, DATA_VERSION } from './data/seed.js';
import { SERVICES, serviceById, personById, ME, ACTIVE_CUSTOMERS } from './data/services.js';
import { SCENARIOS, guessScenario } from './data/scenarios.js';
import { createTopology } from './engine/topology.js';
import { triage, mergeTuning, DEFAULT_TUNING } from './engine/alerts.js';
import { scoreSeverity, factsFromGroup, mergeThresholds, DEFAULT_THRESHOLDS } from './engine/severity.js';
import { GuardError, nextState, transitionProblem, severityProblem, stepProblem } from './engine/lifecycle.js';
import { lintUpdate } from './engine/comms.js';
import { serviceHealth } from './engine/health.js';
import { createRandom } from './engine/prng.js';

const KEY = 'incidentdeck:v1';
const DAY = 86_400_000;
const REBASE_AFTER = 45 * 60_000;
export const topology = createTopology(SERVICES);
export { GuardError };

const listeners = new Set();
let state;
let cache = {};

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode or full: keep working in memory */ }
}
function emit() {
  cache = {};
  save();
  listeners.forEach((fn) => fn(state));
}
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getState = () => state;

export function initStore(now = Date.now()) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { saved = null; }
  const fresh = !(saved?.data?.version === DATA_VERSION && Array.isArray(saved.data.incidents) && Array.isArray(saved.data.alerts));
  state = {
    data: fresh ? generateDataset({ now }) : saved.data,
    tuning: mergeTuning(fresh ? null : saved.tuning),
    thresholds: mergeThresholds(fresh ? null : saved.thresholds),
    prefs: saved?.prefs ?? {},
  };
  if (!fresh && now - state.data.generatedAt > REBASE_AFTER) state.data = rebaseDataset(state.data, now);
  cache = {};
  save();
  return state;
}

// Selectors -----------------------------------------------------------------------------
const memo = (key, make) => (cache[key] ??= make());
export const incidents = () => state.data.incidents;
export const openIncidents = () => memo('open', () => incidents().filter((i) => i.state !== 'resolved').sort((a, b) => a.severity - b.severity || b.detectedAt - a.detectedAt));
export const incidentById = (id) => incidents().find((i) => i.id === id);
export const health = () => memo('health', () => serviceHealth(SERVICES, openIncidents(), topology));
export const recentAlerts = (hours = 24, now = Date.now()) => state.data.alerts.filter((a) => a.ts > now - hours * 3_600_000);
export const triaged = () => memo('triage', () => triage(recentAlerts(), topology, state.tuning));
export const waitingGroups = () => triaged().groups.filter((g) => !g.incidentId && !g.dismissed).sort((a, b) => b.last - a.last);
export const suggestFor = (inc) => scoreSeverity(impactFacts(inc), state.thresholds);
export function suggestForGroup(group) {
  const facts = factsFromGroup(group, serviceById);
  return { ...scoreSeverity(facts, state.thresholds), facts };
}
/** Services hit by an incident plus what depends on them, for the blast radius and the post-mortem. */
export const impactedBy = (inc) => [...new Set([...inc.services, ...[...topology.blastRadius(inc.service)].filter(([, hops]) => hops <= 2).map(([id]) => id)])];

// Actions -------------------------------------------------------------------------------
function log(incidentId, type, p = {}) {
  const event = { ts: Date.now(), type, actor: ME, p };
  state.data.audit.push({ id: `EV-${1000 + state.data.audit.length}`, ...event, incidentId });
  if (incidentId) incidentById(incidentId).timeline.push(event);
}
function need(id) {
  const inc = incidentById(id);
  if (!inc) throw new GuardError('not_found');
  return inc;
}
const refuse = (problem) => { if (problem) throw new GuardError(problem); };

export function acknowledge(id) {
  const inc = need(id);
  if (inc.state === 'resolved') refuse('closed');
  if (inc.ackAt != null) refuse('already_acked');
  inc.ackAt = Date.now();
  inc.assignee ??= ME;
  log(id, 'acked');
  if (inc.state === 'triggered') inc.state = 'investigating';
  emit();
  return inc;
}

export function advance(id, options = {}) {
  const inc = need(id);
  const to = nextState(inc);
  if (inc.ackAt == null) return acknowledge(id);
  refuse(transitionProblem(inc, to, options));
  if (to === 'identified') inc.cause = options.cause ?? inc.cause;
  if (to === 'monitoring') inc.mitigatedAt = Date.now();
  if (to === 'resolved') inc.resolvedAt = Date.now();
  inc.state = to;
  log(id, to, to === 'identified' ? { cause: inc.cause } : options.note?.trim() ? { note: options.note.trim() } : {});
  emit();
  return inc;
}

export function changeSeverity(id, level, reason = '') {
  const inc = need(id);
  refuse(severityProblem(inc, level, suggestFor(inc).level, reason));
  log(id, 'severity', { from: inc.severity, to: level, ...(reason.trim() ? { note: reason.trim() } : {}) });
  inc.severity = level;
  emit();
  return inc;
}

export function runStep(id, index, approverId = null) {
  const inc = need(id);
  if (inc.state === 'resolved') refuse('closed');
  if (inc.ackAt == null) refuse('ack_first');
  if (inc.steps.includes(index)) refuse('step_done');
  refuse(stepProblem({ risky: SCENARIOS[inc.scenario].risky.includes(index) }, { actor: ME, approver: personById(approverId) }));
  inc.steps.push(index);
  log(id, 'step', { step: index, ...(approverId ? { approver: approverId } : {}) });
  emit();
}

export function addNote(id, text) {
  const inc = need(id);
  const note = String(text ?? '').trim();
  if (!note) refuse('empty_note');
  log(inc.id, 'note', { note: note.slice(0, 600) });
  emit();
}

// "ledger" or "notifications" are everyday words; only the hyphenated names are a leak.
export const INTERNAL_NAMES = SERVICES.map((s) => s.id).filter((id) => id.includes('-'));
export const lint = (text, resolved) => lintUpdate(text, { internalNames: INTERNAL_NAMES, resolved });

export function publishUpdate(id, { state: status, text }) {
  const inc = need(id);
  if (inc.ackAt == null) refuse('ack_first');
  if (!lint(text, status === 'resolved').ok) refuse('update_blocked');
  inc.updates.push({ ts: Date.now(), state: status, text: text.trim() });
  log(id, 'update', { state: status });
  emit();
}

export function sendMacro(id) {
  const inc = need(id);
  if (inc.macroSent) refuse('macro_sent');
  if (!inc.updates.length) refuse('update_required');
  inc.macroSent = true;
  log(id, 'macro', { tickets: inc.tickets });
  emit();
}

export function publishPostmortem(id) {
  const inc = need(id);
  if (inc.state !== 'resolved') refuse('not_resolved');
  if (inc.postmortemAt != null) refuse('postmortem_done');
  inc.postmortemAt = Date.now();
  log(id, 'postmortem');
  emit();
}

function takeGroup(groupId) {
  const group = triaged().groups.find((g) => g.id === groupId);
  if (!group) refuse('not_found');
  if (group.incidentId || group.dismissed) refuse('group_handled');
  return group;
}

/** Turns an alert group into an incident, already acknowledged by the visitor. */
export function declareIncident(groupId, severity) {
  const group = takeGroup(groupId);
  const suggestion = suggestForGroup(group);
  const scenario = guessScenario(group);
  const id = `INC-${state.data.nextIncident++}`;
  const now = Date.now();
  const service = suggestion.facts.service;
  const customers = Math.round((ACTIVE_CUSTOMERS * suggestion.facts.impactPct) / 100);
  const level = severity ?? suggestion.level;
  incidents().unshift({
    id, scenario, service, services: [service, ...group.services.filter((x) => x !== service)], severity: level, impactPct: suggestion.facts.impactPct, workaround: false,
    state: 'investigating', cause: null, startedAt: group.first, detectedAt: group.first, ackAt: now, mitigatedAt: null, resolvedAt: null, assignee: ME, commander: level <= 2 ? 'davi' : null,
    customers, tickets: Math.round(customers * 0.07), macroSent: false, updates: [], steps: [], postmortemAt: null,
    timeline: [{ ts: group.first, type: 'fired', actor: 'monitor', p: { monitor: group.signals[0].monitor, service: group.signals[0].service } }],
  });
  tag(group, { incidentId: id });
  log(id, 'acked');
  log(id, 'declared', { severity: level });
  emit();
  return id;
}

function tag(group, patch) {
  const ids = new Set(group.alerts.map((a) => a.id));
  for (const a of state.data.alerts) if (ids.has(a.id)) Object.assign(a, patch);
}

export function mergeGroup(groupId, incidentId) {
  const group = takeGroup(groupId);
  const inc = need(incidentId);
  if (inc.state === 'resolved') refuse('closed');
  tag(group, { incidentId });
  inc.services = [...new Set([...inc.services, ...group.services])];
  log(incidentId, 'merged', { group: groupId, alerts: group.alerts.length });
  emit();
}

export function dismissGroup(groupId, reason) {
  const group = takeGroup(groupId);
  if (!reason) refuse('reason_required');
  tag(group, { dismissed: reason });
  log(null, 'dismissed', { group: groupId, reason });
  emit();
}

/** Game day: a provider failure on a healthy service, for practising the whole flow. */
export function startDrill() {
  const now = Date.now();
  if (waitingGroups().some((g) => g.alerts[0].truth.startsWith('drill'))) refuse('drill_running');
  const service = 'notifications';
  if (health().get(service).state !== 'ok') refuse('drill_busy');
  const alerts = stormAlerts(createRandom(now % 100_000), { scenario: 'provider_errors', service, start: now - 90_000, minutes: 1.4, truth: `drill-${now}`, volume: 0.7, seq: () => state.data.nextAlert++ });
  state.data.alerts.push(...alerts);
  log(null, 'drill', { service });
  emit();
}

export function saveTuning(tuning, thresholds) {
  const next = { ...mergeTuning(tuning), ...mergeThresholds(thresholds) };
  const before = { ...state.tuning, ...state.thresholds };
  const changes = Object.keys(next).filter((k) => next[k] !== before[k]);
  if (!changes.length) return;
  state.tuning = mergeTuning(tuning);
  state.thresholds = mergeThresholds(thresholds);
  log(null, 'tuning', { changes: changes.map((k) => `${k} ${before[k]}→${next[k]}`).join(', ') });
  emit();
}
export const defaults = { tuning: DEFAULT_TUNING, thresholds: DEFAULT_THRESHOLDS };

export function setPref(key, value) {
  state.prefs = { ...state.prefs, [key]: value };
  emit();
}
export function resetDemo() {
  const { prefs } = state;
  try { localStorage.removeItem(KEY); } catch { /* nothing to remove */ }
  initStore();
  state.prefs = prefs;
  emit();
}
export { DAY };
