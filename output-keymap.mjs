// Output-pane keys and presentation metadata. Reading state lives in app.js.
const keys = {
  nextHighlight: ['m', 'J'], previousHighlight: ['K'],
  nextLineSmooth: ['j'], previousLineSmooth: ['k'],
  nextLine: ['ArrowDown'], previousLine: ['ArrowUp'],
  spaceDown: ['Space'], spaceUp: ['Shift+Space', 'Alt+Space'],
  halfPageDown: ['Ctrl+d'], halfPageUp: ['Ctrl+u'],
  centerLine: ['i'], toggleAlwaysCenter: ['I'], copyHighlight: ['c'],
  toggleBlockFocus: ['f'], toggleChunkFocus: ['F'], toggleZen: ['z'],
  exitFocus: ['Escape'], toggleFold: ['Z', 'Enter'], firstLine: ['g'], lastLine: ['G'],
};
const byKey = new Map(Object.entries(keys).flatMap(([id, bindings]) => bindings.map(key => [key, id])));
const once = new Set(['toggleAlwaysCenter', 'toggleBlockFocus', 'toggleChunkFocus', 'toggleZen']);

export function resolveOutputKey(event, paneHasTarget) {
  if (event.metaKey || event.defaultPrevented) return;
  let key = event.key;
  if (key === ' ' && !event.ctrlKey) {
    if (!paneHasTarget) return;
    key = event.altKey ? 'Alt+Space' : event.shiftKey ? 'Shift+Space' : 'Space';
  } else if (event.altKey || (event.ctrlKey && event.shiftKey)) return;
  else if (event.ctrlKey) key = 'Ctrl+' + key;
  return byKey.get(key);
}

export function dispatchOutputKey(event, pane, commands) {
  const id = resolveOutputKey(event, event.target === pane);
  if (!id || !commands[id]) return;
  if (!(event.repeat && once.has(id)) && commands[id]() === false) return;
  if (id !== 'exitFocus') event.preventDefault();
  return id;
}

const replaceKeys = new Map([['p', 'replacePasteBtn'], ['u', 'replaceUrlBtn'], ['b', 'replaceBrowseBtn']]);

export function resolveReplaceKey(event, zen, replaceOpen, urlOpen) {
  if (!zen || urlOpen || event.defaultPrevented || event.isComposing ||
      event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
      event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
  return replaceOpen ? replaceKeys.get(event.key) : event.key === 'r' ? 'replaceBtn' : undefined;
}

export function primaryOutputKey(id) {
  return keys[id][0];
}

function displayKey(key) {
  return key.replace(/^Ctrl\+([a-z])$/, (_, letter) => 'Ctrl+' + letter.toUpperCase());
}

export function ariaOutputKey(id) {
  const key = primaryOutputKey(id);
  return /^[A-Z]$/.test(key) ? 'Shift+' + key : displayKey(key);
}

export const outputHints = [
  ['move by line', 'nextLineSmooth', 'previousLineSmooth', 'spaceDown', 'spaceUp'],
  ['align line', 'centerLine'], ['follow at ⅓', 'toggleAlwaysCenter'],
  ['half-page', 'halfPageDown', 'halfPageUp'], ['next highlight', 'nextHighlight'],
  ['block/chunk focus', 'toggleBlockFocus', 'toggleChunkFocus'],
  ['fold', 'toggleFold'], ['Zen', 'toggleZen'],
].map(([label, ...ids]) => ({ label, keys: ids.map(id => displayKey(primaryOutputKey(id))) }));
