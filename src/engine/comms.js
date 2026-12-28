/**
 * Checks a public update before it is published. `block` findings stop it,
 * `warn` findings are advice. Written for support people: say what customers see,
 * never expose internals, never promise a time you do not control.
 */
export const MIN_UPDATE = 40;
export const COMMS_RULES = ['short', 'internal', 'blame', 'promise', 'impact', 'next'];

const BLAME = /\b(human error|someone('s)? (mistake|fault)|(was|is) (his|her|their) fault|erro humano|falha humana|culpa d[aeo]s?|incompet\w+)\b/i;
const PROMISE = /\b(will be (fixed|resolved|back|restored) (in|by|within)|fixed in \d+|guarantee\w*|(será|vai ser|estará) (resolvido|corrigido|normalizado) (em|até)|garantimos|em \d+ minutos (estará|vai))\b/i;
const IMPACT = /\b(you|your|customers?|users?|people|some|payments?|login|orders?|messages?|clientes?|usuári[oa]s?|pessoas|você|pagamentos?|pedidos?|mensagens)\b/i;
const NEXT = /\b(next update|update (you|again)|keep you (posted|updated)|próxima atualização|nova atualização|voltaremos|avisaremos|atualizaremos)\b/i;
const HOST = /\b(?:\d{1,3}(?:\.\d{1,3}){3}|[a-z]+-[a-z0-9]+-\d+|p9[59]|5xx|sql|stack ?trace)\b/i;

export function lintUpdate(text, { internalNames = [], resolved = false } = {}) {
  const value = String(text ?? '').trim();
  const findings = [];
  const add = (id, level, match = null) => findings.push({ id, level, match });
  if (value.length < MIN_UPDATE) add('short', 'block');
  const lower = value.toLowerCase();
  const leaked = internalNames.find((name) => lower.includes(name.toLowerCase())) ?? value.match(HOST)?.[0];
  if (leaked) add('internal', 'block', leaked);
  const blame = value.match(BLAME);
  if (blame) add('blame', 'block', blame[0]);
  const promise = value.match(PROMISE);
  if (promise) add('promise', 'warn', promise[0]);
  if (!IMPACT.test(value)) add('impact', 'warn');
  if (!resolved && !NEXT.test(value)) add('next', 'warn');
  return { ok: !findings.some((f) => f.level === 'block'), findings };
}
