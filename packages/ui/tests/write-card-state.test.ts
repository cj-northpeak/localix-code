/**
 * What a card over another app comes to, event by event: a line while the agent is asked, a line
 * that says there is nothing to put right or why nothing was read, the card with the answer; its
 * modes, corrected words, rows, changes and failures.
 */
import { expect, test } from 'bun:test'

import type { CardAct } from '../src/write/card-state.ts'
import { answerText } from '../src/write/card-state.ts'
import { stepCard } from '../src/write/card-step.ts'
import {
  CORRECTED,
  enter,
  heard,
  opened,
  played,
  PROBLEM,
  REPLIED,
  REPLIES,
  TYPED,
  words,
} from './support/write-card.ts'

test('a text is corrected at once, and the card opens with what has changed', () => {
  const waiting = played(TYPED)
  expect(waiting.state.stage).toBe('waiting')
  expect(waiting.asks).toEqual([
    { kind: 'ask', work: { kind: 'correct' }, text: 'I has a cat', picture: false },
  ])
  const { state } = played(TYPED, CORRECTED)
  expect(state.stage).toBe('open')
  expect(state.modes).toEqual(['correct', 'translate', 'continue'])
  expect(answerText(state)).toBe('I have a cat')
})

test('Return puts the correction in the place of the text, with the words given back', () => {
  const { state, asks } = played(TYPED, CORRECTED, { kind: 'word', at: 1 }, enter)
  expect(asks.at(-1)).toEqual({ kind: 'put', text: 'I has a cat', how: 'instead' })
  // Nothing more is asked while it goes in.
  expect(stepCard(state, enter).asks).toEqual([])
  const done = stepCard(state, { kind: 'landed', put: { kind: 'done' } })
  expect(done.state.stage).toBe('gone')
  expect(done.asks).toEqual([{ kind: 'leave' }])
})

test('what was not put in is told in a line that goes by itself', () => {
  const why = 'The text has changed. Copied instead.'
  const { state } = played(TYPED, CORRECTED, enter, {
    kind: 'landed',
    put: { kind: 'copied', why },
  })
  expect(state.stage).toBe('told')
  expect(state.line?.words).toBe(why)
  const gone = stepCard(state, { kind: 'passed', turn: state.turn })
  expect(gone.state.stage).toBe('gone')
  expect(gone.asks).toEqual([{ kind: 'leave' }])
  // The time of a line of before says nothing of this one.
  expect(stepCard(state, { kind: 'passed', turn: state.turn - 1 }).state).toBe(state)
})

test('nothing to put right is a line, unless the person is at the card', () => {
  const same = heard({ kind: 'corrected', pieces: [{ typed: 'Fine.', put: 'Fine.' }] })
  const { state } = played(opened('Fine.', 'correct'), same)
  expect(state.stage).toBe('told')
  expect(state.line).toEqual({ words: 'No mistakes found', done: true, offers: 'translate' })
  const turned = stepCard(state, { kind: 'mode', mode: 'translate' })
  expect(turned.state.stage).toBe('open')
  expect(turned.asks).toEqual([
    {
      kind: 'ask',
      work: { kind: 'translate', into: 'Russian' },
      text: 'Fine.',
      picture: false,
    },
  ])
  const back = played(
    opened('Fine.', 'translate'),
    heard({ kind: 'translated', text: 'Хорошо.' }),
    { kind: 'mode', mode: 'correct' },
    same,
  )
  expect(back.state.stage).toBe('open')
  expect(stepCard(back.state, enter).asks).toEqual([])
})

test('why nothing was read is a line, and a missing leave can be given from it', () => {
  const { state } = played({ kind: 'refused', why: 'secret' })
  expect(state.line).toEqual({ words: 'Passwords are never read', done: false, offers: null })
  const asked = played({ kind: 'refused', why: 'reads' })
  expect(asked.state.line?.offers).toBe('allow')
  const allowed = stepCard(asked.state, { kind: 'allow' })
  expect(allowed.asks).toEqual([{ kind: 'allow', what: 'reads' }, { kind: 'leave' }])
  expect(allowed.state.stage).toBe('gone')
})

test('an empty place has replies of a picture of its window, and Tab goes nowhere', () => {
  const { state, asks } = played(opened('', 'reply'), heard({ kind: 'does', what: 'Reading' }))
  expect(asks).toEqual([{ kind: 'ask', work: { kind: 'reply' }, text: '', picture: true }])
  expect(state.stage).toBe('waiting')
  expect(state.doing).toBe('Reading')
  expect(state.modes).toEqual(['reply'])
  expect(stepCard(state, { kind: 'next', by: 1 }).asks).toEqual([])
})

test('replies are chosen while more come, and the chosen one is put in', () => {
  const some = heard({ kind: 'replies', replies: REPLIES.slice(0, 2) })
  const { state } = played(opened('', 'reply'), some, { kind: 'choose', row: 1 })
  expect(state.stage).toBe('open')
  expect(state.busy).toBe(true)
  const all = stepCard(state, REPLIED).state
  expect(all.row).toBe(1)
  expect(stepCard(all, enter).asks).toEqual([{ kind: 'put', text: 'No, sorry.', how: 'instead' }])
  expect(stepCard(all, { kind: 'choose', row: 7 }).state.row).toBe(1)
  const round = stepCard(stepCard(all, { kind: 'walk', by: 1 }).state, { kind: 'walk', by: 1 })
  expect(round.state.row).toBe(0)
})

test('a way to go on is put behind the text, with the space it begins with', () => {
  const next = [' And a dog.', ' Her name is Mia.', ' Do you?']
  const { asks } = played(
    opened('I have a cat.', 'correct'),
    { kind: 'mode', mode: 'continue' },
    heard({ kind: 'replied', replies: next }),
    { kind: 'pick', row: 1 },
  )
  expect(asks).toContainEqual({
    kind: 'ask',
    work: { kind: 'continue' },
    text: 'I have a cat.',
    picture: false,
  })
  expect(asks.at(-1)).toEqual({ kind: 'put', text: ' Her name is Mia.', how: 'after' })
})

test('Tab goes round the modes, and one come back to is not asked again', () => {
  const { state, asks } = played(
    TYPED,
    CORRECTED,
    { kind: 'word', at: 1 },
    { kind: 'next', by: 1 },
    heard({ kind: 'part', text: 'У меня' }),
    { kind: 'next', by: -1 },
  )
  expect(state.mode).toBe('correct')
  // The translation under way is given up; the correction stands as it was left.
  expect(asks.map((ask) => ask.kind)).toEqual(['ask', 'ask', 'stop'])
  expect(answerText(state)).toBe('I has a cat')
  expect(state.busy).toBe(false)
  expect(stepCard(state, heard({ kind: 'translated', text: 'Поздно' })).state).toBe(state)
})

test('what is heard of one mode is never shown as another’s', () => {
  const { state } = played(TYPED, CORRECTED, { kind: 'next', by: 1 })
  expect(stepCard(state, CORRECTED).state).toBe(state)
  expect(stepCard(state, REPLIED).state).toBe(state)
})

test('another language is asked for and kept, and one asked before is there', () => {
  const { state, asks } = played(
    opened('Hello, how are you?', 'translate'),
    heard({ kind: 'translated', text: 'Привет, как дела?' }),
    { kind: 'into', tag: 'el' },
  )
  expect(state.into).toBe('el')
  expect(asks.slice(1)).toEqual([
    { kind: 'into', tag: 'el' },
    {
      kind: 'ask',
      work: { kind: 'translate', into: 'Greek' },
      text: 'Hello, how are you?',
      picture: false,
    },
  ])
  const back = stepCard(state, { kind: 'into', tag: 'ru' })
  expect(answerText(back.state)).toBe('Привет, как дела?')
  expect(back.asks).toEqual([{ kind: 'into', tag: 'ru' }, { kind: 'stop' }])
})

test('words in the field ask for a change, and the last answer stands until it comes', () => {
  const { state, asks } = played(opened('', 'reply'), REPLIED, words(' shorter '), enter)
  expect(asks.at(-1)).toEqual({ kind: 'change', work: { kind: 'reply' }, wish: 'shorter' })
  expect(state.words).toBe('')
  expect(state.busy).toBe(true)
  expect(answerText(state)).toBe('Yes, at five.')
  const changed = stepCard(state, heard({ kind: 'replied', replies: ['Yes.'] })).state
  expect(answerText(changed)).toBe('Yes.')
})

test('a change that failed gives the answer and its words back, and says why', () => {
  const { state } = played(TYPED, CORRECTED, words('formal'), enter, PROBLEM)
  expect(answerText(state)).toBe('I have a cat')
  expect(state.words).toBe('formal')
  expect(state.note).toBe('The model is busy')
  expect(state.problem).toBeNull()
})

test('a change is of the answer that is shown, a mode come back to as well', () => {
  const { state, asks } = played(
    TYPED,
    CORRECTED,
    { kind: 'next', by: 1 },
    heard({ kind: 'translated', text: 'У меня есть кот' }),
    { kind: 'next', by: -1 },
    words('formal'),
    enter,
  )
  expect(asks.at(-1)).toEqual({ kind: 'change', work: { kind: 'correct' }, wish: 'formal' })
  expect(answerText(state)).toBe('I have a cat')
})

test('a question that went nowhere says why and how to go on', () => {
  const { state } = played(opened('', 'reply'), { kind: 'unasked', why: 'sees' })
  expect(state.stage).toBe('open')
  expect(state.problem?.why).toBe('Let Localix Code see the screen, then try again')
  expect(stepCard(state, enter).asks.map((ask) => ask.kind)).toEqual(['ask'])
  // The system's own question takes the person off the card, which waits for them.
  const asked = stepCard(state, { kind: 'left' })
  expect(asked.state.stage).toBe('open')
  expect(stepCard(asked.state, enter).state.asking).toBe(false)
  // A question given up meanwhile has nothing to say.
  const stopped = stepCard(played(TYPED, CORRECTED).state, { kind: 'unasked', why: 'silent' })
  expect(stopped.state.problem).toBeNull()
})

test('no answer says why, and Return asks again', () => {
  const { state } = played(TYPED, PROBLEM)
  expect(state.stage).toBe('open')
  expect(state.problem).toEqual({ why: 'The model is busy', localixd: false })
  const again = stepCard(state, enter)
  expect(again.asks.map((ask) => ask.kind)).toEqual(['ask'])
  expect(again.state.problem).toBeNull()
})

test('stopped, what has come stays; with nothing come it says so', () => {
  const part = heard({ kind: 'part', text: 'У меня' })
  const some = played(opened('I have', 'translate'), part, { kind: 'stop' })
  expect(some.asks.at(-1)).toEqual({ kind: 'stop' })
  expect(answerText(some.state)).toBe('У меня')
  const none = played(TYPED, CORRECTED, { kind: 'next', by: 1 }, { kind: 'stop' })
  expect(none.state.problem?.why).toBe('Stopped')
})

test('a chat is opened with what was typed, and with what the person wants of it', () => {
  const { state } = played(TYPED, CORRECTED)
  const chat = stepCard(state, { kind: 'chat' })
  expect(chat.asks).toEqual([{ kind: 'chat', text: 'I has a cat' }, { kind: 'leave' }])
  expect(chat.state.stage).toBe('gone')
  const asked = stepCard(stepCard(state, words('Why?')).state, { kind: 'chat' })
  expect(asked.asks[0]).toEqual({ kind: 'chat', text: 'Why?\n\nI has a cat' })
  const reply = stepCard(played(opened('', 'reply'), REPLIED).state, { kind: 'chat' })
  expect(reply.asks[0]).toEqual({ kind: 'chat', text: 'Yes, at five.' })
})

test('the arrows go over the corrected words, and Space turns the one they are at', () => {
  const { state } = played(TYPED, CORRECTED, { kind: 'step', by: 1 })
  expect(state.word).toBe(1)
  expect(answerText(stepCard(state, { kind: 'word', at: 1 }).state)).toBe('I has a cat')
})

test('a copied answer leaves the card, and one the system refused says so', () => {
  const { state, asks } = played(TYPED, CORRECTED, { kind: 'copy' })
  expect(asks.at(-1)).toEqual({ kind: 'copy', text: 'I have a cat' })
  const done: CardAct = { kind: 'landed', put: { kind: 'done' } }
  expect(stepCard(state, done).asks).toEqual([{ kind: 'leave' }])
  const refused = stepCard(state, { kind: 'undone', why: 'Not copied' }).state
  expect(refused.stage).toBe('open')
  expect(refused.note).toBe('Not copied')
})
