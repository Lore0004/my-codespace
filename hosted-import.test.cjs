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
  assert.match(assets['index.html'], /<dialog id="replaceDialog"[\s\S]*?<input type="file" id="replaceFileInput"/);
  assert.match(assets['styles.css'].toString(), /body\.solo-output \.out \.row \.n \{ visibility: hidden/);
});
