/** Blameless post-mortem, generated from the record. Shown as a document, exported as Markdown. */
import { t } from '../i18n.js';
import { h, icon, fmt, attempt, download, toast } from '../ui/dom.js';
import * as store from '../store.js';
import { toMarkdown } from '../engine/postmortem.js';
import { postmortemState } from '../engine/metrics.js';
import { describeEvent, empty } from '../ui/parts.js';

export const markdownFor = (inc) => toMarkdown(inc, { t, fmt, impactedServices: store.impactedBy(inc), describeEvent: (e, o) => describeEvent(inc, e, o) });

/** **bold** and `code` inside a line, as DOM nodes. */
const inline = (text) => text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((part) => (part.startsWith('**') ? h('strong', null, part.slice(2, -2)) : part.startsWith('`') ? h('code', null, part.slice(1, -1)) : part));

/** Renders the small Markdown subset the generator writes. Text nodes only. */
export function markdownToDom(source) {
  return source.split(/\n{2,}/).map((block) => {
    const lines = block.split('\n').filter(Boolean);
    if (!lines.length) return null;
    const heading = /^(#{1,2}) (.*)$/.exec(lines[0]);
    if (heading) return h(heading[1].length === 1 ? 'h1' : 'h2', null, inline(heading[2]));
    if (lines[0].startsWith('> ')) return h('blockquote', null, inline(lines[0].slice(2)));
    if (lines[0].startsWith('- ')) return h('ul', null, lines.map((l) => h('li', null, inline(l.slice(2)))));
    if (lines[0].startsWith('|')) {
      const cells = (l) => l.split('|').slice(1, -1).map((x) => x.trim());
      return h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, cells(lines[0]).map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, lines.slice(2).map((l) => h('tr', null, cells(l).map((x) => h('td', null, inline(x))))))));
    }
    return h('p', null, inline(lines.join(' ')));
  });
}

export function renderPostmortem(id) {
  const inc = store.incidentById(id);
  if (!inc) return h('div', { class: 'page' }, empty(t('incident.missingTitle'), t('incident.missingText', { id: id ?? '' }), h('a', { class: 'btn btn--main', href: '#/incidents' }, t('nav.incidents'))));
  const source = markdownFor(inc);
  const pm = postmortemState(inc, Date.now());
  return h('div', { class: 'page' },
    h('div', { class: 'docbar' }, h('a', { class: 'link', href: `#/incident/${inc.id}` }, inc.id), h('span', { class: 'chip' }, inc.postmortemAt ? t('pm.published') : inc.state === 'resolved' ? t('pm.draft') : t('pm.live')), pm ? h('span', { class: 'dim' }, t('pm.dueBy', { date: fmt.date(pm.due) })) : null, h('span', { class: 'grow' }),
      h('button', { class: 'btn', type: 'button', onClick: () => navigator.clipboard?.writeText(source).then(() => toast(t('pm.copied')), () => toast(t('pm.copyFailed'), 'bad')) }, icon('copy'), t('pm.copy')),
      h('button', { class: 'btn', type: 'button', onClick: () => download(`${inc.id}-postmortem.md`, source, 'text/markdown;charset=utf-8') }, icon('down'), '.md'),
      inc.postmortemAt ? null : h('button', { class: 'btn btn--main', type: 'button', id: 'pm-publish', disabled: inc.state !== 'resolved', onClick: () => attempt(() => store.publishPostmortem(inc.id), t('pm.publishedToast')) }, t('pm.publish'))),
    h('article', { class: 'doc' }, markdownToDom(source)));
}
