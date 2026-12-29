/**
 * The states the catalogue draws the window over other apps in (`spot-frame.tsx`): where the person
 * is, what they press, what the agent answers, and what stands in the stack by then.
 */
import type { VOICES } from '@localix-code/fixtures'
import type { Look, SpotTold } from '@localix-code/ui'

type Path = Look['spot']['path']
const look = (
  app: readonly [string, string],
  title: string,
  path: Path,
  {
    text = '',
    fields = 1,
    selected = '',
  }: { readonly text?: string; readonly fields?: number; readonly selected?: string } = {},
): Look => ({
  text,
  window: title,
  spot: {
    app: { id: app[0], name: app[1] },
    window: { title, file: null, address: null },
    path,
    chosen: { text: selected, editable: true, files: [], rows: 0 },
    fields,
  },
})
const field = (name: string, value: string): Path => [
  { part: 'text', name, value, can: ['write'] },
  { part: 'page', name: '', value: null, can: [] },
  { part: 'window', name: '', value: null, can: [] },
]

const MAIL = ['com.apple.mail', 'Mail'] as const
const SAFARI = ['com.apple.Safari', 'Safari'] as const
const TYPED =
  'i has recieved the invoice yesterday, thanks! Can you send me teh second one to? I would like to pay both this week.'
const typed = look(MAIL, 'Re: Invoices for November', field('Message', TYPED), { text: TYPED })
const blank = look(['com.tinyspeck.slackmacgap', 'Slack'], 'design', field('Message to design', ''))
const form = look(
  SAFARI,
  'Company registration',
  [
    { part: 'line', name: 'Company name', value: '', can: ['write'] },
    { part: 'form', name: 'Registration', value: null, can: [] },
    { part: 'page', name: '', value: null, can: [] },
  ],
  { fields: 9 },
)
const page: Path = [{ part: 'page', name: '', value: null, can: [] }]
const chosen = look(SAFARI, 'Company registration', page, {
  selected: 'Two directors, each with a passport number',
})
const picture = look(['com.apple.Preview', 'Preview'], 'plan-3.png', [
  { part: 'picture', name: '', value: null, can: [] },
])

const FIXED =
  '1| I have received the invoice yesterday, thanks! Can you send me the second one, too? I would like to pay both this week.'
const REPLIES = [
  'A landing page is €1,150 and takes 9 working days.',
  'With the rush option it’s €1,495, in about 5 days.',
  'It’s 9 working days as a rule. When do you need it by?',
].join('\n---\n')
const SAYS = `The page asks for what a company needs to be entered in the register:

- **Company name**, checked against the register as you type
- **Two directors**, each with a passport number
- **A registered address**, which cannot be a post box

You can save it half filled in: a draft is kept for 30 days.`

export interface SpotFrame {
  readonly label: string
  readonly told: SpotTold | null
  /** The button pressed, by its words. */
  readonly press?: string
  readonly answer?: string
  readonly busy?: true
  readonly types?: string
  /** What it asks: a press it may not do unasked, or leave to run a command. */
  readonly asks?: 'press' | 'run'
  /** The row chosen in the line's menu; empty, the menu stands open. */
  readonly more?: string
  /** Left while its agent works, then another app, left before its agent is done. */
  readonly leaves?: Look
  /** Opened in this app after that. */
  readonly next?: Look
  /** The pointer is on the folded window. */
  readonly pointed?: true
  /** The agent took a picture on its way. */
  readonly steps?: true
  /** All of the talk is unfolded. */
  readonly whole?: true
  /** That picture is pressed. */
  readonly enlarges?: true
  /** The projects are open to choose from. */
  readonly project?: true
  /** The key that calls the window is held: a voice is heard, up to `until` milliseconds of it. */
  readonly speaks?: true
  readonly until?: number
  /** What the computer can hear; its own two languages, where nothing is said. */
  readonly languages?: keyof typeof VOICES
  /** The voice ended by itself. */
  readonly fell?: 'silent' | 'microphone-refused'
}

const NOW = { project: '/home/ana/shop', folder: '/home/ana/shop', harness: null, options: [] }
export const opened = (at: Look, desk = 1): SpotTold => ({
  kind: 'opened',
  desk,
  from: null,
  look: at,
  now: NOW,
})

/** Two apps left while their agents work: the first one's goes on, the second one's is done since. */
const LEFT = {
  told: opened(form),
  press: 'Fill the form',
  answer: 'Filled in.',
  leaves: typed,
} as const

export const STATES: Readonly<Record<string, SpotFrame>> = {
  typed: { label: 'A typed text', told: opened(typed) },
  blank: { label: 'An empty message', told: opened(blank) },
  form: { label: 'A form', told: opened(form) },
  chosen: { label: 'Words chosen on a page', told: opened(chosen) },
  picture: { label: 'A picture', told: opened(picture) },
  words: { label: 'Words of one’s own', told: opened(typed), types: 'say that I pay on Friday' },
  listens: { label: 'Listening', told: opened(typed), speaks: true, until: 0 },
  speaks: { label: 'A voice, as it is heard', told: opened(typed), speaks: true },
  'speaks-reply': {
    label: 'A voice, under an answer',
    told: opened(form),
    press: 'Summarize',
    answer: SAYS,
    speaks: true,
  },
  'speaks-working': {
    label: 'A voice, while the agent works',
    told: opened(form),
    press: 'Fill the form',
    answer: 'I have the company’s papers, and fill in its name and address.',
    busy: true,
    speaks: true,
    until: 1500,
  },
  'speaks-first': {
    label: 'A voice, with no language yet',
    told: opened(typed),
    speaks: true,
    languages: 'none',
  },
  'speaks-coming': {
    label: 'A voice, its language on its way',
    told: opened(typed),
    speaks: true,
    languages: 'coming',
  },
  'speaks-silent': { label: 'Nothing was heard', told: opened(typed), fell: 'silent' },
  'speaks-refused': {
    label: 'The microphone is not allowed',
    told: opened(typed),
    fell: 'microphone-refused',
  },
  'speaks-refused-reply': {
    label: 'The microphone is not allowed, under an answer',
    told: opened(typed),
    press: 'Fix',
    answer: FIXED,
    fell: 'microphone-refused',
  },
  fixing: { label: 'Fixing', told: opened(typed), press: 'Fix', busy: true },
  working: {
    label: 'At work',
    told: opened(form),
    press: 'Fill the form',
    answer: 'I have the company’s papers, and fill in its name and address.',
    busy: true,
  },
  reading: {
    label: 'A long answer, read as it comes',
    told: opened(form),
    press: 'Summarize',
    answer: SAYS,
    busy: true,
  },
  fixed: { label: 'Fixed', told: opened(typed), press: 'Fix', answer: FIXED },
  clean: { label: 'No mistakes found', told: opened(typed), press: 'Fix', answer: 'OK' },
  translated: {
    label: 'Translated',
    told: opened(typed),
    press: 'Translate',
    answer:
      'Recibí la factura ayer, ¡gracias! ¿Me puedes enviar también la segunda? Me gustaría pagar las dos esta semana.',
  },
  long: {
    label: 'An answer that is taller than the window',
    told: opened(form),
    press: 'Summarize',
    answer: [SAYS, SAYS, SAYS, SAYS].join('\n\n'),
  },
  whole: {
    label: 'All of the talk',
    told: opened(form),
    press: 'Summarize',
    answer: SAYS,
    steps: true,
    whole: true,
  },
  project: { label: 'Another project', told: opened(typed), project: true },
  replies: { label: 'Replies', told: opened(blank), press: 'Reply', answer: REPLIES },
  says: { label: 'An answer to read', told: opened(form), press: 'Summarize', answer: SAYS },
  asks: {
    label: 'A press that needs a word',
    told: opened(form),
    press: 'Fill the form',
    answer: 'Everything is filled in but the passport numbers.',
    busy: true,
    asks: 'press',
  },
  more: { label: 'More to do', told: opened(typed), more: '' },
  'more-asked': {
    label: 'More to do, once there is a talk',
    told: opened(form),
    press: 'Summarize',
    answer: SAYS,
    more: '',
  },
  model: { label: 'The model', told: opened(typed), more: 'Model' },
  commands: { label: 'Commands', told: opened(typed), types: '/' },
  again: {
    label: 'The talk goes on in its app',
    told: opened(form),
    press: 'Summarize',
    answer: SAYS,
    next: chosen,
  },
  enlarged: {
    label: 'A picture of the talk, large',
    told: opened(form),
    press: 'Summarize',
    answer: SAYS,
    steps: true,
    whole: true,
    enlarges: true,
  },
  runs: {
    label: 'Leave to run a command',
    told: opened(form),
    press: 'Fill the form',
    busy: true,
    asks: 'run',
  },
  folded: { label: 'Folded, with nothing at work', told: null },
  'folded-pointed': { label: 'Folded, under the pointer', told: null, pointed: true },
  works: { label: 'Folded, with other apps', ...LEFT },
  'works-lines': {
    label: 'Folded with other apps, under the pointer',
    ...LEFT,
    pointed: true,
  },
  'works-asks': {
    label: 'A press asked from another app',
    ...LEFT,
    asks: 'press',
  },
  'works-runs': {
    label: 'A command asked from another app',
    ...LEFT,
    asks: 'run',
  },
  'works-open': { label: 'Open, with the stack', ...LEFT, next: blank },
  'works-open-asks': {
    label: 'Open, and another app asks',
    ...LEFT,
    next: blank,
    asks: 'press',
  },
  'refused-reads': { label: 'No leave to read yet', told: { kind: 'refused', why: 'reads' } },
  'refused-closed': { label: 'Left alone', told: { kind: 'refused', why: 'closed' } },
}

/** What is set for it, or, by `steps`, the first ones the person is led through, as Wing stands. */
export interface SettingsFrame {
  readonly label: string
  readonly steps?: boolean
  readonly there: Stands
  /** How it stands once the steps are up. */
  readonly later?: Stands
}

interface Stands {
  readonly runs: boolean
  readonly reads: boolean
  readonly sees: boolean
}

export const SETTINGS: Readonly<Record<string, SettingsFrame>> = {
  'steps-first': {
    label: 'Opened for the first time',
    steps: true,
    there: { runs: true, reads: false, sees: false },
  },
  'steps-reads': {
    label: 'Opened for the first time, and allowed to read',
    steps: true,
    there: { runs: true, reads: false, sees: false },
    later: { runs: true, reads: true, sees: false },
  },
  'settings-off': {
    label: 'Settings, Localix Wing',
    there: { runs: false, reads: false, sees: false },
  },
  'settings-asks': {
    label: 'Settings, Localix Wing, on and not allowed yet',
    there: { runs: true, reads: false, sees: false },
  },
  'settings-on': {
    label: 'Settings, Localix Wing, on',
    there: { runs: true, reads: true, sees: true },
  },
}

/** The window's states, then its first steps and its section of Settings, as the catalogue lists them. */
export const SPOT_FRAMES: readonly (readonly [string, string])[] = Object.entries({
  ...STATES,
  ...SETTINGS,
}).map(([name, { label }]) => [name, label] as const)
