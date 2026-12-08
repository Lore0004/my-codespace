const { test } = require('node:test');
const assert = require('node:assert/strict');

test('architecture lint rejects formatter environment access and inward dependencies', async () => {
  const { lintModule } = await import('./scripts/lint.mjs');
  assert.deepEqual(lintModule('document-renderer.mjs', 'import { sentences } from "./prose-engine.mjs";'), []);
  assert.match(lintModule('document-renderer.mjs', 'import "./app.js";')[0], /allowed public module/);
  assert.match(lintModule('prose-engine.mjs', 'document.querySelector("#out");')[0], /pure formatter/);
  assert.match(lintModule('app.js', 'const load = path => import(path);')[0], /literal path/);
  assert.match(lintModule('server.mjs', 'new Function("return 1");')[0], /dynamic source/);
});
