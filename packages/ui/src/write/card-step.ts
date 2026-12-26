/**
 * What comes of an act on the card (`card-state.ts`): the card as it is then, and what it asks of
 * its host. One text's card is done with whole as the person goes on, so nothing of it can be put
 * into the next. An answer is known until then, so a mode come back to is there at once. Pure.
 */
import type { CardStep } from './card-heard.ts'
import { hear, keep, still } from './card-heard.ts'
import type { CardAct, CardAsk, CardLine, CardStage, CardState } from './card-state.ts'
import {
  answerText,
  askedKey,
  howOf,
  isOpen,
  isReady,
  NO_CARD,
  piecesOf,
  rowsOf,
  wished,
  workOf,
} from './card-state.ts'
import { targetOf } from './language.ts'
import type { WriteEvent, WriteMode, WriteRefusal, WriteUnasked } from './write-port.ts'

type ProblemEvent = Extract<WriteEvent, { kind: 'problem' }>

const GONE: CardStage = 'gone'
const OPEN: CardStage = 'open'
const STOP: CardAsk = { kind: 'stop' }

/** The card with nothing of its text left. */
const gone = (state: CardState): CardState => ({ ...NO_CARD, turn: state.turn + 1 })

/** The person goes on, once `first` is done. */
const leave = (state: CardState, ...first: readonly CardAsk[]): CardStep => ({
  state: gone(state),
  asks: [...first, { kind: 'leave' }],
})

const tell = (state: CardState, line: CardLine): CardStep =>
  still({ ...gone(state), stage: 'told', line })

const REFUSED: { readonly [R in WriteRefusal]: Pick<CardLine, 'words' | 'offers'> } = {
  secret: { words: 'Passwords are never read', offers: null },
  closed: { words: 'Terminals are left alone', offers: null },
  long: { words: 'Too long. Select a part of it.', offers: null },
  silent: { words: 'This app does not answer', offers: null },
  none: { words: 'No text here. Select it first.', offers: null },
  reads: { words: 'Localix Code may not read other apps yet', offers: 'allow' },
}

const UNASKED: { readonly [U in WriteUnasked]: Omit<ProblemEvent, 'kind'> } = {
  sees: { why: 'Let Localix Code see the screen, then try again', localixd: false },
  unseen: { why: 'This window cannot be seen', localixd: false },
  silent: { why: 'Localix Code did not answer', localixd: true },
}

/** The system asks for it at this moment. */
const ASKED_NOW: ReadonlySet<WriteUnasked> = new Set<WriteUnasked>(['sees'])

/** The modes of a typed text, and of an empty place. */
const TYPED: readonly WriteMode[] = ['correct', 'translate', 'continue']
const EMPTY: readonly WriteMode[] = ['reply']
/** What takes a while: the person does other things meanwhile, and it waits for them. */
const PATIENT: ReadonlySet<WriteMode> = new Set<WriteMode>(['continue', 'reply'])
/** What is said of the window the place is in, so a picture of it goes too. */
const PICTURED: ReadonlySet<WriteMode> = new Set<WriteMode>(['reply'])

/** The agent asked for what the card is at. */
const ask = (state: CardState): CardStep => ({
  state: {
    ...state,
    busy: true,
    doing: null,
    problem: null,
    asking: false,
    note: null,
  },
  asks: [{ kind: 'ask', work: workOf(state), text: state.text, picture: PICTURED.has(state.mode) }],
})

/** What there is of the text in `mode`: known already, or asked for. */
function go(state: CardState, mode: WriteMode, into: string): CardStep {
  const next: CardState = {
    ...state,
    mode,
    into,
    word: null,
    row: 0,
    wish: '',
    problem: null,
    asking: false,
    note: null,
    doing: null,
  }
  const answer = state.known[askedKey(next)] ?? null
  if (answer === null) return ask({ ...next, answer })
  // What was under way is of no use now.
  return { state: { ...next, answer, busy: false }, asks: state.busy ? [STOP] : [] }
}

function turnTo(state: CardState, mode: WriteMode): CardStep {
  const there = mode === state.mode && state.line === null
  if (there || !state.modes.includes(mode)) return still(state)
  const into = targetOf(state.text, state.languages)
  return go({ ...state, stage: 'open', line: null }, mode, into)
}

/** The words in the field are how the answer shown is wanted. */
function change(state: CardState): CardStep {
  const wish = wished(state)
  return {
    state: { ...state, words: '', wish, busy: true, doing: null, note: null },
    asks: [{ kind: 'change', work: workOf(state), wish }],
  }
}

function put(state: CardState): CardStep {
  const text = answerText(state)
  if (text === null || !isReady(state)) return still(state)
  return { state: { ...state, putting: true }, asks: [{ kind: 'put', text, how: howOf(state) }] }
}

/** Return, by what is on the card: asked again, changed as is typed, or put in. */
function enter(state: CardState): CardStep {
  if (state.problem !== null) return ask({ ...state, answer: null })
  if (wished(state) === '') return put(state)
  return state.busy || state.answer === null ? still(state) : change(state)
}

function stop(state: CardState): CardStep {
  if (!state.busy) return still(state)
  const answer = state.known[askedKey(state)] ?? state.answer
  return {
    state: {
      ...state,
      busy: false,
      doing: null,
      answer,
      words: state.words === '' ? state.wish : state.words,
      wish: '',
      problem: answer === null ? { why: 'Stopped', localixd: false } : null,
    },
    asks: [STOP],
  }
}

/** The place `by` steps from `at` among `count`, going round. */
const round = (at: number, by: number, count: number): number => (at + by + count) % count

function toWord(state: CardState, by: number): CardState {
  const open = piecesOf(state).flatMap((piece, at) => (isOpen(piece) ? [at] : []))
  if (open.length === 0) return state
  const at = state.word === null ? (by > 0 ? -1 : open.length) : open.indexOf(state.word)
  return { ...state, word: open[round(at, by, open.length)] ?? null }
}

function turnWord(state: CardState, at: number): CardState {
  const pieces = piecesOf(state)
  const piece = pieces[at]
  if (state.busy || piece === undefined || !isOpen(piece)) return state
  return keep(state, {
    kind: 'corrected',
    pieces: pieces.with(at, { ...piece, kept: !piece.kept }),
  })
}

const choose = (state: CardState, row: number): CardState =>
  row < rowsOf(state).length ? { ...state, row } : state

/** What a chat begins with: the person's words, then the text, or what was made of an empty one. */
const chatText = (state: CardState): string =>
  [wished(state), state.text.trim() || (answerText(state) ?? '').trim()]
    .filter((part) => part !== '')
    .join('\n\n')

const ACTS: {
  readonly [K in CardAct['kind']]: (
    state: CardState,
    act: Extract<CardAct, { kind: K }>,
  ) => CardStep
} = {
  opened: (state, { text, mode, languages }) => {
    const modes = text.trim() === '' ? EMPTY : TYPED
    const fresh: CardState = { ...gone(state), stage: 'waiting', text, modes, languages }
    const first = modes.includes(mode) ? mode : (modes[0] ?? mode)
    return go(fresh, first, targetOf(text, languages))
  },
  refused: (state, { why }) => tell(state, { ...REFUSED[why], done: false }),
  left: (state) => {
    if (state.stage === GONE) return still(state)
    // Going in brings the text's app to the front by our own doing.
    const waited = state.stage === OPEN || PATIENT.has(state.mode)
    const stays = state.putting || state.asking || (state.busy && waited)
    return stays ? still({ ...state, away: true }) : leave(state)
  },
  // Nobody comes back to a line they are at: they have done with it.
  back: (state) =>
    state.away || state.stage === OPEN ? still({ ...state, away: false }) : leave(state),
  closed: (state) => still(gone(state)),
  heard: (state, { event }) => hear(state, event),
  unasked: (state, { why }) => {
    const { state: said } = hear(state, { kind: 'problem', ...UNASKED[why] })
    return still({ ...said, asking: said !== state && ASKED_NOW.has(why) })
  },
  landed: (state, { put: came }) => {
    // Closed meanwhile, there is nothing to say it on.
    if (!state.putting) return still(state)
    return 'why' in came
      ? tell(state, { words: came.why, done: false, offers: null })
      : leave(state)
  },
  undone: (state, { why }) =>
    still(state.putting ? { ...state, putting: false, note: why } : state),
  passed: (state, { turn }) =>
    state.line !== null && turn === state.turn ? leave(state) : still(state),
  words: (state, { text }) => still({ ...state, words: text, note: null }),
  mode: (state, { mode }) => turnTo(state, mode),
  next: (state, { by }) => {
    const { modes, mode } = state
    return turnTo(state, modes[round(modes.indexOf(mode), by, modes.length)] ?? mode)
  },
  into: (state, { tag }) => {
    const languages = { ...state.languages, chosen: tag }
    const next = go({ ...state, languages }, 'translate', tag)
    return { state: next.state, asks: [{ kind: 'into', tag }, ...next.asks] }
  },
  choose: (state, { row }) => still(choose(state, row)),
  pick: (state, { row }) => put(choose(state, row)),
  walk: (state, { by }) => {
    const count = rowsOf(state).length
    return still(count === 0 ? state : { ...state, row: round(state.row, by, count) })
  },
  step: (state, { by }) => still(toWord(state, by)),
  word: (state, { at }) => still(turnWord(state, at)),
  enter,
  escape: (state) => (state.words === '' ? leave(state) : still({ ...state, words: '' })),
  stop,
  copy: (state) => {
    const text = answerText(state)?.trim()
    if (!text) return still(state)
    return { state: { ...state, putting: true, note: null }, asks: [{ kind: 'copy', text }] }
  },
  chat: (state) => leave(state, { kind: 'chat', text: chatText(state) }),
  allow: (state) => leave(state, { kind: 'allow', what: 'reads' }),
  leave: (state) => leave(state),
}

/** What the shell or the clock tells; every other act is the person's, who is then at the card. */
const TOLD: ReadonlySet<CardAct['kind']> = new Set<CardAct['kind']>([
  'opened',
  'refused',
  'left',
  'back',
  'closed',
  'heard',
  'unasked',
  'landed',
  'undone',
  'passed',
])

export function stepCard(state: CardState, act: CardAct): CardStep {
  const own = !TOLD.has(act.kind)
  // While an answer goes in nothing more is taken of the person: a second Return is none.
  if (own && state.putting) return still(state)
  const step = ACTS[act.kind] as (state: CardState, act: CardAct) => CardStep
  return step(own && state.away ? { ...state, away: false } : state, act)
}
