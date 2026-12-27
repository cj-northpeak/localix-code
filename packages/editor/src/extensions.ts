/**
 * What the editor of one file is made with: what a person expects of a code editor, the file's
 * indent and wrapping, and the slots its language, its light or dark, its mistakes and its hints
 * are put in. The order is the gutters' too: a mistake's mark stands before the line's number.
 */
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import type { Extension } from '@codemirror/state'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view'

import { insideTheWindow } from './float-place.ts'
import type { Hints } from './hints.ts'
import { HUES, PHRASES } from './hues.ts'
import { wraps } from './language.ts'
import type { Lines } from './lines.ts'
import { linesOf } from './lines.ts'
import { searchPanel } from './search-panel.ts'
import { UNDER_NUMBERS } from './under-numbers.ts'

/** What of an editor is changed while it stands. */
export interface Slots {
  readonly grammar: Compartment
  readonly scheme: Compartment
  readonly mistakes: Compartment
  readonly hints: Compartment
}

/** What an empty slot holds. */
export const NOTHING: Extension = []

export const newSlots = (): Slots => ({
  grammar: new Compartment(),
  scheme: new Compartment(),
  mistakes: new Compartment(),
  hints: new Compartment(),
})

/** Who hears the editor now: the tab it is in, replaced as the file is opened in another. */
export interface Heard {
  save: () => void
  type: (text: string) => void
  select: (lines: Lines | null) => void
  hints: Hints | null
}

export function extensionsFor(name: string, unit: string, slots: Slots, on: Heard): Extension[] {
  return [
    slots.mistakes.of(NOTHING),
    lineNumbers(),
    UNDER_NUMBERS,
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    rectangularSelection(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true, createPanel: searchPanel }),
    syntaxHighlighting(HUES),
    slots.grammar.of([]),
    slots.hints.of(NOTHING),
    insideTheWindow,
    wraps(name) ? EditorView.lineWrapping : [],
    indentUnit.of(unit),
    EditorState.tabSize.of(unit === '\t' ? 4 : unit.length),
    PHRASES,
    slots.scheme.of([]),
    EditorView.contentAttributes.of({ 'aria-label': name, spellcheck: 'false' }),
    Prec.highest(keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (on.save(), true) }])),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      indentWithTab,
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) on.type(update.state.doc.toString())
      if (update.selectionSet || update.docChanged) {
        const { from, to } = update.state.selection.main
        on.select(linesOf(from, to, (at) => update.state.doc.lineAt(at)))
      }
    }),
  ]
}
