const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

test('Live Preview hides syntax only outside the selection and leaves fences literal', async () => {
  const { previewRanges } = await import('./markdown-editor.mjs');
  const { EditorState } = await import('@codemirror/state');
  const { markdown } = await import('@codemirror/lang-markdown');
  const doc = '# Heading\n\n**bold** and [link](https://example.org)\n\n~~~md\n**literal**\n~~~\n';
  const hiddenText = anchor => {
    const state = EditorState.create({ doc, selection: { anchor }, extensions: [markdown()] });
    return previewRanges(state, [{ from: 0, to: doc.length }])
      .filter(r => !r.className).map(r => doc.slice(r.from, r.to));
  };
  assert.deepEqual(hiddenText(doc.length), ['# ', '**', '**', '[', '](https://example.org)']);
  assert.deepEqual(hiddenText(doc.indexOf('bold') + 2), ['# ', '[', '](https://example.org)']);
  assert.deepEqual(hiddenText(3), ['**', '**', '[', '](https://example.org)']);
});

test('the mounted editor reveals markers and reports edits as raw Markdown', async t => {
  const { JSDOM } = await import('jsdom');
  const { EditorView } = await import('@codemirror/view');
  const { createMarkdownEditor } = await import('./markdown-editor.mjs');
  const { window } = new JSDOM('<main></main>', { pretendToBeVisual: true });
  const globals = { window, document: window.document, MutationObserver: window.MutationObserver };
  const previous = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, globals);
  t.after(() => {
    window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const parent = window.document.querySelector('main'), edits = [];
  const editor = createMarkdownEditor({ parent, text: '# Hello\n\n**bold**', anchor: 0, head: 0,
    onEdit: text => edits.push(text), onSelect() {}, onPaste() {},
  });
  try {
    const view = EditorView.findFromDOM(parent.firstElementChild);
    assert.equal(view.contentDOM.textContent, '# Hellobold');
    view.dispatch({ selection: { anchor: 14 } });
    assert.equal(view.contentDOM.textContent, 'Hello**bold**');
    view.dispatch({ changes: { from: 14, insert: 'X' } });
    assert.deepEqual(edits, ['# Hello\n\n**bolXd**']);
    editor.replace('other');
    assert.equal(view.contentDOM.textContent, 'other');
    assert.equal(edits.length, 1);
  } finally {
    editor.destroy();
  }
});

test('Markdown output source offsets survive stripped markup and untouched fences', () => {
  const app = readFileSync(require('node:path').join(__dirname, 'app.js'), 'utf8');
  const section = (start, end) => app.slice(app.indexOf(start), app.indexOf(end));
  const markdownForOutput = vm.runInNewContext(section('function* markdownSections(', '// Returns rows:') +
    section('const markdownRules =', 'let pdfjsP;') + '\nmarkdownForOutput');
  const doc = '---\ntitle: hi\n---\n\n> **Bold** and [link](url).\n\n```\n`literal`\n```';
  const { text, offsets } = markdownForOutput(doc);
  assert.equal(text, '\nBold and link.\n\n```\n`literal`\n```');
  assert.equal(Array.from(offsets, i => doc[i]).join(''), text);
  assert.equal(offsets[text.indexOf('link')], doc.indexOf('link'));
});

test('Markdown module URLs serve browser ESM without exposing node_modules', async t => {
  const { createApp } = await import('./server.mjs');
  // Use Host validation even with an OS-assigned port in this test.
  const server = createApp(0);
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const http = require('node:http');
  const get = path => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path, headers: { Host: '127.0.0.1:0' } }, res => {
      res.setEncoding('utf8');
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, mime: res.headers['content-type'], body }));
      res.on('error', reject);
    }).on('error', reject);
  });
  const { body } = await get('/');
  assert.doesNotMatch(body, /type="importmap"/);
  assert.match(body, /<script type="module" src="app\.js"><\/script>/);
  const keymap = await get('/output-keymap.mjs');
  assert.equal(keymap.status, 200);
  assert.match(keymap.mime, /^text\/javascript/);
  assert.match(keymap.body, /export function resolveOutputKey/);
  const entries = new Set(['/markdown-editor.mjs']);
  for (const path of entries) {
    const { status, mime, body } = await get(path);
    assert.equal(status, 200, path);
    assert.match(mime, /^text\/javascript/, path);
    for (const [, specifier] of body.matchAll(/^(?:import .*? from |import\s+|export .*? from )['"]([^'"]+)['"]/gm)) {
      assert.match(specifier, /^\/md-deps\//, `${path}: bare import ${specifier}`);
      entries.add(specifier);
    }
  }
  assert.ok(entries.has('/md-deps/@codemirror/state'));
  assert.equal(entries.size, 22);
  assert.equal((await get('/node_modules/@codemirror/state/package.json')).status, 404);
});
