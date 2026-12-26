/**
 * What Obsidian keeps of a chat in its workspace file: the page's route and the words not sent.
 * Pictures are left out, each with its place in the words: the file is written on every change of
 * the layout, and synced.
 */
import type { Draft } from '@localix-code/ui'
import { withoutParts } from '@localix-code/ui/draft-text'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isDraft = (value: unknown): value is Draft =>
  isObject(value) && typeof value['text'] === 'string' && Array.isArray(value['parts'])

const light = (draft: unknown): unknown =>
  isDraft(draft) ? withoutParts(draft, (part) => 'data' in part) : draft

export function lightSaved(saved: unknown): unknown {
  if (!isObject(saved) || !isObject(saved['drafts'])) return saved
  const drafts = Object.entries(saved['drafts']).map(([key, draft]): readonly [string, unknown] => [
    key,
    light(draft),
  ])
  return { ...saved, drafts: Object.fromEntries(drafts) }
}
