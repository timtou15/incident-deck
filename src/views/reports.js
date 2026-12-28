/** Response performance over time, where incidents come from, and post-mortems owed. */
import { t } from '../i18n.js';
import { h, icon, fmt, download, toast } from '../ui/dom.js';
import * as store from '../store.js';
import { compareWindows, weeklyTrend, breakdown, inWindow, postmortemState, TARGETS } from '../engine/metrics.js';
import { DAY } from '../engine/slo.js';
import { toCsv } from '../engine/csv.js';
import { trend, bars, tape } from '../ui/charts.js';
import { navigate } from '../router.js';
import { pageHead, panel, incidentTitle, sev } from '../ui/parts.js';

export function renderReports() {
  const now = Date.now();
  const all = store.incidents();
  const { current: c, previous: p } = compareWindows(all, now);
  const weeks = weeklyTrend(all, now);
  const month = inWindow(all, now - 30 * DAY, now + 1);
  const owed = all.map((i) => ({ i, pm: postmortemState(i, now) })).filter((x) => ['pending', 'overdue'].includes(x.pm?.state)).sort((a, b) => a.pm.due - b.pm.due);
  const row = (id, a, b, target, format) => h('tr', null, h('th', { scope: 'row' }, t(`kpi.${id}`), h('small', null, t(`kpi.${id}.help`))), h('td', { class: 'num' }, format(a)), h('td', { class: 'num dim' }, format(b)), h('td', { class: 'num dim' }, target == null ? '–' : format(target)));
  const pct = (v) => fmt.pct(v, 0);
  return h('div', { class: 'page' },
    pageHead(t('reports.title'), t('reports.lead', { n: c.count, paging: c.paging }), h('button', { class: 'btn', type: 'button', onClick: () => {
      download('incidentdeck-weekly.csv', toCsv(['week_start', 'incidents', 'mtta_min', 'mttr_min', 'ack_sla_pct'], weeks.map((w) => [new Date(w.from).toISOString().slice(0, 10), w.count, w.mtta?.toFixed(1), w.mttr?.toFixed(1), w.ackSla?.toFixed(1)])));
      toast(t('csv.done', { n: weeks.length }));
    } }, icon('down'), t('csv'))),
    panel(t('reports.tape'), tape(month, { from: now - 30 * DAY, to: now, label: (i) => `${i.id} · ${incidentTitle(i)} · ${fmt.dateTime(i.detectedAt)}`, onPick: (i) => navigate(`#/incident/${i.id}`) }), { aside: t('reports.tapeHelp') }),
    h('div', { class: 'two' },
      panel(t('kpi.mtta'), trend(weeks.map((w) => ({ from: w.from, value: w.mtta })), { target: TARGETS.mtta, format: (v) => `${fmt.number(v, v % 1 ? 1 : 0)}m`, label: t('kpi.mtta.help') }), { aside: [h('i', { class: 'rule', 'aria-hidden': 'true' }), t('kpi.target', { value: '5m' }), ', ', t('reports.weekly')] }),
      panel(t('kpi.mttr'), trend(weeks.map((w) => ({ from: w.from, value: w.mttr })), { target: TARGETS.mttr, format: (v) => `${fmt.number(v)}m`, label: t('kpi.mttr.help') }), { aside: [h('i', { class: 'rule', 'aria-hidden': 'true' }), t('kpi.target', { value: '45m' }), ', ', t('reports.weekly')] })),
    h('div', { class: 'two' },
      h('div', { class: 'stack' }, panel(t('reports.numbers'), h('table', { class: 'table table--plain' }, h('thead', null, h('tr', null, ['metric', 'last30', 'prev30', 'target'].map((x) => h('th', { scope: 'col', class: x === 'metric' ? null : 'num' }, t(`col.${x}`))))), h('tbody', null,
        row('mttd', c.mttd, p.mttd, null, fmt.minutes), row('mtta', c.mtta, p.mtta, TARGETS.mtta, fmt.minutes), row('mttr', c.mttr, p.mttr, TARGETS.mttr, fmt.minutes), row('ackSla', c.ackSla, p.ackSla, TARGETS.ackSla, pct), row('cadence', c.cadence, p.cadence, TARGETS.cadence, pct)))),
    panel(t('reports.owed'), owed.length ? h('ul', { class: 'minis' }, owed.map(({ i, pm }) => h('li', null, h('a', { href: `#/postmortem/${i.id}` }, sev(i.severity), h('span', null, `${i.id} · ${incidentTitle(i)}`), h('small', { class: pm.state === 'overdue' ? 'crit' : null }, t(`reports.pm.${pm.state}`, { date: fmt.date(pm.due) })))))) : h('p', { class: 'dim' }, t('reports.noneOwed')))),
      h('div', { class: 'stack' },
        panel(t('reports.causes'), bars(breakdown(month.filter((i) => i.cause), 'cause', now).map((r) => ({ name: t(`cause.${r.id}`), value: r.count, note: t('reports.minutes', { time: fmt.minutes(r.minutes) }) })), { format: fmt.number })),
        panel(t('reports.services'), bars(breakdown(month, 'service', now).slice(0, 6).map((r) => ({ name: r.id, value: r.count })), { format: fmt.number })))));
}
