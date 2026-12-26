/**
 * The files on their way, at the places they are awaited in: each holds the spot where the caret
 * was as it was picked, whatever is typed around it meanwhile, and the file stands there once it
 * has come. They are no part of the message yet: nothing of them is in the text or kept with it.
 */
import type { EditorState, Transaction } from '@codemirror/state'
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'

import { HostWidget } from './chips.ts'

/** One file awaited: its place, and the key of the node it is drawn into (`hostOf`). */
export interface Awaited {
  readonly id: string
  readonly at: number
  readonly key: object
}

/** Says which files are on their way: a new one is awaited at the caret, one gone is let go. */
export const awaiting = StateEffect.define<readonly string[]>()

/** Says that this change puts the file with this id in its place. */
export const came = StateEffect.define<string>()

/** Each file's place after a change. One stays before what is typed at it; those awaited at the
 *  very place where the one before them has just come stand after it, in the order picked. */
function moved(files: readonly Awaited[], transaction: Transaction): readonly Awaited[] {
  if (!transaction.docChanged) return files
  const id = transaction.effects.find((effect) => effect.is(came))?.value
  const first = files.findIndex((file) => file.id === id)
  const spot = files[first]?.at
  let end = 0
  transaction.changes.iterChangedRanges((_from, _to, _start, to) => {
    end = to
  })
  return files.map((file, index) => {
    const after = first >= 0 && index > first && file.at === spot
    const at = transaction.changes.mapPos(file.at, after ? 1 : -1)
    // The file's space may be the one that was there, the change then a sign further on.
    return { ...file, at: after ? Math.max(at, end) : at }
  })
}

export const WAY = StateField.define<readonly Awaited[]>({
  create: () => [],
  update: (files, transaction) => {
    let next = moved(files, transaction)
    for (const effect of transaction.effects) {
      if (!effect.is(awaiting)) continue
      const at = transaction.state.selection.main.to
      const known = new Set(next.map((file) => file.id))
      const fresh = effect.value.filter((id) => !known.has(id)).map((id) => ({ id, at, key: {} }))
      next = [...next.filter((file) => effect.value.includes(file.id)), ...fresh].toSorted(
        (a, b) => a.at - b.at,
      )
    }
    return next
  },
  provide: (field) =>
    EditorView.decorations.from(field, (files) =>
      Decoration.set(
        // Before the caret (side -1): what is typed next comes after it, as it would after the file.
        files.map(({ at, key }) =>
          Decoration.widget({ widget: new HostWidget(key), side: -1 }).range(at),
        ),
      ),
    ),
})

/** The files awaited in the field, in the order they stand. */
export const awaitedIn = (state: EditorState): readonly Awaited[] => state.field(WAY)
