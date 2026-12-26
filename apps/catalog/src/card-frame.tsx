/**
 * The card over other apps, alone (`?card=<state>`): the ui's own `WriteCard` over a stand-in for
 * the shell, told what the shell would tell for each state: the agent asked, a line that goes by
 * itself (it stays here: no pointer moves over it, and a still is taken at once), and the card
 * with each mode's answer, changed, failed and long. Settings' section of it is here too.
 */
import type { WriteCardPort, WriteEvent, WriteTold } from '@localix-code/ui'
import { setWrite, WriteCard } from '@localix-code/ui'
import { OtherApps } from '@localix-code/ui/catalog'
import { createRoot } from 'react-dom/client'

import { comes, drawn } from './frame.tsx'

const none = () => undefined

type Mode = Extract<WriteTold, { kind: 'opened' }>['mode']
const opened = (text: string, mode: Mode): WriteTold => ({
  kind: 'opened',
  text,
  app: 'Notes',
  mode,
})
const heard = (event: WriteEvent): WriteTold => ({ kind: 'heard', event })

const TYPED = 'i has recieved the invoice yesterday, thanks! Can you send me teh second one to?'
const same = (text: string) => ({ typed: text, put: text })
const CORRECTED = heard({
  kind: 'corrected',
  pieces: [
    { typed: 'i', put: 'I' },
    { typed: ' has', put: '' },
    { typed: ' recieved', put: ' received' },
    same(' the invoice yesterday, thanks! Can you send me'),
    { typed: ' teh', put: ' the' },
    same(' second one'),
    { typed: ' to?', put: ', too?' },
  ],
})
const TRANSLATED = heard({
  kind: 'translated',
  text: 'Recibí la factura ayer, ¡gracias! ¿Me puedes enviar también la segunda?',
})
const REPLIES = [
  'A landing page is €1,150 and takes 9 working days.',
  'With the rush option it’s €1,495, in about 5 days.',
  'It’s 9 working days as a rule. When do you need it by?',
]
const WAYS = [
  ' I would like to pay both this week.',
  ' The first one is paid already.',
  ' It was for the work in November, if that helps to find it.',
]
const PROBLEM = 'Codex is not signed in. Sign in to it in Localix Code.'
const LONG = `${'The delivery is on Thursday between nine and noon, and somebody has to be at the door. '.repeat(9)}\n\nhttps://example.com/orders/${'0123456789abcdef'.repeat(6)}`

interface CardFrame {
  readonly label: string
  readonly told: readonly WriteTold[]
  /** Controls pressed once it is told, by their names. */
  readonly press?: readonly string[]
  /** What is typed in the card's field. */
  readonly types?: string
  /** What is told after that. */
  readonly after?: readonly WriteTold[]
}

const STATES: Readonly<Record<string, CardFrame>> = {
  waiting: { label: 'Checking', told: [opened(TYPED, 'correct')] },
  'waiting-does': {
    label: 'Thinking, what the agent does',
    told: [
      opened('', 'reply'),
      heard({ kind: 'does', what: 'Reading docs/prices/landing-pages-2026.md' }),
    ],
  },
  clean: {
    label: 'No mistakes found',
    told: [
      opened('That is fine.', 'correct'),
      heard({ kind: 'corrected', pieces: [same('That is fine.')] }),
    ],
  },
  refused: { label: 'Nothing was read', told: [{ kind: 'refused', why: 'secret' }] },
  'refused-reads': { label: 'No leave to read yet', told: [{ kind: 'refused', why: 'reads' }] },
  correct: { label: 'Corrected', told: [opened(TYPED, 'correct'), CORRECTED] },
  'correct-kept': {
    label: 'Corrected, a typed word kept',
    told: [opened(TYPED, 'correct'), CORRECTED],
    press: ['received'],
  },
  'correct-long': {
    label: 'Corrected, a long text',
    told: [
      opened(LONG, 'correct'),
      heard({ kind: 'corrected', pieces: [{ typed: 'Teh', put: 'The' }, same(LONG.slice(3))] }),
    ],
  },
  translate: { label: 'Translated', told: [opened(TYPED, 'translate'), TRANSLATED] },
  'translate-doing': {
    label: 'Translating at the card',
    told: [opened(TYPED, 'correct'), CORRECTED],
    press: ['Translate'],
  },
  'translate-menu': {
    label: 'Translated, its languages',
    told: [opened(TYPED, 'translate'), TRANSLATED],
    press: ['Translate to'],
  },
  continue: {
    label: 'Ways to go on',
    told: [opened(TYPED, 'correct'), CORRECTED],
    press: ['Continue'],
    after: [heard({ kind: 'replied', replies: WAYS })],
  },
  reply: {
    label: 'Replies',
    told: [opened('', 'reply'), heard({ kind: 'replied', replies: REPLIES })],
  },
  'reply-coming': {
    label: 'Replies, more to come',
    told: [opened('', 'reply'), heard({ kind: 'replies', replies: REPLIES.slice(0, 2) })],
  },
  'reply-long': {
    label: 'Replies, long',
    told: [opened('', 'reply'), heard({ kind: 'replied', replies: [LONG, ...REPLIES] })],
  },
  change: {
    label: 'A change is typed',
    told: [opened(TYPED, 'correct'), CORRECTED],
    types: 'more formal, and say that the first one is paid already, on the 14th of the month',
  },
  'change-failed': {
    label: 'A change that failed',
    told: [opened(TYPED, 'translate'), TRANSLATED],
    types: 'more formal',
    press: ['Change'],
    after: [heard({ kind: 'problem', why: 'The model did not answer in time.', localixd: false })],
  },
  problem: {
    label: 'No answer',
    told: [opened(TYPED, 'correct'), heard({ kind: 'problem', why: PROBLEM, localixd: true })],
  },
}

/** A shell that tells the card what a frame has, once it listens. */
function shellOf(told: readonly WriteTold[]) {
  let hears: (told: WriteTold) => void = none
  const port: WriteCardPort = {
    hear: (heardBy) => {
      hears = heardBy
      for (const each of told) heardBy(each)
      return none
    },
    ask: none,
    change: none,
    stop: none,
    leave: none,
    put: () => new Promise(none),
    size: none,
    chat: none,
    allow: none,
  }
  return { port, tell: (each: WriteTold) => hears(each) }
}

/** What a person types, past the setter React keeps on the field. */
async function typed(root: HTMLElement, text: string): Promise<void> {
  const field = await comes(() => root.querySelector('textarea'))
  if (field === undefined) return
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field, text)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

const said = (each: HTMLElement) => each.getAttribute('aria-label') ?? each.textContent

async function pressed(root: HTMLElement, name: string): Promise<void> {
  const control = await comes(() =>
    [...root.querySelectorAll<HTMLElement>('button, [role="button"]')].find(
      (each) => said(each).startsWith(name) && !each.matches(':disabled'),
    ),
  )
  control?.click()
}

const SETTINGS: Readonly<Record<string, { readonly label: string; readonly on: boolean }>> = {
  'settings-off': { label: 'Settings, Other Apps', on: false },
  'settings-on': { label: 'Settings, Other Apps, on and not allowed yet', on: true },
}

/** The card's states, then its section of Settings, as the catalogue lists them. */
export const CARD_FRAMES: readonly (readonly [string, string])[] = Object.entries({
  ...STATES,
  ...SETTINGS,
}).map(([name, { label }]) => [name, label] as const)

function drawSettings(root: HTMLElement, on: boolean): void {
  setWrite({
    there: () => Promise.resolve({ reads: false, sees: false }),
    on: none,
    allow: none,
    now: none,
    chats: () => none,
    card: shellOf([]).port,
  })
  createRoot(root).render(
    <div className="catalog-wide">
      <OtherApps />
    </div>,
  )
  if (!on) return
  void (async () => {
    await pressed(root, 'Fix and reply')
    // The switch is this device's preference: the frame leaves none behind.
    localStorage.removeItem('lx-preferences')
  })()
}

export function drawCard(root: HTMLElement, name: string): void {
  root.className = 'lx-ground catalog-page'
  const settings = SETTINGS[name]
  if (settings !== undefined) return drawSettings(root, settings.on)
  const frame = STATES[name]
  if (frame === undefined) return
  // As its own page is (`apps/web` `card.tsx`): the room's width says nothing of the card's type.
  document.documentElement.dataset['frame'] = ''
  const { port, tell } = shellOf(frame.told)
  createRoot(root).render(<WriteCard port={port} />)
  void (async () => {
    await drawn()
    if (frame.types !== undefined) await typed(root, frame.types)
    for (const each of frame.press ?? []) {
      await drawn()
      await pressed(root, each)
    }
    for (const each of frame.after ?? []) tell(each)
    await drawn()
    document.documentElement.dataset['pressed'] = ''
  })()
}
