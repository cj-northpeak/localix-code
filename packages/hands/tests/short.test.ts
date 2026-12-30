/**
 * Short steps (`click e12`): words split as a shell splits them, a tab first only when what the
 * verb needs still follows it, each verb one `window` action.
 */
import { describe, expect, test } from 'bun:test'

import { words } from '../src/short-words.ts'
import { commandsGuide, stepOf } from '../src/short.ts'

describe('words', () => {
  test('quotes keep spaces, a backslash keeps the next character, nothing is substituted', () => {
    expect(words(`fill e4 "it's me" 'a "b"' c\\ d $HOME ""`)).toEqual([
      'fill',
      'e4',
      "it's me",
      'a "b"',
      'c d',
      '$HOME',
      '',
    ])
    expect(() => words('click "Create')).toThrow('a quote is not closed in `click "Create`')
  })
})

describe('stepOf', () => {
  test('each verb is one action', () => {
    expect(stepOf('open localhost:3000')).toEqual({ action: 'open', url: 'localhost:3000' })
    expect(stepOf('goto w2 example.com')).toEqual({
      action: 'interact',
      tab: 'w2',
      url: 'example.com',
    })
    expect(stepOf('click e6')).toEqual({ action: 'interact', click: 'e6' })
    expect(stepOf('click w1 e6 "Create account"')).toEqual({
      action: 'interact',
      tab: 'w1',
      click: ['e6', 'Create account'],
    })
    expect(stepOf('fill w1 e4 ada@example.com e5 secret')).toEqual({
      action: 'interact',
      tab: 'w1',
      fill: { e4: 'ada@example.com', e5: 'secret' },
    })
    expect(stepOf('select w1 e7 Extra Large')).toEqual({
      action: 'interact',
      tab: 'w1',
      select: { e7: 'Extra Large' },
    })
    expect(stepOf('press w1 Tab Enter --delay 20')).toEqual({
      action: 'interact',
      tab: 'w1',
      keys: ['Tab', 'Enter'],
      key_delay_ms: 20,
    })
    expect(stepOf('wait Welcome back --ms 3000')).toEqual({
      action: 'interact',
      wait_for: 'Welcome back',
      yield_ms: 3000,
    })
    expect(stepOf('read --text --from 8000')).toEqual({
      action: 'interact',
      read: true,
      offset: 8000,
    })
    expect(stepOf('shot w2 --of main')).toEqual({
      action: 'screenshot',
      tab: 'w2',
      selector: 'main',
    })
  })

  test('a first word that looks like a tab is a tab only when what the verb needs follows', () => {
    expect(stepOf('wait w3 ready')).toEqual({ action: 'interact', tab: 'w3', wait_for: 'ready' })
    expect(stepOf('wait w3')).toEqual({ action: 'interact', wait_for: 'w3' })
    expect(stepOf('click e3')).toEqual({ action: 'interact', click: 'e3' })
    expect(stepOf('fill -- w1 text')).toEqual({ action: 'interact', fill: { w1: 'text' } })
  })

  test('what is wrong says how the step is written', () => {
    expect(() => stepOf('fill e4')).toThrow('fill: e4 has no text: fill [TAB] REF TEXT [REF TEXT]…')
    expect(() => stepOf('press Enter --wait')).toThrow('press: no option `--wait`')
    expect(() => stepOf('press safari Enter', { prefix: '', names: ['app', 'system'] })).toThrow(
      'press: `safari` is no key and none of the tabs, which are app and system',
    )
    expect(stepOf('press down enter')).toEqual({ action: 'interact', keys: ['down', 'enter'] })
    expect(() => stepOf('wait ready --ms soon')).toThrow('`--ms` takes a number, not `soon`')
    expect(() => stepOf('show w2')).toThrow('no command `show`')
    expect(() => stepOf('close w2')).toThrow('no command `close`')
    expect(() => stepOf('clik e3')).toThrow('no command `clik`, did you mean `click`?')
    expect(() => stepOf('eval 1+1')).toThrow('no command `eval`')
    expect(() => stepOf('list')).toThrow('no command `list`')
    expect(() => stepOf('')).toThrow('a step is empty')
  })
})

const corner = (line: string) => stepOf(line, { prefix: '', names: ['app', 'system'] })

describe('a step in the apps of a Mac', () => {
  test('an app of several words is a tab, the longest name that fits before a shorter one', () => {
    const names = ['app', 'system', 'Activity Monitor', 'System Settings', 'System Settings Helper']
    const step = (line: string) => stepOf(line, { prefix: '', names })
    const click = { action: 'interact', tab: 'Activity Monitor', click: 'CPU' }
    expect(step('click Activity Monitor CPU')).toEqual(click)
    expect(step("click 'activity monitor' CPU")).toEqual({ ...click, tab: 'activity monitor' })
    expect(step('hover Activity Monitor at 10,20')).toEqual({
      action: 'interact',
      tab: 'Activity Monitor',
      hover: 'at 10,20',
    })
    expect(step('click System Settings General')['tab']).toBe('System Settings')
    expect(step('click System Settings Helper General')['tab']).toBe('System Settings Helper')
    expect(step('click system Clock')).toEqual({
      action: 'interact',
      tab: 'system',
      click: 'Clock',
    })
    expect(step('read System Settings')).toEqual({ action: 'interact', tab: 'System Settings' })
    // What it is to press is not said: the menu bar is not meant by half of a name.
    expect(() => step('click System Settings')).toThrow('click: needs more')
    expect(step('wait -- Activity Monitor')).toEqual({
      action: 'interact',
      wait_for: 'Activity Monitor',
    })
  })

  test('a corner of the screen is one place', () => {
    expect(corner('hover system bottom right')['hover']).toBe('bottom right')
    expect(corner('hover system bottom')['hover']).toBe('bottom')
    expect(corner('hover app bottom right')['hover']).toEqual(['bottom', 'right'])
  })
})

describe('a step under a prefix', () => {
  test('takes a tab keyed with it first, and a bare key too, to be refused by name', () => {
    expect(stepOf('wait c:w3 ready', { prefix: 'c:' })).toEqual({
      action: 'interact',
      tab: 'c:w3',
      wait_for: 'ready',
    })
    expect(stepOf('click c:w1 e6', { prefix: 'c:' })).toEqual({
      action: 'interact',
      tab: 'c:w1',
      click: 'e6',
    })
    expect(stepOf('click w1 e6', { prefix: 'c:' })).toEqual({
      action: 'interact',
      tab: 'w1',
      click: 'e6',
    })
    expect(stepOf('wait c:w3', { prefix: 'c:' })).toEqual({ action: 'interact', wait_for: 'c:w3' })
  })

  test('with none, a prefixed word is no tab', () => {
    expect(stepOf('click c:w1 e6')).toEqual({ action: 'interact', click: ['c:w1', 'e6'] })
  })
})

describe('commandsGuide', () => {
  test('lists every verb from the one table', () => {
    const guide = commandsGuide()
    for (const verb of [
      'open',
      'goto',
      'click',
      'fill',
      'select',
      'press',
      'wait',
      'read',
      'shot',
    ]) {
      expect(guide).toContain(`- \`${verb} `)
    }
    expect(guide).not.toContain('eval')
  })
})
