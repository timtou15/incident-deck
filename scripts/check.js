/**
 * Quality gate, also run in CI:
 *  1. EN and PT have the same keys and the same placeholders.
 *  2. Every literal t('key') in src/ exists, and so does every family of dynamic keys.
 *  3. No key is left unused.
 *  4. Every file parses, and nothing in src/ writes raw HTML.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { en, pt } from '../src/i18n.js';
import { SCENARIO_IDS } from '../src/data/scenarios.js';
import { COMPONENTS, PEOPLE } from '../src/data/services.js';
import { STATES, CAUSES } from '../src/engine/lifecycle.js';
import { COMMS_RULES } from '../src/engine/comms.js';
import { SYMPTOMS, THRESHOLD_LIMITS } from '../src/engine/severity.js';
import { TUNING_LIMITS } from '../src/engine/alerts.js';
import { COMMANDS } from '../src/engine/cli.js';
import { AUDIT_TYPES } from '../src/views/audit.js';
import { DISMISS_REASONS } from '../src/views/triage.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const slots = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
for (const key of new Set([...Object.keys(en), ...Object.keys(pt)])) {
  if (!(key in pt)) errors.push(`missing in PT: ${key}`);
  else if (!(key in en)) errors.push(`missing in EN: ${key}`);
  else if (slots(en[key]) !== slots(pt[key])) errors.push(`different placeholders: ${key}`);
}

const files = ['src', 'scripts', 'tests'].flatMap((dir) => readdirSync(join(root, dir), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => join(root, dir, f)));
const each = (prefix, ids, suffixes = ['']) => ids.flatMap((id) => suffixes.map((x) => `${prefix}.${id}${x}`));
const guards = new Set();
const prefixes = new Set();
const literals = new Set();
for (const file of files.filter((f) => relative(root, f).startsWith('src'))) {
  const source = readFileSync(file, 'utf8');
  const name = relative(root, file);
  for (const [, key] of source.matchAll(/\bt\(\s*'([^']+)'/g)) if (!(key in en)) errors.push(`${name}: unknown key ${key}`);
  for (const [, prefix] of source.matchAll(/\bt\([^)`]*`([a-zA-Z.]+)\$/g)) prefixes.add(prefix);
  for (const [, key] of source.matchAll(/'([\w.]+)'/g)) literals.add(key);
  for (const [, code] of source.matchAll(/(?:refuse|return|GuardError)\(?\s*'([a-z]+_?[a-z_]*)'/g)) if (/store|lifecycle/.test(name)) guards.add(code);
  if (/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(source)) errors.push(`${name}: raw HTML API`);
}
const families = [
  ...each('scenario', SCENARIO_IDS, ['.title', '.headline', '.public', '.impact', '.cause', '.step1', '.step2', '.step3', '.step4']), ...each('action', SCENARIO_IDS, ['.1', '.2']),
  ...each('component', COMPONENTS), ...each('role', PEOPLE.map((p) => p.role)), ...each('state', STATES), ...each('status.state', STATES.slice(1)), ...each('public', STATES.slice(1)), ...each('cause', [...CAUSES, 'unknown']),
  ...each('lint', COMMS_RULES), ...each('symptom', SYMPTOMS), ...each('lab', Object.keys({ ...TUNING_LIMITS, ...THRESHOLD_LIMITS }), ['', '.value', '.help']), ...each('cmd', Object.keys(COMMANDS)),
  ...each('audit', AUDIT_TYPES), ...each('event', [...AUDIT_TYPES, 'fired', 'paged']), ...each('dismiss', DISMISS_REASONS), ...each('guard', [...guards]),
];
for (const key of families) if (!(key in en)) errors.push(`missing dynamic key: ${key}`);
const used = (key) => families.includes(key) || literals.has(key) || [...prefixes].some((p) => key.startsWith(p)) || (key.endsWith('.one') && used(key.slice(0, -4)));
for (const key of Object.keys(en)) if (!used(key)) errors.push(`unused key: ${key}`);

const run = promisify(execFile);
await Promise.all(files.map((file) => run(process.execPath, ['--check', file]).catch((e) => errors.push(`${relative(root, file)}: ${e.stderr}`))));

if (errors.length) {
  console.error(`✖ ${errors.length} problem(s)\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`✔ ${Object.keys(en).length} keys in 2 languages, ${families.length} dynamic keys, ${files.length} files parsed, no raw HTML.`);
