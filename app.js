import { buildDocument, cleanMarkdown, locateSpans, reshape } from "./document-renderer.mjs";

/* ======================= the app ======================= */
import { ariaOutputKey, dispatchOutputKey, outputHints, resolveReplaceKey } from "./output-keymap.mjs";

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
  model = buildDocument(src, Math.min(state.width, lastFit), state.markdownSource);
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
  if (e.target.closest(".prose-link") || hasOutputSelection()) return;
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
$("#replaceBrowseBtn").addEventListener("click", () => replaceFileInput.click());
document.addEventListener("keydown", (event) => {
  const id = resolveReplaceKey(event, soloOutput, replaceDialog.open, urlDialog.open);
  if (!id) return;
  event.preventDefault();
  if (!event.repeat) $(`#${id}`).click();
});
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
