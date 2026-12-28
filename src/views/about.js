/** What this is, a three-minute tour and how it is built. */
import { t } from '../i18n.js';
import { h, icon } from '../ui/dom.js';
import * as store from '../store.js';
import { COMMANDS } from '../engine/cli.js';
import { pageHead, panel, REPO_URL, LINKEDIN_URL } from '../ui/parts.js';

export function renderAbout() {
  const worst = store.openIncidents()[0]?.id ?? store.incidents()[0].id;
  const past = store.incidents().find((i) => i.state === 'resolved' && i.severity <= 2 && !i.postmortemAt) ?? store.incidents().find((i) => i.state === 'resolved' && i.severity <= 2);
  const tour = [['deck', '#/deck'], ['triage', '#/triage'], ['incident', `#/incident/${worst}`], ['comms', `#/incident/${worst}`], ['status', '#/status'], ['lab', '#/lab'], ['postmortem', `#/postmortem/${past.id}`]];
  return h('div', { class: 'page' }, pageHead(t('about.title'), t('about.lead'), [h('a', { class: 'btn btn--main', href: REPO_URL, target: '_blank', rel: 'noopener' }, t('about.source'), icon('out')), h('a', { class: 'btn', href: LINKEDIN_URL, target: '_blank', rel: 'noopener' }, 'LinkedIn', icon('out'))]),
    h('p', { class: 'note' }, h('b', null, t('fictional')), ' ', t('fictionalText')),
    panel(t('about.tour'), h('ol', { class: 'tour' }, tour.map(([id, href]) => h('li', null, h('a', { href }, h('b', null, t(`tour.${id}`)), h('span', null, t(`tour.${id}.text`)), icon('right'))))), { aside: t('about.minutes') }),
    h('div', { class: 'two' },
      panel(t('about.terminal'), h('dl', { class: 'cmds' }, Object.entries(COMMANDS).map(([cmd, args]) => [h('dt', null, h('button', { class: 'cmd', type: 'button', dataset: { type: `${cmd} ` } }, cmd), ' ', h('span', { class: 'dim' }, args)), h('dd', null, t(`cmd.${cmd}`))]))),
      panel(t('about.built'), h('ul', { class: 'plain' }, ['engine', 'stack', 'safety', 'access'].map((x) => h('li', null, h('b', null, t(`about.${x}`)), ' ', t(`about.${x}.text`))), h('li', null, h('a', { class: 'link', href: 'design-system.html' }, t('about.design')))))));
}
