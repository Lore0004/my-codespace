# CodeShape philosophy

**Read prose like code, without turning prose into code.** The goal is to see what belongs together without having to reread it. Monospace, indentation, and color are useful only insofar as they help with that.

## What takes priority

1. **Preserve the source.** Change the reading view, not the author's words or their order. When layout carries meaning, as in an ASCII diagram or aligned plain-text fence, leave it alone.
2. **Make sentence boundaries visible first.** A reader should be able to tell where a sentence starts, which rows continue it, and where the next one begins. For example, indent a width-only continuation so it doesn't look like a new sentence. Don't trade that cue for neater line lengths. A lowercase sentence start still resets the indent; a clause or width wrap stays indented within its sentence.
3. **Reveal relationships without inventing them.** Break or highlight a clause when the text gives a good reason to. Color causal *for* in “We left early, for the roads were closing,” but not *for* in “Bring food for the people.” When in doubt, prefer fewer cues over a misleading one.
4. **Wrap for reading, not symmetry.** Prefer breaks that keep related words together. If a wrap leaves one word alone, move up to two words down when they fit without stranding another word. Keep the continuation indent whether or not the break moves. A deliberate one-word sentence like “Wait.” is not an orphan.
5. **Make color supplementary.** The layout should still communicate structure without color. Use color to draw attention to relevant words, not as the only way to understand the grouping.

## Example: two decisions, one purpose

At 56 columns, move the break earlier to keep `first.` from hanging alone. Keep the extra indent so the reader still sees `requests arrived first.` as a continuation:

```text
  yet still disagree about
    which of two nearly simultaneous
      requests arrived first.
The order still matters.
```

The indent also helps when there is no stray word to fix:

```text
Custom AST guards plus seeded property tests delivered
  immediate payoff with zero new packages.
```

## How to judge changes

Ask: **Can I see what belongs together faster, without the formatter telling me what to think?**

Use tests for guarantees: source preservation, word order, literal fences, and agreed wrapping rules. Use before/after examples to judge what reads better; passing a test doesn't make a layout objectively better. See [PROSE-EXAMPLES.md](PROSE-EXAMPLES.md) for cases to compare. Pi and the web app share the prose engine, but can use different widths, styles, or layout defaults where their reading contexts differ.
