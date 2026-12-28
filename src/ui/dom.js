/**
 * DOM helpers. Text always goes in through text nodes, never through HTML strings,
 * so a note or a public update can never inject markup.
 */
import { getLang, t } from '../i18n.js';

const SVG = 'http://www.w3.org/2000/svg';

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false || child === true) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

function make(el, props, children) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.setAttribute('class', Array.isArray(value) ? value.filter(Boolean).join(' ') : value);
    else if (key === 'style') for (const [name, v] of Object.entries(value)) el.style.setProperty(name, v);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'checked' || key === 'disabled') el[key] = true;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  if (props && 'value' in props && 'value' in el && el.tagName !== 'LI') el.value = props.value ?? '';
  return el;
}

/** h('button', { class: 'btn', onClick }, 'Ack') */
export const h = (tag, props, ...children) => make(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => make(document.createElementNS(SVG, tag), props, children);
export const mount = (root, ...children) => { root.replaceChildren(); append(root, children); };

// Square-cut icons drawn for this project: 16 px grid, 1.5 px strokes, no curves where possible.
const ICONS = {
  search: 'M7 2.5h2L11.5 5v2L9 9.5H7L4.5 7V5zM10.6 8.9 14 12.5',
  sun: 'M6 6h4v4H6zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4',
  moon: 'M13.2 9.8A5.7 5.7 0 1 1 6.200 2.800a4.600 4.600 0 0 0 7 7z',
  keys: 'M1.5 4h13v8h-13zM4 6.7h.1M6.7 6.7h.1M9.3 6.7h.1M12 6.7h.1M5 9.5h6',
  down: 'M8 2.5v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11',
  copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3',
  check: 'M3 8.5 6.5 12 13 4.5',
  cross: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  warn: 'M8 2 14.5 13.5h-13zM8 6.5v3M8 11.4v.1',
  lock: 'M3.5 7.5h9v6h-9zM5.5 7.5V4.5l1-1.5h3l1 1.5v3',
  out: 'M6 3.5H2.5v10h10V10M9 2.5h4.5V7M13.5 2.5 7.5 8.5',
  right: 'M6 3.5 10.5 8 6 12.5',
  up: 'M8 13V3.5M4.5 7 8 3.5 11.5 7',
  fall: 'M8 3v9.5M4.5 9 8 12.5 11.5 9',
};
export const icon = (name, size = 16) => s('svg', { class: 'icon', width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linejoin': 'miter', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));

// Formatting ----------------------------------------------------------------------------
const locale = () => (getLang() === 'pt' ? 'pt-BR' : 'en-US');
const date = (options) => (ts) => new Intl.DateTimeFormat(locale(), options).format(ts);
const MIN = 60_000;

export const fmt = {
  number: (n, digits = 0) => (n == null ? '–' : new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)),
  pct: (n, digits = 1) => (n == null ? '–' : `${fmt.number(n, digits)}%`),
  compact: (n) => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n),
  time: date({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }),
  hour: date({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  date: date({ day: '2-digit', month: 'short' }),
  dateTime: date({ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  /** 45s · 3m12s · 48m · 3h30m · 2d4h */
  duration(ms) {
    if (ms == null) return '–';
    const sec = Math.max(0, Math.round(ms / 1000));
    if (sec < 60) return `${sec}s`;
    if (sec < 600) return sec % 60 ? `${Math.floor(sec / 60)}m${String(sec % 60).padStart(2, '0')}s` : `${sec / 60}m`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m`;
    if (min < 1440) return min % 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}m` : `${min / 60}h`;
    const hours = Math.floor(min / 60);
    return hours % 24 ? `${Math.floor(hours / 24)}d${hours % 24}h` : `${hours / 24}d`;
  },
  minutes: (m) => (m == null ? '–' : fmt.duration(m * MIN)),
};

/** Text that main.js refreshes every second. kind: since | left | clock */
export function live(kind, ts = 0, props = {}) {
  return h('time', { ...props, class: ['live', props.class], dataset: { live: kind, ts } }, liveText(kind, ts));
}
export function liveText(kind, ts, now = Date.now()) {
  if (kind === 'clock') return fmt.time(now);
  if (kind === 'since') return fmt.duration(now - ts);
  const left = ts - now;
  return left >= 0 ? fmt.duration(left) : `+${fmt.duration(-left)}`;
}

let toastTimer;
export function toast(message, tone = 'ok') {
  const region = document.getElementById('toasts');
  const el = h('div', { class: `toast toast--${tone}` }, icon(tone === 'ok' ? 'check' : 'warn'), message);
  region.replaceChildren(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 4200);
}

export function download(filename, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\ufeff', content], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Runs a store action; a refused guard becomes a message instead of a crash. */
export function attempt(action, done) {
  try {
    const result = action();
    if (done) toast(done, 'ok');
    return result ?? true;
  } catch (error) {
    if (!error.code) throw error;
    toast(t(`guard.${error.code}`), 'bad');
    return null;
  }
}
