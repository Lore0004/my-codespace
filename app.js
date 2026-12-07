/* ======================= the reshaper ======================= */
const SUBORD = new Set(
  "because since although though while whereas unless until if when whenever which who whom whose where before after once".split(
    " ",
  ),
);
const COORD = new Set("and but or so yet nor".split(" "));
// Longest phrases first. "Nested" controls indentation, independently of color.
const connectorPhrases = [
  ["to the point where", "Result", true],
  ["for this reason", "Inference"],
  ["as a result", "Result"],
  ["in order that", "Purpose", true],
  ["in order to", "Purpose", true],
  ["even though", "Concession", true],
  ["provided that", "Condition", true],
  ["so that", "Purpose / result", true],
  ["so then", "Inference"],
  ["of which", "Dependent clause", true],
];
const connectorWords = {
  therefore: "Inference",
  thus: "Inference",
  consequently: "Result",
  however: "Contrast",
  instead: "Contrast",
  rather: "Correction",
  nevertheless: "Concession",
  nonetheless: "Concession",
  otherwise: "Condition / consequence",
  moreover: "Addition",
  furthermore: "Addition",
  besides: "Addition",
};
const nestedWords = {
  because: "Reason",
  although: "Concession",
  though: "Concession",
  unless: "Condition",
  if: "Condition",
  whereas: "Contrast",
};
const subject = /^(?:i|you|he|she|it|we|they|this|that|these|those)$/;
const finiteCue =
  /^(?:am|is|are|was|were|be|have|has|had|do|does|did|can|could|may|might|must|shall|should|will|would|go|went|say|said|urge)$/;
const determiner =
  /^(?:the|a|an|my|your|our|their|his|her|its|this|that|these|those)$/;
const objectCue =
  /^(?:the|a|an|this|that|these|those|my|your|his|her|our|their|me|him|us|them|it|what)$/;
const wordOnly = /^[a-z]+$/;
const pastForm = /^[a-z]+ed$/;

// Look for evidence of a predicate, not just a noun after "for" or "and".
function hasFiniteClause(keys, words, start, fronted = false) {
  const first = keys[start] || "";
  const verbAt = (i, strongSubject = false) => {
    const verb = keys[i] || "",
      object = keys[i + 1] || "";
    return (
      finiteCue.test(verb) ||
      (pastForm.test(verb) && (strongSubject || objectCue.test(object))) ||
      (strongSubject &&
        objectCue.test(object) &&
        wordOnly.test(verb) &&
        !/^(?:in|on|at|of|to|for|from|by|with|as|after|before|near|like|and|or)$/.test(
          verb,
        ))
    );
  };
  if (subject.test(first) && verbAt(start + 1, true)) return true;
  if (
    fronted &&
    first === "who" &&
    (verbAt(start + 1, true) ||
      (/^[a-z]+s$/.test(keys[start + 1] || "") && keys[start + 2] === "for"))
  )
    return true;
  if (fronted && /^(?:in|on|at|after|before|through|by)$/.test(first)) {
    for (let i = start + 2; i <= start + 5 && keys[i]; i++) {
      if (subject.test(keys[i]) && verbAt(i + 1, true)) return true;
      if (/[;:.!?]$/.test(words[i])) break;
    }
  }

  if (!determiner.test(first)) {
    if (
      !wordOnly.test(first) ||
      /^(?:not|only|also|there|here|who|when|where|if)$/.test(first)
    )
      return false;
    const namedSubject = /^[A-Z][a-z]+$/.test(words[start] || "");
    return (
      verbAt(start + 1, namedSubject) ||
      (namedSubject && keys[start + 1] === "so" && verbAt(start + 2, true))
    );
  }
  // Permit a short noun phrase and one "of …" modifier. Stay inside the clause.
  let seenOf = false;
  for (let i = start + 2; i <= start + 6 && keys[i]; i++) {
    if (!wordOnly.test(keys[i - 1]) || /[,;:.!?]$/.test(words[i - 1])) break;
    if (verbAt(i)) return true;
    if (pastForm.test(keys[i])) break; // likely a modifier, e.g. "the people affected by …"
    if (keys[i] === "of" && !seenOf) seenOf = true;
    else if (
      /^(?:in|on|at|by|for|to|with|of|and|or|but|because|if|when)$/.test(
        keys[i],
      )
    )
      break;
  }
  return false;
}
const NEG = new Set(
  "not no never nor none nothing nobody nowhere cannot can't won't don't doesn't didn't isn't aren't wasn't weren't shouldn't wouldn't couldn't haven't hasn't hadn't without".split(
    " ",
  ),
);
const SOFT = new Set(
  "that to of in on for with about from into by as than like".split(" "),
);
const ABBR =
  /(?:\b(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|st|jr|sr|inc|ltd|co|approx|fig|no|vol|u\.s|a\.m|p\.m|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.)$/i;

const esc = (s) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const bare = (w) =>
  w
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^a-z]+|[^a-z']+$/g, "");

// Classify in source order before wrapping: a new display row is not a new sentence.
function connectiveMarks(text, sentenceStart = true) {
  const words = text.match(/\S+/g) || [];
  const keys = words.map(bare);
  const marks = [];
  let notOnly = false, sequenceStart = -1;
  for (let i = 0; i < words.length; i++) {
    const b = keys[i],
      next = keys[i + 1] || "",
      after = keys[i + 2] || "";
    const boundary =
      (i === 0 && sentenceStart) || /[,;:—–]$/.test(words[i - 1] || "");
    const comma = /,$/.test(words[i]);
    if (b === "not" && next === "only") notOnly = true;
    const clauseAhead = () =>
      (subject.test(next) && !!after) || hasFiniteClause(keys, words, i + 1);
    const phrase = connectorPhrases.find(([phrase]) => {
      const parts = phrase.split(" ");
      return parts.every(
        (part, j) =>
          keys[i + j] === part &&
          (j === parts.length - 1 || /^[a-z]+$/i.test(words[i + j])),
      );
    });
    if (phrase && keys[i + phrase[0].split(" ").length]) {
      const [label, relation, nested] = phrase,
        length = label.split(" ").length;
      for (let j = 0; j < length; j++)
        marks[i + j] = { relation, nested, head: j === 0 };
      i += length - 1;
      continue;
    }

    if (marks[i]) continue; // tail of an earlier discontinuous connective
    let relation,
      nested = false,
      breaks = true;
    if (b === "first" && next && (boundary || comma) &&
        !/^(?:at|the)$/.test(keys[i - 1] || "")) {
      sequenceStart = i;
    } else if (b === "then" && next && sequenceStart >= 0 &&
               (boundary || keys[i - 1] === "and")) {
      // Sequence is color only; existing punctuation still controls the layout.
      marks[sequenceStart] = { relation: "Sequence", nested: false, head: false };
      relation = "Sequence";
      breaks = false;
    } else if (b === "also" && next) {
      relation = "Addition";
      breaks = false;
    } else if (b === "still") {
      if (boundary && comma && next) relation = "Concession";
    } else if (b === "so") {
      if (
        boundary &&
        ((/^(?:if|when)$/.test(next) && hasFiniteClause(keys, words, i + 2)) ||
          (next === "now" && comma === false && /,$/.test(words[i + 1])))
      ) {
        relation = "Result";
      } else if (
        clauseAhead() &&
        !/^(?:much|many|very|few|little)$/.test(after)
      ) {
        relation = "Result";
      } else if (i > 0 && !boundary && pastForm.test(next)) {
        // "so loved … that he gave": the degree word stays with its verb.
        for (let j = i + 2; j < Math.min(i + 14, words.length); j++) {
          if (
            keys[j] === "that" &&
            /,$/.test(words[j - 1]) &&
            hasFiniteClause(keys, words, j + 1)
          ) {
            relation = "Degree / result";
            breaks = false;
            marks[j] = { relation, nested: true, head: true };
            break;
          }
          if (/[;:.!?]$/.test(words[j])) break;
        }
      }
    } else if (b === "for" && boundary) {
      if (hasFiniteClause(keys, words, i + 1, true)) relation = "Reason";
    } else if (COORD.has(b)) {
      const adversative = b === "but" || b === "yet";
      if (
        clauseAhead() ||
        (adversative && boundary && !!next) ||
        (b === "but" && notOnly && !!next)
      ) {
        relation =
          b === "but" || b === "yet"
            ? "Contrast"
            : b === "or" || b === "nor"
              ? "Alternative"
              : "Addition";
      }
      if (b === "but") notOnly = false;
    } else if (Object.hasOwn(connectorWords, b) && next) {
      if ((b !== "rather" && b !== "besides") || (boundary && comma)) {
        relation = connectorWords[b];
        // Mid-clause "I therefore urge you" signals inference without a line break.
        breaks = boundary || comma;
      }
    } else if (Object.hasOwn(nestedWords, b) && next) {
      relation = nestedWords[b];
      nested = true;
    } else if (b === "since" && clauseAhead()) {
      relation = "Reason / time";
      nested = true;
    } else if (SUBORD.has(b) && b !== "since" && next) {
      relation = "Dependent clause";
      nested = true;
    }
    if (relation) marks[i] = { relation, nested, head: breaks };
  }
  return marks;
}

function sentences(text) {
  const parts = text.split(/(?<=[.!?…]["”’')\]]*)\s+(?=["“‘(\[]?[A-Z0-9])/);
  const out = [];
  for (const p of parts) {
    if (
      out.length &&
      (ABBR.test(out[out.length - 1]) || /\b[A-Z]\.$/.test(out[out.length - 1]))
    )
      out[out.length - 1] += " " + p;
    else out.push(p);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

// Pull long parentheticals out as their own "comment" chunks. Matches the outermost balanced
// pair, so nested parentheses stay inside their parent comment; unmatched ones (1), :)) stay text.
function chunks(sentence) {
  // pair every ")" with the nearest open "(", then keep only pairs not inside another pair
  const pairs = [],
    stack = [];
  for (let i = 0; i < sentence.length; i++) {
    if (sentence[i] === "(") stack.push(i);
    else if (sentence[i] === ")" && stack.length)
      pairs.push([stack.pop(), i + 1]);
  }
  pairs.sort((x, y) => x[0] - y[0]);
  const groups = [];
  for (const pr of pairs)
    if (!groups.length || pr[0] >= groups[groups.length - 1][1])
      groups.push(pr);
  const res = [];
  let last = 0;
  for (const [a, b] of groups) {
    if (b - a - 2 < 14) continue; // short asides stay inline
    const before = sentence.slice(last, a).trim();
    if (before) res.push({ text: before, comment: false });
    res.push({ text: sentence.slice(a, b), comment: true });
    last = b;
  }
  const rest = sentence.slice(last).trim();
  if (rest) res.push({ text: rest, comment: false });
  // trailing punctuation that got stranded after a parenthetical rejoins the previous chunk
  return res.flatMap((c, i) =>
    !c.comment && /^[.,;:!?]+$/.test(c.text) && i
      ? ((res[i - 1].text += c.text), [])
      : [c],
  );
}

// Break one chunk into clause segments with an indent depth.
function clauses(text, marks) {
  const words = text.split(/\s+/).filter(Boolean);
  const segs = [];
  let cur = [],
    curLen = 0,
    depth = 0,
    nextDepth = 0;
  const total = text.length;
  let consumed = 0;
  const push = () => {
    if (cur.length) {
      segs.push({ text: cur.join(" "), depth });
      depth = nextDepth;
      cur = [];
      curLen = 0;
    }
  };
  words.forEach((w, i) => {
    const mark = marks[i],
      remaining = total - consumed;
    if (
      cur.length &&
      mark?.head &&
      curLen >= (COORD.has(bare(w)) && !mark.nested ? 24 : 14) &&
      remaining >= 14
    ) {
      nextDepth = mark.nested ? Math.min(depth + 1, 2) : 1;
      push();
    }
    cur.push(w);
    curLen += w.length + 1;
    consumed += w.length + 1;
    if (/[,;:]$|[—–]$/.test(w) && curLen >= 18 && total - consumed >= 12) {
      nextDepth = Math.max(depth, 1);
      push();
    } else if (w === "—" || w === "–") {
      nextDepth = Math.max(depth, 1);
      push();
    }
  });
  push();
  // merge tiny trailing bits back into their predecessor
  for (let i = segs.length - 1; i > 0; i--)
    if (segs[i].text.length < 10) {
      segs[i - 1].text += " " + segs[i].text;
      segs.splice(i, 1);
    }
  return segs;
}

// Greedy wrap that prefers to break before soft words (that, to, of…) near the edge.
function wrap(text, width) {
  if (text.length <= width) return [text];
  const words = text.split(" "),
    lines = [];
  let line = [];
  for (const w of words) {
    if (line.length && (line.join(" ") + " " + w).length > width) {
      let cut = line.length;
      for (let k = line.length - 1; k >= Math.max(1, line.length - 3); k--)
        if (SOFT.has(bare(line[k]))) {
          cut = k;
          break;
        }
      lines.push(line.slice(0, cut).join(" "));
      line = line.slice(cut);
    }
    line.push(w);
  }
  if (line.length) lines.push(line.join(" "));
  return lines;
}

function highlight(
  text,
  sentenceStart,
  marks = connectiveMarks(text, sentenceStart),
  offset = 0,
  quoted = false,
) {
  const words = [...text.matchAll(/\S+/g)];
  let index = 0;
  const tokens =
    /(https?:\/\/[^\s)]+)|(“[^”]{1,240}”|"[^"\n]{1,240}"|‘[^’]{1,240}’)|([$€£]?\d+(?:[.,:]\d+)*(?:%|k|K|m|M|bn|B|x|st|nd|rd|th|s)?)|([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'’\-]*\*?)|(\s+)|([^\sA-Za-zÀ-ÖØ-öø-ÿ0-9]+)/g;
  let html = "",
    first = sentenceStart,
    m;
  while ((m = tokens.exec(text))) {
    const [tok, url, str, num, word, ws, punct] = m;
    while (words[index + 1]?.index <= m.index) index++;
    if (quoted && !word) html += esc(tok);
    else if (url) html += `<span class="u">${esc(url)}</span>`;
    else if (str) {
      const inner = str.slice(1, -1);
      const skip = /^\s/.test(inner) ? 1 : 0;
      html += `<span class="s">${esc(str[0])}${highlight(inner, first, marks, offset + index + skip, true)}${esc(str.at(-1))}</span>`;
    } else if (num) html += `<span class="nu">${esc(num)}</span>`;
    else if (word) {
      const b = bare(word);
      const mark =
        b === bare(words[index]?.[0] || "") ? marks[offset + index] : undefined;
      let cls = "";
      if (quoted) cls = mark ? "k" : "";
      else if (NEG.has(b)) cls = "ng";
      else if (mark) cls = "k";
      else if (/^[A-Z]{2,}\*?$/.test(word.replace(/['’]s$/, ""))) cls = "ac";
      else if (/^[A-Z][a-z]/.test(word) && !first && word !== "I") cls = "ty";
      html += cls
        ? `<span class="${cls}"${mark ? ` title="${esc(mark.relation)}"` : ""}>${esc(word)}</span>`
        : esc(word);
    } else if (ws) html += ws;
    else if (punct) html += `<span class="p">${esc(punct)}</span>`;
    if (url || str || num || word) first = false; // opening quotes/brackets don't end "sentence start"
  }
  return html;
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
function reshape(input, maxLen) {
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
  const add = (r) => rows.push(Object.assign({ sid }, r));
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
          html: `<span class="h"><span class="hash" aria-hidden="true">${marker}</span> ${esc(t)}</span>`,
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
          const marks = connectiveMarks(item);
          let offset = 0;
          const prefix = " ".repeat(column);
          const hanging = prefix + " ".repeat(marker.length + 1);
          wrap(item, Math.max(8, maxLen - hanging.length)).forEach((ln, i) => {
            add({
              para,
              indent: 0,
              kind: "list",
              plain: (i ? hanging : prefix + marker + " ") + ln,
              html:
                (i
                  ? hanging
                  : prefix + `<span class="li">${esc(marker)}</span> `) +
                highlight(ln, i === 0, marks, offset),
            });
            offset += (ln.match(/\S+/g) || []).length;
          });
          stats.sentences++;
        }
        continue;
      }
      for (const s of sentences(g.text)) {
        stats.sentences++;
        sid++;
        sidText[sid] = s;
        if (s.length <= maxLen) {
          add({
            para,
            indent: 0,
            kind: "prose",
            plain: s,
            html: highlight(s, true),
          });
          continue;
        }
        let firstSeg = true,
          lastDepth = 0;
        for (const ch of chunks(s)) {
          if (ch.comment) {
            const d = Math.min(lastDepth + 1, 3);
            wrap(ch.text, maxLen - d * 2).forEach((ln) =>
              add({
                para,
                indent: d,
                kind: "comment",
                plain: ln,
                html: `<span class="c">${esc(ln)}</span>`,
              }),
            );
            continue;
          }
          const marks = connectiveMarks(ch.text, firstSeg);
          let offset = 0;
          for (const seg of clauses(ch.text, marks)) {
            const d = firstSeg ? 0 : Math.max(1, seg.depth);
            wrap(seg.text, maxLen - d * 2).forEach((ln, i) => {
              add({
                para,
                indent: d + (i ? 1 : 0),
                kind: "prose",
                plain: ln,
                html: highlight(ln, firstSeg && i === 0, marks, offset),
              });
              offset += (ln.match(/\S+/g) || []).length;
            });
            lastDepth = d;
            firstSeg = false;
          }
        }
      }
    }
  }
  return { rows, stats, sidText, listGroups, codeBlocks };
}

// Map each sentence back to its character range in the original input (whitespace-insensitive, in order).
function locateSpans(src, texts) {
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
    if (k < 0) {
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

/* ======================= the app ======================= */
import { ariaOutputKey, dispatchOutputKey, outputHints } from "./output-keymap.mjs";

const $ = (s) => document.querySelector(s);
for (const [i, { label, keys }] of outputHints.entries()) {
  const hint = $("#outputKeyHints");
  if (i) hint.append(" · ");
  keys.forEach((key, j) => {
    if (j) hint.append("/");
    const kbd = document.createElement("kbd");
    kbd.textContent = key;
    hint.append(kbd);
  });
  hint.append(" " + label);
}
const input = $("#input"),
  out = $("#out");
const KEY = "codeshape:v1";
const SAMPLE = `Why code is easier to read

Code is shaped for scanning. Every statement gets its own line, related ideas are indented together, and the important words (keywords, names, numbers) are colored so your eyes can find them in a fraction of a second. Prose does the opposite: it packs 120 words into a single gray block and asks you to hold the whole thing in working memory.

codeshape borrows the first trick and applies it to the second. Sentences become statements, clauses that start with "because" or "but" step in one level, and words like not and never are flagged in pink so you never miss the one word that flips a sentence's meaning.`;

const isSelfScrape = (t) =>
  /read prose like code/.test(t) &&
  /output\.prose/.test(t) &&
  /input\.txt/.test(t);
const state = Object.assign(
  {
    text: SAMPLE,
    inputMode: "txt",
    markdownSource: false,
    width: 56,
    focus: "off",
    center: false,
    size: "m",
    space: "normal",
    letters: "normal",
    theme: matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark",
  },
  JSON.parse(localStorage.getItem(KEY) || "{}"),
);
// Preserve the old saved boolean as the original, precise Focus mode.
state.focus =
  state.focus === true || state.focus === "chunk"
    ? "chunk"
    : state.focus === "block"
      ? "block"
      : "off";
const focusEnabled = () => state.focus !== "off";
// retire earlier versions of the sample if they're still saved
if (
  state.text &&
  (state.text.startsWith(
    "I have ADHD* and I noticed that reading large paragraphs",
  ) ||
    (state.text.startsWith("Why code is easier to read") &&
      state.text.includes("where an ADHD brain is weakest")) ||
    isSelfScrape(state.text))
)
  state.text = SAMPLE;
const folded = new Set();
const coarse = matchMedia("(pointer: coarse)");
let model = { rows: [], stats: {} },
  active = -1;

const save = () =>
  localStorage.setItem(
    KEY,
    JSON.stringify({
      text: input.value,
      inputMode: state.inputMode,
      markdownSource: state.markdownSource,
      width: state.width,
      focus: state.focus,
      center: state.center,
      theme: state.theme,
      size: state.size,
      space: state.space,
      letters: state.letters,
    }),
  );

// never shape wider than the pane can show without soft-wrapping
let charW = 0;
function fitWidth() {
  if (!charW) {
    const m = document.createElement("span");
    m.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    m.textContent = "000 ".repeat(25);
    out.append(m);
    charW = m.getBoundingClientRect().width / 100;
    m.remove();
  } // "000 " sample includes word spacing
  const gutter = out.querySelector(".row")
    ? parseFloat(
        getComputedStyle(out.querySelector(".row"))
          .gridTemplateColumns.split(" ")
          .slice(0, 2)
          .reduce((a, b) => a + parseFloat(b), 0),
      ) + 28
    : 106;
  return charW
    ? Math.max(24, Math.floor((out.clientWidth - gutter) / charW) - 1)
    : state.width;
}
let fenceHighlighter, fenceLoad;
function paintCodeBlocks() {
  if (!model.codeBlocks.length) return;
  if (!fenceHighlighter) {
    fenceLoad ||= import("./fence-highlighter.mjs")
      .then(({ highlightFence }) => {
        fenceHighlighter = highlightFence;
        paintCodeBlocks();
      })
      .catch((error) => console.warn("Code highlighting unavailable", error));
    return;
  }
  const cells = new Map(
    [...out.querySelectorAll(".code-row .t")].map((cell) => [
      Number(cell.parentElement.dataset.i),
      cell,
    ]),
  );
  for (const { first, language, text, breaks } of model.codeBlocks) {
    if (!cells.has(first)) continue;
    fenceHighlighter(language, text, breaks)?.forEach((html, i) => {
      const cell = cells.get(first + i);
      if (cell && html !== model.rows[first + i].html) cell.innerHTML = html;
    });
  }
}
const chev = `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5 6 7.5l3-3"/></svg>`;
function rowMarkup(rows, i) {
  const r = rows[i];
  const firstOfPara = r.para >= 0 && (i === 0 || rows[i - 1].para !== r.para);
  const multi = firstOfPara && rows[i + 1]?.para === r.para;
  return (
    `<div class="row${r.kind === "code" ? " code-row" : ""}${folded.has(r.para) && firstOfPara ? " folded" : ""}" data-i="${i}" data-p="${r.para}"${r.kind === "blank" ? "" : ` data-s="${r.sid}" data-chunk="${model.listGroups[r.sid] ?? r.sid}"`}${r.kind === "heading" ? ` role="heading" aria-level="${r.level}"` : ""}>` +
    `<span class="n">${i + 1}</span><span class="f">${multi ? `<button data-fold="${r.para}" aria-label="Fold paragraph">${chev}</button>` : ""}</span>` +
    `<span class="t">${"<span class='ind'></span>".repeat(r.indent)}${r.html}</span></div>`
  );
}
function foldPlaceholder(para, hidden) {
  return `<div class="row placeholder-row" data-p="${para}"><span class="n"></span><span class="f"></span><span class="t"><span class='ind'></span><button data-unfold="${para}">⋯ ${hidden} more line${hidden > 1 ? "s" : ""}</button></span></div>`;
}
let lastFit = 0;
function render() {
  lastFit = fitWidth();
  const src = input.value;
  const { text, offsets } = state.markdownSource
    ? markdownForOutput(src)
    : { text: src };
  model = reshape(text, Math.min(state.width, lastFit));
  model.spans = locateSpans(text, model.sidText);
  if (offsets)
    model.spans = model.spans.map(
      (span) =>
        span && {
          start: offsets[span.start],
          end: offsets[span.end - 1] + 1,
        },
    );
  linkedSid = -1;
  paintBackdrop(-1);
  const { rows, stats } = model;
  if (!rows.length) {
    out.innerHTML = `<div class="empty">// paste something on the left<br>// it shows up here, shaped like code</div>`;
    updateMeta();
    return;
  }
  let html = "";
  for (let i = 0; i < rows.length; i++) {
    const { para } = rows[i];
    html += rowMarkup(rows, i);
    if (para >= 0 && folded.has(para)) {
      const first = i;
      while (rows[i + 1]?.para === para) i++;
      if (i > first) html += foldPlaceholder(para, i - first);
    }
  }
  out.innerHTML = html;
  paintCodeBlocks();
  setActive(Math.min(active, rows.length - 1), false);
  if (state.center) {
    focusPadding();
    centerActiveLine();
  }
  updateMeta();
}

function updateMeta() {
  const s = model.stats || {},
    chars = input.value.length;
  $("#emptyIn").hidden = chars > 0;
  input.parentElement.classList.toggle("is-empty", chars === 0);
  $("#inMeta").textContent = chars
    ? `${(s.words || 0).toLocaleString()} words`
    : "";
  const lines = model.rows.length;
  $("#outMeta").textContent = lines ? `${lines} lines` : "";
  const mins = Math.max(1, Math.round((s.words || 0) / 230));
  $("#status").innerHTML = lines
    ? `<span class="hide-sm">${s.paragraphs} ¶</span><span class="hide-sm">${s.sentences} sentences</span><span>~${mins} min read</span>`
    : "";
}

function visibleRows() {
  return [...out.querySelectorAll(".row:not(.placeholder-row)")];
}
function outputChunkRows(sid) {
  if (state.focus === "block") {
    const row = model.rows.find((row) => row.sid === sid && row.para >= 0);
    if (row) return out.querySelectorAll(`.row[data-s][data-p="${row.para}"]`);
  }
  return out.querySelectorAll(
    `.row[data-chunk="${model.listGroups?.[sid] ?? sid}"]`,
  );
}
function setActive(i, scroll = true, smooth = false, scrollInput = scroll) {
  if (!smooth) cancelLineScroll();
  out
    .querySelectorAll(".row.active, .row.near, .row.stmt")
    .forEach((r) => r.classList.remove("active", "near", "stmt"));
  active = i;
  if (i < 0) return;
  const el = out.querySelector(`.row[data-i="${i}"]`);
  if (!el) return;
  el.classList.add("active");
  if (el.dataset.s)
    outputChunkRows(+el.dataset.s).forEach((r) => r.classList.add("stmt"));
  el.previousElementSibling?.classList.add("near");
  el.nextElementSibling?.classList.add("near");
  linkFromOutput(el.dataset.s, scrollInput);
  if (scroll) {
    if (state.center) return centerActiveLine(el, smooth);
    if (scrollFocus()) return placeOnLine(el, smooth);
    const top = el.offsetTop - out.offsetTop,
      h = out.clientHeight;
    if (top < out.scrollTop + 48 || top > out.scrollTop + h - 96)
      moveReadingScroll(top - h * 0.38, smooth);
  }
}

/* ---------- phone focus: the sentence on the reading line is the focused one ---------- */
// {{{

const readingLine = () => (state.center ? 1 / 3 : 0.4);
const scrollFocus = () => focusEnabled() && isPhone();
function readLineY() {
  return out.getBoundingClientRect().top + out.clientHeight * readingLine();
}
function placeOnLine(el, smooth = false) {
  const e = el.getBoundingClientRect();
  moveReadingScroll(out.scrollTop + e.top + e.height / 2 - readLineY(), smooth);
}
function rowAtLine() {
  const r = out.getBoundingClientRect();
  const hit = document.elementFromPoint(
    r.left + Math.min(r.width - 10, 90),
    readLineY(),
  );
  const row = hit && hit.closest(".row");
  return row &&
    out.contains(row) &&
    !row.classList.contains("placeholder-row") &&
    row.dataset.s
    ? row
    : null;
}
// room above and below so the first and last sentences can reach the line
function focusPadding() {
  if (state.center || scrollFocus()) {
    const h = out.clientHeight,
      rh = parseFloat(getComputedStyle(out).lineHeight) || 24;
    const line = readingLine();
    out.style.paddingTop = Math.max(0, Math.round(h * line - rh / 2)) + "px";
    out.style.paddingBottom =
      Math.max(0, Math.round(h * (1 - line) - rh / 2)) + "px";
  } else {
    out.style.paddingTop = "";
    out.style.paddingBottom = "";
  }
}
let lineRaf = 0;
let centeredScrollTop;
let lineScrollFrame = 0;
const reduceLineMotion = matchMedia("(prefers-reduced-motion: reduce)");
function cancelLineScroll() {
  if (lineScrollFrame) cancelAnimationFrame(lineScrollFrame);
  lineScrollFrame = 0;
}
function moveReadingScroll(top, smooth, duration = 120) {
  cancelLineScroll();
  const from = out.scrollTop;
  if (!smooth || reduceLineMotion.matches) {
    out.scrollTop = top;
    return;
  }
  const to = Math.max(0, Math.min(top, out.scrollHeight - out.clientHeight));
  if (Math.abs(to - from) < 1) return;
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    out.scrollTop = from + (to - from) * (1 - (1 - t) ** 3);
    centeredScrollTop = scrollFocus() ? out.scrollTop : undefined;
    lineScrollFrame = t < 1 ? requestAnimationFrame(tick) : 0;
  };
  lineScrollFrame = requestAnimationFrame(tick);
}
out.addEventListener("wheel", cancelLineScroll, { passive: true });
out.addEventListener("pointerdown", cancelLineScroll, { passive: true });
out.addEventListener(
  "scroll",
  () => {
    if (!scrollFocus() || lineRaf) return;
    lineRaf = requestAnimationFrame(() => {
      lineRaf = 0;
      // Don't let the phone reading line undo explicit centering.
      if (lineScrollFrame || out.scrollTop === centeredScrollTop) return;
      centeredScrollTop = undefined;
      const row = rowAtLine();
      if (row && +row.dataset.i !== active) setActive(+row.dataset.i, false);
    });
  },
  { passive: true },
);
addEventListener("resize", () => {
  if (state.center || scrollFocus()) {
    focusPadding();
    const a = out.querySelector(".row.active");
    if (state.center) centerActiveLine(a);
    else if (a) placeOnLine(a);
  }
});
function step(dir, smooth = false) {
  const current = active >= 0 ? out.querySelector(".row.active") : null;
  const sibling =
    current && dir < 0 ? "previousElementSibling" : "nextElementSibling";
  let row = current
    ? dir === 0
      ? current
      : current[sibling]
    : out.firstElementChild;
  while (row && !model.rows[+row.dataset.i]?.plain.trim()) row = row[sibling];
  if (row) setActive(+row.dataset.i, true, smooth);
}
function centerActiveLine(
  row = out.querySelector(".row.active"),
  smooth = false,
) {
  if (!row) return;
  const rect = row.getBoundingClientRect();
  moveReadingScroll(
    out.scrollTop +
      rect.top +
      rect.height / 2 -
      (state.center ? readLineY() : out.getBoundingClientRect().top + out.clientHeight / 2),
    smooth,
  );
  centeredScrollTop = scrollFocus() ? out.scrollTop : undefined;
}
function toggleCenterMode() {
  const row = out.querySelector(".row.active");
  const top = row?.getBoundingClientRect().top;
  state.center = !state.center;
  focusPadding();
  if (state.center) centerActiveLine(row);
  else if (row) out.scrollTop += row.getBoundingClientRect().top - top;
  save();
  toast(state.center ? "Follow at one-third on" : "Follow at one-third off");
}
// Ctrl-D/U then zz: move half a viewport, then align to the reading position.
function stepHalfPage(dir) {
  const rows = visibleRows().filter((r) =>
    r.querySelector(".t").textContent.trim(),
  );
  if (!rows.length) return;
  const center = (row) => {
    const rect = row.getBoundingClientRect();
    return rect.top + rect.height / 2;
  };
  const paneCenter = () =>
    out.getBoundingClientRect().top + out.clientHeight / 2;
  const nearest = (candidates, y) =>
    candidates.reduce((best, row) =>
      Math.abs(center(row) - y) < Math.abs(center(best) - y) ? row : best,
    );
  const anchor =
    rows.find((r) => +r.dataset.i === active) ?? nearest(rows, paneCenter());
  const i = rows.indexOf(anchor);
  const candidates = dir > 0 ? rows.slice(i + 1) : rows.slice(0, i);
  const target = candidates.length
    ? nearest(candidates, center(anchor) + (dir * out.clientHeight) / 2)
    : anchor;
  setActive(+target.dataset.i, false, true, true);
  // Honor persistent follow and phone Focus; otherwise center the target.
  const phoneFocus = scrollFocus();
  const y = state.center || phoneFocus ? readLineY() : paneCenter();
  moveReadingScroll(out.scrollTop + center(target) - y, true, 180);
  if (phoneFocus && !lineScrollFrame) centeredScrollTop = out.scrollTop;
}
// Jump by the same unit the current focus mode highlights.
function stepFocusChunk(dir, smooth = false) {
  const rows = visibleRows().filter(
    (r) => r.dataset.chunk && r.querySelector(".t").textContent.trim(),
  );
  const key = state.focus === "block" ? "p" : "chunk";
  const chunks = rows.filter(
    (r, i) => i === 0 || r.dataset[key] !== rows[i - 1].dataset[key],
  );
  const chunk = rows.find((r) => +r.dataset.i === active)?.dataset[key];
  const index = chunks.findIndex((r) => r.dataset[key] === chunk);
  const next = chunks[index < 0 ? 0 : index + dir];
  if (next) setActive(+next.dataset.i, true, smooth);
}
function toggleFold(p) {
  const first = out.querySelector(`.row[data-p="${p}"]`);
  if (!first?.dataset.i) return;
  const i = +first.dataset.i;
  const { rows } = model;
  let end = i + 1;
  while (rows[end]?.para === p) end++;
  if (end === i + 1) return;
  cancelLineScroll();
  if (folded.delete(p)) {
    const placeholder = first.nextElementSibling;
    const returnFocus = placeholder.contains(document.activeElement);
    placeholder.remove();
    let html = "";
    for (let j = i + 1; j < end; j++) html += rowMarkup(rows, j);
    first.insertAdjacentHTML("afterend", html);
    if (rows[i].kind === "code") paintCodeBlocks();
    if (returnFocus) out.focus({ preventScroll: true });
  } else {
    folded.add(p);
    while (first.nextElementSibling?.dataset.p === String(p))
      first.nextElementSibling.remove();
    first.insertAdjacentHTML("afterend", foldPlaceholder(p, end - i - 1));
  }
  first.classList.toggle("folded", folded.has(p));
  if (active >= 0) linkedSid = -1;
  setActive(active > i && active < end && folded.has(p) ? i : active, false);
}
// }}}

/* ---------- wiring ---------- */
input.value = state.text;
const inputMode = $("#inputMode");
const markdownHost = $("#markdownEditor");
let markdownEditor,
  markdownModule,
  modeRequest = 0;

async function setInputMode(mode) {
  const request = ++modeRequest;
  if (mode === "txt") {
    if (markdownEditor) {
      const { anchor, head } = markdownEditor.selection;
      markdownEditor.destroy();
      markdownEditor = undefined;
      markdownHost.hidden = true;
      input.hidden = backdrop.hidden = false;
      input.setSelectionRange(
        Math.min(anchor, head),
        Math.max(anchor, head),
        anchor > head ? "backward" : "forward",
      );
      paintBackdrop(linkedSid);
    }
    state.inputMode = "txt";
    save();
    return;
  }
  if (markdownEditor) return;
  try {
    markdownModule ||= import("./markdown-editor.mjs");
    const { createMarkdownEditor } = await markdownModule;
    if (request !== modeRequest) return;
    const {
      selectionStart: start,
      selectionEnd: end,
      selectionDirection,
    } = input;
    const backward = selectionDirection === "backward";
    markdownHost.hidden = false;
    markdownEditor = createMarkdownEditor({
      parent: markdownHost,
      text: input.value,
      anchor: backward ? end : start,
      head: backward ? start : end,
      onEdit(text) {
        input.value = text;
        queueInputRender();
      },
      onSelect(pos) {
        const editor = markdownEditor;
        requestAnimationFrame(() => {
          if (editor && editor === markdownEditor) linkFromInput(pos);
        });
      },
      onPaste: jumpAfterPaste,
    });
    input.hidden = backdrop.hidden = true;
    state.inputMode = "md";
    state.markdownSource = true;
    render();
    save();
  } catch (error) {
    markdownModule = undefined;
    if (request !== modeRequest) return;
    markdownEditor?.destroy();
    markdownEditor = undefined;
    markdownHost.hidden = true;
    input.hidden = backdrop.hidden = false;
    inputMode.value = state.inputMode = "txt";
    save();
    console.warn(error);
    toast(
      "Couldn't load Markdown Live Preview. The TXT editor is still available.",
      true,
    );
  }
}
inputMode.addEventListener("change", () => void setInputMode(inputMode.value));

function replaceInput(text, markdown = false) {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  input.value = text;
  state.markdownSource = markdown || state.inputMode === "md";
  markdownEditor?.replace(input.value);
}
function focusInput() {
  (markdownEditor || input).focus();
}
const inputHasFocus = () =>
  document.activeElement === input ||
  (markdownEditor && markdownHost.contains(document.activeElement));

const themeSelect = $("#themeSelect");
if (![...themeSelect.options].some((option) => option.value === state.theme))
  state.theme = "dark";
themeSelect.value = state.theme;
document.documentElement.dataset.theme = state.theme;

let raf = 0;
function queueInputRender() {
  finishDocumentRead(documentSource);
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    raf = 0;
    folded.clear();
    render();
    save();
  });
}
input.addEventListener("input", queueInputRender);

const widthBtns = document.querySelectorAll(".seg button[data-w]");
widthBtns.forEach((b) => {
  b.setAttribute("aria-pressed", String(+b.dataset.w === state.width));
  b.addEventListener("click", () => {
    state.width = +b.dataset.w;
    widthBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    render();
    save();
  });
});

const focusBtn = $("#focusBtn");
let focusHinted = false;
function toggleFocus(mode, fromUser) {
  setFocus(state.focus === mode ? "off" : mode, fromUser);
}
function setFocus(mode, fromUser) {
  const on = mode !== "off";
  const changed = state.focus !== mode;
  const switching = on && focusEnabled() && changed;
  const phone = isPhone();
  // phone: start from whatever you're reading now, and keep it in place when leaving
  const anchor =
    phone && !switching
      ? on
        ? rowAtLineLoose()
        : out.querySelector(".row.active")
      : null;
  const anchorY = anchor ? anchor.getBoundingClientRect().top : 0;
  state.focus = mode;
  out.dataset.focus = mode;
  focusBtn.setAttribute("aria-pressed", String(on));
  $("#mFocus").setAttribute("aria-pressed", String(on));
  out.classList.toggle("focus", on);
  if (changed && !(phone && anchor && on)) {
    setActive(active, false);
    markRows(linkedSid);
  }
  if (phone && !switching) {
    focusPadding();
    if (on) {
      if (anchor) setActive(+anchor.dataset.i, false);
      else if (active < 0) step(0);
      const a = out.querySelector(".row.active");
      if (a) placeOnLine(a);
    } else if (anchor)
      out.scrollTop += anchor.getBoundingClientRect().top - anchorY;
  } else if (on && active < 0) step(0);
  if (on && fromUser && coarse.matches && !focusHinted) {
    focusHinted = true;
    toast("Scroll to move the focus");
  }
  save();
}
// before focus padding exists: the first sentence row at (or nearest below) the reading line
function rowAtLineLoose() {
  const hit = rowAtLine();
  if (hit) return hit;
  const y = readLineY();
  return (
    [...out.querySelectorAll(".row[data-s]")].find(
      (r) => r.getBoundingClientRect().bottom > y,
    ) || null
  );
}
function toggleFocusButton() {
  setFocus(focusEnabled() ? "off" : "chunk", true);
}
focusBtn.addEventListener("click", toggleFocusButton);

themeSelect.addEventListener("change", () => {
  state.theme = themeSelect.value;
  document.documentElement.dataset.theme = state.theme;
  save();
});
$("#clearBtn").addEventListener("click", () => {
  finishDocumentRead(documentSource);
  replaceInput("");
  $("#inName").textContent = "";
  folded.clear();
  render();
  save();
  focusInput();
});

const toPlain = (rows = model.rows) =>
  rows.map((r, i) => (i && !r.continuation ? "\n" : "") + "  ".repeat(r.indent) + r.plain).join("");

async function copyOutput(text, message) {
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast("Could not copy formatted text.", true);
  }
}

function copyHighlighted() {
  const rows = Array.from(
    out.querySelectorAll(".row.stmt[data-i]"),
    (row) => model.rows[Number(row.dataset.i)],
  );
  if (!rows.length) return toast("Select an output line first.", true);
  return copyOutput(toPlain(rows), "Copied highlighted text with indentation.");
}

$("#copyOutputBtn").addEventListener("click", () =>
  copyOutput(toPlain(), "Copied formatted text with indentation."),
);
$("#copyHighlightedBtn").addEventListener("click", copyHighlighted);

function hasOutputSelection() {
  const selection = window.getSelection();
  return (
    !!selection && !selection.isCollapsed && selection.containsNode(out, true)
  );
}

out.addEventListener("click", (e) => {
  const f = e.target.closest("[data-fold]"),
    u = e.target.closest("[data-unfold]");
  if (f) return toggleFold(+f.dataset.fold);
  if (u) return toggleFold(+u.dataset.unfold);
  if (hasOutputSelection()) return;
  if (focusEnabled() && coarse.matches) {
    const r = out.getBoundingClientRect(),
      y = (e.clientY - r.top) / r.height;
    if (y < 0.3) return step(-1);
    if (y > 0.7) return step(1);
  }
  const row = e.target.closest(".row:not(.placeholder-row)");
  if (row) {
    setActive(+row.dataset.i, false);
    if (state.center) centerActiveLine(row);
    linkFromOutput(row.dataset.s, true, true);
    const sid = row.dataset.s;
    if (sid && isPhone())
      showJump("\u2190 Show in text", () => {
        setView("text");
        linkFromOutput(sid, true, true);
      });
  }
});
// Scrolling can change the hovered row without the mouse moving.
let pointerX, pointerY;
out.addEventListener("pointerenter", (e) => {
  if (e.pointerType === "mouse") {
    pointerX = e.screenX;
    pointerY = e.screenY;
  }
});
function clearPointerPreview() {
  if (!out.classList.contains("pointer-preview")) return;
  out.classList.remove("pointer-preview");
  const row = out.querySelector(".row.active");
  linkFromOutput(row ? row.dataset.s : -1, false);
}
out.addEventListener("pointerleave", clearPointerPreview);
out.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  if (e.screenX === pointerX && e.screenY === pointerY) return;
  pointerX = e.screenX;
  pointerY = e.screenY;
  if (e.buttons || hasOutputSelection()) return;
  const row = e.target.closest(".row:not(.placeholder-row)");
  if (!row) return;
  out.classList.add("pointer-preview");
  if (focusEnabled() && !state.center && +row.dataset.i !== active &&
      row.querySelector(".t").textContent.trim())
    setActive(+row.dataset.i, false);
  else if (row.dataset.s) linkFromOutput(row.dataset.s, false);
});
out.addEventListener("focus", () => document.body.classList.add("out-focused"));
out.addEventListener("blur", () =>
  document.body.classList.remove("out-focused"),
);
const outputCommands = {
  nextHighlight: () => stepFocusChunk(1, true),
  previousHighlight: () => stepFocusChunk(-1),
  nextLineSmooth: () => step(1, true),
  previousLineSmooth: () => step(-1, true),
  nextLine: () => step(1),
  previousLine: () => step(-1),
  spaceDown: () => step(1, true),
  spaceUp: () => step(-1, true),
  halfPageDown: () => stepHalfPage(1),
  halfPageUp: () => stepHalfPage(-1),
  centerLine: () => centerActiveLine(),
  toggleAlwaysCenter: () => toggleCenterMode(),
  copyHighlight: () => copyHighlighted(),
  toggleBlockFocus: () => toggleFocus("block"),
  toggleChunkFocus: () => toggleFocus("chunk"),
  toggleZen: () => toggleSoloOutput(),
  exitFocus: () => {
    if (!focusEnabled()) return false;
    setFocus("off");
  },
  toggleFold: () => {
    if (active < 0) return false;
    const para = model.rows[active]?.para;
    if (para >= 0) toggleFold(para);
  },
  firstLine: () => {
    active = -1;
    step(0);
  },
  lastLine: () => {
    const last = visibleRows().at(-1);
    if (last) setActive(+last.dataset.i);
  },
};
out.addEventListener("keydown", (event) => {
  if (dispatchOutputKey(event, out, outputCommands)) clearPointerPreview();
});

/* ---------- linking: output line <-> input sentence ---------- */
const backdrop = $("#backdrop");
let linkedSid = -1,
  backdropNodes,
  backdropText,
  backdropSpan;
function paintBackdrop(sid) {
  if (soloOutput) return null;
  const span = model.spans?.[sid];
  if (markdownEditor) {
    markdownEditor.highlight(span, false);
    return null;
  }
  if (!backdropNodes) {
    backdropNodes = [
      document.createTextNode(""),
      document.createElement("mark"),
      document.createTextNode(""),
    ];
    backdrop.replaceChildren(...backdropNodes);
  }
  const [before, mark, after] = backdropNodes;
  const text = input.value;
  if (text !== backdropText || span !== backdropSpan) {
    before.data = span ? text.slice(0, span.start) : text + "\n";
    mark.textContent = span ? text.slice(span.start, span.end) : "";
    mark.hidden = !span;
    after.data = span ? text.slice(span.end) + "\n" : "";
    backdropText = text;
    backdropSpan = span;
  }
  backdrop.scrollTop = input.scrollTop;
  return span ? mark : null;
}
function markRows(sid) {
  out
    .querySelectorAll(".row.linked")
    .forEach((r) => r.classList.remove("linked"));
  if (sid >= 0) outputChunkRows(sid).forEach((r) => r.classList.add("linked"));
}
function linkFromOutput(sid, scrollInput, force) {
  sid = sid === undefined || sid === null || sid === "" ? -1 : +sid;
  if (sid === linkedSid && !force) return;
  linkedSid = sid;
  markRows(sid);
  if (soloOutput) return;
  if (markdownEditor) {
    markdownEditor.highlight(model.spans?.[sid], scrollInput);
    return;
  }
  const m = paintBackdrop(sid);
  if (m && scrollInput) {
    const top = m.offsetTop,
      h = input.clientHeight;
    if (top < input.scrollTop + 24 || top > input.scrollTop + h - 60) {
      input.scrollTop = Math.max(0, top - h * 0.35);
      backdrop.scrollTop = input.scrollTop;
    }
  }
}
function linkFromInput(pos = input.selectionStart) {
  const spans = model.spans || [];
  let sid = -1;
  for (let k = 0; k < spans.length; k++) {
    const sp = spans[k];
    if (sp && pos >= sp.start && pos <= sp.end) {
      sid = k;
      break;
    }
  }
  linkedSid = sid;
  markRows(sid);
  paintBackdrop(sid);
  const first = sid >= 0 && out.querySelector(`.row[data-s="${sid}"]`);
  if (first) {
    const top = first.offsetTop - out.offsetTop,
      h = out.clientHeight;
    if (top < out.scrollTop + 24 || top > out.scrollTop + h - 80)
      out.scrollTop = Math.max(0, top - h * 0.35);
  }
}
input.addEventListener("scroll", () => {
  backdrop.scrollTop = input.scrollTop;
});
input.addEventListener("click", () => linkFromInput());
input.addEventListener("keyup", (e) => {
  if (!e.metaKey && !e.ctrlKey) requestAnimationFrame(linkFromInput);
});

/* ---------- text size + line spacing ---------- */
const SIZES = { s: [12.5, 14], m: [13.5, 15.5], l: [15, 17], xl: [17, 19] }; // [output px, input px]
const SPACING = { compact: 0.86, normal: 1, relaxed: 1.24 };
// letter spacing, with word spacing widened in proportion (wider letters alone can slow reading)
const LETTERS = { normal: [0, 0], wide: [0.06, 0.18], wider: [0.12, 0.36] }; // [letter em, word em]
function applyText() {
  if (!SIZES[state.size]) state.size = "m";
  if (!SPACING[state.space]) state.space = "normal";
  if (!LETTERS[state.letters]) state.letters = "normal";
  const [o, i] = SIZES[state.size],
    k = SPACING[state.space],
    root = document.documentElement.style;
  root.setProperty("--out-fs", o + "px");
  root.setProperty("--row", Math.round(o * 1.78 * k) + "px");
  root.setProperty("--in-fs", i + "px");
  root.setProperty("--in-lh", (1.75 * k).toFixed(2));
  root.setProperty("--ls", LETTERS[state.letters][0] + "em");
  root.setProperty("--ws", LETTERS[state.letters][1] + "em");
  document
    .querySelectorAll("#lettersSeg button")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.letters === state.letters),
      ),
    );
  document
    .querySelectorAll("#sizeSeg button")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.size === state.size)),
    );
  document
    .querySelectorAll("#spaceSeg button")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.space === state.space)),
    );
  charW = 0;
}
document.querySelectorAll("#sizeSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    state.size = b.dataset.size;
    applyText();
    render();
    save();
  }),
);
document.querySelectorAll("#spaceSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    state.space = b.dataset.space;
    applyText();
    render();
    save();
  }),
);
document.querySelectorAll("#lettersSeg button").forEach((b) =>
  b.addEventListener("click", () => {
    state.letters = b.dataset.letters;
    applyText();
    render();
    save();
  }),
);

/* ---------- popovers ---------- */
let popover = { phase: "closed" };
function closePop(returnFocus) {
  if (popover.phase !== "open") return;
  const { panel, trigger } = popover;
  popover = { phase: "closed" };
  panel.hidden = true;
  trigger.setAttribute("aria-expanded", "false");
  if (returnFocus) trigger.focus();
}
function togglePop(pop, btn) {
  if (popover.panel === pop) return closePop(false);
  closePop(false);
  const r = btn.getBoundingClientRect(),
    up = r.top > innerHeight * 0.6;
  pop.style.top = up ? "auto" : r.bottom + 8 + "px";
  const anchorTop = (btn.closest(".mbar") || btn).getBoundingClientRect().top; // open above the whole bottom bar
  pop.style.bottom = up ? innerHeight - anchorTop + 8 + "px" : "auto";
  pop.style.right = Math.max(8, innerWidth - r.right) + "px";
  pop.style.setProperty("--origin", up ? "bottom right" : "top right");
  pop.hidden = false;
  btn.setAttribute("aria-expanded", "true");
  popover = { phase: "open", panel: pop, trigger: btn };
  pop.querySelector("button")?.focus({ preventScroll: true });
}
$("#textBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  togglePop($("#textPop"), e.currentTarget);
});
$("#mText").addEventListener("click", (e) => {
  e.stopPropagation();
  togglePop($("#textPop"), e.currentTarget);
});
$("#legendBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  togglePop($("#legendPop"), e.currentTarget);
});
document.addEventListener("click", (e) => {
  if (popover.phase === "open" && !popover.panel.contains(e.target))
    closePop(false);
});
document.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape" && popover.phase === "open") {
      e.stopPropagation();
      closePop(true);
    }
  },
  true,
);
addEventListener("resize", () => closePop(false));

/* ---------- getting text in: open / drop .txt, .md, PDF (all parsed on this device) ---------- */
const toastEl = $("#toast");
let toastT;
function toast(msg, err = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle("err", err);
  toastEl.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(
    () => toastEl.classList.remove("show"),
    err ? 4500 : 2600,
  );
}
const MAX_FILE = 25 * 1024 * 1024,
  MAX_CHARS = 300000;
const markdownRules = [
  [/!\[([^\]]*)\]\([^)]*\)/dg, 1], // images -> alt text
  [/\[([^\]]+)\]\([^)]*\)/dg, 1], // links -> text
  [/(\*\*|__)(.+?)\1/dg, 2], // bold
  [/`([^`\n]+)`/dg, 1], // inline code
  [/^>\s?/dgm, 0], // blockquotes
  [/^\s*([-*_])(\s*\1){2,}\s*$/dgm, 0], // horizontal rules
];

function markdownForOutput(source, map = true) {
  // The textarea supplies LF-normalized text. Keep mappings in source UTF-16 offsets.
  let base = /^---\n[\s\S]*?\n---\n/.exec(source)?.[0].length ?? 0;
  const parts = [],
    offsets = map ? [] : null;
  for (const section of markdownSections(source.slice(base))) {
    if (parts.length && map) offsets.push(base - 1); // join separator
    let text = section.text;
    let positions = map
      ? Array.from({ length: text.length }, (_, i) => base + i)
      : null;
    base += text.length + 1;
    if (!section.code) {
      for (const [rule, group] of markdownRules) {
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
    }
    parts.push(text);
    if (map) for (const pos of positions) offsets.push(pos);
  }
  return { text: parts.join("\n"), offsets };
}
const cleanMarkdown = (t) =>
  markdownForOutput(t.replace(/\r\n?/g, "\n"), false).text;

let pdfjsP;
async function pdfToText(file) {
  pdfjsP ||= import("./vendor/pdfjs/pdf.min.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL(
      "vendor/pdfjs/pdf.worker.min.mjs",
      location.href,
    ).href;
    return m;
  });
  const pdfjs = await pdfjsP;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
  });
  const pages = [];
  let pageCount;
  try {
    const doc = await task.promise;
    pageCount = doc.numPages;
    for (let p = 1; p <= Math.min(pageCount, 500); p++) {
      const page = await doc.getPage(p);
      const { items } = await page.getTextContent();
      const lines = [];
      let cur = null,
        prevEnd = 0;
      for (const it of items) {
        if (typeof it.str !== "string") continue;
        const x = it.transform[4],
          y = it.transform[5],
          h = Math.abs(it.transform[3]) || it.height || 10;
        if (!cur || Math.abs(cur.y - y) > h * 0.5) {
          cur = { y, h, text: "" };
          lines.push(cur);
          prevEnd = x;
        }
        if (
          cur.text &&
          it.str &&
          !/\s$/.test(cur.text) &&
          !/^\s/.test(it.str) &&
          x - prevEnd > h * 0.12
        )
          cur.text += " ";
        cur.text += it.str;
        prevEnd = x + (it.width || 0);
        if (it.hasEOL) cur = null;
      }
      pages.push(
        lines
          .map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() }))
          .filter((l) => l.text),
      );
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  // drop running headers/footers and bare page numbers
  const freq = new Map();
  pages.forEach((ls) =>
    new Set(ls.map((l) => l.text)).forEach((t) =>
      freq.set(t, (freq.get(t) || 0) + 1),
    ),
  );
  const repeated = (t) =>
    pages.length >= 3 &&
    t.length < 90 &&
    freq.get(t) >= Math.max(3, pages.length * 0.4);
  const paras = [];
  let para = "";
  const flush = () => {
    if (para.trim()) paras.push(para.trim());
    para = "";
  };
  for (const ls of pages) {
    const kept = ls.filter(
      (l) => !/^\d{1,4}$/.test(l.text) && !repeated(l.text),
    );
    const gaps = kept
      .slice(1)
      .map((l, i) => kept[i].y - l.y)
      .filter((g) => g > 0)
      .sort((a, b) => a - b);
    const base = gaps.length ? gaps[Math.floor(gaps.length * 0.25)] : 0; // normal line spacing (lower quartile)
    kept.forEach((l, i) => {
      const prev = kept[i - 1],
        gap = i ? prev.y - l.y : 0;
      const sizeChange =
        i && Math.abs(prev.h - l.h) > Math.min(prev.h, l.h) * 0.2; // headings vs body
      if (i && ((base && gap > base * 1.35) || gap < 0 || sizeChange)) flush();
      if (para.endsWith("-") && /^[a-z]/.test(l.text))
        para = para.slice(0, -1) + l.text;
      else para += (para ? " " : "") + l.text;
    });
    if (/[.!?:]["”’)]?$/.test(para)) flush(); // a page that ends mid-sentence continues on the next
  }
  flush();
  return { text: paras.join("\n\n"), pageCount };
}

// Document source: idle → file/clipboard → idle. A newer user action supersedes the owner.
let documentSource = { phase: "idle" };
function beginDocumentRead(phase) {
  return (documentSource = { phase });
}
function finishDocumentRead(read) {
  if (documentSource === read) documentSource = { phase: "idle" };
}

async function openFile(file) {
  if (!file) return;
  const read = beginDocumentRead("file");
  try {
    await importFile(file, read);
  } finally {
    finishDocumentRead(read);
  }
}

async function importFile(file, read) {
  const name = file.name || "file",
    ext = ((name.match(/\.([a-z0-9]+)$/i) || [])[1] || "").toLowerCase();
  const isPdf = ext === "pdf" || file.type === "application/pdf";
  const isText =
    ["txt", "text", "md", "markdown"].includes(ext) ||
    /^text\//.test(file.type);
  if (!isPdf && !isText)
    return toast(`Can't open ${name}. Use a .txt, .md or PDF file.`, true);
  if (file.size > MAX_FILE)
    return toast(`${name} is too large (25 MB max).`, true);
  try {
    if (isPdf) toast(`Reading ${name}…`);
    const result = isPdf
      ? await pdfToText(file)
      : { text: await file.text(), pageCount: 0 };
    if (documentSource !== read) return;
    let { text } = result;
    const { pageCount } = result;
    const markdown = ["md", "markdown"].includes(ext);
    text = text.replace(/\r\n?/g, "\n");
    if (!markdown) text = text.trim();
    if (!text.trim())
      return toast(
        isPdf
          ? `${name} has no selectable text (scanned PDFs aren't supported).`
          : `${name} is empty.`,
        true,
      );
    let note = "";
    if (text.length > MAX_CHARS) {
      text = text.slice(0, MAX_CHARS);
      note = " · first 300k characters";
    }
    replaceInput(text, markdown);
    $("#inName").textContent = name;
    folded.clear();
    active = -1;
    input.scrollTop = 0;
    out.scrollTop = 0;
    render();
    save();
    if (isPhone()) setView("read");
    toast(
      `Opened ${name}${pageCount ? ` · ${pageCount} page${pageCount > 1 ? "s" : ""}` : ""}${note}`,
    );
  } catch (err) {
    if (documentSource !== read) return;
    console.warn(err);
    toast(`Couldn't read ${name}.`, true);
  }
}
const fileInput = $("#fileInput");
$("#openBtn").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  openFile(fileInput.files[0]);
  fileInput.value = "";
});
const dropEl = $("#drop");
let dragDepth = 0;
const hasFiles = (e) =>
  [...((e.dataTransfer && e.dataTransfer.types) || [])].includes("Files");
addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  dropEl.classList.add("show");
});
addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "copy";
});
addEventListener("dragleave", (e) => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) {
    dragDepth = 0;
    dropEl.classList.remove("show");
  }
});
addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropEl.classList.remove("show");
  openFile(e.dataTransfer.files[0]);
});

/* ---------- phone: one pane at a time (Text / Read) ---------- */
const phoneMQ = matchMedia("(max-width: 700px)");
const isPhone = () => phoneMQ.matches;
const mainEl = $("#main");
const panes = {
  text: $('section[aria-label="Input"]'),
  read: $('section[aria-label="Output"]'),
};
let view = "read",
  soloOutput = false;
function syncInert() {
  panes.text.inert = soloOutput || (isPhone() && view !== "text");
  panes.read.inert = !soloOutput && isPhone() && view !== "read";
}

const soloOutputBtn = $("#soloOutputBtn");
const replaceBtn = $("#replaceBtn");
function updateZenButton() {
  replaceBtn.hidden = !soloOutput;
  const shortcut = ariaOutputKey("toggleZen");
  soloOutputBtn.setAttribute("aria-keyshortcuts", shortcut);
  soloOutputBtn.setAttribute("aria-pressed", String(soloOutput));
  soloOutputBtn.title = `${soloOutput ? "Exit" : "Enter"} Zen mode (${shortcut})`;
}
updateZenButton();
function toggleSoloOutput() {
  // Keep the current sentence near the top if the width change rewraps the text.
  const bounds = out.getBoundingClientRect();
  const topRow = document
    .elementFromPoint(bounds.left + 32, bounds.top + 1)
    ?.closest(".row[data-s]");
  const sid = topRow && out.contains(topRow) ? topRow.dataset.s : undefined;
  const offset =
    sid === undefined ? 0 : topRow.getBoundingClientRect().top - bounds.top;
  cancelLineScroll();
  resetSwipe();
  hideJump();
  closePop(false);
  resetZenPan();
  soloOutput = !soloOutput;
  document.body.classList.toggle("solo-output", soloOutput);
  updateZenButton();
  syncInert();
  focusPadding();
  if (fitWidth() !== lastFit) {
    render();
    if (!state.center && sid !== undefined) {
      const row = out.querySelector(`.row[data-s="${sid}"]`);
      if (row)
        out.scrollTop +=
          row.getBoundingClientRect().top -
          out.getBoundingClientRect().top -
          offset;
    }
  } else if (state.center) centerActiveLine();
  if (!soloOutput) paintBackdrop(linkedSid);
}
soloOutputBtn.addEventListener("click", toggleSoloOutput);
function setView(v) {
  view = v === "text" ? "text" : "read";
  document.body.dataset.view = view;
  document
    .querySelectorAll(".mswitch button")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.view === view)),
    );
  if (view === "read" && inputHasFocus()) (markdownEditor || input).blur(); // closes the keyboard
  syncInert();
  hideJump();
  closePop(false);
}
phoneMQ.addEventListener("change", () => {
  syncInert();
  focusPadding();
});
document
  .querySelectorAll(".mswitch button")
  .forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
$("#editBtn").addEventListener("click", () => setView("text"));
$("#mFocus").addEventListener("click", toggleFocusButton);

// pasting on a phone jumps straight to Read
function jumpAfterPaste() {
  if (isPhone()) setTimeout(() => setView("read"), 80);
}
input.addEventListener("paste", jumpAfterPaste);

// empty-state buttons
$("#openBtn2").addEventListener("click", () => fileInput.click());
$("#pasteBtn").addEventListener("click", () => pasteFromClipboard());
async function pasteFromClipboard(fromReplace = false) {
  const read = beginDocumentRead("clipboard");
  let t;
  try {
    t = await navigator.clipboard.readText();
  } catch {
    if (documentSource !== read) return;
    finishDocumentRead(read);
    if (fromReplace) {
      if (soloOutput) toggleSoloOutput();
      if (isPhone()) setView("text");
    }
    focusInput();
    return toast(
      fromReplace
        ? "Select the current text and paste to replace it."
        : coarse.matches
          ? "Long-press the text box and choose Paste."
          : "Press \u2318V (Ctrl+V) to paste.",
      true,
    );
  }
  if (documentSource !== read) return;
  finishDocumentRead(read);
  if (!t.trim()) return toast("Your clipboard is empty.", true);
  replaceInput(t);
  $("#inName").textContent = "";
  folded.clear();
  active = -1;
  input.scrollTop = 0;
  out.scrollTop = 0;
  render();
  save();
  if (isPhone()) setView("read");
}

// "Show in text" / "Show in Read" chip: tap-based linking on phones
const jump = $("#jump");
let jumpState = { phase: "hidden" };
function placeJump() {
  if (jump.hidden) return;
  const vv = window.visualViewport,
    bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  const bar = document.querySelector(".mbar").getBoundingClientRect();
  const edge = inputHasFocus() ? bottom : Math.min(bottom, bar.top || bottom);
  jump.style.top = Math.round(edge - 12 - jump.offsetHeight) + "px";
}
function showJump(label, action) {
  if (!isPhone() || soloOutput) return;
  clearTimeout(jumpState.timer);
  const offer = { phase: "offered", action, timer: setTimeout(hideJump, 5000) };
  jumpState = offer;
  jump.textContent = label;
  jump.hidden = false;
  placeJump();
  requestAnimationFrame(() => {
    if (jumpState === offer) jump.classList.add("show");
  });
}
function hideJump() {
  if (jumpState.phase !== "offered") return;
  clearTimeout(jumpState.timer);
  jump.classList.remove("show");
  jumpState = {
    phase: "fading",
    timer: setTimeout(() => {
      jump.hidden = true;
      jumpState = { phase: "hidden" };
    }, 220),
  };
}
jump.addEventListener("click", () => {
  if (jumpState.phase !== "offered") return;
  const { action } = jumpState;
  hideJump();
  action();
});
window.visualViewport?.addEventListener("resize", placeJump);
window.visualViewport?.addEventListener("scroll", placeJump);
function offerReadJump() {
  if (isPhone() && linkedSid >= 0)
    showJump("Show in Read \u2192", () => setView("read"));
}
input.addEventListener("click", offerReadJump);
markdownHost.addEventListener("click", () => {
  requestAnimationFrame(() => {
    if (!markdownEditor) return;
    linkFromInput(markdownEditor.selection.head);
    offerReadJump();
  });
});

// Touch gesture: idle → tracking → horizontal drag or native vertical scroll → idle.
let swipe = { phase: "idle" };
mainEl.addEventListener(
  "touchstart",
  (e) => {
    if (
      !isPhone() ||
      soloOutput ||
      e.touches.length !== 1 ||
      popover.phase === "open"
    ) {
      resetSwipe();
      return;
    }
    const t = e.touches[0];
    swipe = {
      phase: "tracking",
      x: t.clientX,
      y: t.clientY,
      t: performance.now(),
      dx: 0,
      editing: inputHasFocus(),
    };
  },
  { passive: true },
);
mainEl.addEventListener(
  "touchmove",
  (e) => {
    if (swipe.phase === "idle" || swipe.phase === "vertical") return;
    if (e.touches.length !== 1) {
      resetSwipe();
      return;
    }
    const t = e.touches[0],
      dx = t.clientX - swipe.x,
      dy = t.clientY - swipe.y;
    if (swipe.phase === "tracking") {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      swipe.phase =
        !swipe.editing && Math.abs(dx) > Math.abs(dy) * 1.2
          ? "horizontal"
          : "vertical";
      if (swipe.phase === "horizontal") {
        document.body.classList.add("dragging");
        hideJump();
      }
    }
    if (swipe.phase === "horizontal") {
      const base = view === "read" ? 1 : 0;
      const dv = Math.max(
        -0.06,
        Math.min(1.06, base - dx / mainEl.clientWidth),
      );
      document.body.style.setProperty("--dv", dv.toFixed(4));
      swipe.dx = dx;
    }
  },
  { passive: true },
);
function resetSwipe() {
  if (swipe.phase === "horizontal") {
    document.body.classList.remove("dragging");
    document.body.style.removeProperty("--dv");
  }
  swipe = { phase: "idle" };
}
function endSwipe() {
  const s = swipe;
  resetSwipe();
  if (s.phase !== "horizontal") return;
  const speed = Math.abs(s.dx) / Math.max(1, performance.now() - s.t);
  if (Math.abs(s.dx) > mainEl.clientWidth * 0.25 || speed > 0.5)
    setView(s.dx < 0 ? "read" : "text");
}
mainEl.addEventListener("touchend", endSwipe);
mainEl.addEventListener("touchcancel", resetSwipe);

// Own both axes so a new touch can stop the previous glide before changing axes.
let zenPan, zenGlide = 0;
function resetZenPan() {
  zenPan = undefined;
  if (zenGlide) cancelAnimationFrame(zenGlide);
  zenGlide = 0;
}
out.addEventListener("touchstart", (e) => {
  resetZenPan();
  if (!soloOutput || !isPhone() || e.touches.length !== 1) return;
  const { clientX: x, clientY: y } = e.touches[0];
  zenPan = { x, y, left: out.scrollLeft, top: out.scrollTop, time: e.timeStamp, speed: 0 };
}, { passive: true });
out.addEventListener("touchmove", (e) => {
  if (!zenPan) return;
  if (!soloOutput || !isPhone() || e.touches.length !== 1 || !e.cancelable) {
    resetZenPan();
    return;
  }
  e.preventDefault();
  const pan = zenPan;
  const dx = pan.x - e.touches[0].clientX;
  const dy = pan.y - e.touches[0].clientY;
  if (!pan.axis) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
    pan.axis = Math.abs(dx) > Math.abs(dy) && out.scrollWidth > out.clientWidth
      ? "scrollLeft" : "scrollTop";
  }
  const before = out[pan.axis];
  out[pan.axis] = pan.axis === "scrollLeft" ? pan.left + dx : pan.top + dy;
  pan.speed = (out[pan.axis] - before) / Math.max(8, e.timeStamp - pan.time);
  pan.time = e.timeStamp;
}, { passive: false });
out.addEventListener("touchend", (e) => {
  const pan = zenPan;
  resetZenPan();
  if (!pan?.axis || e.timeStamp - pan.time > 80 || reduceLineMotion.matches) return;
  const { axis } = pan;
  let speed = Math.max(-3, Math.min(3, pan.speed));
  let last = performance.now();
  let position = out[axis];
  function glide(now) {
    zenGlide = 0;
    if (!soloOutput || !isPhone() || Math.abs(speed) < 0.04) return;
    const dt = Math.min(32, Math.max(1, now - last));
    last = now;
    position += speed * dt;
    const limit = axis === "scrollLeft"
      ? out.scrollWidth - out.clientWidth : out.scrollHeight - out.clientHeight;
    out[axis] = position;
    if (position <= 0 || position >= limit) return;
    speed *= Math.exp(-dt / 150);
    zenGlide = requestAnimationFrame(glide);
  }
  zenGlide = requestAnimationFrame(glide);
});
out.addEventListener("touchcancel", resetZenPan);

/* Legacy bookmarklet disabled. Kept here for reference.
const appURL = location.origin + location.pathname;
const bm = $("#bm"),
  tip = $("#bmTip");
// Runs on the *other* page. With a selection, send it. Without one, send just the main content:
// headings, paragraphs and list items, skipping menus, banners, sidebars, footers and citation marks.
function grabText(app) {
  if (location.href.split("#")[0] === app) return; // already here: don't feed codeshape its own UI
  let t = String(getSelection()).trim();
  if (!t) {
    const arts = document.querySelectorAll("article");
    const root =
      document.querySelector("main,[role=main]") ||
      (arts.length === 1 ? arts[0] : null) ||
      document.body;
    const skip =
      "nav,footer,aside,form,button,dialog,[role=navigation],[role=banner],[role=contentinfo],[role=dialog],[aria-hidden=true],[hidden],.navbox,.infobox,.sidebar,.toc,.reflist,.references,.mw-editsection,#siteNotice,.hatnote,figure";
    const out = [];
    let prevLi = false;
    root.querySelectorAll("h1,h2,h3,h4,p,li,blockquote,pre").forEach((e) => {
      if (e.closest(skip) || !e.offsetParent) return;
      if (e.tagName === "P" && e.closest("li,blockquote")) return;
      if (e.tagName === "LI" && e.querySelector("li,p,h1,h2,h3,h4,h5,h6"))
        return;
      let s = e.innerText
        .replace(/\[(?:\d+|[a-z]|citation needed|note \d+)\]/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      const words = s.split(" ").length;
      if (!s) return;
      const li = e.tagName === "LI";
      if (/^H\d/.test(e.tagName)) s = "# " + s;
      else if (li) {
        if (words < 4) return;
        s = "- " + s;
      } else if (words < 5) return;
      out.push((out.length ? (li && prevLi ? "\n" : "\n\n") : "") + s);
      prevLi = li;
    });
    t = out.join("");
    const h1 = document.querySelector("h1");
    if (h1 && !root.contains(h1) && h1.innerText.trim())
      t = "# " + h1.innerText.trim() + "\n\n" + t;
    if (t.length < 160) t = root.innerText;
  }
  window.open(app + "#t=" + encodeURIComponent(t.slice(0, 12000)), "_blank");
}
bm.href =
  "javascript:" +
  encodeURIComponent(`(${grabText})(${JSON.stringify(appURL)})`);
bm.addEventListener("click", (e) => {
  e.preventDefault();
  const r = bm.getBoundingClientRect();
  tip.style.top = r.bottom + 8 + "px";
  tip.style.right = Math.max(8, innerWidth - r.right) + "px";
  tip.classList.add("show");
  clearTimeout(tip._t);
  tip._t = setTimeout(() => tip.classList.remove("show"), 3200);
});
*/
async function fetchHostedMarkdown(address, signal) {
  let target;
  try { target = new URL(address); } catch { /* handled below */ }
  if (!target || !/^https?:$/.test(target.protocol) || target.username || target.password) {
    throw new Error("Use a public HTTP(S) URL without embedded credentials.");
  }
  target.hash = "";
  const response = await fetch("https://defuddle.md/" + target.href, {
    signal, credentials: "omit", referrerPolicy: "no-referrer",
  });
  if (response.status === 429) throw new Error("Defuddle.md’s request limit was reached. Try again later.");
  if (!response.ok || !response.headers.get("Content-Type")?.includes("text/markdown")) {
    throw new Error("Defuddle.md couldn’t extract that page. Check that the URL is public.");
  }
  const text = (await response.text()).replace(/\r\n?/g, "\n").slice(0, MAX_CHARS);
  const frontmatter = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  const rawTitle = /^title:[ \t]*(.+)$/m.exec(frontmatter?.[1] ?? "")?.[1];
  let title = target.hostname;
  if (rawTitle) {
    try {
      const decoded = JSON.parse(rawTitle);
      if (typeof decoded === "string" && decoded.trim()) title = decoded.trim();
    } catch {
      title = rawTitle.trim();
    }
  }
  return { title, text };
}

const urlDialog = $("#urlDialog");
const urlStatus = $("#urlStatus");
const importUrlBtn = $("#importUrlBtn");
const openUrlBtn = $("#openUrlBtn");
const hostedUrlImport = openUrlBtn.dataset.urlImport === "hosted";
$("#urlProviderNote").hidden = !hostedUrlImport;
let urlRequest;

function showUrlDialog() {
  urlStatus.textContent = "";
  urlDialog.showModal();
}
openUrlBtn.addEventListener("click", showUrlDialog);
const replaceDialog = $("#replaceDialog");
replaceBtn.addEventListener("click", () => replaceDialog.showModal());
$("#cancelReplaceBtn").addEventListener("click", () => replaceDialog.close());
$("#replacePasteBtn").addEventListener("click", () => {
  replaceDialog.close();
  return pasteFromClipboard(true);
});
$("#replaceUrlBtn").addEventListener("click", () => {
  replaceDialog.close();
  showUrlDialog();
});
const replaceFileInput = $("#replaceFileInput");
replaceFileInput.addEventListener("change", () => {
  const file = replaceFileInput.files[0];
  replaceFileInput.value = "";
  if (!file) return;
  replaceDialog.close();
  openFile(file);
});
$("#cancelUrlBtn").addEventListener("click", () => urlDialog.close());
urlDialog.addEventListener("close", () => {
  urlRequest?.abort();
  urlRequest = undefined;
  importUrlBtn.disabled = false;
});
$("#urlForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (urlRequest) return;
  const read = beginDocumentRead("url");
  const request = new AbortController();
  urlRequest = request;
  importUrlBtn.disabled = true;
  urlStatus.textContent = "Extracting the page…";
  try {
    const address = $("#urlField").value.trim();
    let result;
    if (hostedUrlImport) result = await fetchHostedMarkdown(address, request.signal);
    else {
      const response = await fetch("/api/import-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: address }),
        signal: request.signal,
      });
      if (!response.headers.get("Content-Type")?.includes("application/json")) {
        throw new Error("URL import needs the CodeShape server (npm start).");
      }
      result = await response.json();
      if (!response.ok) throw new Error(result.error);
    }
    if (request.signal.aborted || !urlDialog.open || documentSource !== read)
      return;
    const text = result.text.replace(/\r\n?/g, "\n").trim();
    if (!cleanMarkdown(text).trim()) throw new Error("No readable text found.");
    replaceInput(text, true);
    $("#inName").textContent = result.title;
    folded.clear();
    active = -1;
    input.scrollTop = out.scrollTop = 0;
    render();
    save();
    urlDialog.close();
    if (isPhone()) setView("read");
    toast("Imported " + result.title);
  } catch (error) {
    if (documentSource === read && !request.signal.aborted && urlDialog.open) {
      urlStatus.textContent = error.message || "Could not import the page.";
    }
  } finally {
    finishDocumentRead(read);
    if (urlRequest === request) {
      urlRequest = undefined;
      importUrlBtn.disabled = false;
    }
  }
});

// Continue accepting old bookmarklet links; the bookmarklet itself is not exposed.
function readHash() {
  if (!location.hash.startsWith("#t=")) return;
  let t;
  try {
    t = decodeURIComponent(location.hash.slice(3));
  } catch {
    return;
  }
  history.replaceState(null, "", location.pathname + location.search);
  if (isSelfScrape(t)) return;
  finishDocumentRead(documentSource);
  replaceInput(t);
  $("#inName").textContent = "";
  folded.clear();
  render();
  save();
}
addEventListener("hashchange", readHash);

document.fonts.ready.then(() => {
  charW = 0;
  render();
});
let rz;
addEventListener("resize", () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    if (fitWidth() !== lastFit) render();
  }, 120);
});
applyText();
readHash();
render();
setFocus(state.focus);
setView(input.value.trim() ? "read" : "text");
if (state.inputMode === "md") {
  inputMode.value = "md";
  void setInputMode("md");
}
window.__codeshape = {
  reshape,
  toPlain,
  locateSpans,
  openFile,
  setView,
  get view() {
    return view;
  },
  get model() {
    return model;
  },
};
