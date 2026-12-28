/** The command line at the bottom of every page. Parsing is in engine/cli.js; here commands run. */
import { t, getLang } from '../i18n.js';
import { h, fmt } from './dom.js';
import { parseCommand, complete, COMMANDS } from '../engine/cli.js';
import * as store from '../store.js';
import { SERVICES, serviceById } from '../data/services.js';
import { incidentTitle } from './parts.js';
import { markdownFor } from '../views/postmortem.js';
import { navigate } from '../router.js';

const PROMPT = 'incidentdeck@noc:~$';
const history = [];
let position = 0;
let output;
let input;
let root;
let actions = {};

const line = (text, tone = '') => ({ text, tone });

function run(raw) {
  const parsed = parseCommand(raw);
  if (parsed.error === 'empty') return [];
  if (parsed.error) return [line(t(`cli.${parsed.error}`, { input: parsed.input ?? parsed.cmd }), 'crit'), parsed.suggestion ? line(t('cli.suggest', { cmd: parsed.suggestion }), 'dim') : parsed.cmd ? line(`${parsed.cmd} ${COMMANDS[parsed.cmd]}`, 'dim') : null].filter(Boolean);
  const { cmd, args, flags } = parsed;
  switch (cmd) {
    case 'help': return Object.entries(COMMANDS).map(([name, usage]) => line(`${`${name} ${usage}`.padEnd(46)} ${t(`cmd.${name}`)}`));
    case 'clear': output.replaceChildren(); root.classList.remove('is-open'); return [];
    case 'theme': actions.theme(args[0]); return [line(t('cli.ok'), 'ok')];
    case 'lang': actions.lang(args[0]); return [line(t('cli.lang', { lang: getLang() }), 'ok')];
    case 'open': {
      const target = args[0];
      if (target.startsWith('INC-')) { if (!store.incidentById(target)) return [line(t('guard.not_found'), 'crit')]; navigate(`#/incident/${target}`); }
      else if (serviceById(target)) navigate(`#/services/${target}`);
      else if (actions.pages.includes(target)) navigate(`#/${target}`);
      else return [line(t('cli.unknown_target', { input: target }), 'crit')];
      return [line(t('cli.opened', { target }), 'ok')];
    }
    case 'ls': {
      const what = args[0] ?? 'incidents';
      if (what === 'services') return SERVICES.map((x) => line(`${x.id.padEnd(18)} ${t('tier.short', { n: x.tier }).padEnd(8)} ${t(`health.${store.health().get(x.id).state}`)}`, { down: 'crit', degraded: 'warn', impacted: 'warn' }[store.health().get(x.id).state]));
      if (what === 'alerts') { const w = store.waitingGroups(); return w.length ? w.map((g) => line(`${g.id}  ${String(g.alerts.length).padStart(3)}  ${g.services.join(', ')}`, 'warn')) : [line(t('triage.emptyTitle'), 'ok')]; }
      return store.openIncidents().map((i) => line(`${i.id}  SEV-${i.severity}  ${fmt.duration(Date.now() - i.startedAt).padEnd(7)} ${incidentTitle(i)}`, i.severity === 1 ? 'crit' : i.severity === 2 ? 'warn' : ''));
    }
    case 'blast': {
      if (!serviceById(args[0])) return [line(t('cli.unknown_service', { input: args[0] }), 'crit')];
      const reach = [...store.topology.blastRadius(args[0])].filter(([, n]) => n);
      return [line(t('cli.blast', { service: args[0], n: reach.length }), 'warn'), ...reach.map(([id, n]) => line(`${'  '.repeat(n)}└ ${id}`))];
    }
    case 'ack': store.acknowledge(args[0]); return [line(t('incident.acked'), 'ok')];
    case 'sev': store.changeSeverity(args[0], args[1], typeof flags.reason === 'string' ? flags.reason : ''); return [line(t('incident.sevSaved'), 'ok')];
    case 'next': { const inc = store.advance(args[0]); return [line(t('incident.moved', { state: t(`state.${inc.state}`) }), 'ok')]; }
    case 'note': store.addNote(args[0], args[1]); return [line(t('incident.noted'), 'ok')];
    case 'drill': store.startDrill(); navigate('#/triage'); return [line(t('cli.drill'), 'warn')];
    case 'postmortem': {
      const inc = store.incidentById(args[0]);
      if (!inc) return [line(t('guard.not_found'), 'crit')];
      navigate(`#/postmortem/${inc.id}`);
      return flags.format === 'markdown' ? markdownFor(inc).split('\n').slice(0, 60).map((x) => line(x)) : [line(t('cli.opened', { target: `postmortem ${inc.id}` }), 'ok')];
    }
    default: return [];
  }
}

export function execute(raw) {
  let result;
  try { result = run(raw); } catch (error) {
    if (!error.code) throw error;
    result = [line(t(`guard.${error.code}`), 'crit')];
  }
  if (raw.trim() && history.at(-1) !== raw) history.push(raw);
  position = history.length;
  if (raw.trim().toLowerCase() === 'clear' || !result.length) return;
  output.append(h('p', { class: 'term__echo' }, h('span', { class: 'dim' }, PROMPT), ' ', raw), ...result.map((x) => h('p', { class: x.tone }, x.text)));
  while (output.childElementCount > 240) output.firstChild.remove();
  root.classList.add('is-open');
  output.scrollTop = output.scrollHeight;
}

export function focusTerminal(text) {
  if (text != null) input.value = text;
  input.focus();
}

/** Built once and kept across renders, so output and a half-typed command are never lost. */
export function terminal(handlers) {
  actions = handlers;
  if (!root) {
    output = h('div', { class: 'term__out', role: 'log', 'aria-live': 'polite', tabindex: 0 });
    input = h('input', { id: 'term', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 400 });
    const close = h('button', { class: 'term__close', type: 'button', onClick: () => root.classList.remove('is-open') }, '×');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const raw = input.value; input.value = ''; execute(raw); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { position = Math.max(0, Math.min(history.length, position + (e.key === 'ArrowUp' ? -1 : 1))); input.value = history[position] ?? ''; e.preventDefault(); }
      else if (e.key === 'Tab' && input.value && !e.shiftKey) {
        const { value, matches } = complete(input.value, { incidents: store.openIncidents().map((i) => i.id), services: SERVICES.map((x) => x.id), pages: actions.pages });
        if (matches.length) e.preventDefault();
        if (matches.length > 1 && value === input.value) { output.append(h('p', { class: 'dim' }, matches.join('  '))); root.classList.add('is-open'); output.scrollTop = output.scrollHeight; }
        input.value = value;
      } else if (e.key === 'Escape') { if (root.classList.contains('is-open')) root.classList.remove('is-open'); else input.blur(); }
    });
    root = h('section', { class: 'term' }, close, output, h('div', { class: 'term__line' }, h('label', { for: 'term' }, PROMPT), input));
  }
  root.setAttribute('aria-label', t('cli.label'));
  output.setAttribute('aria-label', t('cli.output'));
  root.querySelector('.term__close').setAttribute('aria-label', t('help.close'));
  input.placeholder = t('cli.placeholder');
  return root;
}
