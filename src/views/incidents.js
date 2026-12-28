/** Incident queue: filters, keyboard cursor and CSV export. */
import { t } from '../i18n.js';
import { h, icon, live, fmt, download, toast } from '../ui/dom.js';
import * as store from '../store.js';
import { SERVICES } from '../data/services.js';
import { toCsv } from '../engine/csv.js';
import { ackClock, resolveClock } from '../engine/sla.js';
import { postmortemState } from '../engine/metrics.js';
import { navigate } from '../router.js';
import { incidentTitle, personName, sev, pageHead, panel, empty, nextClock, select, viewState, redraw } from '../ui/parts.js';

const PAGE = 25;
const view = () => viewState('incidents', { scope: 'open', severity: '', service: '', q: '', page: 0, cursor: -1 });

function filtered(ui) {
  const now = Date.now();
  const q = ui.q.trim().toLowerCase();
  return store.incidents().filter((i) => (ui.scope === 'open' ? i.state !== 'resolved' : ui.scope === 'mine' ? i.assignee === 'me' && i.state !== 'resolved' : ui.scope === 'review' ? ['pending', 'overdue'].includes(postmortemState(i, now)?.state) : true)
    && (!ui.severity || i.severity === Number(ui.severity)) && (!ui.service || i.services.includes(ui.service))
    && (!q || `${i.id} ${incidentTitle(i)} ${i.services.join(' ')}`.toLowerCase().includes(q)))
    .sort((a, b) => (ui.scope === 'open' || ui.scope === 'mine' ? a.severity - b.severity : 0) || b.detectedAt - a.detectedAt);
}

export function renderIncidents() {
  const ui = view();
  const rows = filtered(ui);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  ui.page = Math.min(ui.page, pages - 1);
  const shown = rows.slice(ui.page * PAGE, (ui.page + 1) * PAGE);
  ui.cursor = Math.min(ui.cursor, shown.length - 1);
  const set = (key) => (e) => { ui[key] = e.target.value; ui.page = 0; ui.cursor = -1; redraw(); };
  return h('div', { class: 'page' },
    pageHead(t('incidents.title'), t('incidents.lead'), h('button', { class: 'btn', type: 'button', onClick: () => exportCsv(rows) }, icon('down'), t('csv'))),
    h('div', { class: 'filters' },
      h('div', { class: 'tabs', role: 'group', 'aria-label': t('incidents.scope') }, ['open', 'mine', 'review', 'all'].map((x) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(ui.scope === x), onClick: () => { ui.scope = x; ui.page = 0; ui.cursor = -1; redraw(); } }, t(`incidents.scope.${x}`)))),
      select({ id: 'f-sev', 'aria-label': t('col.severity'), onChange: set('severity') }, [['', t('incidents.anySeverity')], ...[1, 2, 3, 4].map((x) => [x, `SEV-${x}`])], ui.severity),
      select({ id: 'f-svc', 'aria-label': t('col.service'), onChange: set('service') }, [['', t('incidents.anyService')], ...SERVICES.map((x) => [x.id, x.id]).sort()], ui.service),
      h('input', { id: 'f-q', type: 'search', value: ui.q, placeholder: t('incidents.search'), 'aria-label': t('incidents.search'), onInput: set('q') })),
    shown.length ? panel(null, h('div', { class: 'scroll' }, h('table', { class: 'table table--queue' }, h('caption', { class: 'sr' }, t('incidents.title')),
      h('thead', null, h('tr', null, ['severity', 'incident', 'state', 'next', 'customers', 'owner', 'started'].map((c) => h('th', { scope: 'col', class: c === 'customers' ? 'num' : null }, t(`col.${c}`))))),
      h('tbody', null, shown.map((i, n) => h('tr', { class: n === ui.cursor ? 'is-cursor' : null, onClick: (e) => { if (!e.target.closest('a')) navigate(`#/incident/${i.id}`); } },
        h('td', null, sev(i.severity)),
        h('td', { class: 'table__main' }, h('a', { href: `#/incident/${i.id}` }, h('b', null, incidentTitle(i))), h('small', null, `${i.id} · ${i.service}`)),
        h('td', null, t(`state.${i.state}`)), h('td', null, i.resolvedAt ? h('span', { class: 'dim' }, t('incidents.took', { time: fmt.duration(i.resolvedAt - i.detectedAt) })) : nextClock(i)),
        h('td', { class: 'num' }, fmt.number(i.customers)), h('td', null, personName(i.assignee)),
        h('td', null, i.resolvedAt ? fmt.dateTime(i.startedAt) : [live('since', i.startedAt), ' ', t('ago')])))))))
      : empty(t('incidents.emptyTitle'), t('incidents.emptyText')),
    h('footer', { class: 'pager' }, h('span', null, t('incidents.count', { n: rows.length })), pages > 1 ? [
      h('button', { class: 'btn', type: 'button', id: 'pg-prev', disabled: ui.page === 0, onClick: () => { ui.page--; redraw(); } }, t('prev')), h('span', null, `${ui.page + 1}/${pages}`),
      h('button', { class: 'btn', type: 'button', id: 'pg-next', disabled: ui.page >= pages - 1, onClick: () => { ui.page++; redraw(); } }, t('next'))] : null));
}

export function incidentsKeydown(key) {
  const ui = view();
  const rows = filtered(ui).slice(ui.page * PAGE, (ui.page + 1) * PAGE);
  if (key === 'j' || key === 'k') {
    ui.cursor = Math.max(0, Math.min(rows.length - 1, ui.cursor + (key === 'j' ? 1 : -1)));
    redraw();
    document.querySelector('.is-cursor')?.scrollIntoView({ block: 'nearest' });
    return true;
  }
  if (key === 'Enter' && rows[ui.cursor]) { navigate(`#/incident/${rows[ui.cursor].id}`); return true; }
  if (key === '/') { document.getElementById('f-q')?.focus(); return true; }
  return false;
}

function exportCsv(rows) {
  const iso = (ts) => (ts ? new Date(ts).toISOString() : '');
  const now = Date.now();
  download('incidentdeck-incidents.csv', toCsv(['id', 'severity', 'title', 'service', 'state', 'cause', 'started', 'acknowledged', 'mitigated', 'resolved', 'ack_sla', 'resolve_sla', 'customers', 'tickets'],
    rows.map((i) => [i.id, `SEV-${i.severity}`, incidentTitle(i), i.service, i.state, i.cause, iso(i.startedAt), iso(i.ackAt), iso(i.mitigatedAt), iso(i.resolvedAt), ackClock(i, now).state, resolveClock(i, now).state, i.customers, i.tickets])));
  toast(t('csv.done', { n: rows.length }));
}
