/** Incident room: lifecycle, runbook, public updates, severity and timeline. */
import { t } from '../i18n.js';
import { h, icon, live, fmt, attempt } from '../ui/dom.js';
import * as store from '../store.js';
import { SCENARIOS, STEP_COUNT } from '../data/scenarios.js';
import { PEOPLE } from '../data/services.js';
import { STATES, CAUSES, nextState } from '../engine/lifecycle.js';
import { ackClock, resolveClock, updateClock } from '../engine/sla.js';
import { postmortemState } from '../engine/metrics.js';
import { incidentTitle, personName, sev, panel, empty, ledger, clockText, blastColumns, select, viewState, runbookOf } from '../ui/parts.js';
import { eventList } from './deck.js';

const drafts = (id) => viewState(`incident-${id}`, { note: '', cause: '', mitigation: '', level: '', reason: '', update: null, status: null, approver: '' });
const bind = (ui, key) => ({ value: ui[key], onInput: (e) => { ui[key] = e.target.value; } });

export function renderIncident(id) {
  const inc = store.incidentById(id);
  if (!inc) return h('div', { class: 'page' }, empty(t('incident.missingTitle'), t('incident.missingText', { id: id ?? '' }), h('a', { class: 'btn btn--main', href: '#/incidents' }, t('nav.incidents'))));
  const ui = drafts(id);
  const now = Date.now();
  const clocks = [ackClock(inc, now), updateClock(inc, now), resolveClock(inc, now)].filter(Boolean);
  return h('div', { class: 'page incident' },
    h('header', { class: 'inc-head' },
      h('p', { class: 'inc-head__id' }, h('a', { class: 'link', href: '#/incidents' }, t('nav.incidents')), ' / ', inc.id),
      h('h1', null, incidentTitle(inc)),
      h('div', { class: 'inc-head__facts' }, sev(inc.severity), h('span', null, t('deck.customers', { n: fmt.number(inc.customers) })), h('span', null, t('incident.tickets', { n: fmt.number(inc.tickets) })), h('span', null, t('incident.owner'), ' ', h('b', null, personName(inc.assignee))), inc.commander ? h('span', null, t('role.commander'), ' ', h('b', null, personName(inc.commander))) : null),
      h('div', { class: 'inc-head__clocks' }, clocks.map(clockText))),
    rail(inc),
    h('div', { class: 'room' },
      h('div', { class: 'room__main' }, nextPanel(inc, ui), runbookPanel(inc, ui), commsPanel(inc, ui)),
      h('div', { class: 'room__side' }, timelinePanel(inc, ui), severityPanel(inc, ui), panel(t('incident.blast'), blastColumns(inc.service, new Map([...store.topology.blastRadius(inc.service)].filter(([, n]) => n <= 2)), store.health()), { aside: h('a', { class: 'link', href: `#/services/${inc.service}` }, inc.service) }))));
}

const REACHED = { triggered: 'detectedAt', investigating: 'ackAt', monitoring: 'mitigatedAt', resolved: 'resolvedAt' };
function rail(inc) {
  const at = STATES.indexOf(inc.state);
  const when = (state) => (REACHED[state] ? inc[REACHED[state]] : inc.timeline.find((e) => e.type === state)?.ts);
  return h('ol', { class: 'rail', 'aria-label': t('incident.lifecycle') }, STATES.map((state, i) => h('li', { class: i < at ? 'is-done' : i === at ? 'is-now' : null, 'aria-current': i === at ? 'step' : null }, h('i', { 'aria-hidden': 'true' }), h('b', null, t(`state.${state}`)), h('small', null, i <= at && when(state) ? fmt.time(when(state)) : '--:--:--'))));
}

function nextPanel(inc, ui) {
  const go = (label, options, done) => h('button', { class: 'btn btn--main', type: 'button', id: 'advance', onClick: () => attempt(() => store.advance(inc.id, options()), done) }, label);
  const title = t('incident.next');
  if (inc.state === 'resolved') {
    const pm = postmortemState(inc, Date.now());
    return panel(title, h('div', { class: 'next' }, h('p', null, pm ? t(`incident.pm.${pm.state}`, { date: fmt.date(pm.due) }) : t('incident.pm.none')), h('a', { class: 'btn btn--main', href: `#/postmortem/${inc.id}` }, t('incident.openPm'))), { className: 'panel--next' });
  }
  if (inc.ackAt == null) return panel(title, h('div', { class: 'next' }, h('p', null, t('incident.ackHelp')), go(t('incident.ack'), () => ({}), t('incident.acked'))), { className: 'panel--next' });
  const to = nextState(inc);
  const form = {
    identified: () => h('label', { class: 'field' }, t('incident.cause'), select({ id: 'cause', onChange: (e) => { ui.cause = e.target.value; } }, [['', t('incident.pickCause')], ...CAUSES.map((c) => [c, t(`cause.${c}`)])], ui.cause)),
    monitoring: () => h('label', { class: 'field' }, t('incident.mitigation'), h('input', { id: 'mitigation', type: 'text', maxlength: 300, placeholder: t('incident.mitigationHint'), ...bind(ui, 'mitigation') })),
    resolved: () => h('p', null, t('incident.resolveHelp')),
  }[to]();
  return panel(title, h('div', { class: 'next' }, form, go(t(`incident.to.${to}`), () => ({ cause: ui.cause || undefined, note: ui.mitigation }), t('incident.moved', { state: t(`state.${to}`) }))), { className: 'panel--next' });
}

function runbookPanel(inc, ui) {
  const def = SCENARIOS[inc.scenario];
  const closed = inc.state === 'resolved';
  return panel(`${t('incident.runbook')} ${runbookOf(inc)}`, h('ol', { class: 'steps' }, Array.from({ length: STEP_COUNT }, (_, i) => {
    const done = inc.steps.includes(i);
    const risky = def.risky.includes(i);
    return h('li', { class: done ? 'is-done' : null },
      h('span', { class: 'steps__n' }, done ? icon('check') : i + 1),
      h('div', null, h('p', null, t(`scenario.${inc.scenario}.step${i + 1}`)), risky ? h('small', { class: 'warn' }, icon('lock', 12), t('incident.risky')) : null),
      done || closed ? h('span', { class: 'dim' }, done ? t('incident.stepDone') : null) : h('div', { class: 'steps__act' },
        risky ? select({ id: `approver-${i}`, 'aria-label': t('incident.approver'), onChange: (e) => { ui.approver = e.target.value; } }, [['', t('incident.approver')], ...PEOPLE.map((p) => [p.id, `${personName(p.id)} · ${t(`role.${p.role}`)}`])], ui.approver) : null,
        h('button', { class: 'btn', type: 'button', id: `step-${i}`, onClick: () => attempt(() => store.runStep(inc.id, i, risky ? ui.approver || null : null), t('incident.stepLogged')) }, t('incident.markDone'))));
  })), { aside: t('incident.stepsDone', { n: inc.steps.length, total: STEP_COUNT }) });
}

const publicState = (inc) => (inc.state === 'triggered' ? 'investigating' : inc.state);
function commsPanel(inc, ui) {
  const status = ui.status ?? publicState(inc);
  const text = ui.update ?? '';
  const findings = h('ul', { class: 'lint', 'aria-live': 'polite' });
  const count = h('span', { class: 'mono dim' });
  const button = h('button', { class: 'btn btn--main', type: 'button', id: 'publish', onClick: () => {
    if (attempt(() => store.publishUpdate(inc.id, { state: ui.status ?? publicState(inc), text: ui.update ?? '' }), t('comms.published'))) { ui.update = null; ui.status = null; dispatchEvent(new Event('deck:render')); }
  } }, t('comms.publish'));
  const check = () => {
    const value = ui.update ?? '';
    const result = store.lint(value, (ui.status ?? publicState(inc)) === 'resolved');
    count.textContent = `${value.length}`;
    button.disabled = !result.ok;
    findings.replaceChildren(...(value.trim() ? result.findings.length ? result.findings.map((f) => h('li', { class: f.level === 'block' ? 'crit' : 'warn' }, icon(f.level === 'block' ? 'cross' : 'warn', 13), h('span', null, h('b', null, t(`lint.level.${f.level}`)), ' ', t(`lint.${f.id}`, { match: f.match ?? '' })))) : [h('li', { class: 'ok' }, icon('check', 13), h('span', null, t('lint.clean')))] : [h('li', { class: 'dim' }, h('span', null, t('lint.idle')))]));
  };
  const area = h('textarea', { id: 'update', rows: 4, maxlength: 800, placeholder: t('comms.placeholder'), 'aria-label': t('comms.message'), value: text, onInput: (e) => { ui.update = e.target.value; check(); } });
  check();
  const closed = inc.state === 'resolved';
  return panel(t('comms.title'), h('div', { class: 'comms' },
    inc.updates.length ? h('ol', { class: 'updates' }, [...inc.updates].reverse().slice(0, 3).map((u) => h('li', null, h('b', null, t(`status.state.${u.state}`)), h('time', null, fmt.hour(u.ts)), h('p', null, u.text ?? t(`public.${u.state}`, { what: t(`scenario.${inc.scenario}.public`) }))))) : h('p', { class: 'dim' }, t('comms.none')),
    closed ? null : [
      h('div', { class: 'comms__row' }, select({ id: 'pubstate', 'aria-label': t('comms.state'), onChange: (e) => { ui.status = e.target.value; check(); } }, STATES.slice(1).map((x) => [x, t(`status.state.${x}`)]), status),
        h('button', { class: 'btn', type: 'button', id: 'template', onClick: () => { ui.update = t(`public.${ui.status ?? publicState(inc)}`, { what: t(`scenario.${inc.scenario}.public`) }); area.value = ui.update; check(); area.focus(); } }, t('comms.template')), count),
      area, findings,
      h('div', { class: 'comms__row' }, button, inc.macroSent ? h('span', { class: 'dim' }, t('comms.macroSent', { n: fmt.number(inc.tickets) })) : h('button', { class: 'btn', type: 'button', id: 'macro', onClick: () => attempt(() => store.sendMacro(inc.id), t('comms.macroDone', { n: fmt.number(inc.tickets) })) }, t('comms.macro', { n: fmt.number(inc.tickets) })))]),
  { aside: h('a', { class: 'link', href: '#/status' }, t('comms.see')) });
}

function severityPanel(inc, ui) {
  const suggestion = store.suggestFor(inc);
  const same = suggestion.level === inc.severity;
  return panel(t('incident.severity'), h('div', { class: 'stack' },
    h('p', null, sev(suggestion.level), ' ', t(same ? 'incident.sevAgree' : 'incident.sevDiffer', { level: inc.severity })), ledger(suggestion),
    inc.state === 'resolved' ? null : h('details', null, h('summary', null, t('incident.changeSev')), h('div', { class: 'stack' },
      select({ id: 'sev-level', 'aria-label': t('col.severity'), onChange: (e) => { ui.level = e.target.value; } }, [['', t('incident.pickSev')], ...[1, 2, 3, 4].map((x) => [x, `SEV-${x} · ${t(`sev.${x}`)}`])], ui.level),
      h('input', { id: 'sev-reason', type: 'text', maxlength: 200, placeholder: t('incident.sevReason'), 'aria-label': t('incident.sevReason'), ...bind(ui, 'reason') }),
      h('button', { class: 'btn', type: 'button', id: 'sev-save', onClick: () => attempt(() => store.changeSeverity(inc.id, Number(ui.level), ui.reason), t('incident.sevSaved')) && Object.assign(ui, { level: '', reason: '' }) }, t('save'))))));
}

function timelinePanel(inc, ui) {
  const list = [...inc.timeline].sort((a, b) => a.ts - b.ts);
  return panel(t('deck.timeline'), h('div', { class: 'stack' }, eventList(inc, list),
    h('form', { class: 'noteform', onSubmit: (e) => { e.preventDefault(); const text = ui.note; ui.note = ''; if (!attempt(() => store.addNote(inc.id, text), t('incident.noted'))) ui.note = text; } },
      h('input', { id: 'note', type: 'text', maxlength: 600, placeholder: t('incident.note'), 'aria-label': t('incident.note'), ...bind(ui, 'note') }), h('button', { class: 'btn', type: 'submit' }, t('incident.addNote')))),
  { aside: inc.resolvedAt ? null : live('since', inc.startedAt) });
}
