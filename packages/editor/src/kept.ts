/**
 * The editors of the files opened last, kept while the page lives: a file opened again has its
 * undo history, its selection, its find and its place as they were left.
 */
import type { StateEffect } from '@codemirror/state'
import { EditorState } from '@codemirror/state'

import type { Heard, Slots } from './extensions.ts'
import { extensionsFor, newSlots } from './extensions.ts'
import { indentOf, languageOf } from './language.ts'

/** How many are kept: the one opened longest ago goes first. */
const MOST = 8

export interface Kept {
  state: EditorState
  readonly slots: Slots
  readonly heard: Heard
  /** Where it was read, by the line at its top: a height in pixels is a guess until its lines are
   *  measured. */
  scroll: StateEffect<unknown> | null
  languageLoaded: boolean
}

const all = new Map<string, Kept>()

/** Keeps the editor of the file `id` as the one opened last. */
export function keep(id: string, kept: Kept): void {
  all.delete(id)
  all.set(id, kept)
  for (const oldest of all.keys()) {
    if (all.size <= MOST) break
    all.delete(oldest)
  }
}

/** The editor of the file `id` as it was left, else a new one of `text`, heard by `heard`. */
export function opened(id: string, name: string, text: string, heard: Heard): Kept {
  const known = all.get(id)
  if (known !== undefined) {
    Object.assign(known.heard, heard)
    keep(id, known)
    return known
  }
  const slots = newSlots()
  const extensions = extensionsFor(name, indentOf(text, languageOf(name, text)), slots, heard)
  const made: Kept = {
    state: EditorState.create({ doc: text, extensions }),
    slots,
    heard,
    scroll: null,
    languageLoaded: false,
  }
  keep(id, made)
  return made
}
