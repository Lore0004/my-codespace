import { createServer } from 'node:http';
import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { posix, resolve } from 'node:path';
import { isIPv4 } from 'node:net';
import { Defuddle } from 'defuddle/node';
import { JSDOM } from 'jsdom';
import ipaddr from 'ipaddr.js';

const MAX_HTML = 3 * 1024 * 1024;
const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/app.js', 'app.js'], ['/styles.css', 'styles.css'],
  ['/document-renderer.mjs', 'document-renderer.mjs'],
  ['/output-keymap.mjs', 'output-keymap.mjs'], ['/prose-engine.mjs', 'prose-engine.mjs'],
  ...['fonts/geist.woff2', 'fonts/jetbrains-mono.woff2', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs'].map(path => ['/' + path, path]),
]);
// Exact module endpoints for the lazy Markdown editor; no general node_modules serving.
const markdownModules = new Map([
  ['/markdown-editor.mjs', 'markdown-editor.mjs'],
]);
const markdownImports = new Map();
// Dependencies first: C before C++, markup and JavaScript before JSX, JSX and TypeScript before TSX.
const prismFiles = [
  'core', 'clike', 'markup', 'css', 'zig', 'c', 'cpp', 'csharp', 'java', 'rust',
  'go', 'python', 'ruby', 'lua', 'javascript', 'typescript', 'jsx', 'tsx',
  'bash', 'powershell', 'sql', 'json', 'yaml', 'toml',
].map(name => new URL(import.meta.resolve(`prismjs/components/prism-${name}.min.js`)));
let fenceModule;
function fenceModuleBytes() {
  // Run the pinned classic scripts in one module scope, without auto-scan or globals.
  return fenceModule ??= Promise.all([...prismFiles, new URL('fence-highlighter.mjs', import.meta.url)]
    .map(url => readFile(url, 'utf8')))
    .then(parts => Buffer.from('const window = undefined, self = undefined, global = undefined;\n' + parts.join('\n;\n')));
}
files.set('/fence-highlighter.mjs', 'fence-highlighter.mjs');
for (const name of [
  '@codemirror/state',
  '@codemirror/view',
  '@codemirror/language',
  '@codemirror/lang-markdown',
  '@codemirror/commands',
  '@codemirror/streamparser',
  '@codemirror/autocomplete',
  '@codemirror/lang-html',
  '@codemirror/lang-css',
  '@codemirror/lang-javascript',
  '@lezer/common',
  '@lezer/highlight',
  '@lezer/markdown',
  '@lezer/html',
  '@lezer/lr',
  '@lezer/css',
  '@lezer/javascript',
  '@marijn/find-cluster-break',
  'style-mod',
  'w3c-keyname',
  'crelt'
]) {
  const path = '/md-deps/' + name;
  markdownImports.set(name, path);
  markdownModules.set(path, import.meta.resolve(name));
}

function browserModule(source, dependency = path => path) {
  // These pinned modules use single-line static imports/re-exports.
  // Serve URL specifiers so the editor doesn't rely on inline import-map support.
  return source.replace(/^(\s*(?:import\s+(?:[^\r\n]*?\sfrom\s+)?|export\s+[^\r\n]*?\sfrom\s+))(['"])([^'"\r\n]+)\2/gm,
    (statement, prefix, quote, name) => markdownImports.has(name)
      ? prefix + quote + dependency(markdownImports.get(name)) + quote
      : statement);
}
// Emit the same browser assets without a running server or root-absolute imports.
export async function* pagesAssets() {
  for (const [route, file] of files) {
    if (route === '/') continue;
    if (route === '/fence-highlighter.mjs') yield [file, await fenceModuleBytes()];
    else if (route === '/index.html') {
      const html = await readFile(new URL(file, import.meta.url), 'utf8');
      yield [file, html
        .replace('id="openUrlBtn"', 'id="openUrlBtn" data-url-import="hosted"')
        .replace("connect-src 'self';", "connect-src 'self' https://defuddle.md;")];
    } else yield [file, await readFile(new URL(file, import.meta.url))];
  }
  const outputPath = route => route === '/markdown-editor.mjs' ? 'markdown-editor.mjs' : route.slice(1) + '.mjs';
  for (const [route, file] of markdownModules) {
    const target = outputPath(route);
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    yield [target, browserModule(source, path => {
      const rel = posix.relative(posix.dirname(target), outputPath(path));
      return rel.startsWith('../') ? rel : './' + rel;
    })];
  }
  for (const name of [...markdownImports.keys(), 'prismjs']) {
    const file = 'node_modules/' + name + '/LICENSE';
    yield ['licenses/' + name + '/LICENSE', await readFile(new URL(file, import.meta.url))];
  }
  for (const file of ['fonts/OFL.txt', 'fonts/JetBrainsMono-OFL.txt', 'vendor/pdfjs/LICENSE']) {
    yield [file, await readFile(new URL(file, import.meta.url))];
  }
}
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2' };

export function publicAddress(address) {
  const ip = ipaddr.process(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3));
}

function webURL(value, base) {
  if (typeof value !== 'string' || value.length > 4096) throw new Error('Enter a valid website URL.');
  const url = new URL(value, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) {
    throw new Error('Use a public HTTP(S) URL without credentials or a custom port.');
  }
  return url;
}

async function download(url, signal, remaining = 4) {
  signal.throwIfAborted();
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = (await lookup(hostname, { all: true })).filter(({ address }) => publicAddress(address));
  if (!addresses.length) throw new Error('Only public websites can be imported.');
  const pinned = addresses.find(entry => entry.family === 4) ?? addresses[0];
  const transport = url.protocol === 'https:' ? https : http;
  const response = await new Promise((resolve, reject) => {
    transport.get(url, {
      signal, agent: false, autoSelectFamily: false,
      // Validate once and connect only to the checked address, retaining the URL host for TLS.
      lookup: (_, options, callback) => options.all ? callback(null, [pinned]) : callback(null, pinned.address, pinned.family),
      headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'CodeShape local reader' },
    }, resolve).on('error', reject);
  });
  if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
    response.destroy();
    if (!remaining) throw new Error('The website redirected too many times.');
    return download(webURL(response.headers.location, url), signal, remaining - 1);
  }
  const contentType = response.headers['content-type'] || '';
  if (response.statusCode !== 200 || !/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType)) {
    response.destroy();
    throw new Error(`The website did not return an HTML page (HTTP ${response.statusCode}).`);
  }
  let total = 0;
  const chunks = [];
  for await (const chunk of response) {
    total += chunk.length;
    if (total > MAX_HTML) { response.destroy(); throw new Error('That webpage is too large to import.'); }
    chunks.push(chunk);
  }
  return { html: Buffer.concat(chunks), url, contentType };
}

export async function extractPage(html, url, contentType = 'text/html') {
  // JSDOM's defaults do not execute scripts or load subresources. No Defuddle network fallback.
  const dom = new JSDOM(html, { url: String(url), contentType });
  try {
    const result = await Defuddle(dom.window.document, String(url), { markdown: true, useAsync: false });
    const text = (result.content || '').trim();
    if (!text) throw new Error('Defuddle found no readable text on that page.');
    return { title: result.title || new URL(url).hostname, text: text.slice(0, 300000) };
  } finally {
    dom.window.close();
  }
}

export function createApp(port, lanHost) {
  if (lanHost !== undefined && (!isIPv4(lanHost) || ipaddr.parse(lanHost).range() !== 'private')) {
    throw new Error('LAN_HOST must be a private IPv4 address assigned to this computer.');
  }
  const hosts = new Set(lanHost ? [`${lanHost}:${port}`] : [`localhost:${port}`, `127.0.0.1:${port}`]);
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    if (!hosts.has(req.headers.host)) return send(403, { error: 'Use the local CodeShape address.' });
    const path = req.url.split('?')[0];
    if (path === '/api/import-url') {
      if (lanHost) return send(403, { error: 'URL import is disabled in LAN mode. Use the loopback server for URL imports.' });
      if (req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}` ||
          req.headers['content-type'] !== 'application/json') return send(403, { error: 'Use CodeShape to import URLs.' });
      let body = '';
      try {
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 8192) return send(413, { error: 'URL is too long.' });
        }
        const page = await download(webURL(JSON.parse(body).url), AbortSignal.timeout(12000));
        return send(200, await extractPage(page.html, page.url, page.contentType));
      } catch (error) {
        const message = error.name === 'TimeoutError' || error.name === 'AbortError'
          ? 'The website took too long to respond.'
          : error.code ? 'Could not reach that website.' : error.message;
        return send(422, { error: message });
      }
    }
    const moduleFile = markdownModules.get(path);
    const file = moduleFile ?? files.get(path);
    if (!file || !['GET', 'HEAD'].includes(req.method)) return send(404, { error: 'Not found.' });
    try {
      const url = new URL(file, import.meta.url);
      const bytes = path === '/fence-highlighter.mjs' ? await fenceModuleBytes()
        : moduleFile ? Buffer.from(browserModule(await readFile(url, 'utf8')))
        : await readFile(url);
      res.writeHead(200, { 'Content-Type': types[file.split('.').at(-1)], 'Content-Length': bytes.length });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch {
      send(404, { error: 'Not found.' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8765);
  const lanHost = process.env.LAN_HOST;
  createApp(port, lanHost).listen(port, lanHost ?? '127.0.0.1', () => {
    console.log(`CodeShape ${lanHost ? '(LAN, URL import disabled) ' : ''}at http://${lanHost ?? 'localhost'}:${port}/`);
  });
}
