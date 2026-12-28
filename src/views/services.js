/** Service catalogue with error budgets, and what each service can take down. */
import { t } from '../i18n.js';
import { h, fmt } from '../ui/dom.js';
import * as store from '../store.js';
import { SERVICES, serviceById } from '../data/services.js';
import { errorBudget } from '../engine/slo.js';
import { ledBar } from '../ui/charts.js';
import { navigate } from '../router.js';
import { pageHead, panel, healthTag, blastColumns, reading, pip, sev, incidentTitle } from '../ui/parts.js';

const RANK = { down: 0, degraded: 1, impacted: 2, ok: 3 };
const tone = (b) => (b.remaining <= 0 ? 'crit' : b.remaining < 0.25 ? 'warn' : 'ok');

export function renderServices(param) {
  const health = store.health();
  const now = Date.now();
  const rows = SERVICES.map((x) => ({ x, state: health.get(x.id), budget: errorBudget(x, store.incidents(), now) }))
    .sort((a, b) => RANK[a.state.state] - RANK[b.state.state] || a.budget.remaining - b.budget.remaining || a.x.tier - b.x.tier);
  const selected = serviceById(param) ?? rows[0].x;
  const broke = rows.filter((r) => r.budget.remaining <= 0).length;
  return h('div', { class: 'page' }, pageHead(t('services.title'), t('services.lead', { n: broke })),
    h('div', { class: 'split' },
      panel(null, h('div', { class: 'scroll' }, h('table', { class: 'table table--services' }, h('caption', { class: 'sr' }, t('services.title')),
        h('thead', null, h('tr', null, ['service', 'state', 'reading', 'slo', 'budget'].map((c) => h('th', { scope: 'col' }, t(`col.${c}`))))),
        h('tbody', null, rows.map(({ x, state, budget }) => h('tr', { class: x.id === selected.id ? 'is-cursor' : null, onClick: (e) => { if (!e.target.closest('a')) navigate(`#/services/${x.id}`); } },
          h('td', { class: 'table__main' }, h('a', { href: `#/services/${x.id}`, 'aria-current': x.id === selected.id ? 'true' : null }, h('b', null, x.id)), h('small', null, `${t('tier.short', { n: x.tier })} · ${x.team}`)),
          h('td', null, healthTag(state.state)), h('td', { class: 'mono' }, reading(x, state).text), h('td', { class: 'mono' }, fmt.pct(x.slo, 2)),
          h('td', null, h('div', { class: 'budget' }, ledBar(budget.remaining, tone(budget), 12), h('span', { class: `mono ${tone(budget)}` }, budget.remaining <= 0 ? t('services.spent') : fmt.pct(100 * budget.remaining, 0)))))))))),
      detail(selected, rows.find((r) => r.x === selected))));
}

function detail(x, { state, budget }) {
  const past = store.incidents().filter((i) => i.service === x.id).slice(0, 5);
  const list = (ids) => (ids.length ? h('ul', { class: 'chips' }, ids.map((id) => h('li', null, h('a', { class: 'svc-link', href: `#/services/${id}` }, pip(store.health().get(id).state), id)))) : h('p', { class: 'dim' }, t('none')));
  return h('div', { class: 'split__side' },
    panel(x.id, h('div', { class: 'stack' }, h('p', null, healthTag(state.state), state.from ? h('span', { class: 'dim' }, ' ', t('deck.calls', { service: state.from })) : null),
      h('dl', { class: 'facts' }, [['col.reading', reading(x, state).text], ['services.traffic', `${fmt.compact(x.rps)} req/s`], ['services.availability', fmt.pct(budget.availability, 3)], ['services.budgetTotal', fmt.minutes(budget.budgetMin)], ['services.budgetSpent', fmt.minutes(budget.spentMin)]].map(([k, v]) => [h('dt', null, t(k)), h('dd', null, v)])),
      budget.remaining <= 0 ? h('p', { class: 'note note--crit' }, t('services.freeze')) : null)),
    panel(t('services.blast'), blastColumns(x.id, store.topology.blastRadius(x.id), store.health())),
    panel(t('services.deps'), list(x.deps)),
    panel(t('services.history'), past.length ? h('ul', { class: 'minis' }, past.map((i) => h('li', null, h('a', { href: `#/incident/${i.id}` }, sev(i.severity), h('span', null, incidentTitle(i)), h('small', null, fmt.date(i.startedAt)))))) : h('p', { class: 'dim' }, t('services.noHistory'))));
}
