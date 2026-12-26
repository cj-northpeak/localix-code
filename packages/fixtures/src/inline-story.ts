/**
 * A message whose pictures and files stand among its words, everywhere it is seen: sent, waiting
 * in the queue, and being written (`composer-inline`), so the order a person reads is seen to be
 * one order in all three.
 */
import type { DraftPart, Item, PromptPart, QueuedPrompt } from '@localix-code/contracts'
import { promptKey } from '@localix-code/contracts'
import { MARK } from '@localix-code/ui/draft-text'

import { composerStory } from './composer-story.ts'
import { CWD, must, text, user } from './fixtures.ts'
import type { Story } from './story-types.ts'

/** A shop's button as a picture, on the ground `ground` and the button `ink`. */
const shot = (ground: string, ink: string): string =>
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="${ground}"/><rect x="24" y="28" width="180" height="16" rx="4" fill="${ink}" opacity=".35"/><rect x="24" y="56" width="240" height="12" rx="4" fill="${ink}" opacity=".2"/><rect x="24" y="132" width="128" height="40" rx="8" fill="${ink}"/></svg>`,
  )

const picture = (name: string | null, data: string) => ({
  kind: 'image' as const,
  mime: 'image/svg+xml',
  data,
  name,
})
const BEFORE = picture('before.png', shot('#f3f4f6', '#111827'))
const AFTER = picture('after.png', shot('#0f172a', '#e2e8f0'))
const file = (path: string) => ({ kind: 'file' as const, path: `${CWD}/${path}`, lines: null })
const ref = (path: string): DraftPart => ({ kind: 'ref', ref: file(path) })
const say = (words: string): PromptPart => ({ kind: 'text', text: words })

const SENT: Item = {
  ...user('u2', ''),
  kind: 'user',
  parts: [
    say('Make '),
    BEFORE,
    say(' look like '),
    AFTER,
    say('. The button is in '),
    file('src/checkout/pay-button.tsx'),
    say(' and its colours in '),
    file('src/theme.css'),
    say(', change nothing else.'),
  ],
} as Item

const WAITING: QueuedPrompt = {
  key: must(promptKey('q1')),
  state: 'waiting',
  editable: true,
  parts: [say('Then do the same in '), file('src/cart/cart-row.tsx'), say(' as in '), AFTER],
}

const DRAFT = {
  text: `Compare ${MARK} with ${MARK}: the shadow of the first is right, the text of the second. Both come from ${MARK}, line 40.`,
  parts: [
    picture(null, BEFORE.data),
    picture(null, AFTER.data),
    ref('src/checkout/pay-button.tsx'),
  ],
}

export function inlineStory(now: number): Story {
  const story = composerStory(now, DRAFT)
  const open = Object.fromEntries(
    Object.entries(story.state.open).map(([id, view]) => [
      id,
      {
        ...view,
        items: [
          ...view.items,
          SENT,
          text('a2', 'The button takes the dark look of the second picture.'),
        ],
        turn: { state: 'running' as const, since: now - 9000, stopReason: null },
        queue: [WAITING],
      },
    ]),
  )
  return { ...story, state: { ...story.state, open } }
}
