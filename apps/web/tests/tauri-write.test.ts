/**
 * The way to other apps over the shell's commands and events: each call by the command the shell
 * has, what it tells the card parsed as it comes, and what cannot be read, or a command that did
 * not go, said and never thrown at the card.
 */
import type { WriteTold } from '@localix-code/ui'
import { expect, test } from 'bun:test'

import type { ShellCalls } from '../src/host/platform/port.ts'
import { tauriWrite } from '../src/host/platform/tauri-write.ts'

/** An answer a command fails with, as the shell gives it: a word or an error. */
const isRefused = (answer: unknown): answer is { readonly rejects: unknown } =>
  typeof answer === 'object' && answer !== null && 'rejects' in answer

function shell(answers: Readonly<Record<string, unknown>> = {}) {
  const asked: (readonly [string, unknown])[] = []
  const hearers = new Map<string, (payload: unknown) => void>()
  const warned: string[] = []
  const calls: ShellCalls = {
    invoke: (command, args) => {
      asked.push(args === undefined ? [command, null] : [command, args])
      const answer = answers[command]
      return isRefused(answer) ? Promise.reject(answer.rejects) : Promise.resolve(answer)
    },
    listen: async (event, heard) => {
      hearers.set(event, heard)
      return () => void hearers.delete(event)
    },
  }
  const write = tauriWrite(calls, (text) => warned.push(text))
  return {
    write,
    asked,
    warned,
    hearers,
    tell: (name: string, payload?: unknown) => hearers.get(`write://${name}`)?.(payload),
  }
}

const turns = async () => {
  for (let at = 0; at < 6; at += 1) await Promise.resolve()
}

test('each call is the shell’s command of its name', () => {
  const { write, asked } = shell()
  const now = { project: '/w/shop', model: 'codex/large', thinks: 'high' }
  write.on(true, true)
  write.now(now)
  write.allow('reads')
  write.card.ask({ kind: 'translate', into: 'Greek' }, 'Hello', false)
  write.card.change({ kind: 'reply' }, 'shorter')
  write.card.stop()
  write.card.size({ width: 444, height: 180, keys: true })
  write.card.chat('Why?')
  write.card.allow('reads')
  write.card.leave()
  expect(asked).toEqual([
    ['write_on', { on: true, asked: true }],
    ['write_now', { now }],
    ['write_allow', { what: 'reads' }],
    ['write_ask', { work: { kind: 'translate', into: 'Greek' }, text: 'Hello', picture: false }],
    ['write_change', { work: { kind: 'reply' }, wish: 'shorter' }],
    ['write_stop', null],
    ['write_size', { width: 444, height: 180, keys: true }],
    ['write_chat', { text: 'Why?' }],
    ['write_allow', { what: 'reads' }],
    ['write_leave', null],
  ])
})

test('what the system allows; none where it has no way to other apps', async () => {
  expect(await shell({ write_there: null }).write.there()).toBeNull()
  expect(await shell({ write_there: { reads: true, sees: false } }).write.there()).toEqual({
    reads: true,
    sees: false,
  })
  const odd = shell({ write_there: 'yes' })
  expect(await odd.write.there()).toBeNull()
  expect(odd.warned).toHaveLength(1)
})

test('what the shell tells the card is parsed as it comes, until stopped', async () => {
  const { write, tell, hearers, warned } = shell()
  const heard: WriteTold[] = []
  const stop = write.card.hear((told) => heard.push(told))
  await turns()
  tell('opened', { text: 'I has', app: 'Notes', mode: 'correct' })
  tell('heard', { kind: 'corrected', pieces: [{ typed: 'has', put: 'have' }] })
  tell('heard', { kind: 'problem', why: 'Busy', localixd: true })
  tell('refused', { why: 'secret' })
  tell('left')
  tell('back')
  tell('closed')
  expect(heard).toEqual([
    { kind: 'opened', text: 'I has', app: 'Notes', mode: 'correct' },
    { kind: 'heard', event: { kind: 'corrected', pieces: [{ typed: 'has', put: 'have' }] } },
    { kind: 'heard', event: { kind: 'problem', why: 'Busy', localixd: true } },
    { kind: 'refused', why: 'secret' },
    { kind: 'left' },
    { kind: 'back' },
    { kind: 'closed' },
  ])
  expect(warned).toEqual([])
  tell('heard', { kind: 'sung', text: 'la' })
  tell('refused', { why: 'mood' })
  expect(heard).toHaveLength(7)
  expect(warned).toHaveLength(2)
  stop()
  expect(hearers.size).toBe(0)
})

test('an answer put in, one on the clipboard, and one that went nowhere', async () => {
  const done = shell({ write_put: { kind: 'done' } })
  expect(await done.write.card.put('Yes', 'after')).toEqual({ kind: 'done' })
  expect(done.asked).toEqual([['write_put', { text: 'Yes', how: 'after' }]])
  const why = 'The text has changed. Copied instead.'
  const copied = shell({ write_put: { kind: 'copied', why } })
  expect(await copied.write.card.put('Yes', 'instead')).toEqual({ kind: 'copied', why })
  const lost = shell({ write_put: { rejects: new Error('no window') } })
  const failed = await lost.write.card.put('Yes', 'instead').catch(String)
  expect(failed).toBe('Error: no window')
})

/** What the card is told of a question the shell refuses with `error`. */
const refusal = async (error: unknown) => {
  const { write } = shell({ write_ask: { rejects: error } })
  const heard: WriteTold[] = []
  write.card.hear((told) => heard.push(told))
  write.card.ask({ kind: 'reply' }, '', true)
  await turns()
  return heard
}

test('a question the shell did not take says why', async () => {
  expect(await refusal('sees')).toEqual([{ kind: 'unasked', why: 'sees' }])
  expect(await refusal('unseen')).toEqual([{ kind: 'unasked', why: 'unseen' }])
  expect(await refusal(new Error('no command'))).toEqual([{ kind: 'unasked', why: 'silent' }])
})

test('a text the card sends to a chat is heard by the window', async () => {
  const { write, tell } = shell()
  const heard: string[] = []
  write.chats((text) => heard.push(text))
  await turns()
  tell('chat', { text: 'Why?' })
  tell('chat', {})
  expect(heard).toEqual(['Why?'])
})
