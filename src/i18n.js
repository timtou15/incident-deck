/** Two dictionaries with the same keys (scripts/check.js enforces it). */
import { en } from './i18n/en.js';
import { pt } from './i18n/pt.js';

export { en, pt };
const DICTIONARIES = { en, pt };
let lang = 'en';
export const getLang = () => lang;
export const setLang = (next) => { lang = DICTIONARIES[next] ? next : 'en'; };
export const detectLang = () => (typeof navigator !== 'undefined' && /^pt/i.test(navigator.language ?? '') ? 'pt' : 'en');

/** t('triage.counts', { alerts: 3 }). With n = 1 the key "<key>.one" wins, if there is one. */
export function t(key, params = {}) {
  const dictionary = DICTIONARIES[lang];
  const text = (params.n === 1 && dictionary[`${key}.one`]) || dictionary[key] || en[key] || key;
  return text.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
}
