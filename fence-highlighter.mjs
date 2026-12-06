// Served after the Prism core and language components by server.mjs.
const colors = new Map(Object.entries({
  comment: 'comment', prolog: 'comment', keyword: 'keyword', directive: 'keyword',
  string: 'string', char: 'string', 'template-string': 'string', regex: 'string',
  number: 'number', boolean: 'number', constant: 'number',
  function: 'name', builtin: 'name', 'class-name': 'name',
}));
const escape = text => text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);
const cache = new Map();

export function highlightFence(language, text) {
  const grammar = Prism.languages[language];
  if (!grammar) return;
  const key = language + '\n' + text;
  if (cache.has(key)) return cache.get(key);
  const lines = [''];
  function append(token, color) {
    if (typeof token === 'string') {
      token.split('\n').forEach((part, i) => {
        if (i) lines.push('');
        if (part) lines[lines.length - 1] += color ? `<span class="tok-${color}">${escape(part)}</span>` : escape(part);
      });
    } else if (Array.isArray(token)) {
      for (const child of token) append(child, color);
    } else {
      const aliases = Array.isArray(token.alias) ? token.alias : [token.alias];
      append(token.content, colors.get(token.type) || aliases.map(alias => colors.get(alias)).find(Boolean) || color);
    }
  }
  let result;
  try {
    append(Prism.tokenize(text, grammar));
    result = lines;
  } catch {
    // Leave the original plain text if the grammar cannot handle this input.
  }
  if (cache.size >= 32) cache.delete(cache.keys().next().value);
  cache.set(key, result);
  return result;
}
