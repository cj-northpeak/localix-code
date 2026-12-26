/**
 * What is attached, inside the composer's field: each part stands at its mark in the text as one
 * thing the caret steps over and one Backspace takes out, and an undo puts back as it was. The
 * field keeps where each stands; what it looks like is drawn by React into the node it is given
 * here (`hostOf`), so a chip is one chip wherever it is shown.
 */
import { invertedEffects } from '@codemirror/commands'
import type { Extension, Range, Transaction, TransactionSpec } from '@codemirror/state'
import { EditorState, StateEffect, StateField } from '@codemirror/state'
import type { DecorationSet } from '@codemirror/view'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import type { DraftPart } from '@localix-code/contracts'

import type { Draft } from '../../host.tsx'
import { MARK, marksIn } from '../draft-text.ts'

/** One thing standing in the field: itself for as long as it is there, an undo included. */
export interface Chip {
  readonly part: DraftPart
}

const hosts = new WeakMap<object, HTMLElement>()

/** The node a chip is drawn into, the same one however often the line around it is drawn again. */
export function hostOf(chip: object): HTMLElement {
  const known = hosts.get(chip)
  if (known) return known
  const made = document.createElement('span')
  made.className = 'lx-in-text'
  hosts.set(chip, made)
  return made
}

/** A node of React's among the text; its presses and its keys are its own. */
export class HostWidget extends WidgetType {
  readonly chip: object
  constructor(chip: object) {
    super()
    this.chip = chip
  }
  override eq(other: HostWidget): boolean {
    return other.chip === this.chip
  }
  override toDOM(): HTMLElement {
    return hostOf(this.chip)
  }
}

/** Says what stands at the mark `at`. */
const place = StateEffect.define<{ readonly at: number; readonly chip: Chip }>({
  map: (value, changes) => ({ ...value, at: changes.mapPos(value.at) }),
})

const standing = (chip: Chip, at: number): Range<Decoration> =>
  Decoration.replace({ widget: new HostWidget(chip), chip }).range(at, at + 1)

const chipOf = (value: Decoration): Chip => (value.spec as { readonly chip: Chip }).chip

const CHIPS = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (set, transaction) => {
    const add = transaction.effects.flatMap((effect) =>
      effect.is(place) ? [standing(effect.value.chip, effect.value.at)] : [],
    )
    const moved = set.map(transaction.changes)
    return add.length === 0 ? moved : moved.update({ add, sort: true })
  },
  provide: (field) => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of((view) => view.state.field(field)),
  ],
})

/** The chips in the field, in the order they stand. */
export function chipsOf(state: EditorState): readonly Chip[] {
  const all: Chip[] = []
  for (const at = state.field(CHIPS).iter(); at.value !== null; at.next())
    all.push(chipOf(at.value))
  return all
}

/** The chips whole inside `from…to`, with where each stands. */
export function chipsIn(state: EditorState, from: number, to: number) {
  const found: { readonly at: number; readonly chip: Chip }[] = []
  state.field(CHIPS).between(from, to, (start, end, value) => {
    if (start >= from && end <= to) found.push({ at: start, chip: chipOf(value) })
  })
  return found
}

/** Where `chip` stands now, or null once it is gone. */
export function placeOf(state: EditorState, chip: Chip): number | null {
  return chipsIn(state, 0, state.doc.length).find((each) => each.chip === chip)?.at ?? null
}

/** The message in the field. */
export const messageOf = (state: EditorState): Draft => ({
  text: state.doc.toString(),
  parts: chipsOf(state).map((chip) => chip.part),
})

/** The effects that say what stands at each mark of `insert`, put at `at`. */
export function placing(insert: string, at: number, parts: readonly DraftPart[]) {
  const effects: StateEffect<unknown>[] = []
  let from = -1
  for (const part of parts) {
    from = insert.indexOf(MARK, from + 1)
    if (from < 0) break
    effects.push(place.of({ at: at + from, chip: { part } }))
  }
  return effects
}

/** What an edit took out, for the undo of it to put back. */
const undone = invertedEffects.of((transaction) => {
  const found: StateEffect<unknown>[] = []
  transaction.changes.iterChangedRanges((from, to) => {
    for (const { at, chip } of chipsIn(transaction.startState, from, to))
      found.push(place.of({ at, chip }))
  })
  return found
})

/** A mark that came as text (a paste from elsewhere) stands for nothing here: it is left out. */
function onlyOurs(transaction: Transaction): Transaction | TransactionSpec {
  if (!transaction.docChanged) return transaction
  let marks = 0
  transaction.changes.iterChanges((...[, , , , insert]) => {
    marks += marksIn(insert.toString())
  })
  const ours = transaction.effects.filter((effect) => effect.is(place)).length
  if (marks === ours) return transaction
  const changes: { from: number; to: number; insert: string }[] = []
  transaction.changes.iterChanges((...[from, to, , , insert]) => {
    changes.push({ from, to, insert: insert.toString().replaceAll(MARK, '') })
  })
  return { changes }
}

/** The chips `parts` say, at the marks of a field that opens on them. */
export const chipsAtFirst = (text: string, parts: readonly DraftPart[]): Extension => {
  const set: Range<Decoration>[] = []
  let at = -1
  for (const part of parts) {
    at = text.indexOf(MARK, at + 1)
    if (at < 0) break
    set.push(standing({ part }, at))
  }
  return [CHIPS.init(() => Decoration.set(set)), undone, EditorState.transactionFilter.of(onlyOurs)]
}
