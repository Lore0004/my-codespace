const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/app.js`, 'utf8');
const start = source.indexOf('async function fetchHostedMarkdown(');
const end = source.indexOf('const urlDialog =', start);
function importer(fetch) {
  return vm.runInNewContext(source.slice(start, end) + '\nfetchHostedMarkdown', { URL, fetch, MAX_CHARS: 300000 });
}

test('hosted URL import fetches Markdown without cookies, referrer, or fragment', async () => {
  const text = '---\ntitle: "Example Domain"\n---\n\nAn example.';
  const signal = new AbortController().signal;
  const load = importer(async (url, options) => {
    assert.equal(url, 'https://defuddle.md/https://example.com/article?q=1');
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return new Response(text, { headers: { 'Content-Type': 'text/markdown' } });
  });
  const result = await load('https://example.com/article?q=1#section', signal);
  assert.equal(result.title, 'Example Domain');
  assert.equal(result.text, text);
});

test('hosted URL import rejects credentials and reports the provider quota', async () => {
  let requests = 0;
  const load = importer(async () => {
    requests++;
    return new Response('', { status: 429 });
  });
  await assert.rejects(load('https://user:password@example.com/'), /without embedded credentials/);
  await assert.rejects(load('file:///tmp/article'), /public HTTP/);
  assert.equal(requests, 0);
  await assert.rejects(load('https://example.com'), /request limit/);
});

test('the Pages build enables hosted imports and offers a native file picker in Zen', async () => {
  const { pagesAssets } = await import('./server.mjs');
  const assets = Object.fromEntries(await Array.fromAsync(pagesAssets()));
  assert.match(assets['index.html'], /id="openUrlBtn" data-url-import="hosted"/);
  assert.match(assets['index.html'], /connect-src 'self' https:\/\/defuddle\.md;/);
  assert.match(assets['app.js'].toString(), /from "\.\/document-renderer\.mjs"/);
  assert.match(assets['document-renderer.mjs'].toString(), /from "\.\/prose-engine\.mjs"/);
  assert.match(assets['prose-engine.mjs'].toString(), /export function sentenceRows/);
  assert.match(assets['index.html'], /<dialog id="replaceDialog"[\s\S]*?<input type="file" id="replaceFileInput"/);
  assert.match(assets['styles.css'].toString(), /body\.solo-output \.out \.row \.n \{ visibility: hidden/);
});

test('Pages artifact contains referenced modules, stylesheets, and fonts', async () => {
  const { pagesAssets } = await import('./server.mjs');
  const assets = new Map(await Array.fromAsync(pagesAssets()));
  const { posix } = require('node:path');
  const { parse } = require('acorn');
  function exists(from, ref) {
    if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(ref)) return;
    assert.ok(!ref.startsWith('/'), `${from}: ${ref} must be relative on project Pages`);
    const path = posix.join(posix.dirname(from), ref.split(/[?#]/, 1)[0]);
    assert.ok(assets.has(path), `${from} references missing Pages asset ${path}`);
  }
  const html = assets.get('index.html').toString();
  for (const [, ref] of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) exists('index.html', ref);
  for (const [file, bytes] of assets) {
    if (file.endsWith('.css')) {
      for (const [, ref] of bytes.toString().matchAll(/url\(["']?([^)'"\s]+)["']?\)/g)) exists(file, ref);
    } else if (/\.(?:mjs|js)$/.test(file) && !file.startsWith('vendor/')) {
      const ast = parse(bytes.toString(), { ecmaVersion: 'latest', sourceType: 'module' });
      function visit(node) {
        if (!node || typeof node.type !== 'string') return;
        if (/^(?:Import(?:Declaration|Expression)|Export(?:Named|All)Declaration)$/.test(node.type) && node.source?.type === 'Literal') {
          assert.match(node.source.value, /^\.\.?\//, `${file}: expected a browser-relative import`);
          exists(file, node.source.value);
        }
        for (const value of Object.values(node)) {
          if (Array.isArray(value)) value.forEach(visit);
          else if (value && typeof value === 'object') visit(value);
        }
      }
      visit(ast);
    }
  }
});
