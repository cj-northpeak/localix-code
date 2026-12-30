/**
 * The messages the person has sent from this device, kept in this browser's storage (the newest
 * 100, none longer than a few pages), so ↑ in the field of any chat brings one back, after a
 * restart too (`recall.ts`). A picture is not kept, for its size; what else stood among the words
 * is. Every window reads what the others have sent. A storage that refuses keeps nothing.
 */
import type { Draft } from '../host.tsx'
import { unmarked, withoutParts } from './draft-text.ts'

const KEY = 'localix.sent'
const MOST = 100
const LONGEST = 8000

const isMessage = (one: unknown): one is Draft =>
  typeof one === 'object' &&
  one !== null &&
  'text' in one &&
  typeof one.text === 'string' &&
  'parts' in one &&
  Array.isArray(one.parts)

/** What was sent, the newest first. */
export function sentBefore(): readonly Draft[] {
  try {
    const kept: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]')
    return Array.isArray(kept) ? kept.filter(isMessage) : []
  } catch {
    return []
  }
}

/** `message` was sent: it is the newest now, and stands once however often it is sent. */
export function keepSent(message: Draft): void {
  const { text: whole, parts } = withoutParts(message, (part) => 'data' in part)
  const text = whole.trim()
  if (unmarked(text).trim() === '' || text.length > LONGEST) return
  const others = sentBefore().filter((one) => one.text !== text)
  const all = [{ text, parts }, ...others].slice(0, MOST)
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all))
  } catch {
    // Not kept: the chat's own messages still come back from its transcript.
  }
}
