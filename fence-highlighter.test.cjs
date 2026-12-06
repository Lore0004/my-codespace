const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { once } = require('node:events');
const http = require('node:http');
const vm = require('node:vm');

const app = readFileSync(`${__dirname}/app.js`, 'utf8');
const reshape = vm.runInNewContext(app.slice(0, app.indexOf('function locateSpans(')) + '\nreshape');

test('only supported, small fences are selected for highlighting', () => {
  const fence = (tag, content) => ['```' + tag, content, '```'].join('\n');
  const model = reshape([
    fence('Zig', 'const x = 1;'), fence('py title', '    print(1)'), fence('', '  |  ->  |'),
    fence('text', '  literal'), fence('unknown', 'literal'), fence('go', 'a'.repeat(16001)),
  ].join('\n\n'), 56);
  assert.deepEqual(Array.from(model.codeBlocks, b => b.language), ['zig', 'python']);
  for (const block of model.codeBlocks) {
    assert.equal(model.rows[block.first].plain, block.text);
    assert.match(model.rows[block.first - 1].plain, /^`{3}(Zig|py title)$/);
    assert.equal(model.rows[block.first + 1].plain, '```');
  }
  assert.ok(model.rows.some(row => row.kind === 'code' && row.plain === '  |  ->  |'));
});

test('empty and unclosed fences retain their actual delimiter rows', () => {
  const text = '  ~~~py title\n~~~~\n\n```js\n    x()';
  const { rows, codeBlocks } = reshape(text, 56);
  assert.deepEqual(Array.from(rows.filter(r => r.kind === 'code'), r => r.plain), ['  ~~~py title', '~~~~', '```js', '    x()']);
  assert.deepEqual(Array.from(codeBlocks, block => block.text), ['    x()']);
});

test('only fence markers are muted, not the language tag or literal backticks inside', () => {
  const { rows } = reshape('~~~go\n```\n~~~', 56);
  assert.equal(rows[0].html, '<span class="fence-marker">~~~</span>go');
  assert.equal(rows[1].html, '```');
  assert.equal(rows[2].html, '<span class="fence-marker">~~~</span>');
  const empty = reshape('```go\n```', 56).rows;
  assert.equal(empty[0].html, '<span class="fence-marker">```</span>go');
  assert.equal(empty[1].html, '<span class="fence-marker">```</span>');
});

test('the served Prism module colors all five languages and preserves lines and text', async t => {
  const { createApp } = await import('./server.mjs');
  const server = createApp(0).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const bytes = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: '/fence-highlighter.mjs', headers: { Host: '127.0.0.1:0' }, agent: false }, async res => {
      try {
        assert.equal(res.statusCode, 200);
        assert.match(res.headers['content-type'], /^text\/javascript/);
        const chunks = [];
        for await (const chunk of res) chunks.push(chunk);
        resolve(Buffer.concat(chunks));
      } catch (error) { reject(error); }
    }).on('error', reject);
  });
  assert.ok(bytes.length < 24000);
  const { highlightFence } = await import('data:text/javascript;base64,' + bytes.toString('base64'));
  for (const [language, code] of Object.entries({
    zig: 'const x = @as(u8, 1);', c: 'int x = 1;', python: 'def f():\n    return 1',
    go: 'func f() int { return 1 }', javascript: 'const x = 1;',
  })) {
    const html = highlightFence(language, code);
    assert.match(html.join('\n'), /tok-keyword/, language);
    assert.equal(html.join('\n').replace(/<\/?span\b[^>]*>/g, ''), code);
    assert.equal(highlightFence(language, code), html, 'cache reuse');
  }
  const literal = '/* line 1\n\n  <tag>& line 3 */';
  const highlighted = highlightFence('c', literal);
  assert.equal(highlighted.length, 3);
  assert.equal(highlighted[1], '');
  assert.match(highlighted[2], /  &lt;tag&gt;&amp; line 3/);
  assert.ok(highlighted[2].includes('tok-comment'));
});
