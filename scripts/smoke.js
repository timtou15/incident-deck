/**
 * Browser smoke test and screenshots, zero dependencies: headless Chrome or Edge
 * over the DevTools Protocol. Several tabs work in parallel.
 *
 *   npm run smoke                    every page × language × theme × width, plus the main flows
 *   npm run smoke -- --shots         the same, then docs/screenshots
 *   npm run smoke -- --only=shots    only the screenshots
 *   npm run smoke -- --out=<dir>     where to write the images
 */
import { createServer } from 'node:http';
import { readFile, stat, mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const OUT = resolve(flag('out=')?.slice(6) ?? join(ROOT, 'docs', 'screenshots'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
const TABS = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];

const server = createServer(async (req, res) => {
  let path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://localhost').pathname)));
  if (path !== ROOT && !path.startsWith(ROOT + sep) && path !== ROOT + sep) return res.writeHead(403).end();
  try {
    if ((await stat(path)).isDirectory()) path = join(path, 'index.html');
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path));
  } catch { res.writeHead(404).end(); }
});

/** One browser tab with its own storage. */
async function openTab(browser, port) {
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const tab = await connect(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
  tab.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') problems.push(`${tab.where}: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) problems.push(`${tab.where}: console ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${tab.where}: ${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable'].map((x) => tab.send(x)));
  tab.size = (width, height, mobile = false) => tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  tab.go = async (base, search, hash, page = '') => {
    tab.where = `${page}${search} ${hash}`;
    const loaded = new Promise((r) => tab.once('Page.loadEventFired', r));
    // A new query string forces a real load even when only the hash changed.
    await tab.send('Page.navigate', { url: `${base}${page}?${search}&r=${Math.random()}${hash}` });
    await loaded;
    await tab.js('document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 120))))');
  };
  tab.shot = async (name, full) => {
    if (full) {
      // A taller window, not a stitched page: the command line stays at the real bottom.
      const { cssContentSize: c } = await tab.send('Page.getLayoutMetrics');
      await tab.size(c.width, Math.min(Math.ceil(c.height), 3600));
      await sleep(700);
    }
    const { data } = await tab.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  };
  return tab;
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, fail) => { ws.addEventListener('open', ok, { once: true }); ws.addEventListener('error', fail, { once: true }); });
  let id = 0;
  const pending = new Map();
  const handlers = new Set();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.fail(new Error(m.error.message)); else p.ok(m.result); } else handlers.forEach((fn) => fn(m));
  });
  const api = {
    send: (method, params = {}) => new Promise((ok, fail) => { pending.set(++id, { ok, fail }); ws.send(JSON.stringify({ id, method, params })); }),
    on: (fn) => handlers.add(fn),
    once: (method, fn) => { const h = (m) => { if (m.method === method) { handlers.delete(h); fn(m.params); } }; handlers.add(h); },
    js: async (expression) => {
      const r = await api.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`${api.where}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    },
    close: () => ws.close(),
  };
  return api;
}

const ROUTES = ['#/deck', '#/triage', '#/incidents', '#/incident/INC-2291', '#/incident/INC-2292', '#/incident/INC-2287', '#/services', '#/services/redis-cache', '#/status', '#/reports', '#/postmortem/INC-2287', '#/lab', '#/audit', '#/about', '#/incident/INC-1', '#/nothing-here'];

async function visit(tab, base, { lang, theme, width, route }) {
  await tab.size(width, width < 500 ? 812 : 900, width < 500);
  await tab.go(base, `lang=${lang}&theme=${theme}`, route);
  const report = await tab.js(`(() => {
    const text = document.getElementById('view')?.innerText ?? '';
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const culprit = wide > 1 ? [...document.querySelectorAll('#app *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.scroll, .windows, .city__labels')).slice(0, 3).map((e) => e.tagName + '.' + (e.getAttribute('class') ?? '')).join(' | ') : '';
    const raw = (document.body.innerText.match(/\\b[a-z]+(?:\\.[a-zA-Z0-9_]+){1,3}\\b/g) ?? []).filter((x) => !x.endsWith('.example') && /^(nav|top|deck|kpi|triage|funnel|incidents?|col|comms|lint|status|services|reports|lab|audit|event|guard|cli|cmd|pm|scenario|action|about|tour|state|cause|factor|tier|health|sev|clock|public|component|dismiss|muted|link|owner)\\./.test(x));
    // Contrast of every visible text node against the nearest solid background.
    const lum = (c) => { const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const rgba = (v) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = v; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
    const weak = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      const e = n.parentElement;
      if (!n.textContent.trim() || !e.getClientRects().length || e.closest('.sr, .skip, [hidden], :disabled, noscript, script')) continue;
      let host = e, bg = null;
      while (host && !bg) { const c = rgba(getComputedStyle(host).backgroundColor); if (c[3] > 250) bg = c; host = host.parentElement; }
      const style = getComputedStyle(e);
      const [a, b] = [lum(rgba(e instanceof SVGElement ? style.fill : style.color).slice(0, 3)), lum((bg ?? [0, 0, 0]).slice(0, 3))].sort((x, y) => y - x);
      const ratio = (a + .05) / (b + .05);
      const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.6 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) weak.add(e.tagName + '.' + (e.getAttribute('class') ?? '') + ' ' + ratio.toFixed(2));
    }
    const nameless = [...document.querySelectorAll('button, a[href], input, select, textarea')].filter((e) => !(e.textContent?.trim() || e.getAttribute('aria-label') || e.labels?.length || e.title)).length;
    return { length: text.length, wide, culprit, raw: raw.slice(0, 4), weak: [...weak].slice(0, 5), nameless, h1: document.querySelectorAll('main h1').length };
  })()`);
  const at = `${lang}/${theme}/${width} ${route}`;
  if (report.length < 40) problems.push(`${at}: looks empty`);
  if (report.wide > 1) problems.push(`${at}: ${report.wide}px too wide (${report.culprit})`);
  if (report.raw.length) problems.push(`${at}: untranslated ${report.raw}`);
  if (report.weak.length) problems.push(`${at}: weak contrast ${report.weak.join(', ')}`);
  if (report.nameless) problems.push(`${at}: ${report.nameless} controls without a name`);
}

const expect = (ok, message) => { if (!ok) problems.push(`flow: ${message}`); };

/** The main job, start to finish, through the real interface. */
async function incidentFlow(tab, base) {
  const click = async (selector) => { expect(await tab.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || e.disabled) return false; e.click(); return true; })()`), `cannot click ${selector} at ${await tab.js('location.hash')}`); await sleep(80); };
  const type = (selector, value) => tab.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const text = (selector) => tab.js(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
  await tab.size(1440, 900);
  await tab.go(base, 'lang=en&theme=dark', '#/triage');
  await click('[id^="declare-"]');
  const id = (await tab.js('location.hash')).split('/').pop();
  expect(id === 'INC-2293', `declared ${id}`);
  await type('#update', 'redis-cache is broken because of human error');
  expect(await tab.js(`document.querySelector('#publish').disabled`), 'an update with an internal name can be published');
  await click('#template');
  expect(!(await tab.js(`document.querySelector('#publish').disabled`)), 'the template is blocked');
  await click('#publish');
  await click('#step-0');
  await click('#step-1');
  expect(/commander|approved/i.test(await text('.toasts')), `risky step ran without approval: ${await text('.toasts')}`);
  await type('#approver-1', 'bea');
  await click('#step-1');
  expect((await tab.js(`document.querySelectorAll('.steps .is-done').length`)) === 2, 'approved step not recorded');
  await type('#cause', 'config');
  await click('#advance');
  await type('#mitigation', 'expiry time restored to one hour');
  await click('#advance');
  await click('#advance');
  expect(/resolved/i.test(await text('.rail .is-now')), 'incident not resolved');
  await tab.js(`location.hash = '#/postmortem/${id}'`);
  await sleep(150);
  expect(/blameless/i.test(await text('.doc')) && !/Moraes/.test(await text('.doc')), 'post-mortem missing or names a person');
  await click('#pm-publish');
  await tab.js(`location.hash = '#/status'`);
  await sleep(120);
  expect(!/redis|catalog-api|payments-api/.test(await text('.public')), 'internal name on the public page');
  // Terminal
  const key = (k, extra = {}) => tab.js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true, ...${JSON.stringify(extra)} }))`);
  await key('`');
  expect((await tab.js('document.activeElement.id')) === 'term', 'backtick does not focus the terminal');
  await type('#term', 'ack INC-2292'); await key('Enter'); await sleep(60);
  await type('#term', 'sev 2291 4'); await key('Enter'); await sleep(60);
  expect(/needs a reason/.test(await text('.term__out')), 'terminal skipped the severity guard');
  await type('#term', 'open incidents'); await key('Enter'); await sleep(80);
  await key('Escape'); await key('Escape');
  await tab.js('document.activeElement.blur()');
  await key('j'); await key('j'); await sleep(60);
  expect(await tab.js(`[...document.querySelectorAll('.table--queue tbody tr')].findIndex((r) => r.classList.contains('is-cursor')) === 1`), 'J does not move the cursor');
  await key('k', { ctrlKey: true });
  expect(await tab.js(`document.getElementById('dialog').open`), 'Ctrl+K does not open the palette');
  await tab.js(`document.getElementById('dialog').close()`);
  // Lab: a quiet but unsafe setting must ask for confirmation
  await tab.js(`location.hash = '#/lab'`); await sleep(150);
  await type('#s-graceMin', '8'); await sleep(200);
  expect(await tab.js(`!!document.querySelector('.verdict--unsafe') && document.querySelector('#lab-save').disabled`), 'unsafe tuning can be saved without confirmation');
  await tab.js(`location.hash = '#/audit'`); await sleep(120);
  expect((await tab.js(`JSON.parse(localStorage.getItem('incidentdeck:v1')).data.audit.filter((e) => e.actor === 'me').length`)) >= 10, 'audit trail is incomplete');
  // Reload keeps the work
  await tab.go(base, 'lang=en', `#/incident/${id}`);
  expect(/resolved/i.test(await text('.rail .is-now')), 'reload lost the incident');
}

async function motionAndFallback(tab, base) {
  await tab.size(1440, 900);
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await tab.go(base, 'lang=en', '#/deck');
  expect(await tab.js(`!!document.querySelector('.webgl')`), 'city missing with reduced motion');
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); };` });
  await tab.go(base, 'lang=en', '#/deck');
  expect(await tab.js(`!document.querySelector('.webgl') && !!document.querySelector('.hero--flat') && document.querySelector('.hero__legend').innerText.includes('Down')`), 'page breaks without WebGL');
}

const SHOTS = [
  ['deck', 'lang=en&theme=dark', '#/deck', 1440, true], ['deck-light', 'lang=en&theme=light', '#/deck', 1440, true], ['triage', 'lang=en&theme=dark', '#/triage', 1440, false],
  ['incident', 'lang=en&theme=dark', '#/incident/INC-2291', 1440, true], ['status', 'lang=en&theme=light', '#/status', 1440, true], ['lab', 'lang=en&theme=dark', '#/lab', 1440, false],
  ['reports', 'lang=en&theme=dark', '#/reports', 1440, true], ['services', 'lang=en&theme=dark', '#/services', 1440, false], ['postmortem', 'lang=pt&theme=light', '#/postmortem/INC-2290', 1440, false],
  ['terminal', 'lang=pt&theme=dark', '#/incidents', 1440, false], ['audit', 'lang=pt&theme=dark', '#/audit', 1440, false], ['about', 'lang=pt&theme=dark', '#/about', 1440, true], ['mobile-deck', 'lang=pt&theme=dark', '#/deck', 390, false], ['mobile-incident', 'lang=pt&theme=light', '#/incident/INC-2291', 390, false],
];
async function capture(tab, base, [name, search, hash, width, full]) {
  await tab.size(width, width < 500 ? 844 : 900, width < 500);
  await tab.go(base, search, hash);
  if (name === 'lab') await tab.js(`(() => { const s = document.getElementById('s-graceMin'); s.value = 8; s.dispatchEvent(new Event('change')); })()`);
  if (name === 'terminal') await tab.js(`(() => { const s = document.getElementById('term'); for (const c of ['ls', 'blast payments-db']) { s.value = c; s.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); } })()`);
  await sleep(900);
  await tab.shot(name, full);
}

const queue = (jobs) => (async function next(tab, run) { for (let job; (job = jobs.shift());) await run(tab, job); });

if (!CHROME) throw new Error('Chrome or Edge not found. Set CHROME_PATH.');
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const profile = await mkdtemp(join(tmpdir(), 'deck-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
try {
  let info;
  for (let i = 0; i < 80 && !info; i++) try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(150); }
  const browser = await connect(info.webSocketDebuggerUrl);
  const tabs = await Promise.all(Array.from({ length: TABS }, () => openTab(browser, port)));
  if (flag('only=') !== '--only=shots') {
    const jobs = ['en', 'pt'].flatMap((lang) => ['dark', 'light'].flatMap((theme) => [1440, 375].flatMap((width) => ROUTES.map((route) => ({ lang, theme, width, route })))));
    const total = jobs.length;
    const work = queue(jobs);
    await Promise.all(tabs.map((tab) => work(tab, (x, job) => visit(x, base, job))));
    const [a, b] = await Promise.all([openTab(browser, port), openTab(browser, port)]);
    await Promise.all([incidentFlow(a, base), motionAndFallback(b, base)]);
    if (existsSync(join(ROOT, 'design-system.html'))) { await tabs[0].size(1440, 900); await tabs[0].go(base, '', '', 'design-system.html'); }
    console.log(`${total} page checks and 2 flows done.`);
  }
  if (flag('shots') || flag('only=')) {
    await mkdir(OUT, { recursive: true });
    const jobs = [...SHOTS];
    const work = queue(jobs);
    const fresh = await Promise.all(Array.from({ length: 3 }, () => openTab(browser, port)));
    await Promise.all(fresh.map((tab) => work(tab, (x, job) => capture(x, base, job))));
    console.log(`${SHOTS.length} screenshots in ${OUT}`);
  }
} finally {
  chrome.kill();
  server.close();
  await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
if (problems.length) {
  console.error(`✖ ${new Set(problems).size} problem(s)\n- ${[...new Set(problems)].slice(0, 40).join('\n- ')}`);
  process.exit(1);
}
console.log('✔ No console errors, overflow, untranslated text, weak contrast or unnamed controls.');
process.exit(0);
