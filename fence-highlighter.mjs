// Served after the Prism core and language components by server.mjs.
const colors = new Map(Object.entries({
  comment: 'comment', prolog: 'comment', keyword: 'keyword', directive: 'keyword',
  string: 'string', char: 'string', 'template-string': 'string', regex: 'string',
  number: 'number', boolean: 'number', constant: 'number',
  function: 'name', builtin: 'name', 'class-name': 'name',
  tag: 'keyword', 'attr-name': 'name', 'attr-value': 'string',
  selector: 'name', property: 'name', key: 'name',
}));
const escape = text => text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]);
const cache = new Map();

export function highlightFence(language, text, breaks = []) {
  const grammar = Prism.languages[language];
  if (!grammar) return;
  const key = language + '\n' + breaks.join(',') + '\n' + text;
  if (cache.has(key)) return cache.get(key);
  const lines = [''];
  let offset = 0, nextBreak = 0;
  function emit(part, color) {
    if (part) lines[lines.length - 1] += color ? `<span class="tok-${color}">${escape(part)}</span>` : escape(part);
  }
  function append(token, color) {
    if (typeof token === 'string') {
      token.split('\n').forEach((part, i) => {
        if (i) {
          lines.push('');
          offset++;
        }
        const end = offset + part.length;
        let start = 0;
        while (breaks[nextBreak] <= end) {
          const split = breaks[nextBreak++] - offset;
          emit(part.slice(start, split), color);
          lines.push('');
          start = split;
        }
        emit(part.slice(start), color);
        offset = end;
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
