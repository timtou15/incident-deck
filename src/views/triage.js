/** From raw alerts to incidents: the funnel, the groups and why each alert is in its group. */
import { t } from '../i18n.js';
import { h, icon, live, fmt, attempt } from '../ui/dom.js';
import * as store from '../store.js';
import { SCENARIOS, guessScenario } from '../data/scenarios.js';
import { navigate } from '../router.js';
import { sev, pip, panel, pageHead, empty, ledger, alertValue, incidentTitle, select, viewState, redraw } from '../ui/parts.js';

export const DISMISS_REASONS = ['noise', 'maintenance', 'self_healed', 'duplicate'];
const view = () => viewState('triage', { tab: 'waiting', open: null });

export function renderTriage() {
  const ui = view();
  const { groups, signals, funnel } = store.triaged();
  const waiting = store.waitingGroups();
  const lists = {
    waiting,
    linked: groups.filter((g) => g.incidentId).sort((a, b) => b.last - a.last),
    dismissed: groups.filter((g) => g.dismissed).sort((a, b) => b.last - a.last),
    muted: signals.filter((x) => x.muted).sort((a, b) => b.last - a.last),
  };
  if (ui.open == null && waiting.length) ui.open = waiting[0].id;
  return h('div', { class: 'page' },
    pageHead(t('triage.title'), t('triage.lead'), h('button', { class: 'btn', type: 'button', dataset: { cmd: 'drill start' } }, t('deck.drill'))),
    funnelRow(funnel, new Set(lists.linked.map((g) => g.incidentId)).size),
    h('div', { class: 'tabs', role: 'group', 'aria-label': t('triage.show') }, Object.entries(lists).map(([id, list]) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(ui.tab === id), onClick: () => { ui.tab = id; ui.open = null; redraw(); } }, t(`triage.tab.${id}`), h('b', null, list.length)))),
    ui.tab === 'muted' ? mutedTable(lists.muted) : lists[ui.tab].length ? h('ul', { class: 'groups' }, lists[ui.tab].map((g) => groupCard(g, ui))) : empty(t('triage.emptyTitle'), t('triage.emptyText'), h('button', { class: 'btn btn--main', type: 'button', dataset: { cmd: 'drill start' } }, t('deck.drill'))));
}

function funnelRow(f, incidents) {
  const step = (n, id) => h('li', null, h('b', null, fmt.number(n)), h('span', null, t(`funnel.${id}`)), h('small', null, t(`funnel.${id}.help`)));
  return h('ol', { class: 'funnel', 'aria-label': t('funnel.label') }, step(f.alerts, 'alerts'), step(f.held, 'held'), step(f.signals, 'signals'), step(f.groups, 'groups'), step(incidents, 'incidents'));
}

function groupCard(group, ui) {
  const open = ui.open === group.id;
  const suggestion = store.suggestForGroup(group);
  const waiting = !group.incidentId && !group.dismissed;
  const linked = group.incidentId && store.incidentById(group.incidentId);
  const scenario = guessScenario(group);
  const name = linked ? incidentTitle(linked) : waiting ? t(`scenario.${scenario}.title`, { service: suggestion.facts.service }) : `${group.signals[0].monitor} · ${group.services[0]}`;
  return h('li', { class: ['group', open && 'is-open'] },
    h('button', { class: 'group__bar', type: 'button', id: `bar-${group.id}`, 'aria-expanded': String(open), onClick: () => { ui.open = open ? '' : group.id; redraw(); } },
      waiting ? h('span', { class: 'group__hint' }, t('triage.suggested'), sev(suggestion.level)) : linked ? sev(linked.severity) : h('span', { class: 'chip' }, t(`dismiss.${group.dismissed}`)),
      h('span', { class: 'group__name' }, h('b', null, name), h('small', null, linked ? `${linked.id} · ` : `${group.id} · `, t('triage.counts', { alerts: group.alerts.length, services: group.services.length }), ' · ', live('since', group.last), ' ', t('ago'))),
      icon(open ? 'up' : 'right')),
    open ? h('div', { class: 'group__body' },
      h('div', { class: 'group__why' },
        h('h3', null, t('triage.why')),
        h('ol', { class: 'why' }, group.links.map((link, i) => h('li', null, h('div', null, pip(group.signals[i].critical ? 'down' : 'degraded'), h('b', null, link.service), h('span', { class: 'mono dim' }, link.monitor), h('span', { class: 'mono' }, alertValue(group.signals[i].alerts.at(-1)))),
          h('small', null, t(`link.${link.reason}`, { via: link.via, n: link.hops }), ' ', link.reason === 'first' ? null : t(link.gapMin ? 'link.later' : 'link.now', { gap: link.gapMin }), ' ', t('triage.hosts', { alerts: group.signals[i].alerts.length, hosts: new Set(group.signals[i].alerts.map((a) => a.host)).size }))))),
        group.origin.explains.length ? h('p', { class: 'note' }, t('triage.origin', { service: group.origin.id, list: group.origin.explains.join(', ') })) : null),
      waiting ? h('div', { class: 'group__act' }, h('h3', null, t('triage.suggestion'), ' ', sev(suggestion.level)), ledger(suggestion), h('p', { class: 'dim' }, t('triage.runbook', { id: SCENARIOS[scenario].runbook })), actions(group, suggestion))
        : linked ? h('div', { class: 'group__act' }, h('a', { class: 'btn', href: `#/incident/${linked.id}` }, t('deck.openIncident', { id: linked.id }))) : null) : null);
}

function actions(group, suggestion) {
  const targets = store.openIncidents();
  const merge = select({ id: `merge-${group.id}`, 'aria-label': t('triage.mergeInto') }, [['', t('triage.mergeInto')], ...targets.map((i) => [i.id, `${i.id} · ${i.service}`])], '');
  const dismiss = select({ id: `dismiss-${group.id}`, 'aria-label': t('triage.dismissAs') }, [['', t('triage.dismissAs')], ...DISMISS_REASONS.map((r) => [r, t(`dismiss.${r}`)])], '');
  merge.addEventListener('change', () => merge.value && attempt(() => { const id = merge.value; store.mergeGroup(group.id, id); }, t('triage.merged', { id: merge.value })));
  dismiss.addEventListener('change', () => dismiss.value && attempt(() => store.dismissGroup(group.id, dismiss.value), t('triage.dismissed')));
  return h('div', { class: 'group__buttons' },
    h('button', { class: 'btn btn--main', type: 'button', id: `declare-${group.id}`, onClick: () => { const id = attempt(() => store.declareIncident(group.id), t('triage.declared')); if (id) navigate(`#/incident/${id}`); } }, t('triage.declare', { level: suggestion.level })),
    merge, dismiss);
}

function mutedTable(list) {
  return panel(null, h('div', { class: 'scroll' }, h('table', { class: 'table' }, h('caption', { class: 'sr' }, t('triage.tab.muted')),
    h('thead', null, h('tr', null, ['service', 'monitor', 'alerts', 'mutedWhy', 'last'].map((c) => h('th', { scope: 'col' }, t(`col.${c}`))))),
    h('tbody', null, list.slice(0, 40).map((x) => h('tr', null, h('td', null, h('b', null, x.service)), h('td', { class: 'mono' }, x.monitor), h('td', { class: 'num' }, x.alerts.length), h('td', null, t(`muted.${x.muted}`)), h('td', null, live('since', x.last))))))));
}
