/** Home: the wall screen. What is broken, what it reaches, who is on it. */
import { t } from '../i18n.js';
import { h, icon, live, fmt } from '../ui/dom.js';
import { SERVICES, serviceById } from '../data/services.js';
import * as store from '../store.js';
import { countStates } from '../engine/health.js';
import { compareWindows, alertsPerBucket, TARGETS } from '../engine/metrics.js';
import { sparkline, ledColumns } from '../ui/charts.js';
import { serviceCity } from '../ui/city.js';
import { navigate } from '../router.js';
import { incidentTitle, sev, pip, panel, empty, nextClock, reading, describeEvent, runbookOf } from '../ui/parts.js';

const ORDER = { down: 0, degraded: 1, impacted: 2, ok: 3 };

export function renderDeck() {
  const open = store.openIncidents();
  return h('div', { class: 'deck' }, hero(open), strip(), h('div', { class: 'deck__grid' }, incidentsPanel(open), timelinePanel(open), responsePanel(), alertsPanel()));
}

function hero(open) {
  const health = store.health();
  const counts = countStates(health);
  const worst = open.find((i) => i.state !== 'monitoring') ?? open[0];
  const down = SERVICES.find((x) => health.get(x.id).state === 'down');
  const reach = down ? store.topology.blastRadius(down.id).size - 1 : 0;
  const waiting = store.waitingGroups();
  const head = down ? [h('span', { class: 'crit' }, t('deck.down', { service: down.id })), ' ', t('deck.downReach', { n: reach })]
    : worst ? [h('span', { class: 'warn' }, t('deck.degraded', { service: worst.service })), ' ', t('deck.degradedRest')]
      : [t('deck.quiet')];
  const origin = worst && store.triaged().groups.find((g) => g.incidentId === worst.id)?.origin;
  const named = open.filter((i) => health.get(i.service).state !== 'ok').map((i) => ({ id: i.service, text: i.service }));
  const tipBox = h('div', { class: 'city__tip', hidden: true });
  const city = serviceCity(SERVICES, health, {
    named,
    onHover(b) {
      tipBox.hidden = !b;
      if (!b) return;
      tipBox.replaceChildren(h('b', null, b.id), h('span', null, `${t(`health.${b.state}`)} · ${fmt.compact(b.rps)} req/s`), b.from ? h('span', null, t('deck.calls', { service: b.from })) : '');
      tipBox.style.transform = `translate(${b.px}px, ${b.py}px)`;
    },
    onPick: (b) => navigate(`#/services/${b.id}`),
  });
  return h('section', { class: ['hero', !city && 'hero--flat'] },
    h('div', { class: 'hero__text' },
      h('h1', null, head),
      h('p', { class: 'hero__lead' }, worst
        ? [t('deck.lead', { customers: fmt.number(worst.customers) }), ' ', live('since', worst.startedAt), '. ', origin && origin.id !== worst.service ? [t('deck.origin'), ' ', h('b', null, origin.id), '.'] : null]
        : t('deck.quietLead')),
      h('div', { class: 'hero__actions' },
        worst ? h('a', { class: 'btn btn--main', href: `#/incident/${worst.id}` }, t('deck.openIncident', { id: worst.id }), icon('right')) : h('button', { class: 'btn btn--main', type: 'button', dataset: { cmd: 'drill start' } }, t('deck.drill')),
        waiting.length ? h('a', { class: 'btn', href: '#/triage' }, t('deck.waiting', { n: waiting.length })) : null),
      h('ul', { class: 'hero__legend' }, ['down', 'degraded', 'impacted', 'ok'].map((x) => h('li', null, pip(x), h('b', null, counts[x]), ' ', t(`health.${x}`))))),
    city ? h('div', { class: 'city' }, city, tipBox, h('p', { class: 'city__caption' }, t('deck.cityCaption'))) : null);
}

function strip() {
  const health = store.health();
  const picked = [...SERVICES].sort((a, b) => ORDER[health.get(a.id).state] - ORDER[health.get(b.id).state] || a.tier - b.tier || b.rps - a.rps);
  const shown = [...picked.filter((x) => ['down', 'degraded'].includes(health.get(x.id).state)), ...['api-gateway', 'checkout-web', 'notifications', 'mobile-bff', 'edge-cdn', 'ledger'].map(serviceById)];
  return h('ul', { class: 'strip', 'aria-label': t('deck.services') }, [...new Set(shown)].slice(0, 6).map((x) => {
    const state = health.get(x.id);
    const now = reading(x, state);
    return h('li', null, h('a', { class: `svc svc--${state.state}`, href: `#/services/${x.id}` }, h('span', { class: 'svc__name' }, pip(state.state), x.id), h('b', null, now.text), sparkline(now.series, state.state), h('span', { class: 'sr' }, t(`health.${state.state}`))));
  }));
}

function incidentsPanel(open) {
  const { funnel, groups } = store.triaged();
  const linked = new Set(groups.map((g) => g.incidentId).filter(Boolean)).size;
  return panel(t('deck.openIncidents'), open.length ? h('ul', { class: 'inclist' }, open.map((inc) => h('li', null, h('a', { href: `#/incident/${inc.id}` },
    sev(inc.severity),
    h('div', null, h('b', null, inc.id, ' · ', incidentTitle(inc)), h('small', null, live('since', inc.startedAt), ' · ', t('deck.customers', { n: fmt.number(inc.customers) }), ' · ', runbookOf(inc), ' · ', t(`state.${inc.state}`))),
    h('div', { class: 'inclist__clock' }, nextClock(inc)))))) : empty(t('deck.noneTitle'), t('deck.noneText')),
  { className: 'deck__incidents', aside: h('a', { class: 'link', href: '#/triage' }, t('deck.dedup', { alerts: fmt.number(funnel.alerts), incidents: linked })) });
}

function timelinePanel(open) {
  if (!open.length) return panel(t('deck.timeline'), empty(t('deck.noneTitle'), t('deck.timelineNone')), { className: 'deck__timeline' });
  const list = open.flatMap((inc) => inc.timeline.map((e) => ({ ...e, inc }))).sort((a, b) => a.ts - b.ts).slice(-18);
  return panel(t('deck.liveTimeline'), h('ol', { class: 'events' }, list.map((e) => eventRow(e.inc, e, true))), { className: 'deck__timeline' });
}

const EVENT_TONE = { fired: 'crit', paged: 'warn', identified: 'warn', severity: 'warn' };
const eventRow = (inc, e, showId = false) => h('li', null, h('time', null, fmt.time(e.ts)), h('i', { class: `tick tick--${EVENT_TONE[e.type] ?? 'ok'}`, 'aria-hidden': 'true' }),
  h('span', null, showId ? [h('a', { class: 'events__id', href: `#/incident/${inc.id}` }, inc.id), ' '] : null, describeEvent(inc, e)));
export const eventList = (inc, list) => h('ol', { class: 'events' }, list.map((e) => eventRow(inc, e)));

function responsePanel() {
  const { current, previous } = compareWindows(store.incidents(), Date.now());
  const day = store.triaged().funnel;
  const kpi = (id, value, before, target, lowerIsBetter, format, change = format) => {
    const good = value == null ? null : lowerIsBetter ? value <= target : value >= target;
    const delta = value != null && before != null ? value - before : null;
    const improved = delta == null || Math.abs(delta) < 0.05 ? null : lowerIsBetter ? delta < 0 : delta > 0;
    return h('div', { class: 'kpi' }, h('dt', null, h('abbr', { title: t(`kpi.${id}.help`) }, t(`kpi.${id}`))),
      h('dd', { class: good == null ? null : good ? 'is-ok' : 'is-off' }, format(value)),
      h('dd', { class: 'kpi__sub' }, t('kpi.target', { value: format(target) }), good == null ? null : h('span', { class: good ? 'ok' : 'crit' }, ' ', t(good ? 'kpi.met' : 'kpi.missed'))),
      delta == null ? null : h('dd', { class: 'kpi__sub' }, improved == null ? t('kpi.same') : [icon(delta < 0 ? 'fall' : 'up', 12), change(Math.abs(delta)), ' ', t('kpi.before'), h('span', { class: 'sr' }, t(improved ? 'kpi.better' : 'kpi.worse'))]));
  };
  return panel(t('deck.response'), h('dl', { class: 'kpis' },
    kpi('mtta', current.mtta, previous.mtta, TARGETS.mtta, true, fmt.minutes),
    kpi('mttr', current.mttr, previous.mttr, TARGETS.mttr, true, fmt.minutes),
    kpi('cadence', current.cadence, previous.cadence, TARGETS.cadence, false, (v) => fmt.pct(v, 0), (v) => `${fmt.number(v)} pp`),
    kpi('noise', day.reduction, null, TARGETS.noise, false, (v) => fmt.pct(v, 0))),
  { className: 'deck__response', aside: h('a', { class: 'link', href: '#/reports' }, t('deck.thirty')) });
}

function alertsPanel() {
  const buckets = alertsPerBucket(store.recentAlerts(3), Date.now(), 18, 600_000);
  return panel(t('deck.alertsPerHour'), ledColumns(buckets, { label: (b) => t('deck.alertBar', { hour: fmt.hour(b.from), total: b.total, critical: b.critical }) }),
    { className: 'deck__alerts', aside: h('span', { class: 'keys' }, h('i', { class: 'key key--crit' }), t('level.critical'), h('i', { class: 'key key--warn' }), t('level.warning')) });
}
