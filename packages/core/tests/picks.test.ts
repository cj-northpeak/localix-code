/**
 * What the person picked last is what the next chat starts with: the mode (`chat.modes`) and every
 * other option (`chat.options`), by harness, from the new chat's page, a started chat, a model
 * picked in one and the window over other apps. A chat that stands is localixd's to keep, so a
 * resume sets nothing here.
 */
import { describe, expect, test } from 'bun:test'

import { harnessId, sessionId } from '@localix-code/contracts'

import { Driver, must, plain, SID } from './support/driver.ts'
import { NEW_RESULT } from './support/fixtures.ts'

const group = (id: string, values: readonly string[]) => ({
  groupId: id,
  name: id,
  options: values.map((value) => ({ name: value, value })),
  _meta: { 'ai.localix/harness': { id, name: id } },
})

const modeOption = (current: string, choices: readonly string[]) => ({
  type: 'select',
  configId: 'mode',
  category: 'mode',
  name: 'Mode',
  currentValue: current,
  options: choices.map((value) => ({ name: value, value })),
})

function optionsFor(harness: string, model: string, mode: object) {
  return {
    configOptions: [
      {
        type: 'select',
        configId: 'model',
        category: 'model',
        name: 'Model',
        currentValue: model,
        options: [
          group('claude-acp', ['claude-acp/fast', 'claude-acp/smart']),
          group('codex-acp', ['codex-acp/default', 'codex-acp/high']),
        ],
      },
      mode,
    ],
    _meta: { 'ai.localix/harness': { id: harness, name: harness } },
  }
}

function drafted(): Driver {
  const driver = new Driver().ready()
  driver.event({
    kind: 'workspace',
    workspace: {
      folders: [{ name: 'w', path: '/w' }],
      problems: { errors: 0, warnings: 0 },
      changes: 0,
      git: null,
      gitKnown: true,
    },
  })
  return driver
}

const values = (driver: Driver) =>
  Object.fromEntries(driver.view.draft.options.map((option) => [option.id, option.value]))

describe('remembered mode per harness', () => {
  test('picking a mode in the draft persists chat.modes and applies to future cold drafts', () => {
    const driver = drafted()
    driver.answer(
      'session/options',
      optionsFor('claude-acp', 'claude-acp/fast', modeOption('ask', ['ask', 'auto', 'plan'])),
    )
    driver.intent({ type: 'draft.option', option: 'mode', value: 'auto' })
    expect(driver.view.settings.recentModes).toEqual({ 'claude-acp': 'auto' })
    expect(driver.last('_ai.localix/prefs/set')?.params).toEqual({
      key: 'chat.modes',
      value: { 'claude-acp': 'auto' },
    })
  })

  test('remembered mode applies to a cold draft and when prefs arrive after session/options', () => {
    const driver = drafted()
    driver.answer(
      'session/options',
      optionsFor('claude-acp', 'claude-acp/fast', modeOption('ask', ['ask', 'auto'])),
    )
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', mode: 'ask' })

    driver.answer('_ai.localix/prefs/get', { prefs: { 'chat.modes': { 'claude-acp': 'auto' } } })
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', mode: 'auto' })
  })

  test('an explicit local draft mode override is not overwritten by incoming prefs', () => {
    const driver = drafted()
    driver.answer(
      'session/options',
      optionsFor('claude-acp', 'claude-acp/fast', modeOption('ask', ['ask', 'auto', 'plan'])),
    )
    driver.intent({ type: 'draft.option', option: 'mode', value: 'plan' })
    driver.line({
      jsonrpc: '2.0',
      method: '_ai.localix/prefs/changed',
      params: { prefs: { 'chat.modes': { 'claude-acp': 'auto' } } },
    })
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', mode: 'plan' })
  })

  test('switching draft harness applies the target harness’s remembered mode', () => {
    const driver = drafted()
    driver.answer('_ai.localix/prefs/get', {
      prefs: { 'chat.modes': { 'claude-acp': 'auto', 'codex-acp': 'full-auto' } },
    })
    driver.answer(
      'session/options',
      optionsFor('claude-acp', 'claude-acp/fast', modeOption('ask', ['ask', 'auto'])),
    )
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', mode: 'auto' })

    driver.intent({ type: 'draft.option', option: 'mode', value: 'ask' })
    driver.intent({ type: 'draft.option', option: 'model', value: 'codex-acp/high' })
    driver.answer(
      'session/options',
      optionsFor('codex-acp', 'codex-acp/default', modeOption('suggest', ['suggest', 'full-auto'])),
    )
    expect(plain(driver.view.draft.harness)).toBe('codex-acp')
    expect(values(driver)).toEqual({ model: 'codex-acp/high', mode: 'full-auto' })
  })
})

describe('live session mode sync and model-pick carryover', () => {
  test('picking mode in a live session persists chat.modes and syncs same-harness draft', () => {
    const driver = drafted()
    driver.answer(
      'session/options',
      optionsFor('claude-acp', 'claude-acp/fast', modeOption('ask', ['ask', 'code'])),
    )
    driver.intent({ type: 'session.new', harness: null, cwd: '/w', prompt: null, model: null })
    driver.answer('session/new', NEW_RESULT)

    driver.intent({ type: 'option', session: SID, option: 'mode', value: 'code' })
    expect(driver.view.settings.recentModes).toEqual({ 'claude-acp': 'code' })
    expect(driver.last('_ai.localix/prefs/set')?.params).toEqual({
      key: 'chat.modes',
      value: { 'claude-acp': 'code' },
    })
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', mode: 'code' })
  })

  test('starting a new chat via cross-harness model pick includes the remembered mode for that harness', () => {
    const driver = drafted()
    driver.answer('_ai.localix/prefs/get', {
      prefs: { 'chat.modes': { 'codex-acp': 'full-auto' } },
    })
    driver.answer(
      'session/options',
      optionsFor('claude-acp', 'claude-acp/fast', modeOption('ask', ['ask', 'auto'])),
    )
    driver.intent({
      type: 'session.new',
      harness: must(harnessId('codex-acp')),
      cwd: '/w/app',
      prompt: null,
      model: { from: must(sessionId('s-old')), option: 'model', value: 'codex-acp/high' },
    })
    expect(driver.last('session/new')?.params).toEqual({
      cwd: '/w/app',
      mcpServers: [],
      configOptions: [
        { configId: 'model', type: 'id', value: 'codex-acp/high' },
        { configId: 'mode', type: 'id', value: 'full-auto' },
      ],
      _meta: { 'ai.localix/harness': { id: 'codex-acp' } },
    })
  })
})

const LEVEL = {
  type: 'select',
  configId: 'effort',
  category: 'thought_level',
  name: 'Effort',
  currentValue: 'medium',
  options: ['low', 'medium', 'high'].map((value) => ({ name: value, value })),
}

const FAST = { type: 'boolean', configId: 'fast', name: 'Fast', currentValue: false }

const claudeWith = (...extra: readonly object[]) => {
  const { configOptions, ...rest } = optionsFor('claude-acp', 'claude-acp/fast', LEVEL)
  return { ...rest, configOptions: [...configOptions, ...extra] }
}

const prefsSay = (driver: Driver, prefs: Record<string, unknown>) =>
  driver.answer('_ai.localix/prefs/get', { prefs })

const newChat = {
  type: 'session.new',
  harness: null,
  cwd: '/w',
  prompt: null,
  model: null,
} as const

const started = (driver: Driver) =>
  (driver.last('session/new')?.params as { configOptions: unknown } | undefined)?.configOptions

describe('the thought level and every other option picked last', () => {
  test('a level picked for a new chat is kept by harness beside the others', () => {
    const driver = drafted()
    prefsSay(driver, { 'chat.options': { 'codex-acp': { effort: 'low' } } })
    driver.answer('session/options', claudeWith(FAST))
    driver.intent({ type: 'draft.option', option: 'effort', value: 'high' })
    driver.intent({ type: 'draft.option', option: 'fast', value: true })
    expect(driver.last('_ai.localix/prefs/set')?.params).toEqual({
      key: 'chat.options',
      value: { 'claude-acp': { fast: true, effort: 'high' }, 'codex-acp': { effort: 'low' } },
    })
  })

  test('a level picked in a started chat is the new chat’s and is kept', () => {
    const driver = drafted()
    driver.answer('session/options', claudeWith())
    driver.intent(newChat)
    driver.answer('session/new', { ...claudeWith(), sessionId: SID })
    driver.intent({ type: 'option', session: SID, option: 'effort', value: 'high' })
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', effort: 'high' })
    expect(driver.view.settings.recentOptions).toEqual({ 'claude-acp': { effort: 'high' } })
  })

  test('another start of the program shows and starts with what was picked, whichever comes first', () => {
    const kept = { 'chat.options': { 'claude-acp': { effort: 'high', fast: true } } }
    const late = drafted()
    late.answer('session/options', claudeWith(FAST))
    prefsSay(late, kept)
    const early = drafted()
    prefsSay(early, kept)
    early.answer('session/options', claudeWith(FAST))
    for (const driver of [late, early]) {
      expect(values(driver)).toEqual({ model: 'claude-acp/fast', effort: 'high', fast: true })
      driver.intent(newChat)
      expect(started(driver)).toEqual([
        { configId: 'model', type: 'id', value: 'claude-acp/fast' },
        { configId: 'effort', type: 'id', value: 'high' },
        { configId: 'fast', type: 'boolean', value: true },
      ])
    }
  })

  test('a level only the chosen model has is asked for, not the one shown for the first model', () => {
    const driver = drafted()
    prefsSay(driver, { 'chat.options': { 'claude-acp': { effort: 'max', thinking: true } } })
    driver.answer('session/options', claudeWith())
    expect(values(driver)).toEqual({ model: 'claude-acp/fast', effort: 'medium' })
    driver.intent(newChat)
    expect(started(driver)).toEqual([
      { configId: 'model', type: 'id', value: 'claude-acp/fast' },
      { configId: 'effort', type: 'id', value: 'max' },
      { configId: 'thinking', type: 'boolean', value: true },
    ])
  })

  test('a chat begun by a model pick or by the window over other apps takes them too', () => {
    const driver = drafted()
    prefsSay(driver, { 'chat.options': { 'codex-acp': { effort: 'high' } } })
    driver.answer('session/options', claudeWith())
    const codex = must(harnessId('codex-acp'))
    const start = { options: [{ option: 'model', value: 'codex-acp/high' }] }
    driver.intent({ ...newChat, harness: codex, start })
    const wanted = [
      { configId: 'model', type: 'id', value: 'codex-acp/high' },
      { configId: 'effort', type: 'id', value: 'high' },
    ]
    expect(started(driver)).toEqual(wanted)
    const model = { from: must(sessionId('s-old')), option: 'model', value: 'codex-acp/high' }
    driver.intent({ ...newChat, harness: codex, model })
    expect(started(driver)).toEqual(wanted)
  })

  test('a map that is not one, and values of other kinds, are left out', () => {
    const driver = drafted()
    prefsSay(driver, { 'chat.options': { 'claude-acp': { effort: 3, fast: true }, other: 'x' } })
    expect(driver.view.settings.recentOptions).toEqual({ 'claude-acp': { fast: true }, other: {} })
  })
})
