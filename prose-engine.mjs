// Shared prose layout and connective rules. No DOM, Markdown, or terminal dependencies.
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
const SOFT = new Set(
  "that to of in on for with about from into by as than like".split(" "),
);
const ABBR =
  /(?:\b(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|st|jr|sr|inc|ltd|co|approx|fig|no|vol|u\.s|a\.m|p\.m|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.)$/i;

export const bare = (w) =>
  w
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/^[^a-z]+|[^a-z']+$/g, "");

// Classify in source order before wrapping: a new display row is not a new sentence.
export function connectiveMarks(text, sentenceStart = true) {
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

const NEG = new Set(
  "not no never nor none nothing nobody nowhere cannot can't won't don't doesn't didn't isn't aren't wasn't weren't shouldn't wouldn't couldn't haven't hasn't hadn't without".split(
    " ",
  ),
);
export function highlightParts(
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
  const parts = [];
  const add = (text, kind, relation) => parts.push({ text, kind, relation });
  let first = sentenceStart,
    m;
  while ((m = tokens.exec(text))) {
    const [tok, url, str, num, word, ws, punct] = m;
    while (words[index + 1]?.index <= m.index) index++;
    if (quoted && !word) add(tok, "s");
    else if (url) add(url, "u");
    else if (str) {
      const inner = str.slice(1, -1);
      const skip = /^\s/.test(inner) ? 1 : 0;
      add(str[0], "s");
      for (const part of highlightParts(inner, first, marks, offset + index + skip, true))
        parts.push(part);
      add(str.at(-1), "s");
    } else if (num) add(num, "nu");
    else if (word) {
      const b = bare(word);
      const mark =
        b === bare(words[index]?.[0] || "") ? marks[offset + index] : undefined;
      let cls = "";
      if (quoted) cls = mark ? "k" : "s";
      else if (NEG.has(b)) cls = "ng";
      else if (mark) cls = "k";
      else if (/^[A-Z]{2,}\*?$/.test(word.replace(/['’]s$/, ""))) cls = "ac";
      else if (/^[A-Z][a-z]/.test(word) && !first && word !== "I") cls = "ty";
      add(word, cls, mark?.relation);
    } else if (ws) add(ws);
    else if (punct) add(punct, "p");
    if (url || str || num || word) first = false; // opening quotes/brackets don't end "sentence start"
  }
  return parts;
}

export function sentences(text) {
  // Sentence-ending punctuation can be followed by deliberately lowercase prose.
  const parts = text.split(/(?<=[.!?…]["”’')\]]*)\s+(?=["“‘(\[]?[A-Za-z0-9])/);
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

// Match against source sentences, not formatted rows (notably for causal "for").
export function markedWords(text) {
  return sentences(text).flatMap(sentence => {
    const marks = connectiveMarks(sentence);
    return (sentence.match(/\S+/g) ?? []).map((_, i) => Boolean(marks[i]));
  });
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
function clauses(text, marks, measure) {
  const words = text.split(/\s+/).filter(Boolean);
  const segs = [];
  let cur = [],
    curLen = 0,
    depth = 0,
    nextDepth = 0;
  const total = measure(text);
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
    const size = measure(w) + 1;
    curLen += size;
    consumed += size;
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
    if (measure(segs[i].text) < 10) {
      segs[i - 1].text += " " + segs[i].text;
      segs.splice(i, 1);
    }
  return segs;
}

// Greedy wrap that prefers to break before soft words (that, to, of…) near the edge.
export function wrap(text, width, measure = length, continuationIndent = 0) {
  const words = text.split(/\s+/);
  const lines = [];
  let start = 0;
  while (start < words.length) {
    const limit = width - (lines.length ? continuationIndent : 0);
    let end = start + 1;
    let line = words[start];
    while (end < words.length && measure(line + " " + words[end]) <= limit)
      line += " " + words[end++];
    if (end < words.length) {
      for (let k = end - 1; k >= Math.max(start + 1, end - 3); k--) {
        if (!SOFT.has(bare(words[k]))) continue;
        end = k;
        line = words.slice(start, end).join(" ");
        break;
      }
    }
    lines.push(line);
    start = end;
  }
  // Move up to two words to a lone final row, leaving at least two behind.
  if (lines.length > 1 && !/\s/.test(lines.at(-1))) {
    const previous = lines.at(-2).split(" ");
    for (let count = Math.min(2, previous.length - 2); count > 0; count--) {
      const tail = [...previous.slice(-count), lines.at(-1)].join(" ");
      if (measure(tail) > width - continuationIndent) continue;
      lines[lines.length - 2] = previous.slice(0, -count).join(" ");
      lines[lines.length - 1] = tail;
      break;
    }
  }
  return lines;
}

const length = text => text.length;

// Sentence grouping stays outside layout so callers can assign their own row IDs.
export function sentenceRows(sentence, width, { measure = length, shapeShort = true } = {}) {
  if (!shapeShort && measure(sentence) <= width)
    return [{ text: sentence, depth: 0, first: true, marks: connectiveMarks(sentence), offset: 0 }];
  const rows = [];
  let first = true, lastDepth = 0;
  for (const chunk of chunks(sentence)) {
    if (chunk.comment) {
      const depth = Math.min(lastDepth + 1, 3);
      for (const text of wrap(chunk.text, width - depth * 2, measure))
        rows.push({ text, depth, comment: true });
      continue;
    }
    const marks = connectiveMarks(chunk.text, first);
    let offset = 0;
    for (const segment of clauses(chunk.text, marks, measure)) {
      const depth = first ? 0 : Math.max(1, segment.depth);
      for (const [i, text] of wrap(segment.text, width - depth * 2, measure, 2).entries()) {
        rows.push({ text, depth: depth + (i ? 1 : 0), first: first && i === 0, marks, offset });
        offset += (text.match(/\S+/g) ?? []).length;
      }
      first = false;
      lastDepth = depth;
    }
  }
  return rows;
}

export function proseRows(text, width, options) {
  return sentences(text).flatMap(sentence => sentenceRows(sentence, width, options));
}
