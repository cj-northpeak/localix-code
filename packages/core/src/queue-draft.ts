/**
 * A queued prompt back as a draft, to edit it before it goes: its words as text, files and
 * folders as their chips, a snippet as the selection it was read from (read again when sent),
 * an image as itself. Context the editor gathered at send (problems, a terminal, a diff, a chat)
 * comes back with its text, as its own chip, and goes again as it was. Pure.
 */
import type { DraftPart, PromptPart } from '@localix-code/contracts'

const BACK: {
  readonly [K in PromptPart['kind']]: (part: Extract<PromptPart, { kind: K }>) => DraftPart
} = {
  text: (part) => ({ kind: 'text', text: part.text }),
  file: (part) => ({ kind: 'ref', ref: { kind: 'file', path: part.path, lines: part.lines } }),
  folder: (part) => ({ kind: 'ref', ref: { kind: 'folder', path: part.path } }),
  snippet: (part) => ({
    kind: 'ref',
    ref: { kind: 'selection', path: part.path, lines: part.lines },
  }),
  context: (part) => ({ kind: 'ref', ref: { ...part, kind: 'kept' } }),
  image: (part) => ({ kind: 'image', mime: part.mime, data: part.data, name: part.name }),
}

/** The prompt's parts as a draft's. */
export const draftOf = (parts: readonly PromptPart[]): DraftPart[] =>
  parts.map((part) => (BACK[part.kind] as (part: PromptPart) => DraftPart)(part))
