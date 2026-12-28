/**
 * Command line of the deck. Parsing is pure: it returns what to do, and main.js does it.
 *   { cmd, args, flags }  or  { error, input }
 */
export const COMMANDS = {
  help: '', open: '<page|INC-id>', ls: '[incidents|alerts|services]', ack: '<INC-id>', sev: '<INC-id> <1-4> [--reason=…]', next: '<INC-id>',
  note: '<INC-id> <text>', blast: '<service>', postmortem: 'generate <INC-id> [--format=markdown]', drill: 'start', theme: '[dark|light]', lang: '[en|pt]', clear: '',
};
const MAX = 400;

export function tokenize(input) {
  // Quotes may start in the middle of a word: --reason="two words"
  return (String(input).slice(0, MAX).match(/(?:"[^"]*"|[^\s"]|"(?!.*"))+/g) ?? []).map((x) => x.replaceAll('"', ''));
}
/** "2291", "inc-2291" and "INC-2291" are the same incident. */
export function incidentId(value) {
  const m = /^(?:inc-?)?(\d{3,5})$/i.exec(value ?? '');
  return m ? `INC-${m[1]}` : null;
}

export function parseCommand(input) {
  const tokens = tokenize(String(input).trim());
  if (!tokens.length) return { error: 'empty', input };
  const cmd = tokens[0].toLowerCase();
  if (!Object.hasOwn(COMMANDS, cmd)) return { error: 'unknown', input: tokens[0], suggestion: suggest(cmd) };
  const flags = {};
  const args = [];
  for (const token of tokens.slice(1)) {
    const m = /^--([a-z]+)(?:=(.*))?$/i.exec(token);
    if (m) flags[m[1].toLowerCase()] = m[2] ?? true;
    else args.push(token);
  }
  const needId = (raw) => incidentId(raw) ?? null;
  if (['ack', 'next', 'sev', 'note'].includes(cmd)) {
    const id = needId(args[0]);
    if (!id) return { error: 'need_incident', cmd };
    args[0] = id;
    if (cmd === 'sev' && !/^(sev-?)?[1-4]$/i.test(args[1] ?? '')) return { error: 'need_severity', cmd };
    if (cmd === 'sev') args[1] = Number(args[1].at(-1));
    if (cmd === 'note') args.splice(1, args.length, args.slice(1).join(' '));
    if (cmd === 'note' && !args[1]) return { error: 'need_text', cmd };
  }
  if (cmd === 'postmortem') {
    const id = needId(args[0] === 'generate' ? args[1] : args[0]);
    if (!id) return { error: 'need_incident', cmd };
    return { cmd, args: [id], flags };
  }
  if (cmd === 'blast' && !args[0]) return { error: 'need_service', cmd };
  if (cmd === 'open' && !args[0]) return { error: 'need_target', cmd };
  if (cmd === 'open' && incidentId(args[0])) args[0] = incidentId(args[0]);
  return { cmd, args, flags };
}

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
function suggest(word) {
  const [best] = Object.keys(COMMANDS).map((c) => [c, editDistance(word, c)]).sort((a, b) => a[1] - b[1]);
  return best[1] <= 2 ? best[0] : null;
}

/** Tab completion: commands first, then incident ids and service names. */
export function complete(input, { incidents = [], services = [], pages = [] } = {}) {
  const parts = input.split(/\s+/);
  const last = parts.at(-1);
  const pool = parts.length === 1 ? Object.keys(COMMANDS)
    : parts[0] === 'blast' ? services : parts[0] === 'open' ? [...pages, ...incidents] : parts[0] === 'ls' ? ['incidents', 'alerts', 'services']
      : parts[0] === 'postmortem' && parts.length === 2 ? ['generate'] : incidents;
  const matches = pool.filter((x) => x.toLowerCase().startsWith(last.toLowerCase()));
  if (!matches.length) return { value: input, matches };
  let prefix = matches[0];
  for (const m of matches) while (!m.toLowerCase().startsWith(prefix.toLowerCase())) prefix = prefix.slice(0, -1);
  return { value: [...parts.slice(0, -1), prefix].join(' ') + (matches.length === 1 ? ' ' : ''), matches };
}
