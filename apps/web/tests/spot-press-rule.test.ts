/**
 * What an agent may press in an app of the person's without their word: anything but what
 * sends, pays or deletes, in the languages apps are in, and a button whose name nobody can read.
 */
import { expect, test } from 'bun:test'

import {
  asksFirst,
  asksInSettings,
  asksOfMenu,
  isLeave,
  keyToAsk,
} from '../src/host/spot/press-rule.ts'

const click = (role: string, name: string) => asksFirst({ op: 'click', role, name })
const there = (op: 'click' | 'type' | 'select' | 'hover', role: string, name: string) =>
  asksInSettings({ op, role, name })

test('what sends, pays, deletes or changes for good is asked, whatever it is', () => {
  for (const name of ['Send', 'Submit registration', 'Pay €20', 'Delete…', 'Отправить', 'Оплатить'])
    expect([name, click('button', name)]).toEqual([name, true])
  expect(click('link', 'Delete account')).toBe(true)
  expect(click('row', 'Move to Trash')).toBe(true)
  expect(asksFirst({ op: 'double', role: 'button', name: 'Buy now' })).toBe(true)
})

test('what shows, sets or leads somewhere is done', () => {
  for (const name of ['Next', 'Cancel', 'Show more', 'Далее', 'Открыть']) {
    expect([name, click('button', name)]).toEqual([name, false])
  }
  expect(click('checkbox', 'Remember me')).toBe(false)
  expect(click('link', 'Pricing')).toBe(false)
  expect(asksFirst({ op: 'type', role: 'textbox', name: 'Order number' })).toBe(false)
})

test('any other button is pressed, and one whose name nobody can read is asked', () => {
  for (const name of ['Save', 'Apply filters', 'Reply', 'Bold', 'Сохранить'])
    expect([name, click('button', name)]).toEqual([name, false])
  for (const name of ['', 'OK', 'Да', '送信', 'Senden', 'Eliminar'])
    expect([name, click('button', name)]).toEqual([name, true])
})

test('a menu’s command is asked by its own name, not by where it stands', () => {
  expect(asksOfMenu(['Edit', 'Paste'])).toBe(false)
  expect(asksOfMenu(['Share', 'Copy Link'])).toBe(false)
  expect(asksOfMenu(['Message', 'Send Again'])).toBe(true)
})

test('in the system’s settings all that changes one is asked, and going about in them is not', () => {
  expect(there('click', 'switch', 'Firewall')).toBe(true)
  expect(there('type', 'checkbox', 'Wi-Fi')).toBe(true)
  expect(there('select', 'combobox', 'Default web browser')).toBe(true)
  expect(there('click', 'button', 'Add')).toBe(true)
  expect(there('click', 'row', 'Privacy & Security')).toBe(false)
  expect(there('click', 'button', 'Back')).toBe(false)
  expect(there('type', 'searchbox', 'Search')).toBe(false)
  expect(there('hover', 'switch', 'Firewall')).toBe(false)
})

test('Return, and the shortcuts that delete, end or may send, are asked', () => {
  const light = ['Tab', 'ArrowDown', 'a', 'Shift+Tab', 'Ctrl+A', 'Meta+Z', 'Meta+S', 'Shift+Enter']
  expect(keyToAsk([...light, 'Meta+Shift+Left'])).toBeNull()
  for (const key of ['Enter', 'Space', 'Meta+Enter', 'Meta+Backspace', 'Meta+Q', 'Meta+Shift+D'])
    expect(keyToAsk(['Tab', key])).toBe(key)
})

test('Return where it only finds or chooses is pressed', () => {
  expect(keyToAsk(['Enter'], { role: 'searchbox', name: '' })).toBeNull()
  expect(keyToAsk(['Enter'], { role: 'textbox', name: 'Search in messages' })).toBeNull()
  expect(keyToAsk(['Enter'], { role: 'textbox', name: 'Message' })).toBe('Enter')
  expect(keyToAsk(['Meta+Enter'], { role: 'searchbox', name: '' })).toBe('Meta+Enter')
})

test('what gives another program a leave is told by its name', () => {
  for (const name of ['Allow', 'Don’t Allow', 'Always Allow', 'Разрешить', 'Запретить', 'Erlauben'])
    expect([name, isLeave(name)]).toEqual([name, true])
  for (const name of ['Clock', 'Wi‑Fi', 'Clear All', 'Reply', 'Shallow'])
    expect([name, isLeave(name)]).toEqual([name, false])
})
