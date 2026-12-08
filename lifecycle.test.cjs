const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { ariaOutputKey, dispatchOutputKey } = require('./output-keymap.mjs');
const { readFileSync } = require('node:fs');
const source = readFileSync(require('node:path').join(__dirname, 'app.js'), 'utf8');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function importer({ zen = false, phone = false } = {}) {
  const input = { value: '' }, name = {}, messages = [], buttons = {}, pdf = deferred(), clipboard = deferred();
  const actions = [];
  let markdownSource = false;
  const api = vm.runInNewContext(section('// Document source:', 'const fileInput =') +
    section('$("#pasteBtn").addEventListener', '// "Show in text"') +
    section('$("#replacePasteBtn").addEventListener', '$("#replaceUrlBtn")') +
    '\n({ openFile, invalidate: () => finishDocumentRead(documentSource), phase: () => documentSource.phase })', {
    input, $: id => id === '#inName' ? name : { addEventListener: (_, handler) => { buttons[id] = handler; } },
    MAX_FILE: 25e6, MAX_CHARS: 3e5,
    replaceInput(text, markdown = false) { input.value = text; markdownSource = markdown; },
    folded: new Set(), active: -1, out: {}, render() {}, save() {}, isPhone: () => phone,
    replaceDialog: { close: () => actions.push('close dialog') },
    soloOutput: zen, toggleSoloOutput: () => actions.push('toggle Zen'),
    setView: view => actions.push(view), focusInput: () => actions.push('focus input'),
    pdfToText: () => pdf.promise, navigator: { clipboard: { readText: () => clipboard.promise } },
    toast: msg => messages.push(msg), console,
  });
  return { ...api, input, name, messages, pdf, clipboard, actions, paste: buttons['#pasteBtn'], replacePaste: buttons['#replacePasteBtn'], get markdownSource() { return markdownSource; } };
}
const file = (name, text) => ({ name, size: 100, type: '', text: async () => text });

test('a late PDF cannot replace the newer file or announce completion', async () => {
  const app = importer();
  const old = app.openFile(file('old.pdf'));
  assert.equal(app.phase(), 'file');
  await app.openFile(file('new.txt', 'new text'));
  app.pdf.resolve({ text: 'stale text', pageCount: 50 });
  await old;
  assert.equal(app.input.value, 'new text');
  assert.equal(app.name.textContent, 'new.txt');
  assert.deepEqual(app.messages, ['Reading old.pdf…', 'Opened new.txt']);
  assert.equal(app.phase(), 'idle');
});

test('Markdown files keep their editable source, including indentation and markup', async () => {
  const app = importer();
  await app.openFile(file('notes.md', '    indented\r\n\r\n**bold**\r\n'));
  assert.equal(app.input.value, '    indented\n\n**bold**\n');
  assert.equal(app.markdownSource, true);
});

test('an obsolete failure cannot clear the newer clipboard owner', async () => {
  const app = importer();
  const old = app.openFile(file('old.pdf'));
  const newer = app.paste();
  app.pdf.reject(new Error('old failure'));
  await old;
  assert.equal(app.phase(), 'clipboard');
  app.clipboard.resolve('pasted text');
  await newer;
  assert.equal(app.input.value, 'pasted text');
  assert.deepEqual(app.messages, ['Reading old.pdf…']);
});

test('an edit invalidates pending clipboard work', async () => {
  const app = importer();
  const pending = app.paste();
  app.input.value = 'typed text';
  app.invalidate();
  app.clipboard.resolve('stale clipboard');
  await pending;
  assert.equal(app.input.value, 'typed text');
  assert.equal(app.phase(), 'idle');
});

test('Zen Replace → Paste replaces existing text and stays in Read', async () => {
  const app = importer({ zen: true, phone: true });
  app.input.value = 'old text';
  app.name.textContent = 'old.txt';
  const pending = app.replacePaste();
  assert.deepEqual(app.actions, ['close dialog']);
  app.clipboard.resolve('new text');
  await pending;
  assert.equal(app.input.value, 'new text');
  assert.equal(app.name.textContent, '');
  assert.deepEqual(app.actions, ['close dialog', 'read']);
});

test('Zen Replace → Paste preserves text if clipboard access fails and opens the editor', async () => {
  const app = importer({ zen: true, phone: true });
  app.input.value = 'old text';
  const pending = app.replacePaste();
  app.clipboard.reject(new Error('Clipboard access denied'));
  await pending;
  assert.equal(app.input.value, 'old text');
  assert.deepEqual(app.actions, ['close dialog', 'toggle Zen', 'text', 'focus input']);
});

test('Zen shortcuts activate the same buttons as clicks; Browse opens the native picker once', () => {
  const { resolveReplaceKey } = require('./output-keymap.mjs');
  const events = {}, actions = [], nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
      open: false, addEventListener(type, fn) { this[type] = fn; },
      click() { this.clickHandler?.(); },
    });
    return nodes.get(id);
  };
  for (const id of ['#replaceBtn', '#replacePasteBtn', '#replaceUrlBtn', '#replaceBrowseBtn']) {
    const btn = node(id);
    btn.addEventListener = (_, fn) => { btn.clickHandler = fn; };
  }
  const replaceDialog = node('#replaceDialog'), urlDialog = node('#urlDialog');
  replaceDialog.showModal = () => { replaceDialog.open = true; actions.push('replace'); };
  replaceDialog.close = () => { replaceDialog.open = false; };
  node('#replaceFileInput').click = () => { actions.push('browse'); };
  vm.runInNewContext(section('const replaceDialog =', '$("#cancelUrlBtn")'), {
    $: node, replaceBtn: node('#replaceBtn'), soloOutput: true, urlDialog, resolveReplaceKey,
    showUrlDialog() { urlDialog.open = true; actions.push('url'); },
    pasteFromClipboard() { actions.push('paste'); },
    document: { addEventListener(type, fn) { events[type] = fn; } },
  });
  const press = (key, repeat = false) => events.keydown({ key, repeat, preventDefault() {} });
  press('r');
  press('b');
  press('b', true);
  press('p');
  press('r');
  press('u');
  press('r');
  assert.deepEqual(actions, ['replace', 'browse', 'paste', 'replace', 'url']);
});

test('PDF loading task is destroyed if opening the document fails', async () => {
  let destroyed = 0;
  const run = vm.runInNewContext(section('async function pdfToText', '// Document source:') + '\npdfToText', {
    pdfjsP: Promise.resolve({ getDocument: () => ({ get promise() { return Promise.reject(new Error('bad PDF')); }, async destroy() { destroyed++; } }) }),
  });
  await assert.rejects(run({ arrayBuffer: async () => new ArrayBuffer(0) }), /bad PDF/);
  assert.equal(destroyed, 1);
});

test('hiding the jump chip before its first frame cannot resurrect it', () => {
  const events = {}, timers = new Map(), frames = [], classes = new Set();
  const jump = { hidden: true, classList: classesAsDom(classes), addEventListener: (event, fn) => { events[event] = fn; } };
  let id = 0, calls = 0;
  const api = vm.runInNewContext(section('const jump = $("#jump")', 'window.visualViewport?.addEventListener("resize", placeJump)') +
    '\nplaceJump = () => {}; ({ showJump, hideJump })', {
    $: () => jump, isPhone: () => true, soloOutput: false, requestAnimationFrame: fn => frames.push(fn),
    setTimeout: fn => { timers.set(++id, fn); return id; }, clearTimeout: id => timers.delete(id),
  });
  api.showJump('Show in Read', () => calls++);
  api.hideJump();
  frames[0](); events.click();
  assert.equal(classes.has('show'), false);
  assert.equal(calls, 0);
  const [finish] = timers.values(); finish();
  assert.equal(jump.hidden, true);
});

test('output drag selection does not trigger hover focus or a row click', () => {
  const events = {}, calls = [];
  const out = { addEventListener: (type, fn) => { events[type] = fn; } };
  const selection = { isCollapsed: true, containsNode: node => node === out };
  const row = { dataset: { i: '1', s: '2' }, querySelector: () => ({ textContent: 'words' }) };
  const target = { closest: selector => selector.startsWith('.row') ? row : null };
  vm.runInNewContext(section('function hasOutputSelection()', 'out.addEventListener("focus"'), {
    window: { getSelection: () => selection }, out,
    state: { focus: 'chunk' }, focusEnabled: () => true, coarse: { matches: false }, active: 0,
    setActive: (...args) => calls.push(['active', ...args]),
    linkFromOutput: (...args) => calls.push(['link', ...args]), isPhone: () => false,
  });
  events.pointermove({ target, pointerType: 'mouse', screenX: 10, screenY: 10, buttons: 1 });
  selection.isCollapsed = false;
  events.click({ target });
  events.pointermove({ target, pointerType: 'mouse', screenX: 11, screenY: 11, buttons: 0 });
  assert.deepEqual(calls, []);
  selection.isCollapsed = true;
  events.click({ target });
  assert.deepEqual(calls, [['active', 1, false], ['link', '2', true, true]]);
});

test('scrolling under a stationary mouse cannot take over the keyboard highlight', () => {
  const events = {}, calls = [], classes = new Set();
  const row = i => ({ dataset: { i: String(i), s: String(i + 1) }, querySelector: () => ({ textContent: 'words' }) });
  const focused = row(1), next = row(2);
  const out = {
    classList: { ...classesAsDom(classes), contains: name => classes.has(name) },
    querySelector: () => focused,
    addEventListener: (type, fn) => { events[type] = fn; },
  };
  const state = { center: true };
  const api = vm.runInNewContext(section('function hasOutputSelection()', 'out.addEventListener("focus"') +
    '\n({ clearPointerPreview })', {
    out, state, active: 1, focusEnabled: () => true, window: { getSelection: () => null },
    linkFromOutput: (...args) => calls.push(['link', ...args]), setActive: (...args) => calls.push(['active', ...args]),
  });
  const pointer = (target, screenY) => ({ pointerType: 'mouse', screenX: 20, screenY, target: { closest: () => target } });
  events.pointerenter(pointer(focused, 20));
  events.pointermove(pointer(focused, 21));
  assert.equal(classes.has('pointer-preview'), true);
  calls.length = 0;
  api.clearPointerPreview();
  events.pointermove(pointer(next, 21));
  assert.deepEqual(calls, [['link', '2', false]]);
  assert.equal(classes.has('pointer-preview'), false);
  events.pointermove(pointer(next, 22));
  assert.deepEqual(calls.at(-1), ['link', '3', false]);
  state.center = false;
  events.pointermove(pointer(next, 22));
  assert.deepEqual(calls.at(-1), ['link', '3', false]);
  events.pointermove(pointer(next, 23));
  assert.deepEqual(calls.at(-1), ['active', 2, false]);
});

test('uppercase I follows at one-third, lowercase i still centers when follow is off', () => {
  let keydown, saves = 0, pads = 0;
  const messages = [], state = { center: false };
  const out = {
    scrollTop: 0, clientHeight: 200,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector: () => row,
    addEventListener: (_, fn) => { keydown = fn; },
  };
  const row = { getBoundingClientRect: () => ({ top: 140 - out.scrollTop, height: 20 }) };
  vm.runInNewContext('let centeredScrollTop;\n' +
    section('const readingLine =', 'function placeOnLine(') +
    section('function centerActiveLine(', '// Ctrl-D/U then zz:') +
    section('const outputCommands =', '/* ---------- linking:'), {
    dispatchOutputKey, clearPointerPreview() {}, out, state, focusEnabled: () => false, focusPadding: () => { pads++; },
    moveReadingScroll: top => { out.scrollTop = top; },
    save: () => { saves++; }, toast: message => messages.push(message),
  });
  const press = (key, repeat = false) => keydown({ key, repeat, preventDefault() {} });
  press('i');
  assert.equal(out.scrollTop, 50);
  assert.equal(state.center, false);
  assert.equal(saves, 0);
  out.scrollTop = 0;
  press('I');
  const followScrollTop = 150 - 200 / 3;
  assert.ok(Math.abs(out.scrollTop - followScrollTop) < 1e-9);
  assert.equal(state.center, true);
  press('I', true);
  assert.equal(state.center, true);
  press('I');
  assert.equal(state.center, false);
  assert.ok(Math.abs(out.scrollTop - followScrollTop) < 1e-9);
  assert.equal(saves, 2);
  assert.equal(pads, 2);
  assert.deepEqual(messages, ['Follow at one-third on', 'Follow at one-third off']);
});

test('f and F switch focus scope, toggle their own scope off, and ignore repeats', () => {
  let keydown;
  const state = { focus: 'off' }, out = { addEventListener: (_, fn) => { keydown = fn; } };
  const toggle = section('function toggleFocus(', 'function setFocus(');
  vm.runInNewContext(toggle + section('const outputCommands =', '/* ---------- linking:'), {
    dispatchOutputKey, clearPointerPreview() {}, out, state, focusEnabled: () => state.focus !== 'off', setFocus: mode => { state.focus = mode; },
  });
  const press = (key, expected, repeat = false) => {
    keydown({ key, repeat, preventDefault() {} });
    assert.equal(state.focus, expected);
  };
  press('f', 'block');
  press('f', 'block', true);
  press('F', 'chunk');
  press('F', 'off');
  press('F', 'chunk');
  press('f', 'block');
  press('Escape', 'off');
});

test('block focus highlights and jumps by paragraph instead of sentence', () => {
  const rows = [
    { i: '0', p: '0', s: '1', chunk: '1' },
    { i: '1', p: '0', s: '2', chunk: '2' },
    { i: '2', p: '1', s: '3', chunk: '3' },
  ].map(dataset => ({ dataset, querySelector: () => ({ textContent: 'text' }) }));
  const state = { focus: 'block' }, steps = [];
  const model = { rows: rows.map(({ dataset }) => ({ sid: +dataset.s, para: +dataset.p })) };
  const out = { querySelectorAll(selector) {
    const [, key, value] = /\[data-(p|chunk)="(\d+)"\]/.exec(selector);
    return rows.filter(row => row.dataset[key] === value);
  } };
  const { outputChunkRows, stepFocusChunk } = vm.runInNewContext(
    section('function outputChunkRows(', 'function setActive(') +
    section('function stepFocusChunk(', 'function toggleFold(') + '\n({ outputChunkRows, stepFocusChunk })',
    { state, model, out, active: 0, visibleRows: () => rows, setActive: (...args) => steps.push(args) },
  );
  assert.deepEqual(outputChunkRows(1), rows.slice(0, 2));
  assert.deepEqual(outputChunkRows(2), rows.slice(0, 2));
  stepFocusChunk(1, true);
  state.focus = 'chunk';
  assert.deepEqual(outputChunkRows(1), [rows[0]]);
  stepFocusChunk(1, true);
  assert.deepEqual(steps, [[2, true, true], [1, true, true]]);
});

test('m and J jump to the next highlight without stealing modified keys', () => {
  let keydown;
  const jumps = [];
  vm.runInNewContext(section('const outputCommands =', '/* ---------- linking:'), {
    dispatchOutputKey, clearPointerPreview() {}, out: { addEventListener: (_, fn) => { keydown = fn; } }, stepFocusChunk: (...args) => jumps.push(args),
  });
  const press = (key, extra = {}) => keydown({ key, preventDefault() {}, ...extra });
  press('m');
  press('J');
  press('K');
  press('m', { ctrlKey: true });
  press('m', { metaKey: true });
  press('m', { altKey: true });
  assert.deepEqual(jumps, [[1, true], [1, true], [-1]]);
});

test('space shortcuts use smooth line movement without stealing button or system shortcuts', () => {
  let keydown;
  const steps = [], out = { addEventListener: (_, fn) => { keydown = fn; } };
  vm.runInNewContext(section('const outputCommands =', '/* ---------- linking:'), {
    dispatchOutputKey, clearPointerPreview() {}, out, step: (...args) => steps.push(args),
  });
  const press = (options = {}) => {
    let handled = false;
    keydown({ key: ' ', target: out, preventDefault: () => { handled = true; }, ...options });
    return handled;
  };
  assert.equal(press(), true);
  assert.equal(press({ shiftKey: true }), true);
  assert.equal(press({ altKey: true }), true);
  assert.equal(press({ ctrlKey: true }), false);
  assert.equal(press({ metaKey: true }), false);
  assert.equal(press({ target: {} }), false);
  assert.deepEqual(steps, [[1, true], [-1, true], [-1, true]]);
});

test('Space and k walk adjacent readable rows without scanning all output', () => {
  const first = { dataset: { i: '0' } }, blank = { dataset: { i: '1' } }, second = { dataset: { i: '2' } };
  first.nextElementSibling = blank; blank.nextElementSibling = second;
  second.previousElementSibling = blank; blank.previousElementSibling = first;
  const steps = [];
  let row = first;
  const step = vm.runInNewContext(section('function step(dir,', 'function centerActiveLine(') + '\nstep', {
    active: 0, model: { rows: [{ plain: 'first' }, { plain: '' }, { plain: 'second' }] },
    out: { querySelector: () => row }, setActive: (...args) => steps.push(args),
  });
  step(1, true);
  row = second;
  step(-1, true);
  assert.deepEqual(steps, [[2, true, true], [0, true, true]]);
});

test('folding preserves unrelated output nodes and Zen skips the TXT backdrop', async () => {
  const { JSDOM } = await import('jsdom');
  const { window } = new JSDOM('<div id="out"></div><div id="backdrop"></div>');
  try {
    const { document } = window, out = document.querySelector('#out'), backdrop = document.querySelector('#backdrop');
    const model = { rows: [0, 0, 1].map((para, i) => ({ para, sid: i + 1, kind: 'prose', plain: 'row', html: 'row', indent: 0 })),
      spans: [null, { start: 0, end: 3 }, { start: 4, end: 7 }], listGroups: [],
    };
    const host = { document, out, model, folded: new Set(), $: () => backdrop, input: { value: 'one two', scrollTop: 0 },
      active: 1, markdownEditor: null, soloOutput: false, cancelLineScroll() {}, setActive(i) { host.active = i; },
    };
    const api = vm.runInNewContext(section('const chev =', 'let lastFit =') +
      section('function toggleFold(p)', '/* ---------- wiring') + section('const backdrop =', 'function markRows(') +
      '\n({ rowMarkup, toggleFold, paintBackdrop })', host);
    out.innerHTML = model.rows.map((_, i) => api.rowMarkup(model.rows, i)).join('');
    const [first, , unrelated] = out.children;
    api.toggleFold(0);
    assert.equal(out.children[0], first);
    assert.ok(out.children[1].classList.contains('placeholder-row'));
    assert.equal(out.children[2], unrelated);
    assert.equal(host.active, 0);
    api.toggleFold(0);
    assert.equal(out.children[1].dataset.i, '1');
    assert.equal(out.children[2], unrelated);
    const mark = api.paintBackdrop(1);
    assert.equal(mark.textContent, 'one');
    assert.equal(api.paintBackdrop(2), mark);
    assert.equal(mark.textContent, 'two');
    host.soloOutput = true;
    assert.equal(api.paintBackdrop(1), null);
    assert.equal(mark.textContent, 'two');
  } finally { window.close(); }
});

test('half-page movement honors midpoint, phone Focus, and one-third follow', () => {
  const rows = [0, 50, 100, 150, 200].map((top, i) => ({ dataset: { i },
    querySelector: () => ({ textContent: 'Text' }), getBoundingClientRect: () => ({ top, height: 20 }),
  }));
  const moves = [], selected = [];
  let phone = false;
  const state = { center: false };
  const stepHalfPage = vm.runInNewContext(section('function stepHalfPage(', '// Jump by the same unit') + '\nstepHalfPage', {
    visibleRows: () => rows, out: { scrollTop: 150, clientHeight: 200, getBoundingClientRect: () => ({ top: 0 }) },
    active: 2, setActive: (...args) => selected.push(args), state,
    scrollFocus: () => phone, readLineY: () => state.center ? 200 / 3 : 80,
    moveReadingScroll: (...args) => moves.push(args), lineScrollFrame: 1,
  });
  stepHalfPage(1);
  phone = true;
  stepHalfPage(-1);
  phone = false;
  state.center = true;
  stepHalfPage(1);
  assert.deepEqual(selected, [[4, false, true, true], [0, false, true, true], [4, false, true, true]]);
  assert.deepEqual(moves, [[260, true, 180], [80, true, 180], [360 - 200 / 3, true, 180]]);
});

test('line scrolling reverses from its current position and respects reduced motion', () => {
  let now = 0, id = 0;
  const frames = new Map(), motion = { matches: false };
  const out = { scrollTop: 0, scrollHeight: 1000, clientHeight: 200 };
  const { moveReadingScroll } = vm.runInNewContext('let centeredScrollTop;\n' +
    section('let lineScrollFrame =', 'out.addEventListener("wheel"') + '\n({ moveReadingScroll })', {
    out, matchMedia: () => motion, scrollFocus: () => false, performance: { now: () => now },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  });
  const tick = time => {
    now = time;
    assert.equal(frames.size, 1);
    const [[key, fn]] = frames;
    frames.delete(key);
    fn(time);
  };
  moveReadingScroll(24, true);
  tick(60);
  assert.ok(out.scrollTop > 0 && out.scrollTop < 24);
  const halfway = out.scrollTop;
  moveReadingScroll(0, true);
  assert.equal(out.scrollTop, halfway);
  tick(120);
  assert.ok(out.scrollTop < halfway);
  tick(180);
  assert.equal(out.scrollTop, 0);
  assert.equal(frames.size, 0);
  motion.matches = true;
  moveReadingScroll(24, true);
  assert.equal(out.scrollTop, 24);
  assert.equal(frames.size, 0);
});

function classesAsDom(set) {
  return { add: value => set.add(value), remove: value => set.delete(value) };
}

test('lowercase z toggles Zen, uppercase Z folds, and modified keys are untouched', () => {
  let keydown, toggles = 0, folds = 0;
  vm.runInNewContext(section('const outputCommands =', '/* ---------- linking:'), {
    dispatchOutputKey, clearPointerPreview() {}, out: { addEventListener: (_, fn) => { keydown = fn; } },
    toggleSoloOutput: () => toggles++, active: 0, model: { rows: [{ para: 0 }] },
    toggleFold: () => folds++, setActive() {},
  });
  const press = (key, extra = {}) => keydown({ key, preventDefault() {}, ...extra });
  press('z');
  press('z', { repeat: true });
  press('z', { ctrlKey: true });
  press('z', { altKey: true });
  press('z', { metaKey: true });
  press('Z', { shiftKey: true });
  assert.equal(toggles, 1);
  assert.equal(folds, 1);
});

test('solo output toggles both ways without changing the underlying phone view', () => {
  const attrs = new Map(), classes = new Set(), panes = { text: {}, read: {} };
  let click, renders = 0;
  const refs = vm.runInNewContext(section('let view = "read",', 'function setView(v)') +
    '\n({ get view() { return view; } })', {
    $: () => ({ setAttribute: (k, v) => attrs.set(k, v), addEventListener: (_, fn) => { click = fn; } }),
    document: {
      body: { classList: { toggle: (k, on) => on ? classes.add(k) : classes.delete(k) } },
      elementFromPoint: () => null,
    },
    out: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    panes, isPhone: () => true, cancelLineScroll() {}, resetSwipe() {}, resetZenPan() {}, hideJump() {}, closePop() {},
    focusPadding() {}, fitWidth: () => 60, lastFit: 50, render: () => renders++, state: { center: false },
    paintBackdrop() {}, linkedSid: -1, ariaOutputKey,
  });
  click();
  assert.equal(attrs.get('aria-pressed'), 'true');
  assert.equal(classes.has('solo-output'), true);
  assert.equal(panes.text.inert, true);
  assert.equal(panes.read.inert, false);
  click();
  assert.equal(attrs.get('aria-pressed'), 'false');
  assert.equal(classes.has('solo-output'), false);
  assert.equal(refs.view, 'read');
  assert.equal(renders, 2);
});

test('a second touch cancels a drag and clears its visual state', () => {
  const events = {}, classes = new Set(), styles = new Map(), views = [];
  vm.runInNewContext(section('// Touch gesture:', '// Own both axes'), {
    mainEl: { clientWidth: 400, addEventListener: (event, fn) => { events[event] = fn; } },
    document: { body: { classList: classesAsDom(classes), style: { setProperty: (k, v) => styles.set(k, v), removeProperty: k => styles.delete(k) } } },
    popover: { phase: 'closed' }, isPhone: () => true, input: {}, performance: { now: () => 100 },
    view: 'text', soloOutput: false, inputHasFocus: () => false, hideJump() {}, setView: view => views.push(view),
  });
  const event = x => ({ touches: [{ clientX: x, clientY: 0 }] });
  events.touchstart(event(200)); events.touchmove(event(50));
  assert.equal(classes.has('dragging'), true);
  events.touchstart({ touches: [{}, {}] }); events.touchend();
  assert.equal(classes.has('dragging'), false);
  assert.equal(styles.has('--dv'), false);
  assert.deepEqual(views, []);
  events.touchstart(event(200)); events.touchmove(event(50)); events.touchend();
  assert.deepEqual(views, ['read']);
});

test('a new mobile Zen swipe cancels the previous axis glide before moving the other axis', () => {
  const events = {}, frames = new Map();
  let time = 0, id = 0;
  const out = {
    clientWidth: 300, scrollWidth: 900, scrollLeft: 100,
    clientHeight: 400, scrollHeight: 1600, scrollTop: 100,
    addEventListener: (type, fn) => { events[type] = fn; },
  };
  const host = {
    out, soloOutput: true, isPhone: () => true, reduceLineMotion: { matches: false },
    performance: { now: () => time },
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  vm.runInNewContext(section('// Own both axes', '/* Legacy bookmarklet disabled.'), host);
  function touch(type, x, y, extra = {}) {
    time += 16;
    let prevented = false;
    events[type]({
      touches: [{ clientX: x, clientY: y }], cancelable: true, timeStamp: time,
      preventDefault: () => { prevented = true; }, ...extra,
    });
    return prevented;
  }
  function tick() {
    time += 16;
    const [id, fn] = frames.entries().next().value;
    frames.delete(id);
    fn(time);
  }
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 98, 97), true, 'block native pan before axis selection');
  assert.equal(out.scrollTop, 100);
  touch('touchmove', 95, 75);
  touch('touchmove', 40, 65);
  assert.equal(out.scrollTop, 135);
  assert.equal(out.scrollLeft, 100, 'stay vertical after the turn');
  touch('touchend');
  tick();
  const top = out.scrollTop;
  assert.ok(top > 135);
  assert.equal(out.scrollLeft, 100, 'vertical momentum only');
  touch('touchstart', 100, 100);
  assert.equal(frames.size, 0, 'touchdown stops vertical momentum immediately');
  touch('touchmove', 70, 95);
  touch('touchend');
  tick();
  const left = out.scrollLeft;
  assert.ok(left > 130);
  assert.equal(out.scrollTop, top, 'horizontal momentum only');
  touch('touchstart', 100, 100);
  assert.equal(frames.size, 0, 'touchdown also stops horizontal momentum');
  touch('touchmove', 98, 65);
  assert.equal(out.scrollLeft, left);
  touch('touchstart', 98, 65, { touches: [{}, {}] });
  assert.equal(touch('touchmove', 60, 65), false, 'multitouch cancels the drag');
  host.soloOutput = false;
  touch('touchstart', 100, 100);
  assert.equal(touch('touchmove', 60, 105), false, 'other modes are unchanged');
});
