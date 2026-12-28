/** Hash router: "#/incident/INC-2291?tab=x" → { name, param, params } */
export function parseRoute(hash = location.hash) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name = 'deck', param = null] = path.split('/').filter(Boolean);
  let value = param;
  try { value = param && decodeURIComponent(param); } catch { /* malformed escape: keep it as typed */ }
  return { name, param: value, params: new URLSearchParams(query) };
}
export function navigate(hash) {
  if (location.hash === hash) dispatchEvent(new Event('deck:render'));
  else location.hash = hash;
}
