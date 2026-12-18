export function matchesKeyword(item, rawKeyword) {
  const toHalfWidth = (str) => String(str || '')
    .replace(/\u3000/g, ' ')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  const stripConnectors = (str) => str.replace(/[-_\/\\·•・–—‑−\s]+/g, '');
  const normalizedKw = toHalfWidth(rawKeyword).trim().toLowerCase();
  if (!normalizedKw) return true;
  const compactKw = stripConnectors(normalizedKw);
  if (!/[\p{L}\p{N}]/u.test(compactKw)) return false;
  const tokens = normalizedKw.split(/\s+/).map(stripConnectors).filter(Boolean);
  if (!tokens.length) return false;
  const aliases = Array.isArray(item.aliases) ? item.aliases.join(' ') : '';
  const specs = item.specs ? Object.values(item.specs).join(' ') : '';
  const bag = `${item.name} ${item.model || ''} ${item.brand} ${item.series || ''} ${item.use || ''} ${item.memory ? item.memory + 'GB ' + item.memory + 'G' : ''} ${aliases} ${specs} ${item.id}`;
  const compactBag = stripConnectors(toHalfWidth(bag).toLowerCase());
  if (compactBag.includes(compactKw)) return true;
  return tokens.length > 1 && tokens.every((token) => compactBag.includes(token));
}
