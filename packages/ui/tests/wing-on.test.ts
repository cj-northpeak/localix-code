/**
 * The person's switch for Localix Wing says what is: quit by its own icon it goes off, opened by
 * itself it goes on, and a page told so tells the shell once. The person's preferences go to Wing at
 * the start and at each change, and come out on its page as they were.
 */
import { afterEach, expect, test } from 'bun:test'

import {
  preferences,
  preferencesKept,
  setPreference,
  takePreferences,
} from '../src/lib/preferences.ts'
import { openWing, setWing, wingOn } from '../src/wing/wing-on.ts'
import { fakeWing } from './support/wing.ts'

let gone = () => {}
afterEach(() => {
  gone()
  gone = () => {}
  setPreference('wing', false)
  setPreference('keepIdeas', false)
  setPreference('wingModel', null)
  setPreference('talksBy', 'keyboard')
})

const turns = async () => {
  for (let at = 0; at < 4; at += 1) await Promise.resolve()
}

async function begun(there: Parameters<typeof fakeWing>[0]) {
  const shell = fakeWing(there)
  gone = setWing(shell.port)
  await turns()
  return shell
}

test('quit from its icon it is off here, and does not come back with this app', async () => {
  setPreference('wing', true)
  const shell = await begun({ runs: true })
  shell.stands({ runs: false, left: true })
  expect(preferences().wing).toBe(false)
  expect(wingOn()).toBe(false)
  expect(shell.of('on')).toEqual([[true], [false]])
})

test('quit while this app was shut, it is off from the start', async () => {
  setPreference('wing', true)
  const shell = await begun({ runs: false, left: true })
  expect(shell.of('on')).toEqual([[false]])
})

test('opened by the person without this app, it is on', async () => {
  const shell = await begun({ runs: true })
  expect(preferences().wing).toBe(true)
  expect(shell.of('on')).toEqual([[true]])
})

test('one that ended by itself, or is starting, stays on', async () => {
  setPreference('wing', true)
  const shell = await begun({ runs: false })
  shell.stands({ runs: true })
  shell.stands({ runs: false })
  expect(preferences().wing).toBe(true)
  expect(shell.of('on')).toEqual([[true]])
})

test('opened from here, it is turned on by that', async () => {
  const shell = await begun({ runs: false })
  openWing()
  expect(shell.called.map(([name]) => name).filter((name) => name !== 'looks')).toEqual([
    'on',
    'on',
    'open',
  ])
})

test('Wing’s page has the person’s preferences as they stand here', async () => {
  const shell = await begun({ runs: false })
  setPreference('keepIdeas', true)
  const told = shell.of('looks').at(-1)?.[0] as string
  expect(told).toBe(preferencesKept())
  setPreference('keepIdeas', false)
  takePreferences(told)
  expect(preferences().keepIdeas).toBe(true)
})

test('what is chosen in Wing’s own window is this app’s from then on, and nothing else of it', async () => {
  const shell = await begun({ runs: true })
  setPreference('keepIdeas', true)
  const wingModel = { harness: 'codex', option: 'model', value: 'fast', name: 'Fast', level: null }
  shell.chooses({ wingModel, keepIdeas: false, theme: 'dark' })
  expect(preferences()).toMatchObject({ wingModel, keepIdeas: true, theme: 'system' })
  shell.chooses({ talksBy: 'voice' })
  expect(preferences()).toMatchObject({ wingModel, talksBy: 'voice' })
  // Wing hears it back with the rest, as at any change.
  expect(shell.of('looks').at(-1)).toEqual([preferencesKept()])
})
