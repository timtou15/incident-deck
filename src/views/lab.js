/** Tuning lab: replay the last seven days with other settings before saving them. */
import { t } from '../i18n.js';
import { h, fmt, attempt } from '../ui/dom.js';
import * as store from '../store.js';
import { TUNING_LIMITS, mergeTuning } from '../engine/alerts.js';
import { THRESHOLD_LIMITS, mergeThresholds, scoreSeverity } from '../engine/severity.js';
import { compareTuning } from '../engine/lab.js';
import { impactFacts } from '../data/seed.js';
import { pageHead, panel, sev, linkedText, redraw } from '../ui/parts.js';

let draft = null;
let accepted = false;
export const resetLab = () => { draft = null; accepted = false; };

export function renderLab() {
  const { tuning, thresholds } = store.getState();
  draft ??= { tuning: { ...tuning }, thresholds: { ...thresholds } };
  const dirty = [['tuning', tuning], ['thresholds', thresholds]].some(([k, v]) => Object.keys(v).some((x) => draft[k][x] !== v[x]));
  const result = compareTuning(store.recentAlerts(24 * 7), store.topology, tuning, draft.tuning);
  const moved = store.incidents().slice(0, 40).map((i) => ({ i, a: scoreSeverity(impactFacts(i), thresholds).level, b: scoreSeverity(impactFacts(i), draft.thresholds).level })).filter((x) => x.a !== x.b);
  const slider = (group, key, limits, merge) => {
    const id = `s-${key}`;
    const out = h('output', { for: id }, t(`lab.${key}.value`, { n: draft[group][key] }));
    return h('div', { class: 'slider' }, h('label', { for: id }, t(`lab.${key}`)), out,
      h('input', { id, type: 'range', min: limits[0], max: limits[1], value: draft[group][key], onInput: (e) => { out.textContent = t(`lab.${key}.value`, { n: e.target.value }); }, onChange: (e) => { draft[group] = merge({ ...draft[group], [key]: e.target.value }); accepted = false; redraw(); } }),
      h('p', null, t(`lab.${key}.help`)));
  };
  const row = (key, lowerIsBetter, format = fmt.number) => {
    const [a, b] = [result.before[key], result.after[key]];
    const tone = Math.abs(a - b) < 0.05 || lowerIsBetter == null ? '' : (b < a) === lowerIsBetter ? 'ok' : 'crit';
    return h('tr', null, h('th', { scope: 'row' }, t(`lab.row.${key}`), h('small', null, t(`lab.row.${key}.help`))), h('td', { class: 'num dim' }, format(a)), h('td', { class: `num ${tone}` }, h('b', null, format(b)), tone ? h('span', { class: 'sr' }, ` ${t(tone === 'ok' ? 'kpi.better' : 'kpi.worse')}`) : null));
  };
  const unsafe = result.verdict === 'unsafe';
  return h('div', { class: 'page' }, pageHead(t('lab.title'), t('lab.lead')),
    h('div', { class: 'split split--lab' },
      h('div', { class: 'stack' },
        panel(t('lab.grouping'), h('div', { class: 'sliders' }, Object.entries(TUNING_LIMITS).map(([k, l]) => slider('tuning', k, l, mergeTuning)))),
        panel(t('lab.severity'), h('div', { class: 'sliders' }, Object.entries(THRESHOLD_LIMITS).map(([k, l]) => slider('thresholds', k, l, mergeThresholds))))),
      h('div', { class: 'split__side' },
        panel(t('lab.replay'), h('div', { class: 'stack' },
          h('p', { class: `verdict verdict--${dirty ? result.verdict : 'same'}`, role: 'status' }, t(dirty ? `lab.verdict.${result.verdict}` : 'lab.verdict.none')),
          h('table', { class: 'table table--plain' }, h('thead', null, h('tr', null, ['metric', 'today', 'draft'].map((x) => h('th', { scope: 'col', class: x === 'metric' ? null : 'num' }, t(`col.${x}`))))), h('tbody', null, row('groups', true), row('noisePages', true), row('split', true), row('merged', true), row('missed', true), row('reduction', false, (v) => fmt.pct(v, 1)))),
          h('p', { class: 'dim' }, t('lab.truth', { alerts: fmt.number(result.before.alerts), failures: result.before.failures })))),
        panel(t('lab.moved'), moved.length ? h('ul', { class: 'minis minis--moved' }, moved.slice(0, 8).map(({ i, a, b }) => h('li', null, linkedText(i), h('span', null, i.service), sev(a), '→', sev(b)))) : h('p', { class: 'dim' }, t('lab.movedNone')), { aside: moved.length ? String(moved.length) : null }),
        unsafe && dirty ? h('label', { class: 'checkbox' }, h('input', { id: 'lab-accept', type: 'checkbox', checked: accepted, onChange: (e) => { accepted = e.target.checked; redraw(); } }), t('lab.accept', { n: result.after.missed })) : null,
        h('div', { class: 'row' },
          h('button', { class: 'btn btn--main', type: 'button', id: 'lab-save', disabled: !dirty || (unsafe && !accepted), onClick: () => attempt(() => { const d = draft; resetLab(); store.saveTuning(d.tuning, d.thresholds); }, t('lab.saved')) }, t('lab.save')),
          h('button', { class: 'btn', type: 'button', id: 'lab-defaults', onClick: () => { draft = { tuning: { ...store.defaults.tuning }, thresholds: { ...store.defaults.thresholds } }; redraw(); } }, t('lab.defaults'))))));
}
