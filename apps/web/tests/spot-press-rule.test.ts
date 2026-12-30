/**
 * What an agent may press in an app of the person's without their word: anything but what sends, pays,
 * publishes or deletes, in the languages apps are in, and a button in a script these are not in.
 */
import { expect, test } from 'bun:test'

import {
  asksChoice,
  asksFirst,
  asksInSettings,
  asksOfMenu,
  isLeave,
  keyToAsk,
  runOf,
} from '../src/host/spot/press-rule.ts'

const click = (role: string, name: string) => asksFirst({ op: 'click', role, name })
const there = (op: 'click' | 'type' | 'select' | 'hover', role: string, name: string) =>
  asksInSettings({ op, role, name })
const all = (names: readonly string[], asked: boolean, of: (name: string) => boolean) =>
  expect(names.map((name) => [name, of(name)])).toEqual(names.map((name) => [name, asked]))

test('what sends, pays, publishes or deletes for good is asked', () => {
  const grave = ['Send', 'Submit to Reddit', 'Pay €20', 'Delete…', 'Post', 'Place order', 'Buy now']
  const others = ['Отправить', 'Оплатить', 'Опубликовать', 'Senden', 'Eliminar', '送信']
  all([...grave, ...others], true, (name) => click('button', name))
  all(['Delete account', 'Log out'], true, (name) => click('link', name))
  // A long name is grave by what it begins with: the rest says of what.
  expect(click('button', 'Delete this conversation and all that was ever said in it')).toBe(true)
  expect(asksFirst({ op: 'double', role: 'button', name: 'Buy now' })).toBe(true)
})

test('anything else is pressed: what shows, sets, leads somewhere or only speaks of such a thing', () => {
  const light = ['Next', 'Cancel', 'Save', 'Reply', 'Share', 'Order by date', 'Sign in', 'Install']
  const others = [
    'Accept all cookies',
    'OK',
    'Да',
    '',
    'Далее',
    'Перевести',
    'В корзину',
    'Принять все',
  ]
  all([...light, ...others], false, (name) => click('button', name))
  const sets = [
    'Mature content on your profile If you post mature content, turn this on',
    'Send me news',
  ]
  all(sets, false, (name) => click('switch', name))
  all(['Post body text field', 'Order number'], false, (name) => click('textbox', name))
  all(['Your order was sent', 'Delete account'], false, (name) => click('row', name))
  expect(click('button', 'Ada, 5 minutes ago: did you send it to them yet?')).toBe(false)
  expect(asksFirst({ op: 'type', role: 'textbox', name: 'Send to' })).toBe(false)
})

test('a menu’s command is asked by its own name, not by where it stands', () => {
  expect(asksOfMenu(['Edit', 'Paste'])).toBe(false)
  expect(asksOfMenu(['Share', 'Copy Link'])).toBe(false)
  expect(asksOfMenu(['Message', 'Send Again'])).toBe(true)
  expect(asksOfMenu(['File', 'Move to Trash'])).toBe(true)
})

test('in the system’s settings a switch and a button are asked: there it may be the firewall', () => {
  expect(there('click', 'switch', 'Firewall')).toBe(true)
  expect(there('type', 'checkbox', 'Terminal')).toBe(true)
  expect(there('click', 'button', 'Add')).toBe(true)
  expect(there('select', 'combobox', 'Default web browser')).toBe(false)
  expect(there('click', 'radio', 'Dark')).toBe(false)
  expect(there('type', 'slider', 'Brightness')).toBe(false)
  // It only leads to what is asked there.
  expect(there('click', 'button', 'Options…')).toBe(false)
  expect(there('click', 'row', 'Privacy & Security')).toBe(false)
  expect(there('click', 'button', 'Back')).toBe(false)
  expect(there('hover', 'switch', 'Firewall')).toBe(false)
})

const field = (name: string) => ({ role: 'textbox', name })

test('keys that send or delete are asked, and no others', () => {
  const light = [
    'Tab',
    'a',
    'Shift+Tab',
    'Ctrl+A',
    'Meta+Z',
    'Meta+S',
    'Shift+Enter',
    'Space',
    'Meta+Q',
  ]
  expect(keyToAsk([...light, 'Meta+D', 'Meta+Shift+P', 'Meta+Shift+Left'])).toBeNull()
  // Who knows where the keys go: it may be a chat, or a file that is chosen.
  for (const key of ['Enter', 'Meta+Enter', 'Meta+Backspace', 'Meta+Shift+D'])
    expect(keyToAsk(['Tab', key])).toBe(key)
})

test('Return is asked where it sends, and presses what it stands on', () => {
  for (const name of ['Message', 'Write a reply…', 'Add a comment', 'Сообщение'])
    expect([name, keyToAsk(['Enter'], field(name))]).toEqual([name, 'Enter'])
  for (const name of ['Search in messages', 'Post body text field', 'Title', 'Заметка'])
    expect([name, keyToAsk(['Enter'], field(name))]).toEqual([name, null])
  expect(keyToAsk(['Enter'], { role: 'searchbox', name: '' })).toBeNull()
  expect(keyToAsk(['Meta+Enter'], field('Post body text field'))).toBe('Meta+Enter')
  expect(keyToAsk(['Meta+Backspace'], field('Title'))).toBeNull()
  expect(keyToAsk(['Enter'], { role: 'button', name: 'Next' })).toBeNull()
  expect(keyToAsk(['Space'], { role: 'button', name: 'Delete' })).toBe('Space')
})

test('keys are the same however they are written', () => {
  for (const key of ['Meta + Return', ' cmd+Enter', 'Command + shift + D', 'control+return'])
    expect([key, keyToAsk([key], field('Title'))]).toEqual([key, key])
  for (const key of [' enter ', '\n', 'Return'])
    expect([key, keyToAsk([key], field('Message'))]).toEqual([key, key])
  expect(keyToAsk(['Meta++', 'Meta + +'], field('Message'))).toBeNull()
})

test('what a key does where the focus goes is told once it is there', () => {
  // The keys go somewhere else by the first: what the next one presses is not known yet.
  expect(runOf(['Tab', 'Enter'])).toBe(1)
  expect(runOf(['Tab', 'Tab', 'Space', 'Tab'])).toBe(2)
  expect(runOf(['Meta+F', 'a', 'Enter'])).toBe(2)
  expect(runOf(['Enter', 'Enter'])).toBe(1)
  expect(runOf(['Escape', 'Meta+Backspace'])).toBe(1)
  // Letters stay in their field.
  expect(runOf(['a', 'Backspace', 'Shift+Enter', 'b', 'Enter'])).toBe(5)
  expect(runOf(['Enter'])).toBe(1)
})

test('in the system’s settings Space turns a switch as a press does', () => {
  expect(keyToAsk(['Space'], { role: 'switch', name: 'Firewall' }, true)).toBe('Space')
  expect(keyToAsk(['Space'], null, true)).toBe('Space')
  expect(keyToAsk(['Space'], { role: 'searchbox', name: '' }, true)).toBeNull()
})

test('a choice in a menu is asked by what is chosen', () => {
  expect(asksChoice('button', 'Delete')).toBe(true)
  expect(asksChoice('combobox', 'Move to Trash')).toBe(true)
  expect(asksChoice('button', '削除')).toBe(true)
  for (const [role, value] of [
    ['combobox', '日本語'],
    ['button', 'Copy Link'],
    ['combobox', 'Large'],
  ])
    expect([value, asksChoice(role ?? '', value ?? '')]).toEqual([value, false])
})

test('what gives another program a leave is told by its name', () => {
  for (const name of ['Allow', 'Don’t Allow', 'Always Allow', 'Разрешить', 'Запретить', 'Erlauben'])
    expect([name, isLeave(name)]).toEqual([name, true])
  for (const name of ['Clock', 'Wi‑Fi', 'Clear All', 'Reply', 'Shallow'])
    expect([name, isLeave(name)]).toEqual([name, false])
})

const settingsLine = (name: string, leads?: boolean) =>
  asksInSettings({ op: 'click', role: 'button', name, ...(leads === undefined ? {} : { leads }) })

test('a line of the settings that only leads on is not asked about, unless its name is grave', () => {
  expect([settingsLine('About', true), settingsLine('About')]).toEqual([false, true])
  expect(settingsLine('Transfer or Reset', true)).toBe(true)
  expect(asksInSettings({ op: 'click', role: 'switch', name: 'Wi-Fi', leads: true })).toBe(true)
})

test('a press on an icon only opens it, whatever it is called', () => {
  expect(asksFirst({ op: 'click', role: 'icon', name: 'Trash' })).toBe(false)
  expect(asksFirst({ op: 'click', role: 'menuitem', name: 'Empty Trash' })).toBe(true)
})
