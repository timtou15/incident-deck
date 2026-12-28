/**
 * Blameless post-mortem written from the incident record. The engine decides what is
 * true (facts, strengths, gaps, actions); `t` and `fmt` only turn it into words.
 * People appear as roles, never as names.
 */
import { ackClock, resolveClock, cadenceMet, SLA } from './sla.js';

const MIN = 60_000;
const DAY = 86_400_000;

export function analyse(inc, { impactedServices = 1 } = {}) {
  const end = inc.resolvedAt ?? inc.mitigatedAt ?? inc.detectedAt;
  const ack = ackClock(inc, end);
  const resolve = resolveClock(inc, end);
  const cadence = cadenceMet(inc);
  const detectMin = (inc.detectedAt - inc.startedAt) / MIN;
  const well = [];
  const poorly = [];
  (ack.state === 'met' ? well : poorly).push('ack');
  (resolve.state === 'met' ? well : poorly).push('resolve');
  if (cadence != null) (cadence ? well : poorly).push('cadence');
  (detectMin <= 5 ? well : poorly).push('detect');
  if (inc.macroSent) well.push('macro');
  if (inc.steps.length) well.push('runbook'); else poorly.push('runbook');
  const actions = [
    { id: `${inc.scenario}.1`, owner: 'service', dueDays: 7, kind: 'prevent' },
    { id: `${inc.scenario}.2`, owner: 'service', dueDays: 21, kind: 'prevent' },
    ...poorly.map((gap) => ({ id: `gap.${gap}`, owner: gap === 'cadence' ? 'support' : 'oncall', dueDays: 14, kind: 'improve' })),
  ];
  if (inc.severity === 1 && impactedServices > 2) actions.push({ id: 'gap.isolation', owner: 'service', dueDays: 30, kind: 'prevent' });
  return { well, poorly, actions, detectMin, impactMin: ((inc.mitigatedAt ?? end) - inc.startedAt) / MIN, limits: SLA[inc.severity] };
}

export function toMarkdown(inc, { t, fmt, describeEvent, impactedServices }) {
  const a = analyse(inc, { impactedServices: impactedServices.length });
  const base = inc.resolvedAt ?? inc.detectedAt;
  const lines = [
    `# ${t('pm.heading', { id: inc.id })}: ${t(`scenario.${inc.scenario}.title`, { service: inc.service })}`,
    '',
    `> ${t('pm.blameless')}`,
    '',
    `## ${t('pm.summary')}`,
    '',
    t('pm.summaryText', { severity: `SEV-${inc.severity}`, service: inc.service, duration: fmt.duration(a.impactMin * MIN), customers: fmt.number(inc.customers), date: fmt.dateTime(inc.startedAt) }),
    '',
    `## ${t('pm.impact')}`,
    '',
    `- ${t(`scenario.${inc.scenario}.impact`)}`,
    `- ${t('pm.impactCustomers', { customers: fmt.number(inc.customers), tickets: fmt.number(inc.tickets) })}`,
    `- ${t('pm.impactServices', { list: impactedServices.map((x) => `\`${x}\``).join(', ') })}`,
    '',
    `## ${t('pm.cause')}`,
    '',
    `**${t(`cause.${inc.cause ?? 'unknown'}`)}.** ${t(`scenario.${inc.scenario}.cause`)}`,
    '',
    `## ${t('pm.timeline')}`,
    '',
    ...[...inc.timeline].sort((x, y) => x.ts - y.ts).map((e) => `- \`${fmt.time(e.ts)}\` ${describeEvent(e, { roles: true })}`),
    '',
    `## ${t('pm.well')}`,
    '',
    ...(a.well.length ? a.well.map((x) => `- ${t(`pm.well.${x}`)}`) : [`- ${t('pm.none')}`]),
    '',
    `## ${t('pm.poorly')}`,
    '',
    ...(a.poorly.length ? a.poorly.map((x) => `- ${t(`pm.poorly.${x}`)}`) : [`- ${t('pm.none')}`]),
    '',
    `## ${t('pm.actions')}`,
    '',
    `| ${t('pm.action')} | ${t('pm.owner')} | ${t('pm.due')} |`,
    '|---|---|---|',
    ...a.actions.map((x) => `| ${t(`action.${x.id}`)} | ${t(`owner.${x.owner}`)} | ${fmt.date(base + x.dueDays * DAY)} |`),
    '',
  ];
  return lines.join('\n');
}
