/**
 * Localix Wing over the shell's commands and events: each call by the command the shell has, what it
 * tells parsed as it comes, a text for a chat come for at the start and as one is told of, and what
 * cannot be read, or a command that did not go, said and never thrown at the page.
 */
import { expect, test } from 'bun:test'

import type { ShellCalls } from '../src/host/platform/port.ts'
import { tauriWing } from '../src/host/platform/tauri-wing.ts'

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
  const wing = tauriWing(calls, (text) => warned.push(text))
  return {
    wing,
    asked,
    warned,
    hearers,
    tell: (name: string, payload?: unknown) => hearers.get(`wing://${name}`)?.(payload),
  }
}

const turns = async () => {
  for (let at = 0; at < 6; at += 1) await Promise.resolve()
}

const THERE = { runs: true, reads: true, sees: false, left: false }

test('each call is the shell’s command of its name', async () => {
  const { wing, asked } = shell({ wing_there: THERE })
  const now = { project: '/w/shop', harness: 'codex', options: [{ option: 'model', value: 'x' }] }
  wing.on(true)
  wing.open()
  wing.look()
  wing.now(now)
  wing.looks('{}')
  wing.allow('reads')
  expect(await wing.there()).toEqual(THERE)
  expect(asked).toEqual([
    ['wing_on', { on: true }],
    ['wing_open', null],
    ['wing_look', null],
    ['wing_now', { now }],
    ['wing_looks', { looks: '{}' }],
    ['wing_allow', { what: 'reads' }],
    ['wing_there', null],
  ])
})

test('how it stands is heard until stopped, and what cannot be read is said', async () => {
  const { wing, tell, warned, hearers } = shell()
  const heard: unknown[] = []
  const stop = wing.hear((there) => heard.push(there))
  await turns()
  tell('there', THERE)
  tell('there', { runs: 1 })
  expect(heard).toEqual([THERE])
  expect(warned).toEqual(['how Localix Wing stands could not be read'])
  stop()
  await turns()
  expect(hearers.size).toBe(0)
})

test('a text is come for at the start and each time one is told of', async () => {
  const answers: Record<string, unknown> = { wing_chat: 'Why?' }
  const { wing, tell } = shell(answers)
  const texts: string[] = []
  wing.chats((text) => texts.push(text))
  await turns()
  expect(texts).toEqual(['Why?'])
  // Another window had it.
  answers['wing_chat'] = null
  tell('chat')
  await turns()
  answers['wing_chat'] = 'And why?'
  tell('chat')
  await turns()
  expect(texts).toEqual(['Why?', 'And why?'])
})

test('what was chosen in Wing is come for the same way', async () => {
  const { wing, tell } = shell({ wing_chosen: '{"talksBy":"voice"}' })
  const chosen: string[] = []
  wing.chosen((text) => chosen.push(text))
  await turns()
  tell('chosen')
  await turns()
  expect(chosen).toEqual(Array.from({ length: 2 }, () => '{"talksBy":"voice"}'))
})

test('an app with no Wing has none, and a command that did not go is said', async () => {
  const none = shell({ wing_there: null, wing_on: { rejects: 'no window' } })
  expect(await none.wing.there()).toBeNull()
  none.wing.on(true)
  await turns()
  expect(none.warned).toEqual(['wing_on: no window'])
})
