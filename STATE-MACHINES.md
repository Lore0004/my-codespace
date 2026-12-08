# CodeShape state map

Keep independent lifecycles independent. Name phases where different events are legal; use a cursor, set, preference, or browser state where that is already the model. No runtime dependency or app-wide statechart.

| Owner in `app.js` | States and transitions | Rule |
| --- | --- | --- |
| `documentSource` / `openFile()` / Paste | Idle → reading file, clipboard, or URL → idle. Another read replaces the owner; direct input, Clear, or accepted bookmarklet text invalidates it. | Only the current request can publish text, filename, a completion/error toast, or switch the mobile view. Superseded reads may still finish in the background. |
| `pdfToText()` | Lazy module load (shared promise); each PDF task opens → extracts pages → destroys, including on failure. | Page count belongs to the result, not global state. The PDF.js worker owns decoding. |
| `popover` | Closed ↔ open with panel and trigger. Toggle, outside click, Escape, resize, or pane switch closes it; opening another replaces it. | Escape returns focus to the recorded trigger. The trigger and panel are owned together. |
| `swipe` | Idle → tracking → horizontal drag or native vertical scroll → idle. End can commit a pane switch; cancellation or a second touch never does. | Exiting horizontal drag always clears temporary CSS state. |
| `zenPan` / `zenGlide` | Mobile Zen touch chooses one axis for drag and glide. Touchdown, cancellation, or leaving Zen cancels the prior glide. | Never carry momentum into a new gesture. |
| `jumpState` | Hidden → offered (click or expire) → fading → hidden. A new offer can replace either visible phase. | Only the offered chip owns a clickable action. An old animation frame cannot show a retired offer. |
| `view` / `syncInert()` | Text ↔ Read on mobile; both available on desktop. Buttons, horizontal swipes, and import/paste flows can select Read. | `view` is the pane choice; `matchMedia` owns the breakpoint and DOM inertness is derived. |
| `state.focus` / `setFocus()` | Off, block (`f`), or chunk (`F`); Escape exits. On phones, scroll tracks the reading line. | Independent of mobile pane choice and browser keyboard focus. The browser owns keyboard focus. |
| `active` / `setActive()` | No row → active row → another row or none. Click, keyboard, pointer in Focus, or phone reading line can move it. | `j/k` move a row; `J/K` move a sentence; `Ctrl-D/U` move half a viewport. Sentence styling and linked text follow the selected row. |
| `folded` / `toggleFold()` | Each paragraph is expanded or folded; editing or replacement clears folded paragraphs. | A set is the state, not a separate flag per rendered row. Navigation skips hidden rows. |
| `linkedSid` | No linked sentence ↔ a sentence ID, from source caret, output hover/selection, or render reset. | Link is distinct from the active row; highlighting projects the ID onto both panes. |
| `state` / `save()` | Hydrate browser preferences and saved text; preference changes update rendering and storage. | Preferences are independent values, not mutually exclusive modes. Storage is synchronous. |
| Render scheduling | Input and reading-line scroll coalesce to an animation frame; resize debounces width checks; loaded fonts invalidate width measurement. | Callbacks read the current input/layout. `reshape()` and `locateSpans()` are transformations, not UI lifecycles. |
| Toast and bookmarklet tip | Hidden → shown → hidden by timeout. Showing again replaces the timer. | DOM visibility and one timer are enough; no second source of truth. |
| File drag overlay | Outside ↔ inside one or more nested targets with files. Leave decrements the depth; drop resets it. | Depth, not a Boolean, prevents flicker across nested elements. Separate from touch swipe. |
| Bookmarklet delivery | URL hash absent → payload received → decoded, consumed, and applied or rejected. | Accepted content takes document ownership; malformed/self-scraped content does not replace it. |

## Transition diagrams

The diagrams show the four lifecycles with named phases in code. Arrow labels are events.

```text
Document source
  idle ── open, paste, or import ──► file / clipboard / URL
  file / clipboard / URL ── current read settles ──► idle
  file / clipboard / URL ── edit / clear / bookmarklet ──► idle
  file / clipboard / URL ── another read ──► new owner
  Stale completion or failure: ignored.

Popover
  closed ── toggle ──► open(panel, trigger)
  open ── toggle same / outside click / Escape / resize / pane switch ──► closed
  open ── toggle another ──► open(new panel, new trigger)

Touch swipe
  idle ── one touch ──► tracking
  tracking ── horizontal threshold ──► horizontal drag
  tracking ── vertical or editing ──► native scroll
  horizontal drag ── release ──► idle (switch pane if threshold met)
  tracking / native scroll ── release ──► idle
  any active phase ── cancel / second touch ──► idle (no switch)

Mobile jump chip
  hidden ── offer ──► offered ── click / expire / dismiss ──► fading
  fading ── fade ends ──► hidden
  offered / fading ── new offer ──► offered (new action)
```

Run `node --test *.test.cjs` here. The lifecycle tests exercise superseded reads, PDF failure cleanup, jump-chip timing, and swipe cancellation. For a browser smoke test, serve the app over HTTP and check typing, folding, keyboard navigation, importing a PDF, and switching panes at a phone viewport width.
