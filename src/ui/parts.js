/** Components and wording shared by several views. */
import { t } from '../i18n.js';
import { h, icon, live, fmt } from './dom.js';
import { SCENARIOS } from '../data/scenarios.js';
import { personById, serviceById } from '../data/services.js';
import { urgentClock } from '../engine/sla.js';
import { telemetry } from '../engine/health.js';

export const REPO_URL = 'https://github.com/timtou15/incident-deck';
export const LINKEDIN_URL = 'https://www.linkedin.com/in/luiz-carlos-g-431472240';

export const incidentTitle = (inc) => t(`scenario.${inc.scenario}.title`, { service: inc.service });
export const personName = (id) => (id === 'me' ? t('person.me') : id === 'monitor' ? t('person.monitor') : personById(id)?.name ?? t('person.none'));

/** One timeline event in words. `roles` keeps people out of it (post-mortems are blameless). */
export function describeEvent(inc, e, { roles = false } = {}) {
  const p = { ...e.p };
  if (p.state) p.state = t(`status.state.${p.state}`);
  if (p.cause) p.cause = t(`cause.${p.cause}`).toLowerCase();
  if (p.tickets != null) p.tickets = fmt.number(p.tickets);
  if (e.type === 'step') { p.n = p.step + 1; p.step = t(`scenario.${inc.scenario}.step${p.step + 1}`); }
  let text = t(`event.${e.type}`, p);
  if (p.approver) text += ` ${t('event.approvedBy', { who: roles ? t('role.commander') : personName(p.approver) })}`;
  if (p.note && e.type !== 'note') text += ` (${p.note})`;
  return text;
}

export const sev = (level) => h('span', { class: `sev sev--${level}`, title: t(`sev.${level}`) }, `SEV-${level}`);
export const pip = (state) => h('i', { class: `pip pip--${state}`, 'aria-hidden': 'true' });
export const healthTag = (state) => h('span', { class: `health health--${state}` }, pip(state), t(`health.${state}`));

export function panel(title, body, { aside = null, className = '', id = null } = {}) {
  return h('section', { class: ['panel', className], id }, title ? h('header', { class: 'panel__head' }, h('h2', null, title), aside ? h('div', { class: 'panel__aside' }, aside) : null) : null, body);
}
export function pageHead(title, lead, actions = null) {
  return h('header', { class: 'head' }, h('div', null, h('h1', null, title), lead ? h('p', null, lead) : null), actions ? h('div', { class: 'head__actions' }, actions) : null);
}
export function empty(title, text, action = null) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty__scope', 'aria-hidden': 'true' }, h('i')), h('h3', null, title), h('p', null, text), action);
}

const TONE = { met: 'ok', on_track: 'ok', at_risk: 'warn', breached: 'crit' };
export const clockTone = (c) => TONE[c.state];
export function clockText(c) {
  if (c.end != null) return h('span', { class: `clock clock--${clockTone(c)}` }, icon(c.state === 'met' ? 'check' : 'cross', 13), t(`clock.${c.kind}`), ' ', fmt.duration(c.end - c.start));
  return h('span', { class: `clock clock--${clockTone(c)}` }, t(`clock.${c.kind}`), ' ', c.state === 'breached' ? null : `${t('clock.in')} `, live('left', c.due), c.state === 'breached' ? h('span', { class: 'sr' }, ` ${t('clock.late')}`) : null);
}
export function nextClock(inc) {
  const c = urgentClock(inc, Date.now());
  return c ? clockText(c) : h('span', { class: 'dim' }, t('clock.closed'));
}

const READING = {
  availability: (v) => fmt.pct(v, 2), latency: (v) => `p99 ${fmt.number(v, v < 1 ? 2 : 1)}s`, errors: (v) => `err ${fmt.pct(v, v < 1 ? 2 : 1)}`, lag: (v) => `lag ${fmt.duration(v * 1000)}`, saturation: (v) => t('reading.saturation', { value: fmt.pct(v, 0) }),
};
export function reading(service, health) {
  const data = telemetry(service, health);
  return { ...data, text: READING[data.kind](data.value) };
}
export const alertValue = (a) => `${fmt.number(a.value, a.unit === 'x' ? 0 : 1)}${a.unit} ${a.below ? '<' : '>'} ${fmt.number(a.limit, a.limit % 1 ? 1 : 0)}${a.unit}`;
export const runbookOf = (inc) => SCENARIOS[inc.scenario].runbook;

/** Severity ledger: every factor with its points, and the sum. */
export function ledger(result) {
  return h('table', { class: 'ledger' }, h('tbody', null,
    result.factors.map((f) => h('tr', { class: f.points ? null : 'is-zero' }, h('th', { scope: 'row' }, t(`factor.${f.id}`), h('small', null, factorValue(f))), h('td', null, f.points > 0 ? `+${f.points}` : String(f.points))))),
  h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, t('factor.total')), h('td', null, result.score))));
}
function factorValue(f) {
  if (f.id === 'tier') return t(`tier.${f.value}`);
  if (f.id === 'impact') return t('factor.impactValue', { pct: f.value });
  if (f.id === 'symptom') return t(`symptom.${f.value}`);
  if (f.id === 'spread') return t('factor.spreadValue', { n: f.value });
  return t(f.value ? 'yes' : 'no');
}

/** The services a failure reaches, by distance. */
export function blastColumns(origin, radius, health) {
  const by = new Map();
  for (const [id, hops] of radius) if (hops > 0) by.set(hops, [...(by.get(hops) ?? []), id]);
  const cell = (id) => h('li', null, h('a', { href: `#/services/${id}`, class: 'svc-link' }, pip(health.get(id).state), id), h('small', null, t('tier.short', { n: serviceById(id).tier })));
  return h('div', { class: 'blast' },
    h('div', { class: 'blast__col blast__col--origin' }, h('h3', null, t('blast.origin')), h('ul', null, cell(origin))),
    [...by].sort((a, b) => a[0] - b[0]).map(([hops, ids]) => h('div', { class: 'blast__col' }, h('h3', null, t('blast.hops', { n: hops })), h('ul', null, ids.sort().map(cell)))),
    by.size ? null : h('p', { class: 'dim' }, t('blast.none')));
}

export function linkedText(inc) {
  return h('a', { class: 'link', href: `#/incident/${inc.id}` }, inc.id);
}

export function select(props, options, value) {
  const el = h('select', props, options.map(([v, label]) => h('option', { value: v }, label)));
  el.value = value;
  return el;
}

const LAST_VIEWS = new Map();
/** Small per-view memory (filters, open rows) that survives re-renders but not reloads. */
export function viewState(name, initial) {
  if (!LAST_VIEWS.has(name)) LAST_VIEWS.set(name, { ...initial });
  return LAST_VIEWS.get(name);
}
export const redraw = () => dispatchEvent(new Event('deck:render'));
