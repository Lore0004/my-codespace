import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'acorn';

const boundaries = new Map([
  ['prose-engine.mjs', new Set()],
  ['document-renderer.mjs', new Set(['./prose-engine.mjs'])],
  ['output-keymap.mjs', new Set()],
  ['app.js', new Set(['./document-renderer.mjs', './output-keymap.mjs', './fence-highlighter.mjs', './markdown-editor.mjs', './vendor/pdfjs/pdf.min.mjs'])],
]);
const browserGlobals = new Set(['window', 'document', 'navigator', 'localStorage', 'matchMedia', 'process', 'fetch']);

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const child of value) walk(child, visit);
    else if (value && typeof value === 'object') walk(value, visit);
  }
}

export function lintModule(file, source) {
  const errors = [];
  const report = (node, message) => errors.push(`${file}:${node.loc.start.line}: ${message}`);
  let ast;
  try {
    ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  } catch (error) {
    return [`${file}: ${error.message}`];
  }
  const allowed = boundaries.get(file);
  walk(ast, node => {
    if (allowed && /^(?:Import(?:Declaration|Expression)|Export(?:Named|All)Declaration)$/.test(node.type) && node.source &&
        !allowed.has(node.source.value)) {
      report(node, 'Import from an allowed public module using a literal path; see AGENTS.md.');
    }
    if ((file === 'document-renderer.mjs' || file === 'prose-engine.mjs') &&
        node.type === 'Identifier' && browserGlobals.has(node.name)) {
      report(node, `${node.name} does not belong in a pure formatter; put environment access in the adapter.`);
    }
    if ((node.type === 'CallExpression' || node.type === 'NewExpression') &&
        node.callee.type === 'Identifier' && ['eval', 'Function'].includes(node.callee.name)) {
      report(node, 'Do not execute dynamic source; use an ordinary function or a data table.');
    }
  });
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  const files = (await readdir(root)).filter(name => /\.(?:js|mjs)$/.test(name)).sort();
  const errors = (await Promise.all(files.map(async file => lintModule(file, await readFile(new URL(file, root), 'utf8'))))).flat();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log(`CodeShape lint passed (${files.length} modules).`);
}
