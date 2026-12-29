/**
 * Where a voice's words stand in the field while they are heard: at the caret, before it, drawn by
 * React into a node of its own (`voice/live-words.tsx`). They are no part of the message until they
 * are final, so nothing half-heard is kept or sent, and nothing is typed among them meanwhile.
 */
import type { Extension } from '@codemirror/state'
import { EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'

import { HostWidget } from './chips.ts'

export interface Spoken {
  readonly at: number
  /** The key of the node they are drawn into (`hostOf`). */
  readonly key: object
}

/** Says that a voice is heard, or no more. */
const speaking = StateEffect.define<boolean>()

const SPOKEN = StateField.define<Spoken | null>({
  create: () => null,
  update: (spoken, transaction) => {
    let next = spoken && { ...spoken, at: transaction.changes.mapPos(spoken.at, -1) }
    for (const effect of transaction.effects)
      if (effect.is(speaking))
        next = effect.value ? { at: transaction.state.selection.main.to, key: {} } : null
    return next
  },
  provide: (field) =>
    EditorView.decorations.from(field, (spoken) =>
      spoken === null
        ? Decoration.none
        : Decoration.set(
            Decoration.widget({ widget: new HostWidget(spoken.key), side: -1 }).range(spoken.at),
          ),
    ),
})

/** The place of a voice's words, for as long as one is heard. */
export const spokenIn = (state: EditorState): Spoken | null => state.field(SPOKEN)

export const SPEAKING: Extension = [
  SPOKEN,
  EditorState.readOnly.compute([SPOKEN], (state) => spokenIn(state) !== null),
]

/** The field's own part in a voice. */
export const voiceOf = (view: EditorView) => ({
  speak: (on: boolean): void => {
    if ((spokenIn(view.state) !== null) !== on) view.dispatch({ effects: speaking.of(on) })
  },
  spokenAt: (): number | null => spokenIn(view.state)?.at ?? null,
})
