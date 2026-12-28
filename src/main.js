/** Shell, routing, live clocks, command palette and keyboard shortcuts. */
import * as store from './store.js';
import { h, icon, live, liveText, mount, toast, attempt } from './ui/dom.js';
import { t, setLang, getLang, detectLang } from './i18n.js';
import { parseRoute, navigate } from './router.js';
import { terminal, execute, focusTerminal } from './ui/terminal.js';
import { empty, incidentTitle, REPO_URL, LINKEDIN_URL } from './ui/parts.js';
import { ENVIRONMENT, SERVICES } from './data/services.js';
import { renderDeck } from './views/deck.js';
import { renderTriage } from './views/triage.js';
import { renderIncidents, incidentsKeydown } from './views/incidents.js';
import { renderIncident } from './views/incident.js';
import { renderServices } from './views/services.js';
import { renderStatus } from './views/status.js';
import { renderReports } from './views/reports.js';
import { renderPostmortem } from './views/postmortem.js';
import { renderLab, resetLab } from './views/lab.js';
import { renderAudit } from './views/audit.js';
import { renderAbout } from './views/about.js';

const PAGES = ['deck', 'triage', 'incidents', 'services', 'status', 'reports', 'lab', 'audit', 'about'];
const VIEWS = { deck: renderDeck, triage: renderTriage, incidents: renderIncidents, incident: renderIncident, services: renderServices, status: renderStatus, reports: renderReports, postmortem: renderPostmortem, lab: renderLab, audit: renderAudit, about: renderAbout };
const PARENT = { incident: 'incidents', postmortem: 'reports' };

// ?lang=pt&theme=light are for screenshots and shared links. They are not saved.
const query = new URLSearchParams(location.search);
let forcedTheme = ['light', 'dark'].includes(query.get('theme')) ? query.get('theme') : null;
const app = document.getElementById('app');
const dialog = document.getElementById('dialog');
let lastRoute = null;

const theme = () => forcedTheme ?? store.getState().prefs.theme ?? 'dark';
function setTheme(next) {
  forcedTheme = null;
  store.setPref('theme', ['dark', 'light'].includes(next) ? next : theme() === 'dark' ? 'light' : 'dark');
}
function chooseLang(next) {
  setLang(['en', 'pt'].includes(next) ? next : getLang() === 'pt' ? 'en' : 'pt');
  store.setPref('lang', getLang());
}

function shell(route) {
  const active = PARENT[route.name] ?? route.name;
  const open = store.openIncidents();
  const sev1 = open.filter((i) => i.severity === 1 && i.state !== 'monitoring').length;
  const badge = { triage: store.waitingGroups().length, incidents: open.length };
  let view;
  try {
    view = VIEWS[route.name] ? VIEWS[route.name](route.param) : h('div', { class: 'page' }, empty(t('missing.title'), t('missing.text'), h('a', { class: 'btn btn--main', href: '#/deck' }, t('nav.deck'))));
  } catch (error) {
    console.error(error);
    view = h('div', { class: 'page' }, empty(t('error.title'), t('error.text'), h('button', { class: 'btn btn--main', type: 'button', onClick: reset }, t('reset'))));
  }
  return [
    h('a', { class: 'skip', href: '#view', onClick: (e) => { e.preventDefault(); document.getElementById('view').focus(); } }, t('skip')),
    h('header', { class: 'top' },
      h('div', { class: 'top__row' },
        h('a', { class: 'brand', href: '#/deck', 'aria-label': `IncidentDeck, ${t('nav.deck')}` }, 'INCIDENT', h('span', null, '//'), 'DECK'),
        h('span', { class: 'pill pill--env' }, ENVIRONMENT),
        h('span', { class: ['pill', sev1 ? 'pill--crit' : 'pill--ok'], role: 'status' }, h('i', { 'aria-hidden': 'true' }), h('span', { class: 'pill__long' }, sev1 ? t('top.sev1', { n: sev1 }) : t('top.calm')), h('span', { class: 'pill__short', 'aria-hidden': 'true' }, sev1 ? `${sev1} SEV-1` : 'OK')),
        h('span', { class: 'grow' }),
        h('button', { class: 'tool tool--search', type: 'button', onClick: openPalette, 'aria-label': t('palette.open') }, icon('search'), h('span', null, t('palette.open')), h('kbd', null, 'Ctrl K')),
        h('button', { class: 'tool', type: 'button', onClick: () => chooseLang(), 'aria-label': t('top.lang') }, getLang() === 'pt' ? 'PT' : 'EN'),
        h('button', { class: 'tool', type: 'button', onClick: () => setTheme(), 'aria-label': t('top.theme'), title: t('top.theme') }, icon(theme() === 'dark' ? 'sun' : 'moon')),
        h('button', { class: 'tool tool--keys', type: 'button', onClick: openHelp, 'aria-label': t('help.title'), title: t('help.title') }, icon('keys')),
        live('clock', 0, { class: 'top__clock' })),
      h('nav', { class: 'windows', 'aria-label': t('top.nav') }, PAGES.map((name, i) => h('a', { href: `#/${name}`, 'aria-current': active === name ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, `${i + 1}:`), t(`nav.${name}`), badge[name] ? h('b', null, badge[name]) : null)))),
    h('main', { id: 'view', tabindex: '-1' }, view),
    h('footer', { class: 'foot' }, h('p', null, h('b', null, t('fictional')), ' ', t('fictionalText')),
      h('p', null, h('a', { class: 'link', href: REPO_URL, target: '_blank', rel: 'noopener' }, t('about.source')), h('a', { class: 'link', href: LINKEDIN_URL, target: '_blank', rel: 'noopener' }, 'LinkedIn'), h('a', { class: 'link', href: 'design-system.html' }, t('about.design')), h('button', { class: 'link', type: 'button', onClick: reset }, t('reset')))),
    terminal({ theme: setTheme, lang: chooseLang, pages: PAGES }),
  ];
}

function reset() {
  if (!confirm(t('resetConfirm'))) return;
  store.resetDemo();
  resetLab();
  toast(t('resetDone'));
}

function render() {
  document.documentElement.dataset.theme = theme();
  document.documentElement.lang = getLang() === 'pt' ? 'pt-BR' : 'en';
  const route = parseRoute();
  const key = `${route.name}/${route.name === 'services' ? '' : route.param ?? ''}`;
  const same = key === lastRoute;
  const scroll = scrollY;
  const nav = document.querySelector('.windows')?.scrollLeft ?? 0;
  const focused = document.activeElement;
  const [id, start, end] = [focused?.id, focused?.selectionStart, focused?.selectionEnd];
  const details = [...document.querySelectorAll('main details')].map((d) => d.open);
  if (key !== lastRoute && lastRoute?.startsWith('lab/')) resetLab();
  const next = shell(route);
  mount(app, next);
  document.title = `${route.param && VIEWS[route.name] ? route.param : t(`nav.${PAGES.includes(route.name) ? route.name : PARENT[route.name] ?? 'deck'}`)} · IncidentDeck`;
  const windows = document.querySelector('.windows');
  windows.scrollLeft = nav;
  if (same) {
    document.querySelectorAll('main details').forEach((d, i) => { d.open = details[i] ?? false; });
    scrollTo(0, scroll);
    const el = id && document.getElementById(id);
    if (el) {
      el.focus({ preventScroll: true });
      if (start != null && el.setSelectionRange) try { el.setSelectionRange(start, end); } catch { /* not a text field */ }
    }
  } else {
    windows.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    scrollTo(0, 0);
    if (lastRoute != null && id !== 'term') document.getElementById('view').focus({ preventScroll: true });
    else if (id === 'term') focusTerminal();
  }
  // Newest event of the live timeline stays in view, like a log.
  const events = document.querySelector('.deck__timeline .events');
  if (events) events.scrollTop = events.scrollHeight;
  lastRoute = key;
}

// Command palette --------------------------------------------------------------------------
function openPalette() {
  const input = h('input', { type: 'search', placeholder: t('palette.placeholder'), 'aria-label': t('palette.placeholder'), autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-list' });
  const list = h('ul', { id: 'pal-list', role: 'listbox', 'aria-label': t('palette.open') });
  let items = [];
  let index = 0;
  const pool = [
    ...store.openIncidents().map((i) => ({ label: `${i.id} · ${incidentTitle(i)}`, hint: `SEV-${i.severity}`, run: () => navigate(`#/incident/${i.id}`) })),
    ...PAGES.map((p, i) => ({ label: t(`nav.${p}`), hint: String(i + 1), run: () => navigate(`#/${p}`) })),
    { label: t('deck.drill'), hint: '$ drill start', run: () => execute('drill start') },
    { label: t('top.theme'), hint: 'T', run: () => setTheme() },
    { label: t('top.lang'), hint: 'L', run: () => chooseLang() },
    ...SERVICES.map((x) => ({ label: x.id, hint: t('col.service'), run: () => navigate(`#/services/${x.id}`) })),
    ...store.incidents().filter((i) => i.state === 'resolved').map((i) => ({ label: `${i.id} · ${incidentTitle(i)}`, hint: `SEV-${i.severity}`, run: () => navigate(`#/incident/${i.id}`) })),
  ];
  const go = (item) => { dialog.close(); item.run(); };
  const paint = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    items = pool.filter((x) => words.every((w) => `${x.label} ${x.hint}`.toLowerCase().includes(w))).slice(0, 9);
    index = Math.max(0, Math.min(index, items.length - 1));
    list.replaceChildren(...(items.length ? items.map((x, i) => h('li', { id: `pal-${i}`, role: 'option', 'aria-selected': String(i === index), onClick: () => go(x) }, h('span', null, x.label), h('small', null, x.hint))) : [h('li', { class: 'dim' }, t('palette.none'))]));
    input.setAttribute('aria-activedescendant', items.length ? `pal-${index}` : '');
  };
  input.addEventListener('input', () => { index = 0; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { index += e.key === 'ArrowDown' ? 1 : -1; paint(); e.preventDefault(); }
    if (e.key === 'Enter' && items[index]) { e.preventDefault(); go(items[index]); }
  });
  paint();
  mount(dialog, h('div', { class: 'palette' }, input, list));
  dialog.setAttribute('aria-label', t('palette.open'));
  dialog.showModal();
  input.focus();
}

function openHelp() {
  const rows = [['Ctrl K', 'palette'], ['` ', 'terminal'], ['1–9', 'pages'], ['J K', 'move'], ['Enter', 'open'], ['/', 'search'], ['T', 'theme'], ['L', 'lang'], ['?', 'help'], ['Esc', 'close']];
  mount(dialog, h('div', { class: 'helpbox' }, h('header', null, h('h2', null, t('help.title')), h('button', { class: 'tool', type: 'button', 'aria-label': t('help.close'), onClick: () => dialog.close() }, icon('cross'))),
    h('dl', null, rows.map(([key, id]) => [h('dt', null, h('kbd', null, key)), h('dd', null, t(`help.${id}`))]))));
  dialog.setAttribute('aria-label', t('help.title'));
  dialog.showModal();
}
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

const typing = (el) => el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'range' && el.type !== 'checkbox';
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!dialog.open) openPalette(); return; }
  if (dialog.open || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key;
  if (key === '`' || key === "'") { e.preventDefault(); focusTerminal(); return; }
  if (/^[1-9]$/.test(key)) { navigate(`#/${PAGES[key - 1]}`); return; }
  if (key === '?') { openHelp(); return; }
  if (key.toLowerCase() === 't') { setTheme(); return; }
  if (key.toLowerCase() === 'l') { chooseLang(); return; }
  if (parseRoute().name === 'incidents' && !(key === 'Enter' && e.target.closest?.('a, button')) && incidentsKeydown(key)) e.preventDefault();
});

// Buttons that run a command, and chart tooltips -----------------------------------------------
document.addEventListener('click', (e) => {
  const button = e.target.closest?.('[data-cmd], [data-type]');
  if (button?.dataset.cmd === 'drill start') attempt(() => { store.startDrill(); navigate('#/triage'); }, t('cli.drill'));
  else if (button?.dataset.type) focusTerminal(button.dataset.type);
});
const tip = document.getElementById('tip');
function showTip(e) {
  const el = e.target.closest?.('[data-tip]');
  tip.hidden = !el;
  if (!el) return;
  tip.textContent = el.dataset.tip;
  const box = el.getBoundingClientRect();
  const half = tip.offsetWidth / 2 + 8;
  tip.style.left = `${Math.max(half, Math.min(innerWidth - half, box.left + box.width / 2))}px`;
  tip.style.top = `${Math.max(34, box.top - 8)}px`;
}
document.addEventListener('pointerover', showTip);
document.addEventListener('focusin', showTip);
document.addEventListener('focusout', () => { tip.hidden = true; });
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

// Boot --------------------------------------------------------------------------------------------
try {
  store.initStore();
  setLang(['en', 'pt'].includes(query.get('lang')) ? query.get('lang') : store.getState().prefs.lang ?? detectLang());
  store.subscribe(render);
  addEventListener('hashchange', render);
  addEventListener('deck:render', render);
  setInterval(() => {
    const now = Date.now();
    document.querySelectorAll('[data-live]').forEach((el) => { const text = liveText(el.dataset.live, Number(el.dataset.ts), now); if (el.textContent !== text) el.textContent = text; });
  }, 1000);
  // Clocks change colour as they run out: redraw every half minute unless someone is working.
  setInterval(() => { if (!document.hidden && !dialog.open && !typing(document.activeElement)) render(); }, 30_000);
  render();
} catch (error) {
  console.error(error);
  mount(app, h('p', { class: 'boot' }, `IncidentDeck could not start: ${error.message}`));
}
