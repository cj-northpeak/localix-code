/**
 * A file's mistakes, as a host's check told them: each underlined where it is, marked beside its
 * line, and said in words over it when pointed at. By the keyboard F8 goes to the next one and
 * Shift-F8 to the one before (⇧⌘M too, where F8 is a media key), says it over the text and reads
 * it out; the editor's own description tells how many there are. A mistake keeps its place as the
 * text around it is typed, goes with the text it was in, and all of them are replaced by the next
 * check. Escape or any step of the caret puts the words away.
 */
import type { EditorState, Extension } from '@codemirror/state'
import { RangeSet, StateEffect, StateField } from '@codemirror/state'
import type { BlockInfo, Command, DecorationSet, Tooltip } from '@codemirror/view'
import {
  closeHoverTooltip,
  Decoration,
  EditorView,
  gutter,
  GutterMarker,
  hoverTooltip,
  keymap,
} from '@codemirror/view'

import { glyph } from './glyph.ts'
import { hush, say } from './over-text.ts'
import { mistakeCard } from './words.ts'

/** A mistake of the text, by its line and its column in it, both from 1. */
export interface Mistake {
  readonly line: number
  readonly column: number
  readonly says: string
}

/** A mistake at its stretch of the text; `from` is `to` on an empty line. */
interface Mark {
  readonly from: number
  readonly to: number
  readonly says: string
}

interface Marked {
  readonly marks: readonly Mark[]
  readonly lines: DecorationSet
}

const UNDERLINE = Decoration.mark({ class: 'lx-mistake' })

const drawn = (marks: readonly Mark[]): Marked => ({
  marks,
  lines: Decoration.set(
    marks.filter((mark) => mark.to > mark.from).map((mark) => UNDERLINE.range(mark.from, mark.to)),
    true,
  ),
})

const NONE = drawn([])
const setMarks = StateEffect.define<readonly Mark[]>()

const marked = StateField.define<Marked>({
  create: () => NONE,
  update: (was, change) => {
    let now = was
    if (change.docChanged && was.marks.length > 0) {
      now = drawn(
        was.marks.flatMap((mark) => {
          const from = change.changes.mapPos(mark.from, 1)
          const to = change.changes.mapPos(mark.to, -1)
          // Its text was taken away, and it went with it.
          if (to <= from && mark.to > mark.from) return []
          return [{ ...mark, from: Math.min(from, to), to }]
        }),
      )
    }
    for (const effect of change.effects) if (effect.is(setMarks)) now = drawn(effect.value)
    return now
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.lines),
})

/** The marks of an editor that shows mistakes; none in one that does not. */
const marksOf = (state: EditorState): readonly Mark[] => state.field(marked, false)?.marks ?? []

/** The stretch a mistake is underlined over: the word it begins at, else one character, else the
 *  last of its line. A place past the text (a check of a longer one) is the nearest there is. */
function markOf(state: EditorState, mistake: Mistake): Mark {
  const { doc } = state
  const line = doc.line(Math.min(Math.max(Math.trunc(mistake.line), 1), doc.lines))
  const at = Math.min(line.from + Math.max(Math.trunc(mistake.column) - 1, 0), line.to)
  if (at === line.to) return { from: Math.max(line.from, at - 1), to: at, says: mistake.says }
  const word = state.wordAt(at)
  const to = word !== null && word.to > at ? word.to : at + 1
  return { from: at, to, says: mistake.says }
}

/** Shows `mistakes` in place of those shown before, in the order they stand in the text. */
export function tellMistakes(view: EditorView, mistakes: readonly Mistake[]): void {
  const marks = mistakes
    .map((mistake) => markOf(view.state, mistake))
    .toSorted((a, b) => a.from - b.from || a.to - b.to)
  if (marks.length === 0 && marksOf(view.state).length === 0) return
  view.dispatch({ effects: setMarks.of(marks) })
}

/** Whether a pointer at `pos`, on its `side`, is over the mark. */
const over = (mark: Mark, pos: number, side: -1 | 1): boolean =>
  mark.from === mark.to
    ? pos === mark.from
    : (pos > mark.from || (pos === mark.from && side > 0)) &&
      (pos < mark.to || (pos === mark.to && side < 0))

const words = hoverTooltip((view, pos, side): Tooltip | null => {
  const here = marksOf(view.state).filter((mark) => over(mark, pos, side))
  const [first] = here
  if (first === undefined) return null
  return {
    pos: first.from,
    end: first.to,
    above: true,
    create: () => mistakeCard(here.map((mark) => mark.says)),
  }
})

/** Puts the caret at a mistake, says it over the text and reads it out. */
function goTo(view: EditorView, mark: Mark): void {
  const { state } = view
  const marks = marksOf(state)
  const place = `Mistake ${marks.indexOf(mark) + 1} of ${marks.length}`
  view.dispatch({
    selection: { anchor: mark.from },
    effects: [
      EditorView.scrollIntoView(mark.from, { y: 'nearest', yMargin: 4 * view.defaultLineHeight }),
      EditorView.announce.of(`${place}, line ${state.doc.lineAt(mark.from).number}: ${mark.says}`),
    ],
  })
  say(view, mark.from, words)
}

/** The command that goes to a mistake by where the caret is; leaves its key to others with none. */
const going =
  (pick: (marks: readonly Mark[], caret: number) => Mark | undefined): Command =>
  (view) => {
    const mark = pick(marksOf(view.state), view.state.selection.main.head)
    if (mark === undefined) return false
    goTo(view, mark)
    return true
  }

const next = going((marks, caret) => marks.find((mark) => mark.from > caret) ?? marks[0])
const previous = going(
  (marks, caret) => marks.findLast((mark) => mark.from < caret) ?? marks.at(-1),
)

const SIGN = new (class extends GutterMarker {
  override toDOM = () => glyph('error')
})()

/** The first mistake of a line of the text, by its block in the gutter. */
const firstOn = (view: EditorView, line: BlockInfo): Mark | undefined =>
  marksOf(view.state).find((mark) => mark.from >= line.from && mark.from <= line.to)

/** The marks beside the lines: pointed at, one says its line's mistake; pressed, it goes there. */
const signs = gutter({
  class: 'lx-mistake-gutter',
  markers: (view) => {
    const { doc } = view.state
    const lines = new Set(marksOf(view.state).map((mark) => doc.lineAt(mark.from).from))
    return RangeSet.of([...lines].map((from) => SIGN.range(from)))
  },
  initialSpacer: () => SIGN,
  domEventHandlers: {
    mouseover: (view, line) => {
      const mark = firstOn(view, line)
      if (mark !== undefined && view.state.field(words.active).length === 0)
        say(view, mark.from, words)
      return false
    },
    mouseout: (view) => {
      if (view.state.field(words.active).length > 0)
        view.dispatch({ effects: closeHoverTooltip(words) })
      return false
    },
    mousedown: (view, line) => {
      const mark = firstOn(view, line)
      if (mark === undefined) return false
      goTo(view, mark)
      view.focus()
      return true
    },
  },
})

/** How many there are and how to reach them, said with the editor's name as it takes the focus. */
const described = EditorView.contentAttributes.compute(
  [marked],
  (state): Record<string, string> => {
    const count = marksOf(state).length
    if (count === 0) return {}
    const many = count === 1 ? '1 mistake' : `${count} mistakes`
    return { 'aria-description': `${many}. F8 goes to the next one.` }
  },
)

/** What an editor that shows mistakes is made with; `tellMistakes` gives them. */
export const mistakesShown: Extension = [
  marked,
  words,
  signs,
  described,
  keymap.of([
    { key: 'F8', run: next, shift: previous },
    { key: 'Mod-Shift-m', run: next },
    { key: 'Escape', run: hush },
  ]),
]
