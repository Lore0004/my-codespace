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

test('recognized code wraps into numbered rows, while literal fences keep original rows', () => {
  const line = '    const message = "A long string";';
  for (const tag of ['', 'txt', 'text', 'unknown', 'zig', 'c', 'go', 'py', 'js', 'sh', 'bash', 'ts', 'typescript']) {
    const wrap = !['', 'txt', 'text', 'unknown'].includes(tag);
    const sourceLines = ['```' + tag, line, '', '  next', '```'];
    const model = reshape(sourceLines.join('\n'), 24);
    const start = app.indexOf('const chev =');
    const { rowMarkup, toPlain } = vm.runInNewContext(
      app.slice(start, app.indexOf('function foldPlaceholder(', start)) +
      app.match(/const toPlain =[^;]+;/)[0] + '\n({ rowMarkup, toPlain })',
      { model, folded: new Set() },
    );
    const expected = wrap ? [sourceLines[0], '    const message = "A ', 'long string";', ...sourceLines.slice(2)] : sourceLines;
    assert.deepEqual(Array.from(model.rows, row => row.plain), expected, tag);
    assert.equal(toPlain(), sourceLines.join('\n'), tag);
    if (wrap) {
      assert.match(rowMarkup(model.rows, 2), /<span class="n">3<\/span>/);
      assert.equal(model.rows[1].sid, model.rows[2].sid);
    }
  }
  const large = reshape('```js\n' + 'a'.repeat(16001) + '\n```', 24);
  assert.ok(large.rows.some(row => row.continuation));
  assert.equal(large.codeBlocks.length, 0, 'wrap does not depend on the syntax coloring size cap');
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

test('the served Prism module colors supported languages and preserves lines and text', async t => {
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
  assert.ok(bytes.length < 65000);
  const { highlightFence } = await import('data:text/javascript;base64,' + bytes.toString('base64'));
  const unstyle = html => html.replace(/<\/?span\b[^>]*>/g, '')
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  for (const [tags, code] of [
    ['zig', 'const x = @as(u8, 1);'], ['c', 'int x = 1;'], ['cpp c++', 'int x = 1;'],
    ['csharp cs c#', 'int x = 1;'], ['java', 'int x = 1;'], ['rust rs', 'let x = 1;'],
    ['python py', 'def f():\n    return 1'], ['ruby rb', 'def foo; end'], ['lua', 'local x = 1'],
    ['go', 'func f() int { return 1 }'], ['javascript js', 'const x = 1;'],
    ['typescript ts', 'const x: string = "hello";'], ['jsx', '<p>Hello</p>'],
    ['tsx', 'const x: JSX.Element = <p>Hello</p>;'],
    ['bash sh shell zsh', 'if true; then echo "ready"; fi'], ['powershell ps1', 'Write-Host "hello"'],
    ['markup html xml svg', '<p title="hello">Text</p>'], ['css', 'p { color: red; }'],
    ['sql', 'SELECT 1;'], ['json', '{"key": true}'], ['yaml yml', 'ready: true'],
    ['toml', 'ready = true'],
  ]) for (const tag of tags.split(' ')) {
    const model = reshape('```' + tag + '\n' + code + '\n```', 56);
    const [block] = model.codeBlocks;
    assert.ok(block, tag);
    const html = highlightFence(block.language, block.text);
    assert.match(html.join('\n'), /class="tok-/, tag);
    assert.equal(unstyle(html.join('\n')), code, tag);
    assert.equal(highlightFence(block.language, block.text), html, 'cache reuse');
  }
  const source = '    const message = "A long <string> & text";\n\nconst x = 1;';
  const model = reshape('```js\n' + source + '\n```', 24);
  const [block] = model.codeBlocks;
  const wrapped = highlightFence(block.language, block.text, block.breaks);
  assert.deepEqual(wrapped.map(unstyle), Array.from(model.rows.slice(1, -1), row => row.plain));
  assert.ok(model.rows.some((row, i) => row.continuation && /tok-string/.test(wrapped[i - 1])));
  const literal = '/* line 1\n\n  <tag>& line 3 */';
  const highlighted = highlightFence('c', literal);
  assert.equal(highlighted.length, 3);
  assert.equal(highlighted[1], '');
  assert.match(highlighted[2], /  &lt;tag&gt;&amp; line 3/);
  assert.ok(highlighted[2].includes('tok-comment'));
});
