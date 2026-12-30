/**
 * A Chrome tab's key, the one place a key and every word that names one are made: `w` and its
 * number (`w1`), under the prefix its caller's tabs have. A chat of Localix Code calls Chrome with
 * its scope, and there the tabs are keyed under the window's own prefix (the runtime's
 * `CHROME_TAB_PREFIX`, `c:w1`), so the agent reads in Chrome's answers the keys it gives, and
 * nothing between rewrites them; the side panel's own chat and another client have none (`w1`).
 */
import type { CHROME_TAB_PREFIX } from '@localix-code/runtime'

/** What a tab's key starts with: the window's prefix for a scoped chat's tabs, or nothing. */
export type KeyPrefix = '' | typeof CHROME_TAB_PREFIX

/** The key of tab `n` (from 1) under `prefix`. */
export const tabKey = (prefix: KeyPrefix, n: number): string => `${prefix}w${n}`

/** What names a tab in a step's words: a key under a prefix, or one of a host's own `names`. */
export interface TabWords {
  readonly prefix: KeyPrefix
  readonly names?: readonly string[]
}

/** Chrome's tabs for a caller with no scope. */
export const CHROMES: TabWords = { prefix: '' }

/** An app's name has no more words than this. */
const NAME_WORDS = 6

/** How many of the first of `words` name a tab: of the names that fit the longest, so that an app called
 *  System Settings is not the tab `system`; 0, none does. */
export function tabWords(words: readonly string[], tabs: TabWords): number {
  for (let count = Math.min(words.length, NAME_WORDS); count > 0; count--)
    if (isTabWord(words.slice(0, count).join(' '), tabs)) return count
  return 0
}

/** Whether `word` is a tab's key, never a ref (`e12`): with `prefix` or bare, so that a bare key
 *  under a prefix is still taken as a tab and refused by its name. */
const isTabWord = (word: string, { prefix, names }: TabWords): boolean =>
  names?.some((name) => name.toLowerCase() === word.toLowerCase()) ??
  /^[a-df-z]\d+$/.test(word.startsWith(prefix) ? word.slice(prefix.length) : word)
