/* ======================= the reshaper ======================= */
const SUBORD = new Set("because since although though while whereas unless until if when whenever which who whom whose where before after once".split(" "));
const COORD  = new Set("and but or so yet nor".split(" "));
const ADVERB = new Set("however therefore thus also instead otherwise meanwhile then still besides moreover furthermore anyway".split(" "));
const NEG    = new Set("not no never nor none nothing nobody nowhere cannot can't won't don't doesn't didn't isn't aren't wasn't weren't shouldn't wouldn't couldn't haven't hasn't hadn't without".split(" "));
const SOFT   = new Set("that to of in on for with about from into by as than like".split(" "));
const ABBR   = /(?:\b(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|st|jr|sr|inc|ltd|co|approx|fig|no|vol|u\.s|a\.m|p\.m|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.)$/i;

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const bare = (w) => w.toLowerCase().replace(/’/g, "'").replace(/^[^a-z]+|[^a-z']+$/g, "");

function sentences(text) {
  const parts = text.split(/(?<=[.!?…]["”’')\]]*)\s+(?=["“‘(\[]?[A-Z0-9])/);
  const out = [];
  for (const p of parts) {
    if (out.length && (ABBR.test(out[out.length - 1]) || /\b[A-Z]\.$/.test(out[out.length - 1]))) out[out.length - 1] += " " + p;
    else out.push(p);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

// Pull long parentheticals out as their own "comment" chunks. Matches the outermost balanced
// pair, so nested parentheses stay inside their parent comment; unmatched ones (1), :)) stay text.
function chunks(sentence) {
  // pair every ")" with the nearest open "(", then keep only pairs not inside another pair
  const pairs = [], stack = [];
  for (let i = 0; i < sentence.length; i++) {
    if (sentence[i] === "(") stack.push(i);
    else if (sentence[i] === ")" && stack.length) pairs.push([stack.pop(), i + 1]);
  }
  pairs.sort((x, y) => x[0] - y[0]);
  const groups = [];
  for (const pr of pairs) if (!groups.length || pr[0] >= groups[groups.length - 1][1]) groups.push(pr);
  const res = []; let last = 0;
  for (const [a, b] of groups) {
    if (b - a - 2 < 14) continue;                       // short asides stay inline
    const before = sentence.slice(last, a).trim();
    if (before) res.push({ text: before, comment: false });
    res.push({ text: sentence.slice(a, b), comment: true });
    last = b;
  }
  const rest = sentence.slice(last).trim();
  if (rest) res.push({ text: rest, comment: false });
  // trailing punctuation that got stranded after a parenthetical rejoins the previous chunk
  return res.flatMap((c, i) => (!c.comment && /^[.,;:!?]+$/.test(c.text) && i) ? (res[i - 1].text += c.text, []) : [c]);
}

// Break one chunk into clause segments with an indent depth.
function clauses(text, maxLen) {
  const words = text.split(/\s+/).filter(Boolean);
  const segs = []; let cur = [], curLen = 0, depth = 0, nextDepth = 0;
  const total = text.length; let consumed = 0;
  const push = () => { if (cur.length) { segs.push({ text: cur.join(" "), depth }); depth = nextDepth; cur = []; curLen = 0; } };
  words.forEach((w, i) => {
    const b = bare(w), remaining = total - consumed;
    if (cur.length && (SUBORD.has(b) || COORD.has(b) || ADVERB.has(b)) && curLen >= (COORD.has(b) ? 24 : 14) && remaining >= 14) {
      // subordinate clauses step in one level deeper (max 2); coordinate ones sit at level 1
      nextDepth = SUBORD.has(b) ? Math.min(Math.max(depth, 0) + 1, 2) : 1;
      push();
    }
    cur.push(w); curLen += w.length + 1; consumed += w.length + 1;
    if (/[,;:]$|[—–]$/.test(w) && curLen >= 18 && total - consumed >= 12) { nextDepth = Math.max(depth, 1); push(); }
    else if (w === "—" || w === "–") { cur.pop(); cur.length && (cur[cur.length - 1] += " —"); nextDepth = Math.max(depth, 1); push(); }
  });
  push();
  // merge tiny trailing bits back into their predecessor
  for (let i = segs.length - 1; i > 0; i--) if (segs[i].text.length < 10) { segs[i - 1].text += " " + segs[i].text; segs.splice(i, 1); }
  return segs;
}

// Greedy wrap that prefers to break before soft words (that, to, of…) near the edge.
function wrap(text, width) {
  if (text.length <= width) return [text];
  const words = text.split(" "), lines = []; let line = [];
  for (const w of words) {
    if (line.length && (line.join(" ") + " " + w).length > width) {
      let cut = line.length;
      for (let k = line.length - 1; k >= Math.max(1, line.length - 3); k--) if (SOFT.has(bare(line[k]))) { cut = k; break; }
      lines.push(line.slice(0, cut).join(" ")); line = line.slice(cut);
    }
    line.push(w);
  }
  if (line.length) lines.push(line.join(" "));
  return lines;
}

function highlight(text, sentenceStart) {
  const RE = /(https?:\/\/[^\s)]+)|(“[^”]{1,240}”|"[^"\n]{1,240}"|‘[^’]{1,240}’)|([$€£]?\d+(?:[.,:]\d+)*(?:%|k|K|m|M|bn|B|x|st|nd|rd|th|s)?)|([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'’\-]*\*?)|(\s+)|([^\sA-Za-zÀ-ÖØ-öø-ÿ0-9]+)/g;
  let html = "", first = sentenceStart, m;
  while ((m = RE.exec(text))) {
    const [tok, url, str, num, word, ws, punct] = m;
    if (url) html += `<span class="u">${esc(url)}</span>`;
    else if (str) html += `<span class="s">${esc(str)}</span>`;
    else if (num) html += `<span class="nu">${esc(num)}</span>`;
    else if (word) {
      const b = bare(word);
      let cls = "";
      if (NEG.has(b)) cls = "ng";
      else if (SUBORD.has(b) || COORD.has(b) || ADVERB.has(b)) cls = "k";
      else if (/^[A-Z]{2,}\*?$/.test(word.replace(/['’]s$/, ""))) cls = "ac";
      else if (/^[A-Z][a-z]/.test(word) && !first && word !== "I") cls = "ty";
      html += cls ? `<span class="${cls}">${esc(word)}</span>` : esc(word);
    } else if (ws) html += ws;
    else if (punct) html += `<span class="p">${esc(punct)}</span>`;
    if (url || str || num || word) first = false;   // opening quotes/brackets don't end "sentence start"
  }
  return html;
}

const isListLine = (l) => /^\s*(?:[-*•‣▪◦]|\d{1,3}[.)])\s+\S/.test(l);

// Returns rows: { para, indent, html, plain, kind }
function reshape(input, maxLen) {
  const rows = [], sidText = []; let para = -1, sid = 0;
  const blocks = input.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const add = (r) => rows.push(Object.assign({ sid }, r));
  const stats = { paragraphs: 0, sentences: 0, words: (input.match(/\S+/g) || []).length };

  blocks.forEach((block, bi) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    // Group consecutive list lines. Only join prose lines that look hard-wrapped (a long line that
    // stops mid-sentence); short standalone lines (menus, bylines, dates) stay on their own line
    // inside the same paragraph instead of being glued into one run-on "sentence".
    const groups = [];
    const joinable = (prev) => prev.length >= 40 && !/[.!?:;…"”)\]]$/.test(prev);
    for (const l of lines) {
      const kind = isListLine(l) ? "list" : /^#{1,6}\s/.test(l) ? "md-h" : "prose";
      const g = groups[groups.length - 1];
      if (kind === "prose" && g && g.kind === "prose" && joinable(g.last)) { g.text += " " + l; g.last = l; }
      else if (kind === "list" && g && g.kind === "list") g.items.push(l);
      else groups.push({ kind, text: l, items: [l], last: l, cont: kind === "prose" && !!g && g.kind === "prose" });
    }
    for (const g of groups) {
      if (!g.cont) {
        if (rows.length) add({ para: -1, indent: 0, html: "", plain: "", kind: "blank" });
        para++; stats.paragraphs++;
      }
      const isHeading = g.kind === "md-h" || (!g.cont && groups.length === 1 && g.kind === "prose" && blocks.length > 1 && g.text.length <= 70 &&
        !/[.!?,;:…"”)]$/.test(g.text) && g.text.split(/\s+/).length <= 10);
      if (isHeading) {
        const t = g.text.replace(/^#{1,6}\s+/, "");
        sid++; sidText[sid] = t;
        add({ para, indent: 0, kind: "heading", plain: "# " + t, html: `<span class="h"><span class="hash">#</span> ${esc(t)}</span>` });
        continue;
      }
      if (g.kind === "list") {
        for (const raw of g.items) {
          const item = raw.replace(/^\s*(?:[-*•‣▪◦]|\d{1,3}[.)])\s+/, "");
          const marker = (raw.match(/^\s*(\d{1,3}[.)])/) || [, "-"])[1]; sid++; sidText[sid] = item;
          wrap(item, maxLen - 4).forEach((ln, i) => add({
            para, indent: i ? 2 : 1, kind: "list", plain: (i ? "" : marker + " ") + ln,
            html: (i ? "" : `<span class="li">${esc(marker)}</span> `) + highlight(ln, i === 0),
          }));
          stats.sentences++;
        }
        continue;
      }
      for (const s of sentences(g.text)) {
        stats.sentences++; sid++; sidText[sid] = s;
        if (s.length <= maxLen) { add({ para, indent: 0, kind: "prose", plain: s, html: highlight(s, true) }); continue; }
        let firstSeg = true, lastDepth = 0;
        for (const ch of chunks(s)) {
          if (ch.comment) {
            const d = Math.min(lastDepth + 1, 3);
            wrap(ch.text, maxLen - d * 2).forEach((ln) => add({ para, indent: d, kind: "comment", plain: ln, html: `<span class="c">${esc(ln)}</span>` }));
            continue;
          }
          for (const seg of clauses(ch.text, maxLen)) {
            const d = firstSeg ? 0 : Math.max(1, seg.depth);
            wrap(seg.text, maxLen - d * 2).forEach((ln, i) => add({
              para, indent: d + (i ? 1 : 0), kind: "prose", plain: ln, html: highlight(ln, firstSeg && i === 0),
            }));
            lastDepth = d; firstSeg = false;
          }
        }
      }
    }
  });
  return { rows, stats, sidText };
}

// Map each sentence back to its character range in the original input (whitespace-insensitive, in order).
function locateSpans(src, texts) {
  let norm = ""; const map = []; let space = false;
  for (let i = 0; i < src.length; i++) {
    if (/\s/.test(src[i])) { if (!space && norm) { norm += " "; map.push(i); } space = true; }
    else { norm += src[i]; map.push(i); space = false; }
  }
  const spans = []; let cur = 0;
  texts.forEach((t, sid) => {
    const n = (t || "").replace(/\s+/g, " ").trim();
    if (!n) return;
    let k = norm.indexOf(n, cur), len = n.length;
    if (k < 0) { len = Math.min(24, n.length); k = norm.indexOf(n.slice(0, len), cur); }
    if (k < 0) return;
    spans[sid] = { start: map[k], end: map[Math.min(norm.length, k + len) - 1] + 1 };
    cur = k + len;
  });
  return spans;
}

/* ======================= the app ======================= */
const $ = (s) => document.querySelector(s);
const input = $("#input"), out = $("#out");
const KEY = "codeshape:v1";
const SAMPLE = `Why code is easier to read

Code is shaped for scanning. Every statement gets its own line, related ideas are indented together, and the important words (keywords, names, numbers) are colored so your eyes can find them in a fraction of a second. Prose does the opposite: it packs 120 words into a single gray block and asks you to hold the whole thing in working memory.

codeshape borrows the first trick and applies it to the second. Sentences become statements, clauses that start with "because" or "but" step in one level, and words like not and never are flagged in pink so you never miss the one word that flips a sentence's meaning.`;

const isSelfScrape = (t) => /read prose like code/.test(t) && /output\.prose/.test(t) && /input\.txt/.test(t);
const state = Object.assign({ text: SAMPLE, width: 56, hl: true, focus: false, size: "m", space: "normal", letters: "normal", theme: matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark" },
  JSON.parse(localStorage.getItem(KEY) || "{}"));
// retire earlier versions of the sample if they're still saved
if (state.text && (state.text.startsWith("I have ADHD* and I noticed that reading large paragraphs") ||
  (state.text.startsWith("Why code is easier to read") && state.text.includes("where an ADHD brain is weakest")) ||
  isSelfScrape(state.text))) state.text = SAMPLE;
const folded = new Set();
const coarse = matchMedia("(pointer: coarse)");
let model = { rows: [], stats: {} }, active = -1;

const save = () => localStorage.setItem(KEY, JSON.stringify({ text: input.value, width: state.width, hl: state.hl, focus: state.focus, theme: state.theme, size: state.size, space: state.space, letters: state.letters }));

// never shape wider than the pane can show without soft-wrapping
let charW = 0;
function fitWidth() {
  if (!charW) { const m = document.createElement("span"); m.style.cssText = "position:absolute;visibility:hidden;white-space:pre"; m.textContent = "000 ".repeat(25); out.append(m); charW = m.getBoundingClientRect().width / 100; m.remove(); }   // "000 " sample includes word spacing
  const gutter = out.querySelector(".row") ? parseFloat(getComputedStyle(out.querySelector(".row")).gridTemplateColumns.split(" ").slice(0, 2).reduce((a, b) => a + parseFloat(b), 0)) + 28 : 106;
  return charW ? Math.max(24, Math.floor((out.clientWidth - gutter) / charW) - 1) : state.width;
}
let lastFit = 0;
function render() {
  lastFit = fitWidth();
  model = reshape(input.value, Math.min(state.width, lastFit));
  model.spans = locateSpans(input.value, model.sidText);
  linkedSid = -1; paintBackdrop(-1);
  const { rows, stats } = model;
  if (!rows.length) { out.innerHTML = `<div class="empty">// paste something on the left<br>// it shows up here, shaped like code</div>`; updateMeta(); return; }
  const chev = `<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5 6 7.5l3-3"/></svg>`;
  let html = "", n = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const firstOfPara = r.para >= 0 && (i === 0 || rows[i - 1].para !== r.para);
    n++;
    if (r.para >= 0 && folded.has(r.para) && !firstOfPara) {
      // folded paragraph: one placeholder for the hidden lines; numbers keep counting, like an editor
      if (rows[i - 1].para === r.para && (i < 2 || rows[i - 2].para !== r.para)) {
        let hidden = 0; for (let j = i; j < rows.length && rows[j].para === r.para; j++) hidden++;
        html += `<div class="row placeholder-row" data-p="${r.para}"><span class="n"></span><span class="f"></span><span class="t"><span class='ind'></span><button data-unfold="${r.para}">⋯ ${hidden} more line${hidden > 1 ? "s" : ""}</button></span></div>`;
      }
      continue;
    }
    const multi = firstOfPara && rows[i + 1] && rows[i + 1].para === r.para;
    html += `<div class="row${folded.has(r.para) && firstOfPara ? " folded" : ""}" data-i="${i}" data-p="${r.para}"${r.kind === "blank" ? "" : ` data-s="${r.sid}"`}>` +
      `<span class="n">${n}</span><span class="f">${multi ? `<button data-fold="${r.para}" aria-label="Fold paragraph">${chev}</button>` : ""}</span>` +
      `<span class="t">${"<span class='ind'></span>".repeat(r.indent)}${r.html}</span></div>`;
  }
  out.innerHTML = html;
  out.classList.toggle("plain", !state.hl);
  setActive(Math.min(active, rows.length - 1), false);
  updateMeta();
}

function updateMeta() {
  const s = model.stats || {}, chars = input.value.length;
  $("#emptyIn").hidden = chars > 0; input.parentElement.classList.toggle("is-empty", chars === 0);
  $("#inMeta").textContent = chars ? `${(s.words || 0).toLocaleString()} words` : "";
  const lines = model.rows.length;
  $("#outMeta").textContent = lines ? `${lines} lines` : "";
  const mins = Math.max(1, Math.round((s.words || 0) / 230));
  $("#status").innerHTML = lines ? `<span class="hide-sm">${s.paragraphs} ¶</span><span class="hide-sm">${s.sentences} sentences</span><span>~${mins} min read</span>` : "";
}

function visibleRows() { return [...out.querySelectorAll(".row:not(.placeholder-row)")]; }
function setActive(i, scroll = true) {
  out.querySelectorAll(".row.active, .row.near, .row.stmt").forEach((r) => r.classList.remove("active", "near", "stmt"));
  active = i;
  if (i < 0) return;
  const el = out.querySelector(`.row[data-i="${i}"]`);
  if (!el) return;
  el.classList.add("active");
  if (el.dataset.s) out.querySelectorAll(`.row[data-s="${el.dataset.s}"]`).forEach((r) => r.classList.add("stmt"));
  el.previousElementSibling?.classList.add("near");
  el.nextElementSibling?.classList.add("near");
  linkFromOutput(el.dataset.s, scroll);
  if (scroll) {
    if (scrollFocus()) return placeOnLine(el);
    const top = el.offsetTop - out.offsetTop, h = out.clientHeight;
    if (top < out.scrollTop + 48 || top > out.scrollTop + h - 96) out.scrollTop = top - h * 0.38;
  }
}

/* ---------- phone focus: the sentence on the reading line is the focused one ---------- */
const READ_LINE = 0.4;                                   // 40% down the pane
const scrollFocus = () => state.focus && isPhone();
function readLineY() { const r = out.getBoundingClientRect(); return r.top + r.height * READ_LINE; }
function placeOnLine(el) {
  const e = el.getBoundingClientRect();
  out.scrollTop += (e.top + e.height / 2) - readLineY();
}
function rowAtLine() {
  const r = out.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + Math.min(r.width - 10, 90), readLineY());
  const row = hit && hit.closest(".row");
  return row && out.contains(row) && !row.classList.contains("placeholder-row") && row.dataset.s ? row : null;
}
// room above and below so the first and last sentences can reach the line
function focusPadding() {
  if (scrollFocus()) {
    const h = out.clientHeight, rh = parseFloat(getComputedStyle(out).lineHeight) || 24;
    out.style.paddingTop = Math.round(h * READ_LINE - rh / 2) + "px";
    out.style.paddingBottom = Math.round(h * (1 - READ_LINE) - rh / 2) + "px";
  } else { out.style.paddingTop = ""; out.style.paddingBottom = ""; }
}
let lineRaf = 0;
out.addEventListener("scroll", () => {
  if (!scrollFocus() || lineRaf) return;
  lineRaf = requestAnimationFrame(() => {
    lineRaf = 0;
    const row = rowAtLine();
    if (row && +row.dataset.i !== active) setActive(+row.dataset.i, false);
  });
}, { passive: true });
addEventListener("resize", () => { if (scrollFocus()) { focusPadding(); const a = out.querySelector(".row.active"); if (a) placeOnLine(a); } });
function step(dir) {
  const rows = visibleRows().filter((r) => r.querySelector(".t").textContent.trim());
  if (!rows.length) return;
  let idx = rows.findIndex((r) => +r.dataset.i === active);
  idx = idx < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, idx + dir));
  setActive(+rows[idx].dataset.i);
}
// A focus chunk is a sentence (data-s), even when it spans multiple rows.
function stepFocusChunk(dir) {
  const rows = visibleRows().filter(r => r.dataset.s && r.querySelector(".t").textContent.trim());
  const chunks = rows.filter((r, i) => i === 0 || r.dataset.s !== rows[i - 1].dataset.s);
  const sid = rows.find(r => +r.dataset.i === active)?.dataset.s;
  const index = chunks.findIndex(r => r.dataset.s === sid);
  const next = chunks[index < 0 ? 0 : index + dir];
  if (next) setActive(+next.dataset.i);
}
function toggleFold(p) { folded.has(p) ? folded.delete(p) : folded.add(p); render(); }

/* ---------- wiring ---------- */
input.value = state.text;
document.documentElement.dataset.theme = state.theme;

let raf = 0;
input.addEventListener("input", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { folded.clear(); render(); save(); }); });

const widthBtns = document.querySelectorAll(".seg button[data-w]");
widthBtns.forEach((b) => {
  b.setAttribute("aria-pressed", String(+b.dataset.w === state.width));
  b.addEventListener("click", () => {
    state.width = +b.dataset.w;
    widthBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    render(); save();
  });
});

const focusBtn = $("#focusBtn");
let focusHinted = false;
function setFocus(on, fromUser) {
  const phone = isPhone();
  // phone: start from whatever you're reading now, and keep it in place when leaving
  const anchor = phone ? (on ? rowAtLineLoose() : out.querySelector(".row.active")) : null;
  const anchorY = anchor ? anchor.getBoundingClientRect().top : 0;
  state.focus = on; focusBtn.setAttribute("aria-pressed", String(on)); $("#mFocus").setAttribute("aria-pressed", String(on)); out.classList.toggle("focus", on);
  if (phone) {
    focusPadding();
    if (on) {
      if (anchor) setActive(+anchor.dataset.i, false); else if (active < 0) step(0);
      const a = out.querySelector(".row.active"); if (a) placeOnLine(a);
    } else if (anchor) out.scrollTop += anchor.getBoundingClientRect().top - anchorY;
  } else if (on && active < 0) step(0);
  if (on && fromUser && coarse.matches && !focusHinted) { focusHinted = true; toast("Scroll to move the focus"); }
  save();
}
// before focus padding exists: the first sentence row at (or nearest below) the reading line
function rowAtLineLoose() {
  const hit = rowAtLine(); if (hit) return hit;
  const y = readLineY();
  return [...out.querySelectorAll(".row[data-s]")].find((r) => r.getBoundingClientRect().bottom > y) || null;
}
focusBtn.addEventListener("click", () => setFocus(!state.focus, true));

const hlBtn = $("#hlBtn");
hlBtn.setAttribute("aria-pressed", String(state.hl));
hlBtn.addEventListener("click", () => { state.hl = !state.hl; hlBtn.setAttribute("aria-pressed", String(state.hl)); out.classList.toggle("plain", !state.hl); save(); });

$("#themeBtn").addEventListener("click", () => { state.theme = state.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = state.theme; save(); });
$("#clearBtn").addEventListener("click", () => { input.value = ""; $("#inName").textContent = "input.txt"; folded.clear(); render(); save(); input.focus(); });

const toPlain = () => model.rows.map((r) => "  ".repeat(r.indent) + r.plain).join("\n");

out.addEventListener("click", (e) => {
  const f = e.target.closest("[data-fold]"), u = e.target.closest("[data-unfold]");
  if (f) return toggleFold(+f.dataset.fold);
  if (u) return toggleFold(+u.dataset.unfold);
  if (state.focus && coarse.matches) {
    const r = out.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
    if (y < 0.3) return step(-1);
    if (y > 0.7) return step(1);
  }
  const row = e.target.closest(".row:not(.placeholder-row)");
  if (row) {
    setActive(+row.dataset.i, false); linkFromOutput(row.dataset.s, true, true);
    const sid = row.dataset.s;
    if (sid && isPhone()) showJump("\u2190 Show in text", () => { setView("text"); linkFromOutput(sid, true, true); });
  }
});
// hovering a line lights up its sentence on the left (and its sibling lines on the right)
out.addEventListener("mouseover", (e) => {
  const row = e.target.closest(".row:not(.placeholder-row)");
  if (row && row.dataset.s) linkFromOutput(row.dataset.s, false);
});
out.addEventListener("mouseleave", () => {
  const a = out.querySelector(".row.active");
  linkFromOutput(a ? a.dataset.s : -1, false);
});
// hover-to-focus is for a real mouse; phones fire a fake mousemove before every tap
out.addEventListener("pointermove", (e) => {
  if (!state.focus || e.pointerType !== "mouse") return;
  const row = e.target.closest(".row:not(.placeholder-row)");
  if (row && +row.dataset.i !== active && row.querySelector(".t").textContent.trim()) setActive(+row.dataset.i, false);
});
out.addEventListener("focus", () => document.body.classList.add("out-focused"));
out.addEventListener("blur", () => document.body.classList.remove("out-focused"));
out.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (k === "J" || k === "K") { e.preventDefault(); stepFocusChunk(k === "J" ? 1 : -1); }
  else if (k === "j" || k === "ArrowDown") { e.preventDefault(); step(1); }
  else if (k === "k" || k === "ArrowUp") { e.preventDefault(); step(-1); }
  else if (k === "f") { e.preventDefault(); setFocus(!state.focus); }
  else if (k === "Escape" && state.focus) setFocus(false);
  else if ((k === "z" || k === "Enter") && active >= 0) { e.preventDefault(); const p = model.rows[active]?.para; if (p >= 0) { const keep = active; toggleFold(p); setActive(keep, false); } }
  else if (k === "g") { e.preventDefault(); active = -1; step(0); }
  else if (k === "G") { e.preventDefault(); const r = visibleRows(); r.length && setActive(+r[r.length - 1].dataset.i); }
});

/* ---------- linking: output line <-> input sentence ---------- */
const backdrop = $("#backdrop");
let linkedSid = -1;
function paintBackdrop(sid) {
  const sp = model.spans && model.spans[sid], t = input.value;
  backdrop.innerHTML = sp ? esc(t.slice(0, sp.start)) + "<mark>" + esc(t.slice(sp.start, sp.end)) + "</mark>" + esc(t.slice(sp.end)) + "\n" : esc(t) + "\n";
  backdrop.scrollTop = input.scrollTop;
  return backdrop.querySelector("mark");
}
function markRows(sid) {
  out.querySelectorAll(".row.linked").forEach((r) => r.classList.remove("linked"));
  if (sid >= 0) out.querySelectorAll(`.row[data-s="${sid}"]`).forEach((r) => r.classList.add("linked"));
}
function linkFromOutput(sid, scrollInput, force) {
  sid = sid === undefined || sid === null || sid === "" ? -1 : +sid;
  if (sid === linkedSid && !force) return;
  linkedSid = sid; markRows(sid);
  const m = paintBackdrop(sid);
  if (m && scrollInput) {
    const top = m.offsetTop, h = input.clientHeight;
    if (top < input.scrollTop + 24 || top > input.scrollTop + h - 60) { input.scrollTop = Math.max(0, top - h * 0.35); backdrop.scrollTop = input.scrollTop; }
  }
}
function linkFromInput() {
  const pos = input.selectionStart, spans = model.spans || [];
  let sid = -1;
  for (let k = 0; k < spans.length; k++) { const sp = spans[k]; if (sp && pos >= sp.start && pos <= sp.end) { sid = k; break; } }
  linkedSid = sid; markRows(sid); paintBackdrop(sid);
  const first = sid >= 0 && out.querySelector(`.row[data-s="${sid}"]`);
  if (first) {
    const top = first.offsetTop - out.offsetTop, h = out.clientHeight;
    if (top < out.scrollTop + 24 || top > out.scrollTop + h - 80) out.scrollTop = Math.max(0, top - h * 0.35);
  }
}
input.addEventListener("scroll", () => { backdrop.scrollTop = input.scrollTop; });
input.addEventListener("click", linkFromInput);
input.addEventListener("keyup", (e) => { if (!e.metaKey && !e.ctrlKey) requestAnimationFrame(linkFromInput); });

/* ---------- text size + line spacing ---------- */
const SIZES = { s: [12.5, 14], m: [13.5, 15.5], l: [15, 17], xl: [17, 19] };   // [output px, input px]
const SPACING = { compact: 0.86, normal: 1, relaxed: 1.24 };
// letter spacing, with word spacing widened in proportion (wider letters alone can slow reading)
const LETTERS = { normal: [0, 0], wide: [0.06, 0.18], wider: [0.12, 0.36] };   // [letter em, word em]
function applyText() {
  if (!SIZES[state.size]) state.size = "m";
  if (!SPACING[state.space]) state.space = "normal";
  if (!LETTERS[state.letters]) state.letters = "normal";
  const [o, i] = SIZES[state.size], k = SPACING[state.space], root = document.documentElement.style;
  root.setProperty("--out-fs", o + "px");
  root.setProperty("--row", Math.round(o * 1.78 * k) + "px");
  root.setProperty("--in-fs", i + "px");
  root.setProperty("--in-lh", (1.75 * k).toFixed(2));
  root.setProperty("--ls", LETTERS[state.letters][0] + "em");
  root.setProperty("--ws", LETTERS[state.letters][1] + "em");
  document.querySelectorAll("#lettersSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.letters === state.letters)));
  document.querySelectorAll("#sizeSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.size === state.size)));
  document.querySelectorAll("#spaceSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.space === state.space)));
  charW = 0;
}
document.querySelectorAll("#sizeSeg button").forEach((b) => b.addEventListener("click", () => { state.size = b.dataset.size; applyText(); render(); save(); }));
document.querySelectorAll("#spaceSeg button").forEach((b) => b.addEventListener("click", () => { state.space = b.dataset.space; applyText(); render(); save(); }));
document.querySelectorAll("#lettersSeg button").forEach((b) => b.addEventListener("click", () => { state.letters = b.dataset.letters; applyText(); render(); save(); }));

/* ---------- popovers ---------- */
let openPopEl = null, openPopBtn = null;
function closePop(returnFocus) {
  if (!openPopEl) return;
  openPopEl.hidden = true; openPopBtn.setAttribute("aria-expanded", "false");
  if (returnFocus) openPopBtn.focus();
  openPopEl = openPopBtn = null;
}
function togglePop(pop, btn) {
  if (openPopEl === pop) return closePop(false);
  closePop(false);
  const r = btn.getBoundingClientRect(), up = r.top > innerHeight * 0.6;
  pop.style.top = up ? "auto" : r.bottom + 8 + "px";
  const anchorTop = (btn.closest(".mbar") || btn).getBoundingClientRect().top;   // open above the whole bottom bar
  pop.style.bottom = up ? innerHeight - anchorTop + 8 + "px" : "auto";
  pop.style.right = Math.max(8, innerWidth - r.right) + "px";
  pop.style.setProperty("--origin", up ? "bottom right" : "top right");
  pop.hidden = false; btn.setAttribute("aria-expanded", "true");
  openPopEl = pop; openPopBtn = btn;
  pop.querySelector("button")?.focus({ preventScroll: true });
}
$("#textBtn").addEventListener("click", (e) => { e.stopPropagation(); togglePop($("#textPop"), e.currentTarget); });
$("#mText").addEventListener("click", (e) => { e.stopPropagation(); togglePop($("#textPop"), e.currentTarget); });
$("#legendBtn").addEventListener("click", (e) => { e.stopPropagation(); togglePop($("#legendPop"), e.currentTarget); });
document.addEventListener("click", (e) => { if (openPopEl && !openPopEl.contains(e.target)) closePop(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openPopEl) { e.stopPropagation(); closePop(true); } }, true);
addEventListener("resize", () => closePop(false));

/* ---------- getting text in: open / drop .txt, .md, PDF (all parsed on this device) ---------- */
const toastEl = $("#toast"); let toastT;
function toast(msg, err = false) {
  toastEl.textContent = msg; toastEl.classList.toggle("err", err); toastEl.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("show"), err ? 4500 : 2600);
}
const MAX_FILE = 25 * 1024 * 1024, MAX_CHARS = 300000;
const cleanMarkdown = (t) => t
  .replace(/^---\n[\s\S]*?\n---\n/, "")                 // front matter
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")             // images -> alt text
  .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")              // links -> text
  .replace(/(\*\*|__)(.+?)\1/g, "$2")                   // bold
  .replace(/`([^`\n]+)`/g, "$1")                        // inline code
  .replace(/^>\s?/gm, "")                               // blockquotes
  .replace(/^\s*([-*_])(\s*\1){2,}\s*$/gm, "");         // horizontal rules

let pdfjsP = null, lastPdfPages = 0;
async function pdfToText(file) {
  pdfjsP ||= import("./vendor/pdfjs/pdf.min.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", location.href).href;
    return m;
  });
  const pdfjs = await pdfjsP;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
  const doc = await task.promise;
  lastPdfPages = doc.numPages;
  const pages = [];
  for (let p = 1; p <= Math.min(doc.numPages, 500); p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const lines = []; let cur = null, prevEnd = 0;
    for (const it of items) {
      if (typeof it.str !== "string") continue;
      const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10;
      if (!cur || Math.abs(cur.y - y) > h * 0.5) { cur = { y, h, text: "" }; lines.push(cur); prevEnd = x; }
      if (cur.text && it.str && !/\s$/.test(cur.text) && !/^\s/.test(it.str) && x - prevEnd > h * 0.12) cur.text += " ";
      cur.text += it.str; prevEnd = x + (it.width || 0);
      if (it.hasEOL) cur = null;
    }
    pages.push(lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text));
    page.cleanup();
  }
  await task.destroy();
  // drop running headers/footers and bare page numbers
  const freq = new Map();
  pages.forEach((ls) => new Set(ls.map((l) => l.text)).forEach((t) => freq.set(t, (freq.get(t) || 0) + 1)));
  const repeated = (t) => pages.length >= 3 && t.length < 90 && freq.get(t) >= Math.max(3, pages.length * 0.4);
  const paras = []; let para = "";
  const flush = () => { if (para.trim()) paras.push(para.trim()); para = ""; };
  for (const ls of pages) {
    const kept = ls.filter((l) => !/^\d{1,4}$/.test(l.text) && !repeated(l.text));
    const gaps = kept.slice(1).map((l, i) => kept[i].y - l.y).filter((g) => g > 0).sort((a, b) => a - b);
    const base = gaps.length ? gaps[Math.floor(gaps.length * 0.25)] : 0;   // normal line spacing (lower quartile)
    kept.forEach((l, i) => {
      const prev = kept[i - 1], gap = i ? prev.y - l.y : 0;
      const sizeChange = i && Math.abs(prev.h - l.h) > Math.min(prev.h, l.h) * 0.2;      // headings vs body
      if (i && ((base && gap > base * 1.35) || gap < 0 || sizeChange)) flush();
      if (para.endsWith("-") && /^[a-z]/.test(l.text)) para = para.slice(0, -1) + l.text;
      else para += (para ? " " : "") + l.text;
    });
    if (/[.!?:]["”’)]?$/.test(para)) flush();   // a page that ends mid-sentence continues on the next
  }
  flush();
  return paras.join("\n\n");
}

async function openFile(file) {
  if (!file) return;
  const name = file.name || "file", ext = ((name.match(/\.([a-z0-9]+)$/i) || [])[1] || "").toLowerCase();
  const isPdf = ext === "pdf" || file.type === "application/pdf";
  const isText = ["txt", "text", "md", "markdown"].includes(ext) || /^text\//.test(file.type);
  if (!isPdf && !isText) return toast(`Can't open ${name}. Use a .txt, .md or PDF file.`, true);
  if (file.size > MAX_FILE) return toast(`${name} is too large (25 MB max).`, true);
  try {
    if (isPdf) toast(`Reading ${name}…`);
    lastPdfPages = 0;
    let text = isPdf ? await pdfToText(file) : await file.text();
    if (["md", "markdown"].includes(ext)) text = cleanMarkdown(text);
    text = text.replace(/\r\n?/g, "\n").trim();
    if (!text) return toast(isPdf ? `${name} has no selectable text (scanned PDFs aren't supported).` : `${name} is empty.`, true);
    let note = "";
    if (text.length > MAX_CHARS) { text = text.slice(0, MAX_CHARS); note = " · first 300k characters"; }
    input.value = text; $("#inName").textContent = name;
    folded.clear(); active = -1; input.scrollTop = 0; out.scrollTop = 0;
    render(); save();
    if (isPhone()) setView("read");
    toast(`Opened ${name}${lastPdfPages ? ` · ${lastPdfPages} page${lastPdfPages > 1 ? "s" : ""}` : ""}${note}`);
  } catch (err) {
    console.warn(err);
    toast(`Couldn't read ${name}.`, true);
  }
}
const fileInput = $("#fileInput");
$("#openBtn").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => { openFile(fileInput.files[0]); fileInput.value = ""; });
const dropEl = $("#drop"); let dragDepth = 0;
const hasFiles = (e) => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes("Files");
addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; dropEl.classList.add("show"); });
addEventListener("dragover", (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
addEventListener("dragleave", (e) => { if (!hasFiles(e)) return; if (--dragDepth <= 0) { dragDepth = 0; dropEl.classList.remove("show"); } });
addEventListener("drop", (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth = 0; dropEl.classList.remove("show"); openFile(e.dataTransfer.files[0]); });

/* ---------- phone: one pane at a time (Text / Read) ---------- */
const phoneMQ = matchMedia("(max-width: 700px)");
const isPhone = () => phoneMQ.matches;
const mainEl = $("#main");
const panes = { text: $('section[aria-label="Input"]'), read: $('section[aria-label="Output"]') };
let view = "read";
function syncInert() {
  panes.text.inert = isPhone() && view !== "text";
  panes.read.inert = isPhone() && view !== "read";
}
function setView(v) {
  view = v === "text" ? "text" : "read";
  document.body.dataset.view = view;
  document.querySelectorAll(".mswitch button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  if (view === "read" && document.activeElement === input) input.blur();   // closes the keyboard
  syncInert(); hideJump(); closePop(false);
}
phoneMQ.addEventListener("change", () => { syncInert(); focusPadding(); });
document.querySelectorAll(".mswitch button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
$("#editBtn").addEventListener("click", () => setView("text"));
$("#mFocus").addEventListener("click", () => setFocus(!state.focus, true));

// pasting on a phone jumps straight to Read
input.addEventListener("paste", () => { if (isPhone()) setTimeout(() => setView("read"), 80); });

// empty-state buttons
$("#openBtn2").addEventListener("click", () => fileInput.click());
$("#pasteBtn").addEventListener("click", async () => {
  let t = "";
  try { t = await navigator.clipboard.readText(); }
  catch { input.focus(); return toast(coarse.matches ? "Long-press the text box and choose Paste." : "Press \u2318V (Ctrl+V) to paste.", true); }
  if (!t.trim()) return toast("Your clipboard is empty.", true);
  input.value = t; $("#inName").textContent = "input.txt";
  folded.clear(); active = -1; input.scrollTop = 0; out.scrollTop = 0;
  render(); save();
  if (isPhone()) setView("read");
});

// "Show in text" / "Show in Read" chip: tap-based linking on phones
const jump = $("#jump"); let jumpT = 0, jumpAction = null;
function placeJump() {
  if (jump.hidden) return;
  const vv = window.visualViewport, bottom = vv ? vv.offsetTop + vv.height : innerHeight;
  const bar = document.querySelector(".mbar").getBoundingClientRect();
  const edge = document.activeElement === input ? bottom : Math.min(bottom, bar.top || bottom);
  jump.style.top = Math.round(edge - 12 - jump.offsetHeight) + "px";
}
function showJump(label, action) {
  if (!isPhone()) return;
  jump.textContent = label; jumpAction = action; jump.hidden = false; placeJump();
  requestAnimationFrame(() => jump.classList.add("show"));
  clearTimeout(jumpT); jumpT = setTimeout(hideJump, 5000);
}
function hideJump() {
  jump.classList.remove("show"); clearTimeout(jumpT);
  jumpT = setTimeout(() => { if (!jump.classList.contains("show")) jump.hidden = true; }, 220);
}
jump.addEventListener("click", () => { const a = jumpAction; hideJump(); if (a) a(); });
window.visualViewport?.addEventListener("resize", placeJump);
window.visualViewport?.addEventListener("scroll", placeJump);
input.addEventListener("click", () => {
  if (isPhone() && linkedSid >= 0) showJump("Show in Read \u2192", () => setView("read"));
});

// swipe between panes; in Focus mode, vertical swipes step between sentences
let sw = null;
mainEl.addEventListener("touchstart", (e) => {
  if (!isPhone() || e.touches.length !== 1 || openPopEl) { sw = null; return; }
  const t = e.touches[0];
  sw = { x: t.clientX, y: t.clientY, t: performance.now(), lock: null, dx: 0, editing: document.activeElement === input, inOut: !!e.target.closest("#out") };
}, { passive: true });
mainEl.addEventListener("touchmove", (e) => {
  if (!sw) return;
  const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  if (!sw.lock) {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    sw.lock = !sw.editing && Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
    if (sw.lock === "x") { document.body.classList.add("dragging"); hideJump(); }
  }
  if (sw.lock === "x") {
    const base = view === "read" ? 1 : 0;
    const dv = Math.max(-0.06, Math.min(1.06, base - dx / mainEl.clientWidth));
    document.body.style.setProperty("--dv", dv.toFixed(4));
    sw.dx = dx;
  }
}, { passive: true });
function endSwipe(e) {
  if (!sw) return;
  const s = sw; sw = null;
  if (s.lock === "x") {
    document.body.classList.remove("dragging");
    document.body.style.removeProperty("--dv");
    const speed = Math.abs(s.dx) / Math.max(1, performance.now() - s.t);
    if (Math.abs(s.dx) > mainEl.clientWidth * 0.25 || speed > 0.5) setView(s.dx < 0 ? "read" : "text");
  }
}
mainEl.addEventListener("touchend", endSwipe);
mainEl.addEventListener("touchcancel", () => { if (sw && sw.lock === "x") { document.body.classList.remove("dragging"); document.body.style.removeProperty("--dv"); } sw = null; });

/* ---------- bookmarklet: send a page selection here via the URL hash (never hits a server) ---------- */
const appURL = location.origin + location.pathname;
const bm = $("#bm"), tip = $("#bmTip");
// Runs on the *other* page. With a selection, send it. Without one, send just the main content:
// headings, paragraphs and list items, skipping menus, banners, sidebars, footers and citation marks.
function grabText(app) {
  if (location.href.split("#")[0] === app) return;   // already here: don't feed codeshape its own UI
  let t = String(getSelection()).trim();
  if (!t) {
    const arts = document.querySelectorAll("article");
    const root = document.querySelector("main,[role=main]") || (arts.length === 1 ? arts[0] : null) || document.body;
    const skip = "nav,footer,aside,form,button,dialog,[role=navigation],[role=banner],[role=contentinfo],[role=dialog],[aria-hidden=true],[hidden],.navbox,.infobox,.sidebar,.toc,.reflist,.references,.mw-editsection,#siteNotice,.hatnote,figure";
    const out = []; let prevLi = false;
    root.querySelectorAll("h1,h2,h3,h4,p,li,blockquote,pre").forEach((e) => {
      if (e.closest(skip) || !e.offsetParent) return;
      if (e.tagName === "P" && e.closest("li,blockquote")) return;
      if (e.tagName === "LI" && e.querySelector("li,p,h1,h2,h3,h4,h5,h6")) return;
      let s = e.innerText.replace(/\[(?:\d+|[a-z]|citation needed|note \d+)\]/gi, "").replace(/\s+/g, " ").trim();
      const words = s.split(" ").length;
      if (!s) return;
      const li = e.tagName === "LI";
      if (/^H\d/.test(e.tagName)) s = "# " + s;
      else if (li) { if (words < 4) return; s = "- " + s; }
      else if (words < 5) return;
      out.push((out.length ? (li && prevLi ? "\n" : "\n\n") : "") + s); prevLi = li;
    });
    t = out.join("");
    const h1 = document.querySelector("h1");
    if (h1 && !root.contains(h1) && h1.innerText.trim()) t = "# " + h1.innerText.trim() + "\n\n" + t;
    if (t.length < 160) t = root.innerText;
  }
  window.open(app + "#t=" + encodeURIComponent(t.slice(0, 12000)), "_blank");
}
bm.href = "javascript:" + encodeURIComponent(`(${grabText})(${JSON.stringify(appURL)})`);
bm.addEventListener("click", (e) => {
  e.preventDefault();
  const r = bm.getBoundingClientRect();
  tip.style.top = r.bottom + 8 + "px"; tip.style.right = Math.max(8, innerWidth - r.right) + "px";
  tip.classList.add("show"); clearTimeout(tip._t); tip._t = setTimeout(() => tip.classList.remove("show"), 3200);
});
function readHash() {
  if (!location.hash.startsWith("#t=")) return;
  let t; try { t = decodeURIComponent(location.hash.slice(3)); } catch { return; }
  history.replaceState(null, "", location.pathname + location.search);
  if (isSelfScrape(t)) return;
  input.value = t;
  folded.clear(); render(); save();
}
addEventListener("hashchange", readHash);

document.fonts.ready.then(() => { charW = 0; render(); });
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (fitWidth() !== lastFit) render(); }, 120); });
applyText();
readHash();
render();
setFocus(state.focus);
setView(input.value.trim() ? "read" : "text");
window.__codeshape = { reshape, toPlain, locateSpans, openFile, setView, get view() { return view; }, get model() { return model; } };
