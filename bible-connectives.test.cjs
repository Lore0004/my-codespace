const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const verses = require('./fixtures/bible-verses.json');

const source = readFileSync(join(__dirname, 'app.js'), 'utf8');
const { reshape } = vm.runInNewContext(source.slice(0, source.indexOf('function locateSpans(')) + '\n({ reshape })');
const widths = [24, 56, 120, 400];
const purpose = 'so:Purpose / result|that:Purpose / result';
const verseCases = [
  // “and the rest we have devoted” coordinates a clause with a fronted object.
  ['1 Samuel 15:15', 'for:Reason|and:Addition'],
  ['Ephesians 4:1', 'therefore:Inference|which:Dependent clause'],
  ['Ephesians 4:14', purpose],
  ['Ephesians 4:25', 'Therefore:Inference|for:Reason'],
  ['Ephesians 4:28', 'but:Contrast|' + purpose],
  ['Ephesians 4:29', 'but:Contrast|who:Dependent clause'],
  ['Romans 5:1', 'Therefore:Inference|since:Reason / time'],
  ['Romans 6:14', 'For:Reason|since:Reason / time'],
  ['Romans 8:1', 'therefore:Inference|who:Dependent clause'],
  ['Romans 8:18', 'For:Reason'],
  ['Romans 8:24', 'For:Reason|For:Reason|who:Dependent clause'],
  ['Romans 8:25', 'But:Contrast|if:Condition'],
  ['Philippians 2:9', 'Therefore:Inference'],
  ['Philippians 2:12', 'Therefore:Inference|so:Result|but:Contrast'],
  ['Philippians 2:13', 'for:Reason|who:Dependent clause'],
  ['Galatians 5:17', 'For:Reason|and:Addition|for:Reason'],
  ['Galatians 6:9', 'for:Reason|if:Condition'],
  ['John 3:16', 'For:Reason|so:Degree / result|that:Degree / result|but:Contrast'],
  ['John 3:17', 'For:Reason|but:Contrast|in:Purpose|order:Purpose|that:Purpose'],
  ['John 11:6', 'So:Result|when:Dependent clause|where:Dependent clause'],
  ['Psalm 23:4', 'Even:Concession|though:Concession|for:Reason'],
  ['Genesis 3:12', 'whom:Dependent clause|and:Addition'],
];
const proseCases = [
  ['continuation, not concession', 'I still agree with you.', ''],
  ['concession between sentences', 'Still, I agree with you.', 'Still:Concession'],
  ['degree, not result', 'I was so tired that I went home.', ''],
  ['result introducing a clause', 'So I went home.', 'So:Result'],
  ['purpose introducing a clause', 'I left so that she could sleep.', purpose],
  ['multi-word purpose', 'I left in order to rest.', 'in:Purpose|order:Purpose|to:Purpose'],
  ['multi-word inference', 'For this reason I waited.', 'For:Inference|this:Inference|reason:Inference'],
  ['multi-word result', 'As a result we waited.', 'As:Result|a:Result|result:Result'],
  ['mid-clause inference', 'I therefore ask you to wait.', 'therefore:Inference'],
  ['noun coordination, not clause coordination', 'We track warnings and errors.', ''],
  ['clause coordination', 'We called and they answered.', 'and:Addition'],
  ['recipient, not reason', 'We bought food for the people.', ''],
  ['recipient at sentence start', 'For the people affected by the storm, we sent supplies.', ''],
  ['noun subject with auxiliary', 'We stopped, for the road was closed.', 'for:Reason'],
  ['noun subject with past verb', 'We stopped, for the guards blocked the road.', 'for:Reason'],
  ['condition', 'Stay here unless we call you.', 'unless:Condition'],
  ['temporal since with no clause', 'We have waited since Monday.', ''],
  ['contrast', 'We called, but they refused.', 'but:Contrast'],
  ['unambiguous quote with opening whitespace', 'She said, “ We stopped, for the road was closed.”', 'for:Reason'],
  ['recipient noun phrase without a predicate', 'For the people of this town, we brought food.', ''],
  ['recipient proper name without a predicate', 'For John and Mary, we brought food.', ''],
  ['reason with a fronted time phrase', 'We should prepare. For in a week or two, we have a booking.', 'For:Reason'],
  ['duration, not reason', 'For a week or two, we stayed indoors.', ''],
];

function assertLabels(text, width, expected) {
  const rows = reshape(text, width).rows;
  const actual = Array.from(rows).flatMap(row => Array.from(
    row.html.matchAll(/title="([^"]+)">([^<]+)</g), ([, role, word]) => `${word}:${role}`,
  ));
  assert.deepEqual(actual, expected ? expected.split('|') : [], `width ${width}`);
}

for (const [ref, expected] of verseCases) {
  test(`Bible: ${ref}`, () => {
    for (const width of widths) assertLabels(verses[ref], width, expected);
  });
}
for (const [name, text, expected] of proseCases) {
  test(`Prose: ${name}`, () => {
    for (const width of widths) assertLabels(text, width, expected);
  });
}
