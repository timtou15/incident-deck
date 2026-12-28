/** Hand-made SVG and HTML charts in the LED language of the wall screen. */
import { h, s, fmt } from './dom.js';

/** Hover and keyboard focus show the same text; it is also the accessible name. */
const tip = (text) => ({ tabindex: 0, role: 'img', 'aria-label': text, 'data-tip': text });

export function sparkline(values, state, { width = 96, height = 28 } = {}) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const at = (v, i) => `${((i / (values.length - 1)) * (width - 4) + 1).toFixed(1)},${(height - 3 - ((v - min) / span) * (height - 6)).toFixed(1)}`;
  const last = at(values.at(-1), values.length - 1).split(',');
  return s('svg', { class: `spark spark--${state}`, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' },
    s('polyline', { points: values.map(at).join(' ') }), s('rect', { x: last[0] - 1.5, y: last[1] - 1.5, width: 3, height: 3 }));
}

/** Columns made of LED cells: each lit cell is a fixed number of alerts. */
export function ledColumns(buckets, { label, rows = 10 }) {
  const top = Math.max(10, ...buckets.map((b) => b.total));
  const unit = Math.ceil(top / rows);
  return h('div', { class: 'leds' },
    h('div', { class: 'leds__plot', style: { '--rows': rows } }, buckets.map((b) => {
      const crit = Math.min(rows, Math.ceil(b.critical / unit));
      const all = Math.min(rows, Math.max(crit, Math.ceil(b.total / unit)));
      return h('div', { class: 'leds__col', ...tip(label(b)) }, Array.from({ length: rows }, (_, i) => h('i', { class: i < crit ? 'is-crit' : i < all ? 'is-warn' : null })));
    })),
    h('div', { class: 'leds__axis', 'aria-hidden': 'true' }, buckets.map((b, i) => h('span', null, i % 6 === 0 ? fmt.hour(b.from) : ''))),
    h('p', { class: 'leds__unit' }, h('i', { class: 'key', 'aria-hidden': 'true' }), `= ${unit}`));
}

/** Horizontal meter of 20 cells, used for error budgets and clocks. */
export function ledBar(fraction, tone, cells = 20) {
  const lit = Math.round(Math.max(0, Math.min(1, fraction)) * cells);
  return h('span', { class: `ledbar ledbar--${tone}`, 'aria-hidden': 'true' }, Array.from({ length: cells }, (_, i) => h('i', { class: i < lit ? 'is-lit' : null })));
}

/** 1, 2 or 5 times a power of ten: about three round steps on the axis. */
export function niceStep(max) {
  const raw = max / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].find((m) => m * power >= raw) * power;
}

/** Weekly line with a target rule. One measure per chart. */
export function trend(points, { target, format, label }) {
  const [W, H, L, B] = [560, 170, 44, 24];
  const known = points.filter((p) => p.value != null);
  const step = niceStep(Math.max(target, ...known.map((p) => p.value)));
  const ticks = Array.from({ length: Math.ceil(Math.max(target, ...known.map((p) => p.value)) / step) + 1 }, (_, i) => i * step);
  const max = ticks.at(-1);
  const x = (i) => L + (i / (points.length - 1)) * (W - L - 14);
  const y = (v) => 10 + (1 - v / max) * (H - B - 10);
  const line = points.map((p, i) => [p, i]).filter(([p]) => p.value != null).map(([p, i], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  return s('svg', { class: 'trend', viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': label },
    ticks.map((v) => [s('line', { class: 'grid', x1: L, x2: W - 14, y1: y(v), y2: y(v) }), s('text', { class: 'axis', x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, format(v))]),
    s('line', { class: 'target', x1: L, x2: W - 14, y1: y(target), y2: y(target) }),
    s('path', { class: 'line', d: line }),
    points.map((p, i) => [
      i % 3 === 0 || i === points.length - 1 ? s('text', { class: 'axis', x: x(i), y: H - 6, 'text-anchor': i === points.length - 1 ? 'end' : 'middle' }, fmt.date(p.from)) : null,
      p.value == null ? null : s('g', { class: ['pt', p.value > target && 'is-over'].filter(Boolean).join(' '), ...tip(`${fmt.date(p.from)} · ${format(p.value)}`) }, s('rect', { class: 'hitbox', x: x(i) - 14, y: y(p.value) - 14, width: 28, height: 28 }), s('rect', { class: 'dot', x: x(i) - 4, y: y(p.value) - 4, width: 8, height: 8 })),
    ]));
}

export function bars(rows, { format }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return h('ul', { class: 'bars' }, rows.map((r) => h('li', null, h('span', { class: 'bars__name' }, r.name), h('span', { class: 'bars__track', style: { '--w': `${(100 * r.value) / max}%` } }), h('b', null, format(r.value)), r.note ? h('small', null, r.note) : null)));
}

/** Tape recorder view: one lane per severity, one mark per incident, across the window. */
export function tape(incidents, { from, to, label, onPick }) {
  const pos = (ts) => `${(100 * (ts - from)) / (to - from)}%`;
  return h('div', { class: 'tape' }, [1, 2, 3, 4].map((sev) => h('div', { class: 'tape__lane' },
    h('span', { class: 'tape__name' }, `SEV-${sev}`),
    h('div', { class: 'tape__track' }, incidents.filter((i) => i.severity === sev && i.detectedAt >= from).map((i) => h('button', { type: 'button', class: `tape__mark tape__mark--${sev}`, style: { left: pos(i.detectedAt) }, 'aria-label': label(i), 'data-tip': label(i), onClick: () => onPick(i) })))))
    .concat(h('div', { class: 'tape__axis', 'aria-hidden': 'true' }, [0, 0.25, 0.5, 0.75, 1].map((f) => h('span', null, fmt.date(from + (to - from) * f))))));
}
