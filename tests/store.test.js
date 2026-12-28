/** The guards live in the store, so they are tested without any interface. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/store.js';
import { SCENARIO_IDS } from '../src/data/scenarios.js';
import { setLang, t } from '../src/i18n.js';

const memory = new Map();
globalThis.localStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
const code = (value) => ({ code: value });
const mine = () => store.getState().data.audit.filter((e) => e.actor === 'me' && e.ts > Date.now() - 5000);
beforeEach(() => { memory.clear(); store.initStore(); });

test('declare: a group becomes an incident once', () => {
  const [group] = store.waitingGroups();
  const id = store.declareIncident(group.id);
  const inc = store.incidentById(id);
  assert.deepEqual([inc.severity, inc.scenario, inc.assignee], [2, 'cache_miss', 'me']);
  assert.throws(() => store.declareIncident(group.id), code('group_handled'));
  assert.deepEqual(mine().map((e) => e.type), ['acked', 'declared']);
});

test('merge and dismiss', () => {
  const [a, b] = store.waitingGroups();
  store.mergeGroup(a.id, 'INC-2291');
  assert.ok(store.incidentById('INC-2291').services.includes('redis-cache'));
  assert.throws(() => store.dismissGroup(b.id, ''), code('reason_required'));
  store.dismissGroup(b.id, 'maintenance');
  assert.equal(store.waitingGroups().length, 0);
});

test('the whole life of an incident, with every guard on the way', () => {
  const id = 'INC-2292';
  assert.throws(() => store.runStep(id, 0), code('ack_first'));
  assert.throws(() => store.publishUpdate(id, { state: 'investigating', text: 'x' }), code('ack_first'));
  store.acknowledge(id);
  assert.throws(() => store.acknowledge(id), code('already_acked'));
  store.runStep(id, 0);
  assert.throws(() => store.runStep(id, 0), code('step_done'));
  assert.throws(() => store.runStep(id, 3), code('approver_required'));
  assert.throws(() => store.runStep(id, 3, 'me'), code('approver_invalid'));
  store.runStep(id, 3, 'davi');
  assert.throws(() => store.sendMacro(id), code('update_required'));
  assert.throws(() => store.publishUpdate(id, { state: 'investigating', text: 'The event-bus is slow for customers. Next update within 30 minutes.' }), code('update_blocked'));
  store.publishUpdate(id, { state: 'investigating', text: 'Some customers get notifications late. Next update within 30 minutes.' });
  store.sendMacro(id);
  assert.throws(() => store.sendMacro(id), code('macro_sent'));
  assert.throws(() => store.advance(id), code('cause_required'));
  store.advance(id, { cause: 'capacity' });
  assert.throws(() => store.advance(id), code('mitigation_required'));
  store.advance(id, { note: 'two more consumers added' });
  assert.throws(() => store.publishPostmortem(id), code('not_resolved'));
  store.advance(id);
  assert.equal(store.incidentById(id).state, 'resolved');
  store.publishPostmortem(id);
  assert.throws(() => store.publishPostmortem(id), code('postmortem_done'));
  assert.throws(() => store.addNote(id, '  '), code('empty_note'));
  assert.throws(() => store.addNote('INC-0', 'x'), code('not_found'));
  assert.equal(mine().length, 9);
});

test('every built-in template passes the check it is subject to', () => {
  for (const lang of ['en', 'pt']) {
    setLang(lang);
    for (const scenario of SCENARIO_IDS) for (const state of ['investigating', 'identified', 'monitoring', 'resolved']) {
      const text = t(`public.${state}`, { what: t(`scenario.${scenario}.public`) });
      assert.deepEqual(store.lint(text, state === 'resolved').findings, [], `${lang} ${scenario} ${state}`);
    }
  }
  setLang('en');
});

test('severity: lowering needs a reason and is recorded', () => {
  assert.throws(() => store.changeSeverity('INC-2291', 3), code('reason_required'));
  store.changeSeverity('INC-2291', 3, 'customers can pay by invoice');
  assert.equal(store.incidentById('INC-2291').severity, 3);
  assert.notEqual(store.health().get('payments-api').state, 'down');
});

test('drill: one at a time, and it lands in triage', () => {
  const before = store.waitingGroups().length;
  store.startDrill();
  assert.equal(store.waitingGroups().length, before + 1);
  assert.throws(() => store.startDrill(), code('drill_running'));
});

test('tuning is saved, audited and survives a reload', () => {
  store.saveTuning({ ...store.getState().tuning, graceMin: 5 }, store.getState().thresholds);
  assert.match(mine().at(-1).p.changes, /graceMin 2→5/);
  store.saveTuning(store.getState().tuning, store.getState().thresholds);
  assert.equal(mine().length, 1, 'saving without changes writes nothing');
  store.initStore();
  assert.equal(store.getState().tuning.graceMin, 5);
});

test('reload: work is kept, old data is moved to now, broken data is replaced', () => {
  store.addNote('INC-2291', 'remember me');
  store.initStore(Date.now() + 3 * 3_600_000);
  const inc = store.incidentById('INC-2291');
  assert.ok(inc.timeline.some((e) => e.p.note === 'remember me'));
  assert.ok(inc.startedAt > Date.now() + 2 * 3_600_000);
  memory.set('incidentdeck:v1', '{broken');
  store.initStore();
  assert.equal(store.openIncidents().length, 4);
  store.setPref('lang', 'pt');
  store.resetDemo();
  assert.equal(store.getState().prefs.lang, 'pt');
});
