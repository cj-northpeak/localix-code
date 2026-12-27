/**
 * What a card over the text says: a mistake's words, or what a word is, its name in the code's
 * face and hues over its description. Plain text from outside is set as text, never as markup.
 */
import type { TooltipView } from '@codemirror/view'
import { highlight } from '@localix-ai/flowdown/highlight'

import { glyph } from './glyph.ts'

/** A word that may stand somewhere, or what one is. */
export interface Word {
  /** The word; of one that is asked about, its whole type may stand here. */
  readonly name: string
  /** `method`, `function`, `property`, `variable`, `constant`, `keyword`, `type`; another is drawn
   *  as a word of no known kind. */
  readonly sort: string
  /** Its description. */
  readonly says?: string | null | undefined
}

const element = (tag: string, className: string, text = ''): HTMLElement => {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

/** Kept off the text it speaks of, so the line under a mistake shows. */
const OFFSET = { x: 0, y: 4 } as const

/** The mistakes at one place, each its mark and its words. */
export function mistakeCard(says: readonly string[]): TooltipView {
  const card = element('div', 'lx-said')
  card.setAttribute('role', 'tooltip')
  for (const words of says) {
    const row = element('p', 'lx-said-mistake')
    row.append(glyph('error'), element('span', 'lx-said-words', words))
    card.append(row)
  }
  return { dom: card, offset: OFFSET }
}

/** What a word is. `code` is the name its language is highlighted by, null for plain. */
export function wordCard(word: Word, code: string | null): TooltipView {
  const card = element('div', 'lx-said')
  card.setAttribute('role', 'tooltip')
  const name = element('p', 'lx-said-name', word.name)
  const reader = code === null ? null : highlight.lines(code)
  if (reader) {
    let state = reader.start
    const hues = word.name
      .split('\n')
      .map((line) => {
        // The highlighter escapes the text and adds only its own spans.
        const read = reader.line(line, state)
        state = read.end
        return read.html
      })
      .join('\n')
    // Read apart from the page, where nothing in it could run, and only its spans are taken.
    const apart = new DOMParser().parseFromString(`<pre>${hues}</pre>`, 'text/html')
    name.replaceChildren(...(apart.querySelector('pre')?.childNodes ?? []))
  }
  card.append(name)
  if (word.says) card.append(element('p', 'lx-said-about', word.says))
  return { dom: card, offset: OFFSET }
}
