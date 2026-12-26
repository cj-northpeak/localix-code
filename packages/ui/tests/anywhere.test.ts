/**
 * The keys that work in any app: only a host that takes them from the system lists them, it is
 * told each one's chord by its id and again only as that one changes, and a chord the system
 * refuses is said to the person who chose it, never at the start. Those of the other apps' text
 * are there only while the person has that on.
 */
import { afterEach, expect, test } from 'bun:test'

import { setPreference } from '../src/lib/preferences.ts'
import { dismissToast, toastNow } from '../src/toast/store.ts'
import { hostKeys, takeAnywhereKeys } from '../src/workspace/anywhere.ts'
import { keyLabel, onMac } from '../src/workspace/keys.ts'
import { bindKey, resetKeys } from '../src/workspace/shortcuts.ts'
import { setWrite } from '../src/write/write-on.ts'
import { fakeWrite } from './support/write.ts'

const listed = () => hostKeys().flatMap((key) => ('anywhere' in key ? [key.id] : []))
const turns = async () => {
  for (let at = 0; at < 4; at += 1) await Promise.resolve()
}

let stop = () => {}
let gone = () => {}
afterEach(() => {
  stop()
  gone()
  stop = gone = () => {}
  setPreference('writeAnywhere', false)
  resetKeys()
  dismissToast(toastNow()?.id ?? -1)
})

test('a browser lists no key of any app; a host that takes them does', () => {
  expect(listed()).toEqual([])
  stop = takeAnywhereKeys(() => Promise.resolve())
  expect(listed()).toEqual(['new-anywhere'])
  stop()
  expect(listed()).toEqual([])
})

test('the host is told each chord by its id, and again only as that one changes', () => {
  const told: (readonly [string, string | null])[] = []
  stop = takeAnywhereKeys((id, keys) => Promise.resolve(told.push([id, keys])))
  bindKey('search', 'cmd+shift+p')
  bindKey('new-anywhere', 'alt+cmd+l')
  bindKey('new-anywhere', null)
  expect(told).toEqual([
    ['new-anywhere', 'ctrl+alt+cmd+n'],
    ['new-anywhere', 'alt+cmd+l'],
    ['new-anywhere', null],
  ])
})

test('the keys of other apps’ text are taken while it is on, and given back as it goes off', async () => {
  const told: (readonly [string, string | null])[] = []
  stop = takeAnywhereKeys((id, keys) => Promise.resolve(told.push([id, keys])))
  told.length = 0
  gone = setWrite(fakeWrite().port)
  await turns()
  expect(told).toEqual([])
  expect(listed()).toEqual(['new-anywhere'])
  setPreference('writeAnywhere', true)
  expect(told).toEqual([
    ['write-anywhere', 'ctrl+alt+f'],
    ['translate-anywhere', 'ctrl+alt+t'],
  ])
  expect(listed()).toEqual(['new-anywhere', 'write-anywhere', 'translate-anywhere'])
  setPreference('writeAnywhere', false)
  expect(told.slice(2)).toEqual([
    ['write-anywhere', null],
    ['translate-anywhere', null],
  ])
  expect(listed()).toEqual(['new-anywhere'])
})

test('on a system with no way to other apps nothing is taken, whatever was chosen', async () => {
  setPreference('writeAnywhere', true)
  const told: string[] = []
  stop = takeAnywhereKeys((id) => Promise.resolve(told.push(id)))
  gone = setWrite(fakeWrite(null).port)
  await turns()
  expect(told).toEqual(['new-anywhere'])
})

test('a chord another app holds is said once chosen, and not as the app starts', async () => {
  setPreference('writeAnywhere', true)
  stop = takeAnywhereKeys(() => Promise.reject(new Error('taken')))
  gone = setWrite(fakeWrite().port)
  await turns()
  expect(toastNow()).toBeNull()
  bindKey('new-anywhere', 'alt+cmd+l')
  await turns()
  expect(toastNow()?.text).toBe(`${keyLabel('alt+cmd+l', onMac())} is taken`)
})
