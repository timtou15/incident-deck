/** The public status page, exactly as customers would read it. No internal names. */
import { t } from '../i18n.js';
import { h, fmt } from '../ui/dom.js';
import * as store from '../store.js';
import { COMPONENTS, serviceById } from '../data/services.js';
import { uptimeDays, averageUptime } from '../engine/slo.js';
import { pageHead } from '../ui/parts.js';

const publicText = (inc, u) => u.text ?? t(`public.${u.state}`, { what: t(`scenario.${inc.scenario}.public`) });
const component = (inc) => serviceById(inc.service).component;

export function renderStatus() {
  const now = Date.now();
  const known = store.incidents().filter((i) => component(i));
  const visible = store.openIncidents().filter((i) => component(i) && i.updates.length);
  const worst = Math.min(4, ...visible.filter((i) => i.state !== 'monitoring').map((i) => i.severity));
  const overall = worst === 1 ? 'major' : worst <= 3 ? 'partial' : visible.length ? 'recovering' : 'ok';
  const past = known.filter((i) => i.resolvedAt && i.severity <= 2).slice(0, 5);
  return h('div', { class: 'page' }, pageHead(t('status.title'), t('status.lead')),
    h('article', { class: 'public', 'aria-label': t('status.preview') },
      h('div', { class: 'public__bar' }, h('span', { class: 'mono' }, 'status.andorinha.example'), h('span', null, t('status.preview'))),
      h('div', { class: 'public__body' },
        h('p', { class: 'public__brand' }, 'Andorinha'),
        h('h2', { class: `public__banner public__banner--${overall}` }, t(`status.overall.${overall}`)),
        visible.map((inc) => h('section', { class: 'public__incident' }, h('h3', null, t(`scenario.${inc.scenario}.headline`)),
          [...inc.updates].reverse().map((u) => h('div', { class: 'public__update' }, h('b', null, t(`status.state.${u.state}`)), h('div', null, h('p', null, publicText(inc, u)), h('time', null, fmt.dateTime(u.ts))))))),
        h('h3', { class: 'public__sub' }, t('status.uptime')),
        h('ul', { class: 'uptime' }, COMPONENTS.map((id) => {
          const days = uptimeDays(known.filter((i) => component(i) === id), now);
          const active = visible.filter((i) => component(i) === id && i.state !== 'monitoring').map((i) => i.severity);
          const state = active.length ? (Math.min(...active) === 1 ? 'major' : 'partial') : 'ok';
          return h('li', null, h('div', { class: 'uptime__head' }, h('b', null, t(`component.${id}`)), h('span', { class: `uptime__state uptime__state--${state}` }, t(`status.component.${state}`))),
            h('div', { class: 'uptime__days', role: 'img', 'aria-label': t('status.daysLabel', { pct: fmt.pct(averageUptime(days), 2) }) }, days.map((d) => h('i', { class: `day day--${d.worst ?? 0}`, 'data-tip': `${fmt.date(d.day)} · ${fmt.pct(d.uptime, 2)}` }))),
            h('div', { class: 'uptime__foot' }, h('span', null, t('status.daysAgo')), h('span', null, fmt.pct(averageUptime(days), 2)), h('span', null, t('status.today'))));
        })),
        h('h3', { class: 'public__sub' }, t('status.past')),
        h('ul', { class: 'public__past' }, past.map((i) => h('li', null, h('time', null, fmt.date(i.startedAt)), h('b', null, t(`scenario.${i.scenario}.headline`)), h('span', null, t('status.lasted', { time: fmt.duration((i.mitigatedAt ?? i.resolvedAt) - i.startedAt) }))))))),
    h('p', { class: 'dim' }, t('status.rule')));
}
