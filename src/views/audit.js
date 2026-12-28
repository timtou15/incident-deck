/** Append-only record of what people did. */
import { t } from '../i18n.js';
import { h, icon, fmt, download, toast } from '../ui/dom.js';
import * as store from '../store.js';
import { toCsv } from '../engine/csv.js';
import { pageHead, panel, personName, describeEvent, empty, select, viewState, redraw } from '../ui/parts.js';

export const AUDIT_TYPES = ['acked', 'declared', 'severity', 'identified', 'monitoring', 'resolved', 'step', 'update', 'macro', 'note', 'merged', 'dismissed', 'postmortem', 'tuning', 'drill'];
const LIMIT = 80;

function sentence(e) {
  if (e.type === 'dismissed') return t('event.dismissed', { group: e.p.group, reason: t(`dismiss.${e.p.reason}`).toLowerCase() });
  return describeEvent(e.incidentId ? store.incidentById(e.incidentId) : null, e);
}

export function renderAudit() {
  const ui = viewState('audit', { who: '', type: '' });
  const rows = store.getState().data.audit.filter((e) => (!ui.who || e.actor === ui.who) && (!ui.type || e.type === ui.type)).sort((a, b) => b.ts - a.ts);
  const actors = [...new Set(store.getState().data.audit.map((e) => e.actor))];
  return h('div', { class: 'page' }, pageHead(t('audit.title'), t('audit.lead'), h('button', { class: 'btn', type: 'button', onClick: () => {
    download('incidentdeck-audit.csv', toCsv(['id', 'time', 'actor', 'action', 'incident', 'detail'], rows.map((e) => [e.id, new Date(e.ts).toISOString(), personName(e.actor), e.type, e.incidentId, sentence(e)])));
    toast(t('csv.done', { n: rows.length }));
  } }, icon('down'), t('csv'))),
  h('div', { class: 'filters' },
    select({ id: 'a-who', 'aria-label': t('col.actor'), onChange: (e) => { ui.who = e.target.value; redraw(); } }, [['', t('audit.anyone')], ...actors.map((a) => [a, personName(a)])], ui.who),
    select({ id: 'a-type', 'aria-label': t('col.action'), onChange: (e) => { ui.type = e.target.value; redraw(); } }, [['', t('audit.anything')], ...AUDIT_TYPES.map((x) => [x, t(`audit.${x}`)])], ui.type)),
  rows.length ? panel(null, h('div', { class: 'scroll' }, h('table', { class: 'table' }, h('caption', { class: 'sr' }, t('audit.title')), h('thead', null, h('tr', null, ['time', 'actor', 'incident', 'detail'].map((c) => h('th', { scope: 'col' }, t(`col.${c}`))))),
    h('tbody', null, rows.slice(0, LIMIT).map((e) => h('tr', null, h('td', { class: 'mono' }, fmt.dateTime(e.ts)), h('td', null, personName(e.actor)), h('td', null, e.incidentId ? h('a', { class: 'link', href: `#/incident/${e.incidentId}` }, e.incidentId) : '–'), h('td', { class: 'table__main' }, sentence(e)))))))) : empty(t('audit.emptyTitle'), t('audit.emptyText')),
  h('footer', { class: 'pager' }, t('audit.count', { shown: Math.min(LIMIT, rows.length), n: rows.length })));
}
