import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreSeverity, mergeThresholds, factsFromGroup } from '../src/engine/severity.js';
import { ackClock, resolveClock, updateClock, cadenceMet, urgentClock } from '../src/engine/sla.js';
import { transitionProblem, severityProblem, stepProblem, nextState } from '../src/engine/lifecycle.js';
import { lintUpdate } from '../src/engine/comms.js';
import { downtime, errorBudget, uptimeDays, averageUptime } from '../src/engine/slo.js';
import { responseMetrics, compareWindows, weeklyTrend, postmortemState, alertsPerBucket, breakdown } from '../src/engine/metrics.js';
import { analyse } from '../src/engine/postmortem.js';
import { triage } from '../src/engine/alerts.js';
import { serviceById } from '../src/data/services.js';
import { alert, incident, topology, NOW, MIN, DAY } from './helpers.js';

const facts = { tier: 1, impactPct: 34, symptom: 'latency', money: true, affected: 3, workaround: false };

test('severity is the sum of its factors', () => {
  const r = scoreSeverity(facts);
  assert.equal(r.score, 30 + 24 + 10 + 10 + 4);
  assert.equal(r.score, r.factors.reduce((s, f) => s + f.points, 0));
  assert.equal(r.level, 1);
  assert.equal(scoreSeverity({ ...facts, workaround: true }).level, 2);
});

test('severity limits: impact and spread are capped, unknown facts score zero', () => {
  const r = scoreSeverity({ tier: 1, impactPct: 100, symptom: 'errors', affected: 50 });
  assert.equal(r.factors.find((f) => f.id === 'impact').points, 35);
  assert.equal(r.factors.find((f) => f.id === 'spread').points, 10);
  assert.deepEqual([scoreSeverity({ workaround: true }).score, scoreSeverity({}).level], [0, 4]);
});

test('thresholds are clamped so the levels never cross', () => {
  const t = mergeThresholds({ sev1: 1, sev2: 999, sev3: 'no' });
  assert.ok(t.sev1 > t.sev3 && t.sev3 === 25);
  assert.deepEqual([t.sev1, t.sev2], [55, 69]);
});

test('group facts come from the service that hurts most customers', () => {
  const [g] = triage([alert(5, 'payments-db', { symptom: 'saturation', level: 'warning', monitor: 'conn-pool' }), alert(4, 'payments-api')], topology).groups;
  const f = factsFromGroup(g, serviceById);
  assert.deepEqual([f.service, f.tier, f.money, f.affected, f.impactPct], ['payments-api', 1, true, 2, 31]);
});

test('clocks: met, at risk and breached', () => {
  assert.equal(ackClock(incident(), NOW).state, 'met');
  assert.equal(ackClock(incident({ ackAt: NOW - 50 * MIN }), NOW).state, 'breached');
  assert.equal(resolveClock(incident(), NOW - 1).state, 'at_risk');
  assert.equal(resolveClock(incident(), NOW + 1).state, 'breached');
  assert.equal(resolveClock(incident(), NOW - 40 * MIN).state, 'on_track');
});

test('the update clock runs from the last public update and only for SEV-1 and SEV-2', () => {
  assert.equal(updateClock(incident(), NOW).state, 'breached');
  assert.equal(updateClock(incident({ updates: [{ ts: NOW - 5 * MIN }] }), NOW).due, NOW + 25 * MIN);
  assert.equal(updateClock(incident({ severity: 3 }), NOW), null);
  assert.equal(updateClock(incident({ ackAt: null }), NOW), null);
  assert.equal(urgentClock(incident(), NOW - 5 * MIN).kind, 'update', 'late beats at risk');
  assert.equal(urgentClock(incident({ updates: [{ ts: NOW - 6 * MIN }] }), NOW - 5 * MIN).kind, 'resolve');
  assert.equal(urgentClock(incident({ resolvedAt: NOW }), NOW), null);
});

test('cadence looks at the longest silence', () => {
  const done = { resolvedAt: NOW, state: 'resolved' };
  assert.equal(cadenceMet(incident({ ...done, updates: [{ ts: NOW - 30 * MIN }] })), true);
  assert.equal(cadenceMet(incident({ ...done, updates: [{ ts: NOW - 50 * MIN }] })), false);
  assert.equal(cadenceMet(incident()), null);
});

test('lifecycle guards', () => {
  const inc = incident();
  assert.equal(nextState(inc), 'identified');
  assert.equal(transitionProblem(inc, 'resolved'), 'wrong_order');
  assert.equal(transitionProblem(inc, 'identified'), 'cause_required');
  assert.equal(transitionProblem(inc, 'identified', { cause: 'capacity' }), null);
  assert.equal(transitionProblem({ ...inc, state: 'identified' }, 'monitoring', { note: 'fixed' }), 'mitigation_required');
  assert.equal(transitionProblem({ ...inc, state: 'monitoring' }, 'resolved'), 'update_required');
  assert.equal(transitionProblem({ ...inc, state: 'monitoring', severity: 3 }, 'resolved'), null);
  assert.equal(transitionProblem({ ...inc, state: 'resolved' }, 'triggered'), 'closed');
});

test('lowering severity needs a reason, raising it does not', () => {
  const inc = incident({ severity: 2 });
  assert.equal(severityProblem(inc, 3, 2), 'reason_required');
  assert.equal(severityProblem(inc, 3, 2, 'only internal users affected'), null);
  assert.equal(severityProblem(inc, 1, 2), null);
  assert.equal(severityProblem(inc, 2, 2), 'same_severity');
  assert.equal(severityProblem(inc, 7, 2), 'bad_severity');
  assert.equal(severityProblem(incident({ state: 'resolved' }), 1, 2), 'closed');
});

test('risky steps need a commander who is someone else', () => {
  const step = { risky: true };
  assert.equal(stepProblem({ risky: false }, { actor: 'me' }), null);
  assert.equal(stepProblem(step, { actor: 'me' }), 'approver_required');
  assert.equal(stepProblem(step, { actor: 'me', approver: { id: 'iris', role: 'engineer' } }), 'approver_invalid');
  assert.equal(stepProblem(step, { actor: 'bea', approver: { id: 'bea', role: 'commander' } }), 'approver_invalid');
  assert.equal(stepProblem(step, { actor: 'me', approver: { id: 'bea', role: 'commander' } }), null);
});

test('public updates: internals and blame are blocked in both languages', () => {
  const ids = (text, o) => lintUpdate(text, { internalNames: ['payments-api'], ...o }).findings.map((f) => f.id);
  assert.ok(ids('The payments-api is failing for some customers. Next update in 30 minutes.').includes('internal'));
  assert.ok(ids('Some customers see errors on 10.0.0.12 right now. Next update soon.').includes('internal'));
  assert.ok(ids('Clientes sem acesso por erro humano no sistema. Próxima atualização em breve.').includes('blame'));
  assert.ok(ids('Os pagamentos falham para alguns clientes. Será corrigido em 10 minutos.').includes('promise'));
  assert.deepEqual(ids('Too short'), ['short', 'impact', 'next']);
  assert.equal(lintUpdate('Too short').ok, false);
  const good = 'Some customers cannot pay with Pix right now. Next update within 30 minutes.';
  assert.deepEqual(lintUpdate(good), { ok: true, findings: [] });
  assert.ok(!ids('Payments work again for all customers. We are sorry for the trouble.', { resolved: true }).includes('next'));
  assert.equal(lintUpdate(null).ok, false);
});

test('downtime is weighted by severity and cut at the window', () => {
  const list = [incident({ startedAt: NOW - 100 * MIN, mitigatedAt: NOW - 90 * MIN }), incident({ severity: 2, startedAt: NOW - 20 * MIN, mitigatedAt: null })];
  assert.equal(downtime(list, NOW - DAY, NOW, NOW) / MIN, 10 + 6);
  assert.equal(downtime(list, NOW - 95 * MIN, NOW, NOW) / MIN, 5 + 6);
});

test('error budget of 99.95% over 30 days is 21.6 minutes', () => {
  const b = errorBudget({ id: 'payments-api', slo: 99.95 }, [incident({ startedAt: NOW - 30 * MIN, mitigatedAt: NOW })], NOW);
  assert.ok(Math.abs(b.budgetMin - 21.6) < 1e-6);
  assert.equal(b.spentMin, 30);
  assert.equal(b.met, false);
  assert.equal(errorBudget({ id: 'x', slo: 99.9 }, [], NOW).remaining, 1);
});

test('uptime has one entry per day and marks the worst severity', () => {
  const days = uptimeDays([incident({ startedAt: NOW - 3 * DAY, mitigatedAt: NOW - 3 * DAY + 60 * MIN })], NOW, 10);
  assert.equal(days.length, 10);
  assert.deepEqual(days.filter((d) => d.worst).map((d) => d.worst), [1]);
  assert.ok(averageUptime(days) < 100 && averageUptime(days) > 99);
  assert.equal(averageUptime([]), 100);
});

test('MTTA and MTTR use only SEV-1 and SEV-2', () => {
  const done = incident({ resolvedAt: NOW, state: 'resolved' });
  const m = responseMetrics([done, incident({ severity: 4, ackAt: NOW })], NOW);
  assert.deepEqual([m.mttd, m.mtta, m.mttr, m.paging], [2, 3, 60, 1]);
  assert.equal(responseMetrics([], NOW).mtta, null);
});

test('windows compare the last 30 days with the 30 before', () => {
  const past = incident({ detectedAt: NOW - 40 * DAY, ackAt: NOW - 40 * DAY + 9 * MIN });
  const { current, previous } = compareWindows([incident(), past, incident({ detectedAt: NOW - 61 * DAY })], NOW);
  assert.deepEqual([current.count, previous.count, current.mtta, previous.mtta], [1, 1, 3, 9]);
  const weeks = weeklyTrend([incident(), past], NOW, 8);
  assert.deepEqual(weeks.map((w) => w.count), [0, 0, 1, 0, 0, 0, 0, 1]);
});

test('post-mortem deadlines', () => {
  const resolvedAt = NOW - 6 * DAY;
  assert.equal(postmortemState(incident({ resolvedAt }), NOW).state, 'overdue');
  assert.equal(postmortemState(incident({ resolvedAt: NOW }), NOW).state, 'pending');
  assert.equal(postmortemState(incident({ resolvedAt, postmortemAt: resolvedAt + DAY }), NOW).state, 'published');
  assert.equal(postmortemState(incident({ resolvedAt, postmortemAt: NOW }), NOW).state, 'published_late');
  assert.equal(postmortemState(incident({ severity: 3, resolvedAt }), NOW), null);
});

test('buckets keep every alert inside the window, once', () => {
  const list = [alert(1, 'ledger'), alert(59, 'ledger'), alert(61, 'ledger', { level: 'warning' }), alert(999, 'ledger')];
  const b = alertsPerBucket(list, NOW, 3, 60 * MIN);
  assert.deepEqual(b.map((x) => x.total), [0, 1, 2]);
  assert.equal(b[1].warning, 1);
  assert.deepEqual(breakdown([incident(), incident(), incident({ cause: 'bug' })], 'cause', NOW).map((r) => [r.id, r.count]), [['unknown', 2], ['bug', 1]]);
});

test('post-mortem facts: strengths, gaps and one action per gap', () => {
  const a = analyse(incident({ resolvedAt: NOW, mitigatedAt: NOW - 10 * MIN, steps: [], updates: [{ ts: NOW - 55 * MIN }], startedAt: NOW - 70 * MIN }), { impactedServices: 5 });
  assert.deepEqual(a.well, ['ack', 'resolve']);
  assert.deepEqual(a.poorly, ['cadence', 'detect', 'runbook']);
  assert.equal(a.actions.length, 2 + 3 + 1);
  assert.equal(a.impactMin, 60);
});
