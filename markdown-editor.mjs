import { EditorSelection, EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, keymap } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';

const styles = {
  Emphasis: 'md-em', StrongEmphasis: 'md-bold', InlineCode: 'md-code',
  Blockquote: 'md-quote', ListMark: 'md-marker', Link: 'md-link',
  CodeText: 'md-fence', CodeInfo: 'md-marker',
};
const hidden = Decoration.replace({});

export function previewRanges(state, visibleRanges) {
  const ranges = [];
  const selections = state.selection.ranges;
  const touches = (from, to) => selections.some(r => r.from <= to && r.to >= from);
  for (const visible of visibleRanges) {
    const add = (from, to, className) => {
      from = Math.max(from, visible.from);
      to = Math.min(to, visible.to);
      if (to > from) ranges.push({ from, to, className });
    };
    syntaxTree(state).iterate({ ...visible, enter(node) {
      const { name, from, to } = node;
      const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(name);
      const style = Object.hasOwn(styles, name) ? styles[name] : null;
      if (heading) add(from, to, `md-heading md-h${heading[1]}`);
      else if (style) add(from, to, style);

      const parent = node.node.parent;
      if (!parent) return;
      if (name === 'QuoteMark' && !touches(state.doc.lineAt(from).from, state.doc.lineAt(from).to)) {
        add(from, to, null);
      } else if (!touches(parent.from, parent.to)) {
        if (name === 'EmphasisMark' || (name === 'CodeMark' && parent.name === 'InlineCode')) {
          add(from, to, null);
        } else if (name === 'HeaderMark' && parent.name.startsWith('ATXHeading')) {
          // Include the space following the opening #, not other text on the line.
          const spaces = from === parent.from
            ? (/^[ \t]+/.exec(state.sliceDoc(to, state.doc.lineAt(to).to))?.[0].length ?? 0) : 0;
          add(from, to + spaces, null);
        } else if (name === 'LinkMark' && parent.name === 'Link') {
          const next = node.node.nextSibling;
          if (state.sliceDoc(from, to) === '[') add(from, to, null);
          else if (state.sliceDoc(from, to) === ']' && next?.name === 'LinkMark' && state.sliceDoc(next.from, next.to) === '(' && state.sliceDoc(parent.to - 1, parent.to) === ')') {
            // Keep multiline destinations as source; view plugins can't hide line breaks.
            if (state.doc.lineAt(from).number === state.doc.lineAt(parent.to).number) add(from, parent.to, null);
          }
        }
      }
    }});
  }
  return ranges;
}

const livePreview = ViewPlugin.fromClass(class {
  constructor(view) { this.refresh(view); }
  update(update) {
    if (update.docChanged || update.selectionSet || update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)) this.refresh(update.view);
  }
  refresh(view) {
    const marks = previewRanges(view.state, view.visibleRanges).map(({ from, to, className }) =>
      (className ? Decoration.mark({ class: className }) : hidden).range(from, to));
    this.decorations = Decoration.set(marks, true);
  }
}, { decorations: value => value.decorations });

const setLinked = StateEffect.define();
const linked = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    if (transaction.docChanged) value = Decoration.none;
    for (const effect of transaction.effects) if (effect.is(setLinked)) {
      const span = effect.value;
      value = span ? Decoration.set([Decoration.mark({ class: 'md-linked' }).range(span.start, span.end)]) : Decoration.none;
    }
    return value;
  },
  provide: field => EditorView.decorations.from(field),
});

export function createMarkdownEditor({ parent, text, anchor, head, onEdit, onSelect, onPaste }) {
  const config = (doc, selection) => EditorState.create({ doc, selection, extensions: [
    markdown({ completeHTMLTags: false, addKeymap: false }), livePreview, linked,
    EditorView.lineWrapping, history(), keymap.of([...defaultKeymap, ...historyKeymap]),
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown input (Live Preview)', spellcheck: 'false' }),
    EditorView.domEventHandlers({ paste: onPaste }),
    EditorView.updateListener.of(update => {
      const { anchor, head } = update.state.selection.main;
      if (update.docChanged) onEdit(update.state.doc.toString(), anchor, head);
      else if (update.selectionSet) onSelect(head);
    }),
  ] });
  const view = new EditorView({ state: config(text, EditorSelection.single(anchor, head)), parent });
  let lastSpan;
  return {
    replace(text) {
      lastSpan = undefined;
      view.setState(config(text));
      view.scrollDOM.scrollTop = 0;
    },
    highlight(span, scroll) {
      if (span && (span.start >= span.end || span.end > view.state.doc.length)) span = undefined;
      if (span !== lastSpan || (span && scroll)) {
        const effects = [setLinked.of(span)];
        if (span && scroll) effects.push(EditorView.scrollIntoView(span.start, { y: 'nearest' }));
        lastSpan = span;
        view.dispatch({ effects });
      }
    },
    get selection() { return view.state.selection.main; },
    focus: () => view.focus(),
    blur: () => view.contentDOM.blur(),
    destroy: () => view.destroy(),
  };
}
