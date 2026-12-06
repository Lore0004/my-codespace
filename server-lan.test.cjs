const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');

test('LAN mode only accepts its configured host and cannot fetch URLs', async t => {
  const { createApp } = await import('./server.mjs');
  const address = '192.168.1.20';
  for (const invalid of ['0.0.0.0', '127.0.0.1', '8.8.8.8', 'localhost', '']) {
    assert.throws(() => createApp(0, invalid), /private IPv4/);
  }
  const server = createApp(0, address).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (host, path = '/', method = 'GET') => new Promise((resolve, reject) => {
    const headers = { Host: host + ':0', Origin: 'http://' + host + ':0', 'Content-Type': 'application/json' };
    const req = http.request({ host: '127.0.0.1', port: server.address().port, method, path, headers, agent: false }, async res => {
      try {
        const chunks = [];
        for await (const chunk of res) chunks.push(chunk);
        resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() });
      } catch (error) { reject(error); }
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal((await request(address)).status, 200);
  assert.equal((await request('localhost')).status, 403);
  const api = await request(address, '/api/import-url', 'POST');
  assert.equal(api.status, 403);
  assert.match(api.body, /disabled in LAN mode/);
});
