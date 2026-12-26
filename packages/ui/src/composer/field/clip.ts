/**
 * Copying a stretch of the message with what stands in it. To every other place it is words, each
 * thing by its name; put back into a message of this window, it is what it was. What was copied is
 * remembered here by those words, so nothing of it lies in the clipboard but what a person reads.
 */
import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { DraftPart } from '@localix-code/contracts'

import type { Draft } from '../../host.tsx'
import { MARK } from '../draft-text.ts'
import { nameOf } from '../part-name.ts'
import type { Chip } from './chips.ts'
import { chipsIn, hostOf } from './chips.ts'

/** The words a stretch reads as elsewhere. */
function saidAs({ text, parts }: Draft): string {
  let at = 0
  return text.replaceAll(MARK, () => {
    const part: DraftPart | undefined = parts[at++]
    return part === undefined ? '' : `@${nameOf(part)}`
  })
}

let copied: { readonly said: string; readonly stretch: Draft } | null = null

/** One way of breaking lines: a clipboard may bring another system's. */
const lines = (text: string): string => text.replaceAll('\r\n', '\n')

/** What was copied here as `text`, with what stood in it; null for words from anywhere else. */
export const copiedAs = (text: string): Draft | null =>
  copied !== null && copied.said === lines(text) ? copied.stretch : null

/** `name` as a word of its own: not a piece of a longer one. */
const word = (name: string): RegExp =>
  new RegExp(
    `(?<![\\p{L}\\p{N}_./-])${name.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`,
    'u',
  )

/**
 * Words put over a stretch with things in it, as a program does that corrects or translates what a
 * person wrote: it reads each thing as its name, so where its name still stands in the words, in
 * the same order, the thing stays. Null where the words name none of them.
 */
export function keptIn(said: string, chips: readonly Chip[]): Draft | null {
  let text = ''
  let rest = lines(said)
  const parts: DraftPart[] = []
  for (const chip of chips) {
    const name = (hostOf(chip).textContent ?? '').trim()
    const found = name === '' ? null : word(name).exec(rest)
    if (found === null) continue
    text += rest.slice(0, found.index) + MARK
    rest = rest.slice(found.index + name.length)
    parts.push(chip.part)
  }
  return parts.length === 0 ? null : { text: text + rest, parts }
}

export const COPYING: Extension = [
  EditorView.clipboardOutputFilter.of((text, state) => {
    const { from, to } = state.selection.main
    const parts = chipsIn(state, from, to).map(({ chip }) => chip.part)
    const stretch = { text, parts }
    const said = saidAs(stretch)
    copied = parts.length === 0 ? null : { said, stretch }
    return said
  }),
  // A stretch dragged away would come down as words alone, so one with something in it stays.
  EditorView.domEventHandlers({
    dragstart: (event, view) => {
      const { from, to } = view.state.selection.main
      if (chipsIn(view.state, from, to).length === 0) return false
      event.preventDefault()
      return true
    },
  }),
]
