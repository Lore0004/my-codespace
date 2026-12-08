import { highlightParts, sentenceRows, sentences } from "./prose-engine.mjs";

// Browser-specific markup; the prose engine returns plain rows and marks.
const esc = (s) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

function paintParts(parts) {
  return parts.map(({ text, kind, relation }) => {
    const html = esc(text);
    return kind
      ? `<span class="${kind}"${relation ? ` title="${esc(relation)}"` : ""}>${html}</span>`
      : html;
  }).join("");
}

function paintProseRow(row, paint) {
  return paint(row.comment
    ? [{ text: row.text, kind: "c" }]
    : highlightParts(row.text, row.first, row.marks, row.offset));
}

const isListLine = (l) => /^\s*(?:[-*•‣▪◦]|\d{1,3}[.)])\s+\S/.test(l);

// Separate fenced blocks before trimming or splitting prose on blank lines.
function* markdownSections(text) {
  let prose = [],
    code,
    opener,
    fence;
  for (const line of text.split("\n")) {
    if (code) {
      const end = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
      if (end?.[0] === fence[0] && end.length >= fence.length) {
        yield {
          text: [opener, ...code, line].join("\n"),
          code,
          language: fenceLanguage(opener, fence),
        };
        code = undefined;
      } else code.push(line);
      continue;
    }
    const start = /^ {0,3}(`{3,}[^`]*|~{3,}.*)$/.exec(line)?.[1];
    if (!start) {
      prose.push(line);
      continue;
    }
    if (prose.length) yield { text: prose.join("\n") };
    prose = [];
    opener = line;
    fence = /^(`+|~+)/.exec(start)[0];
    code = [];
  }
  if (code)
    yield {
      text: [opener, ...code].join("\n"),
      code,
      language: fenceLanguage(opener, fence),
    };
  else if (prose.length) yield { text: prose.join("\n") };
}

const fenceLanguages = new Set([
  "zig", "c", "cpp", "csharp", "java", "rust", "go", "python", "ruby", "lua",
  "javascript", "typescript", "jsx", "tsx", "bash", "powershell",
  "markup", "css", "sql", "json", "yaml", "toml",
]);
const fenceAliases = new Map([
  ["js", "javascript"], ["ts", "typescript"], ["py", "python"], ["rb", "ruby"],
  ["rs", "rust"], ["sh", "bash"], ["shell", "bash"], ["zsh", "bash"],
  ["ps1", "powershell"], ["c++", "cpp"], ["cs", "csharp"], ["c#", "csharp"],
  ["html", "markup"], ["xml", "markup"], ["svg", "markup"], ["yml", "yaml"],
]);

function fenceLanguage(opener, fence) {
  const tag = opener
    .trimStart()
    .slice(fence.length)
    .trim()
    .split(/\s+/, 1)[0]
    .toLowerCase();
  return fenceAliases.get(tag) ?? (fenceLanguages.has(tag) ? tag : "");
}

// Unlike prose wrapping, keep every character so copying can rejoin the rows.
function* wrapCodeLine(line, width) {
  let start = 0;
  while (line.length - start > width) {
    let end = start + width;
    const space = line.slice(start, end).match(/\S[ \t]+(?!.*\S[ \t])/);
    if (space) end = start + space.index + space[0].length;
    else if (/[\uDC00-\uDFFF]/.test(line[end])) end--;
    yield line.slice(start, end);
    start = end;
  }
  yield line.slice(start);
}

// Returns rows: { para, indent, html, plain, kind }
export function reshape(input, maxLen) {
  const rows = [],
    sidText = [];
  let para = -1,
    sid = 0,
    explicitHeadingLevel = 0;
  const blocks = [...markdownSections(input.replace(/\r\n?/g, "\n"))].flatMap(
    ({ text, code, language }) =>
      code
        ? [{ text, code, language }]
        : text
            .split(/\n\s*\n/)
            .filter((b) => b.trim())
            .map((b) => ({ text: b })),
  );
  const listGroups = [],
    codeBlocks = [];
  const add = (r) => {
    if (r.paintBody) r.html = r.paintBody();
    rows.push(Object.assign({ sid }, r));
  };
  const stats = {
    paragraphs: 0,
    sentences: 0,
    words: (input.match(/\S+/g) || []).length,
  };

  for (const block of blocks) {
    if (block.code) {
      if (rows.length)
        add({ para: -1, indent: 0, html: "", plain: "", kind: "blank" });
      para++;
      stats.paragraphs++;
      sid++;
      sidText[sid] = block.text;
      const body = block.code.join("\n");
      const breaks = [];
      if (block.language && body && body.length <= 16000)
        codeBlocks.push({
          first: rows.length + 1,
          language: block.language,
          text: body,
          breaks,
        });
      let offset = 0;
      block.text.split("\n").forEach((line, i) => {
        // Only actual delimiters are muted; backticks in the code body aren't.
        const fence = i === 0 || i === block.code.length + 1;
        const parts = !fence && block.language
          ? wrapCodeLine(line, Math.max(8, maxLen))
          : [line];
        let continuation = false;
        for (const plain of parts) {
          if (continuation && body.length <= 16000) breaks.push(offset);
          const html = esc(plain);
          add({
            para, indent: 0, kind: "code", plain, continuation,
            html: fence
              ? html.replace(/^( {0,3})(`{3,}|~{3,})/, '$1<span class="fence-marker">$2</span>')
              : html,
          });
          continuation = true;
          if (!fence) offset += plain.length;
        }
        if (!fence) offset++;
      });
      continue;
    }
    const lines = block.text.split("\n").filter((l) => l.trim());
    // Group consecutive list lines. Only join prose lines that look hard-wrapped (a long line that
    // stops mid-sentence); short standalone lines (menus, bylines, dates) stay on their own line
    // inside the same paragraph instead of being glued into one run-on "sentence".
    const groups = [];
    const joinable = (prev) =>
      prev.length >= 40 && !/[.!?:;…"”)\]]$/.test(prev);
    for (const raw of lines) {
      const l = raw.trim();
      const kind = isListLine(l)
        ? "list"
        : /^#{1,6}\s/.test(l)
          ? "md-h"
          : "prose";
      const g = groups[groups.length - 1];
      if (kind === "prose" && g && g.kind === "prose" && joinable(g.last)) {
        g.text += " " + l;
        g.last = l;
      } else if (kind === "list" && g && g.kind === "list") g.items.push(raw);
      else
        groups.push({
          kind,
          text: l,
          items: [raw],
          last: l,
          cont: kind === "prose" && !!g && g.kind === "prose",
        });
    }
    for (const g of groups) {
      if (!g.cont) {
        if (rows.length)
          add({ para: -1, indent: 0, html: "", plain: "", kind: "blank" });
        para++;
        stats.paragraphs++;
      }
      const isHeading =
        g.kind === "md-h" ||
        (!g.cont &&
          groups.length === 1 &&
          g.kind === "prose" &&
          blocks.length > 1 &&
          g.text.length <= 70 &&
          !/[.!?,;:…"”)]$/.test(g.text) &&
          g.text.split(/\s+/).length <= 10);
      if (isHeading) {
        if (g.kind === "md-h")
          explicitHeadingLevel = /^#+/.exec(g.text)[0].length;
        const level = g.kind === "md-h"
          ? explicitHeadingLevel
          : Math.min(explicitHeadingLevel + 1, 6);
        const marker = "#".repeat(level);
        const t = g.text.replace(/^#{1,6}\s+/, "");
        sid++;
        sidText[sid] = t;
        add({
          para,
          indent: 0,
          kind: "heading",
          level,
          plain: marker + " " + t,
          body: t,
          paintBody: (paint = paintParts) => `<span class="h"><span class="hash" aria-hidden="true">${marker}</span> ${paint([{ text: t }])}</span>`,
        });
        continue;
      }
      if (g.kind === "list") {
        let group,
          groupColumn = Infinity;
        for (const raw of g.items) {
          let column = 0;
          for (const char of /^[ \t]*/.exec(raw)[0])
            column += char === "\t" ? 4 - (column % 4) : 1;
          const item = raw.replace(/^\s*(?:[-*•‣▪◦]|\d{1,3}[.)])\s+/, "");
          const marker = (raw.match(/^\s*(\d{1,3}[.)])/) || [, "-"])[1];
          sid++;
          sidText[sid] = item;
          // One chunk per top-level item, shared by every descendant.
          if (column <= groupColumn) {
            groupColumn = column;
            group = sid;
          }
          listGroups[sid] = group;
          const prefix = " ".repeat(column);
          const hanging = prefix + " ".repeat(marker.length + 1);
          const itemSentences = sentences(item);
          let first = true;
          for (const sentence of itemSentences) {
            for (const row of sentenceRows(sentence, Math.max(8, maxLen - hanging.length))) {
              const inset = "  ".repeat(row.depth);
              const leading = first ? prefix + `<span class="li">${esc(marker)}</span> ` : hanging + inset;
              add({
                para,
                indent: 0,
                kind: "list",
                plain: (first ? prefix + marker + " " : hanging + inset) + row.text,
                body: row.text,
                paintBody: (paint = paintParts) => leading + paintProseRow(row, paint),
              });
              first = false;
            }
          }
          stats.sentences += itemSentences.length;
        }
        continue;
      }
      for (const s of sentences(g.text)) {
        stats.sentences++;
        sid++;
        sidText[sid] = s;
        for (const row of sentenceRows(s, maxLen, { shapeShort: false })) {
          add({
            para,
            indent: row.depth,
            kind: row.comment ? "comment" : "prose",
            plain: row.text,
            body: row.text,
            paintBody: (paint = paintParts) => paintProseRow(row, paint),
          });
        }
      }
    }
  }
  return { rows, stats, sidText, listGroups, codeBlocks };
}

// Map each sentence back to its character range in the original input (whitespace-insensitive, in order).
export function locateSpans(src, texts, exact = false) {
  let norm = "";
  const map = [];
  let space = false;
  for (let i = 0; i < src.length; i++) {
    if (/\s/.test(src[i])) {
      if (!space && norm) {
        norm += " ";
        map.push(i);
      }
      space = true;
    } else {
      norm += src[i];
      map.push(i);
      space = false;
    }
  }
  const spans = [];
  let cur = 0;
  texts.forEach((t, sid) => {
    const n = (t || "").replace(/\s+/g, " ").trim();
    if (!n) return;
    let k = norm.indexOf(n, cur),
      len = n.length;
    if (k < 0 && !exact) {
      len = Math.min(24, n.length);
      k = norm.indexOf(n.slice(0, len), cur);
    }
    if (k < 0) return;
    spans[sid] = {
      start: map[k],
      end: map[Math.min(norm.length, k + len) - 1] + 1,
    };
    cur = k + len;
  });
  return spans;
}

const markdownRules = [
  [/^>[^\S\n]?/dgm, 0],
  [/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/dgm, 0],
];

const noInlineStyles = [];
function inlineMarkdown(text, keep, styles = noInlineStyles, depth = 0) {
  // Bounded inline subset, not a second document renderer. Code is opaque.
  if (depth >= 8) return keep(0, text.length, styles);
  const tokens = /(?<![\\`])(`+)([^`\n]+)\1(?!`)|(?<!\\)(!?)\[([^\]\n]+)\]\(([^\s()]*)\)|(?<![\\\w*_])(\*\*|__|\*|_|~~)(?!\s)(.+?)(?<!\s)\6(?![\w*_])/dg;
  let cursor = 0;
  for (const match of text.matchAll(tokens)) {
    const [from, to] = match.indices[0];
    keep(cursor, from, styles);
    if (match[1]) keep(...match.indices[2], [...styles, { kind: "code" }]);
    else if (match[4]) {
      const href = /^https?:\/\//i.test(match[5]) ? match[5] : "";
      const [start, end] = match.indices[4];
      if (match[3]) keep(start, end, styles);
      else {
        const next = href ? [...styles, { kind: "link", href }] : styles;
        inlineMarkdown(text.slice(start, end), (a, b, styles) => keep(start + a, start + b, styles), next, depth + 1);
      }
    } else {
      const kind = match[6] === "~~" ? "s" : match[6].length === 2 ? "strong" : "em";
      const [start, end] = match.indices[7];
      inlineMarkdown(text.slice(start, end), (a, b, styles) => keep(start + a, start + b, styles), [...styles, { kind }], depth + 1);
    }
    cursor = to;
  }
  keep(cursor, text.length, styles);
}

export function markdownForOutput(source, map = true, inlineOnly = false) {
  // The textarea supplies LF-normalized text. Keep mappings in source UTF-16 offsets.
  let base = inlineOnly ? 0 : /^---\n[\s\S]*?\n---\n/.exec(source)?.[0].length ?? 0;
  const parts = [],
    offsets = map ? [] : null,
    styles = new Map();
  for (const section of markdownSections(source.slice(base))) {
    if (parts.length && map) offsets.push(base - 1); // join separator
    let text = section.text;
    let positions = map
      ? Array.from({ length: text.length }, (_, i) => base + i)
      : null;
    base += text.length + 1;
    if (!section.code) {
      for (const [rule, group] of inlineOnly ? [] : markdownRules) {
        if (!rule.test(text)) continue;
        rule.lastIndex = 0;
        const pieces = [],
          kept = [];
        let cursor = 0;
        const keep = (from, to) => {
          pieces.push(text.slice(from, to));
          if (map) for (let i = from; i < to; i++) kept.push(positions[i]);
        };
        for (const match of text.matchAll(rule)) {
          const [from, to] = match.indices[0];
          keep(cursor, from);
          if (group) keep(...match.indices[group]);
          cursor = to;
        }
        keep(cursor, text.length);
        text = pieces.join("");
        positions = kept;
      }
      const pieces = [], kept = [];
      inlineMarkdown(text, (from, to, style) => {
        pieces.push(text.slice(from, to));
        if (map) for (let i = from; i < to; i++) {
          const position = positions[i];
          kept.push(position);
          if (style.length) styles.set(position, style);
        }
      });
      text = pieces.join("");
      positions = kept;
    }
    parts.push(text);
    if (map) for (const pos of positions) offsets.push(pos);
  }
  return { text: parts.join("\n"), offsets, styles };
}

function paintInlineRows(model, text, offsets, styles) {
  const groups = new Map();
  for (const row of model.rows) {
    if (!row.paintBody || !model.spans[row.sid]) continue;
    if (!groups.has(row.sid)) groups.set(row.sid, []);
    groups.get(row.sid).push(row);
  }
  for (const [sid, rows] of groups) {
    const { start, end } = model.spans[sid];
    const source = text.slice(start, end);
    const ranges = locateSpans(source, rows.map(row => row.body), true);
    rows.forEach((row, i) => {
      const range = ranges[i];
      if (!range) return;
      let pos = range.start;
      row.html = row.paintBody(parts => {
        let html = "", run = [], current;
        const flush = () => {
          if (!run.length) return;
          const stack = current ?? noInlineStyles;
          let content = stack.at(-1)?.kind === "code" ? esc(run.map(part => part.text).join("")) : paintParts(run);
          for (let i = stack.length - 1; i >= 0; i--) {
            const { kind, href } = stack[i];
            content = kind === "link"
              ? `<a class="prose-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${content}</a>`
              : `<${kind}>${content}</${kind}>`;
          }
          html += content;
          run = [];
        };
        for (const part of parts) {
          for (let j = 0; j < part.text.length; j++) {
            const char = part.text[j];
            const style = styles.get(offsets[start + pos]);
            if (/\s/.test(char)) {
              while (/\s/.test(source[pos] ?? "")) pos++;
            } else pos++;
            if (style !== current) { flush(); current = style; }
            const last = run.at(-1);
            if (last?.origin === part) last.text += char;
            else run.push({ ...part, origin: part, text: char });
          }
        }
        flush();
        return html;
      });
    });
  }
}
export const cleanMarkdown = (t) =>
  markdownForOutput(t.replace(/\r\n?/g, "\n"), false).text;

/** Build display rows and UTF-16 source spans without reading or changing UI state. */
export function buildDocument(src, width, markdownSource = false) {
  const { text, offsets, styles } = markdownSource || /[`*_\[~]/.test(src)
    ? markdownForOutput(src, true, !markdownSource)
    : { text: src };
  const model = reshape(text, width);
  model.spans = locateSpans(text, model.sidText);
  if (styles?.size) paintInlineRows(model, text, offsets, styles);
  if (offsets)
    model.spans = model.spans.map(
      (span) =>
        span && {
          start: offsets[span.start],
          end: offsets[span.end - 1] + 1,
        },
    );
  for (const row of model.rows) { delete row.paintBody; delete row.body; }
  return model;
}
