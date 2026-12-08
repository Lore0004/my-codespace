const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { dispatchOutputKey } = require('./output-keymap.mjs');

const source = readFileSync(join(__dirname, 'app.js'), 'utf8');
const proseEngine = require('./prose-engine.mjs');
const { reshape, cleanMarkdown } = require('./document-renderer.mjs');
const rows = (text, width = 120) => Array.from(reshape(text, width).rows);
const labels = (text, width) => rows(text, width).flatMap(row =>
  Array.from(row.html.matchAll(/title="([^"]+)">([^<]+)</g), ([, role, word]) => [word, role]));

test('browser prose uses the shared layout while retaining its short-sentence policy', () => {
  const text = 'We left early, for the roads were closing.';
  for (const width of [32, 56]) {
    const shared = proseEngine.proseRows(text, width, { shapeShort: false });
    assert.deepEqual(rows(text, width).map(row => [row.plain, row.indent]),
      shared.map(row => [row.text, row.depth]));
  }
  assert.equal(rows(text, 56).length, 1);
  assert.deepEqual(proseEngine.proseRows(text, 56).map(row => [row.text, row.depth]),
    [['We left early,', 0], ['for the roads were closing.', 1]]);
});

test('the parent and every child highlight the same list group', () => {
  const text = '1. TCP echo server.\n    - Socket primitives in Node.JS.\n    - Event-based programming.\n    - async/await and promises.\n2. A simple messaging protocol.\n    - Implementing a network protocol in TCP.\n    - Working with byte streams and managing buffers.';
  const start = source.indexOf('function outputChunkRows(');
  const helper = source.slice(start, source.indexOf('function setActive(', start));
  for (const width of [24, 56]) {
    const model = reshape(text, width);
    const rendered = Array.from(model.rows, row => ({ dataset: {
      s: String(row.sid), chunk: String(model.listGroups[row.sid] ?? row.sid),
    } }));
    const out = { querySelectorAll: selector => {
      const [, chunk] = /data-chunk="(\d+)"/.exec(selector);
      return rendered.filter(row => row.dataset.chunk === chunk);
    } };
    const chunkRows = vm.runInNewContext(helper + '\noutputChunkRows', { model, out, state: { focus: 'chunk' } });
    const sids = sid => [...new Set(chunkRows(sid).map(row => Number(row.dataset.s)))];
    assert.deepEqual(sids(1), [1, 2, 3, 4]);
    assert.deepEqual(sids(2), [1, 2, 3, 4]);
    assert.deepEqual(sids(5), [5, 6, 7]);
    assert.deepEqual(sids(7), [5, 6, 7]);
    assert.equal(chunkRows(1).length, model.rows.filter(row => row.sid <= 4).length);
  }
});

test('nested list indentation survives rendering and plain-text copy', () => {
  const text = '- Connection socket:\n    - read\n    - write\n    - close';
  const model = reshape(text, 56);
  const start = source.indexOf('const toPlain =');
  const toPlain = vm.runInNewContext(source.slice(start, source.indexOf(';', start) + 1) + '\ntoPlain', { model });
  assert.equal(toPlain(), text);
  assert.match(model.rows[1].html, /^ {4}<span class="li">-<\/span> /);
  assert.equal(model.rows[1].sid !== model.rows[0].sid, true);
  assert.equal(model.listGroups[model.rows[1].sid], model.rows[0].sid);
  const wrapped = rows('    12. A long nested item that wraps beneath its own text.', 24);
  assert.match(wrapped[0].plain, /^ {4}12\. /);
  assert.ok(wrapped.length > 1);
  assert.ok(wrapped.slice(1).every(r => /^ {8,}\S/.test(r.plain)));
  assert.ok(wrapped.some(r => /^ {10,}\S/.test(r.plain)), 'continuations indent past the hanging indent');
});

test('list items get sentence and clause breaks at wide widths without splitting their group', () => {
  const text = '- We left early, for the roads were closing. Bring food for the people.\n    - The report is ready. We can go.';
  const model = reshape(text, 120);
  const list = Array.from(model.rows.filter(r => r.kind === 'list'));
  assert.deepEqual(list.map(r => r.plain), [
    '- We left early,', '    for the roads were closing.', '  Bring food for the people.',
    '    - The report is ready.', '      We can go.',
  ]);
  assert.match(list[1].html, /title="Reason">for</);
  assert.doesNotMatch(list[2].html, /title="Reason"/);
  assert.equal(new Set(list.map(r => model.listGroups[r.sid])).size, 1);
});

test('sentence starts reset indentation regardless of capitalization or reading width', () => {
  const examples = [
    [
      `here's a big (not exhaustive) list of things i extracted from my AIE talk you can ask your agents to research for you and explain.`,
      'the best part is that you as a software engineer can upgrade your craft and learn about these things and implement it yourself in your codebase.',
    ],
    [
      `here's the last thing i'll say about "software factory" - a term that has been so semantically diffused to become a meaningless weasel word.`,
      'i really hope that this term dies off soon.',
      `it was perhaps useful a couple of months ago, but these days i think it's worth being more concrete and to talk about concrete techniques you can use to actually improve outcomes with agents.`,
    ],
  ];
  for (const example of examples) {
    for (const sentences of [example, example.map(s => s[0].toUpperCase() + s.slice(1))]) {
      const text = sentences.join(' ');
      for (const width of [24, 56, 120]) {
        const groups = [
          proseEngine.proseRows(text, width).map(row => [row.text, row.depth]),
          rows(text, width).map(row => [row.plain, row.indent]),
        ];
        for (const lines of groups) {
          assert.equal(lines.map(([line]) => line).join(' '), text);
          const starts = lines.filter(([, depth]) => depth === 0);
          assert.equal(starts.length, sentences.length, `sentence count at width ${width}`);
          starts.forEach(([line], i) => assert.ok(sentences[i].startsWith(line), line));
        }
      }
    }
  }
});

test('sentence splitting still keeps common abbreviations and initials together', () => {
  assert.deepEqual(proseEngine.sentences('ask Dr. smith or J. brown, e.g. tomorrow. then check Node.js docs.'),
    ['ask Dr. smith or J. brown, e.g. tomorrow.', 'then check Node.js docs.']);
});

test('width wraps keep continuation indentation and rebalance a lone final word', () => {
  const text = 'The clocks may agree closely enough for a calendar reminder, yet still disagree about which of two nearly simultaneous requests arrived first.';
  const expected = [
    'The clocks may agree closely enough',
    '  for a calendar reminder,',
    '  yet still disagree about',
    '    which of two nearly simultaneous',
    '      requests arrived first.',
  ];
  assert.deepEqual(rows(text, 56).map(row => '  '.repeat(row.indent) + row.plain), expected);
  assert.deepEqual(proseEngine.proseRows(text, 56).map(row => '  '.repeat(row.depth) + row.text), expected);
  for (let width = 24; width <= 76; width++) {
    const lines = proseEngine.proseRows(text, width);
    assert.equal(lines.map(line => line.text).join(' '), text);
    assert.ok(lines.every(line => line.text.length + line.depth * 2 <= width));
  }
  const other = 'Point 3 favors integration and E2E tests over unit tests. My bottleneck was the opposite. Custom AST guards plus seeded property tests delivered immediate payoff with zero new packages.';
  assert.deepEqual(proseEngine.proseRows(other, 56).map(row => '  '.repeat(row.depth) + row.text), [
    'Point 3 favors integration and E2E tests',
    '  over unit tests.',
    'My bottleneck was the opposite.',
    'Custom AST guards plus seeded property tests delivered',
    '  immediate payoff with zero new packages.',
  ]);
  assert.deepEqual(proseEngine.wrap('alpha beta gamma', 13), ['alpha beta', 'gamma']);
  assert.deepEqual(proseEngine.proseRows('Wait.', 56).map(row => row.text), ['Wait.']);
});

test('fenced diagram preserves blank lines, indentation and literal text as one highlight chunk', () => {
  const diagram = [
    'client        server', '', '| req1 |  ==>', '         <==  | res1 |',
    '| req2 |  ==>', '         <==  | res2 |', '         ...',
  ];
  const fence = '`'.repeat(3);
  const text = ['Before.', fence + 'text', ...diagram, fence, 'After.'].join('\n');
  const model = reshape(text, 12);
  const code = Array.from(model.rows).filter(r => r.kind === 'code');
  const full = [fence + 'text', ...diagram, fence];
  assert.deepEqual(code.map(r => r.plain), full);
  assert.equal(new Set(code.map(r => r.sid)).size, 1);
  assert.equal(new Set(code.map(r => r.para)).size, 1);
  assert.equal(code[4].html, '         &lt;==  | res1 |');
  assert.ok(code.every(r => r.indent === 0));
  const start = source.indexOf('function outputChunkRows(');
  const chunkRows = vm.runInNewContext(source.slice(start, source.indexOf('function setActive(', start)) +
    '\noutputChunkRows', { model, state: { focus: 'chunk' }, out: {
    querySelectorAll(selector) {
      const [, sid] = /data-chunk="(\d+)"/.exec(selector);
      return model.rows.filter(row => row.kind !== 'blank' && row.sid === Number(sid));
    },
  } });
  const chunk = Array.from(chunkRows(code[4].sid));
  assert.deepEqual(chunk.map(row => row.plain), full);
  const copyStart = source.indexOf('const toPlain =');
  const toPlain = vm.runInNewContext(source.slice(copyStart, source.indexOf(';', copyStart) + 1) + '\ntoPlain', { model });
  assert.equal(toPlain(chunk), full.join('\n'));
});

test('Markdown import does not clean up literal content inside fences', () => {
  const block = '~~~~md\n  **literal**\n\n> [code](example)\n~~~\n~~~~';
  const result = cleanMarkdown(['**Before**', block, '**After**'].join('\n'));
  assert.equal(result, ['Before', block, 'After'].join('\n'));
});

test('Markdown heading levels survive in the formatted rows', () => {
  const headings = rows('# Build Your Own X\n\n## Network Programming\n\n### Protocols\n\nThis is body text.')
    .filter(row => row.kind === 'heading');
  assert.deepEqual(headings.map(row => [row.level, row.plain]), [
    [1, '# Build Your Own X'], [2, '## Network Programming'], [3, '### Protocols'],
  ]);
});

test('inferred headings are siblings one level below the latest explicit heading', () => {
  const fixture = readFileSync(join(__dirname, 'PROSE-EXAMPLES.md'), 'utf8');
  const section = fixture.slice(fixture.indexOf('## 3. Inferred headings'), fixture.indexOf('## 4. Nested lists'));
  const headings = rows(section).filter(row => row.kind === 'heading');
  assert.deepEqual(headings.map(row => [row.level, row.plain]), [
    [2, '## 3. Inferred headings'], [3, '### Connection setup'], [3, '### Reading the logs'],
  ]);
  assert.match(headings[1].html, /class="hash" aria-hidden="true">###<\/span>/);
});

test('only explicit headings change the inferred heading level, which caps at six', () => {
  const text = [
    'Untitled opener', '###### Deep section', 'Leaf topic', '\x60\x60\x60md\n# Not a parent\n\x60\x60\x60',
    'Another leaf', '#\tNew section', 'New topic', 'This is body text.',
  ].join('\n\n');
  assert.deepEqual(rows(text).filter(row => row.kind === 'heading').map(row => [row.level, row.plain]), [
    [1, '# Untitled opener'], [6, '###### Deep section'], [6, '###### Leaf topic'],
    [6, '###### Another leaf'], [1, '# New section'], [2, '## New topic'],
  ]);
});

test('ambiguous words need context; not every conjunction is a clause break', () => {
  assert.deepEqual(labels('I still agree. I was so tired. It was for you. We logged warnings and errors.'), []);
  assert.deepEqual(labels('Still, I agree. So I went. For we are ready.'), [
    ['Still', 'Concession'], ['So', 'Result'], ['For', 'Reason'],
  ]);
  const r = rows('The logger records warnings and errors because they help diagnose failures.', 60);
  assert.equal(r[0].plain, 'The logger records warnings and errors');
  assert.match(r[1].plain, /^because /);
  assert.ok(r[1].indent > r[0].indent);
});

test('first and then mark an explicit sequence without changing the layout', () => {
  const text = 'The examples are ordered by how much they change the reading layout: whole blocks and headings first, then line breaks and indentation, then inline colors and cues.';
  for (const width of [24, 56, 76, 400]) {
    assert.deepEqual(labels(text, width), [['first', 'Sequence'], ['then', 'Sequence'], ['then', 'Sequence']]);
  }
  assert.deepEqual(rows(text, 56).map(row => '  '.repeat(row.indent) + row.plain), [
    'The examples are ordered by how much they change the',
    '  reading layout:',
    '  whole blocks and headings first,',
    '  then line breaks and indentation,',
    '  then inline colors and cues.',
  ]);
  assert.deepEqual(labels('First, open the log and then check the timestamp.'), [
    ['First', 'Sequence'], ['then', 'Sequence'],
  ]);
  assert.deepEqual(labels('We lived there back then. At first, I stayed, then I left.'), []);
  assert.deepEqual(labels('So then we can proceed.'), [['So', 'Inference'], ['then', 'Inference']]);
});

test('causal for can introduce a noun subject without marking recipient phrases', () => {
  const verse = '15. Saul said, “They have brought them from the Amalekites, for the people spared the best of the sheep and of the oxen to sacrifice to the Lord your God, and the rest we have devoted to destruction.”';
  assert.deepEqual(labels(verse, 56).filter(([word]) => word === 'for'), [['for', 'Reason']]);
  assert.deepEqual(labels('We left, for the road was closed.'), [['for', 'Reason']]);
  assert.deepEqual(labels('He bought food for the people. For the people affected by the storm, we sent supplies.'), []);
});

test('phrase labels survive wrapping and do not change the selected words', () => {
  const text = 'We stayed a little longer so that everyone could finish their work.';
  const r = rows(text, 31);
  assert.equal(r.map(row => row.plain).join(' '), text);
  assert.deepEqual(labels(text, 31), [['so', 'Purpose / result'], ['that', 'Purpose / result']]);
  assert.deepEqual(labels('For this reason I stayed. Even though it was late, he stayed too.'), [
    ['For', 'Inference'], ['this', 'Inference'], ['reason', 'Inference'],
    ['Even', 'Concession'], ['though', 'Concession'],
  ]);
});

test('Naur-style prose marks addition inline and starts a new line at the result', () => {
  const text = 'Handing over the code is just shy of useless without also handing over the mental models of the domain and the code’s architecture, to the point where it would be better to receive only the understanding.';
  assert.match(rows(text, 56).find(row => row.plain.includes('also')).plain, /without also handing/);
  assert.match(rows(text, 56).find(row => row.plain.includes('to the point')).plain, /^to the point where/);
  assert.deepEqual(labels(text, 56), [
    ['also', 'Addition'], ...['to', 'the', 'point', 'where'].map(word => [word, 'Result']),
  ]);
  assert.deepEqual(labels('The value of which became clear much later.'), [
    ['of', 'Dependent clause'], ['which', 'Dependent clause'],
  ]);
});

test('output copy writes actual indentation and line breaks', async () => {
  const copied = [], clicks = new Map();
  let keydown;
  const start = source.indexOf('const toPlain ='), end = source.indexOf('out.addEventListener("click"', start);
  const keys = source.indexOf('const outputCommands =');
  vm.runInNewContext(source.slice(start, end) + source.slice(keys, source.indexOf('/* ---------- linking:', keys)), {
    dispatchOutputKey, clearPointerPreview() {},
    model: { rows: [{ indent: 0, plain: 'First line' }, { indent: 2, plain: 'Indented line' }, { indent: 1, plain: 'Next line' }] },
    out: {
      querySelectorAll: () => [{ dataset: { i: '1' } }, { dataset: { i: '2' } }],
      addEventListener: (_, fn) => { keydown = fn; },
    },
    $: id => ({ addEventListener: (_, fn) => { clicks.set(id, fn); } }),
    navigator: { clipboard: { writeText: async value => { copied.push(value); } } },
    toast() {},
  });
  await clicks.get('#copyOutputBtn')();
  await clicks.get('#copyHighlightedBtn')();
  keydown({ key: 'c', preventDefault() {} });
  keydown({ key: 'c', ctrlKey: true, preventDefault() { assert.fail('native copy intercepted'); } });
  assert.deepEqual(copied, ['First line\n    Indented line\n  Next line', '    Indented line\n  Next line', '    Indented line\n  Next line']);
});

test('mid-clause therefore gets a label without forcing a new clause line', () => {
  const r = rows('I therefore urge you to keep reading with patience and care.', 48);
  assert.match(r[0].plain, /^I therefore urge you/);
  assert.match(r[0].html, /title="Inference">therefore/);
});
