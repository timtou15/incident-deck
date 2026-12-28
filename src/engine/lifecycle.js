/** Incident states and the guards between them. The store calls these; the UI only reads them. */
export const STATES = ['triggered', 'investigating', 'identified', 'monitoring', 'resolved'];
export const CAUSES = ['change', 'capacity', 'config', 'provider', 'bug'];
export const MIN_NOTE = 10;

export class GuardError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export const nextState = (inc) => STATES[STATES.indexOf(inc.state) + 1] ?? null;

/** Returns the reason a transition is refused, or null when it is allowed. */
export function transitionProblem(inc, to, { cause = inc.cause, note = '' } = {}) {
  if (inc.state === 'resolved') return 'closed';
  if (to !== nextState(inc)) return 'wrong_order';
  if (to === 'identified' && !CAUSES.includes(cause)) return 'cause_required';
  if (to === 'monitoring' && String(note).trim().length < MIN_NOTE) return 'mitigation_required';
  if (to === 'resolved' && inc.severity <= 2 && !inc.updates.length) return 'update_required';
  return null;
}

/** Lowering severity below what the facts say needs a written reason. */
export function severityProblem(inc, level, suggested, reason = '') {
  if (inc.state === 'resolved') return 'closed';
  if (![1, 2, 3, 4].includes(level)) return 'bad_severity';
  if (level === inc.severity) return 'same_severity';
  if (level > suggested && String(reason).trim().length < MIN_NOTE) return 'reason_required';
  return null;
}

/** Risky runbook steps (failover, purge, rollback) need an incident commander other than the person acting. */
export function stepProblem(step, { actor, approver }) {
  if (!step.risky) return null;
  if (!approver) return 'approver_required';
  if (approver.id === actor || approver.role !== 'commander') return 'approver_invalid';
  return null;
}
