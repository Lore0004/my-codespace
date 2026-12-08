const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ariaOutputKey, dispatchOutputKey, outputHints, resolveOutputKey, resolveReplaceKey } = require('./output-keymap.mjs');

test('output bindings distinguish uppercase keys and preserve modified shortcuts', () => {
  for (const key of ['m', 'J']) assert.equal(resolveOutputKey({ key }), 'nextHighlight');
  assert.equal(resolveOutputKey({ key: 'z' }), 'toggleZen');
  assert.equal(resolveOutputKey({ key: 'Z', shiftKey: true }), 'toggleFold');
  assert.equal(resolveOutputKey({ key: 'Enter' }), 'toggleFold');
  assert.equal(resolveOutputKey({ key: 'd', ctrlKey: true }), 'halfPageDown');
  assert.equal(resolveOutputKey({ key: 'D', ctrlKey: true, shiftKey: true }), undefined);
  assert.equal(resolveOutputKey({ key: 'c', ctrlKey: true }), undefined);
  assert.equal(resolveOutputKey({ key: 'm', metaKey: true }), undefined);
  assert.equal(resolveOutputKey({ key: 'm', defaultPrevented: true }), undefined);
  assert.equal(resolveOutputKey({ key: ' ', shiftKey: true }, true), 'spaceUp');
  assert.equal(resolveOutputKey({ key: ' ' }, false), undefined);
});

test('dispatch suppresses toggle repeats but leaves unavailable commands and Escape unconsumed', () => {
  let prevented = 0, zen = 0, fold = 0, exit = 0;
  const commands = { toggleZen: () => zen++, toggleFold: () => { fold++; return false; }, exitFocus: () => exit++ };
  const pane = {};
  const press = (key, repeat = false) => dispatchOutputKey({ key, repeat, preventDefault: () => prevented++ }, pane, commands);
  press('z');
  press('z', true);
  press('Z');
  press('Escape');
  assert.deepEqual({ zen, fold, exit, prevented }, { zen: 1, fold: 1, exit: 1, prevented: 2 });
});

test('Replace shortcuts are scoped to Zen and the Replace menu', () => {
  assert.equal(resolveReplaceKey({ key: 'r' }, true, false, false), 'replaceBtn');
  assert.equal(resolveReplaceKey({ key: 'r' }, false, false, false), undefined);
  assert.equal(resolveReplaceKey({ key: 'r' }, true, true, false), undefined);
  for (const [key, id] of [['p', 'replacePasteBtn'], ['u', 'replaceUrlBtn'], ['b', 'replaceBrowseBtn']]) {
    assert.equal(resolveReplaceKey({ key }, true, true, false), id);
    assert.equal(resolveReplaceKey({ key }, true, false, false), undefined);
    assert.equal(resolveReplaceKey({ key }, true, false, true), undefined);
  }
  for (const flag of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'defaultPrevented', 'isComposing']) {
    assert.equal(resolveReplaceKey({ key: 'r', [flag]: true }, true, false, false), undefined);
  }
  assert.equal(resolveReplaceKey({ key: 'r', target: { closest: () => ({}) } }, true, false, false), undefined);
});

test('footer and accessible shortcuts are derived from the live key bindings', () => {
  const zen = outputHints.find(hint => hint.label === 'Zen');
  const next = outputHints.find(hint => hint.label === 'next highlight');
  const fold = outputHints.find(hint => hint.label === 'fold');
  assert.equal(ariaOutputKey('toggleZen'), zen.keys[0]);
  assert.equal(ariaOutputKey('toggleFold'), 'Shift+' + fold.keys[0]);
  assert.equal(resolveOutputKey({ key: fold.keys[0], shiftKey: true }), 'toggleFold');
  assert.equal(resolveOutputKey({ key: zen.keys[0] }), 'toggleZen');
  assert.equal(resolveOutputKey({ key: next.keys[0] }), 'nextHighlight');
});
