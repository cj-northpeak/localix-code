/**
 * The app a session is asked from: read of the list, its picture asked once and again at the next
 * list where localixd had none, said by the page the person asks it from; and the window's tools
 * offered to every chat as soon as it is linked, by a daemon that takes them.
 */
import { describe, expect, test } from 'bun:test'

import { Driver, SID } from './support/driver.ts'
import { ENTRY, initResult } from './support/fixtures.ts'

const MAIL = { id: 'com.apple.mail', name: 'Mail' }
const ICON = '_ai.localix/apps/icon'

const { _meta: LISTED, ...BARE } = ENTRY

const from = (app: object | null, id: string = SID) => ({
  ...BARE,
  sessionId: id,
  _meta: { ...LISTED, ...(app === null ? {} : { 'ai.localix/app': app }) },
})

/** Linked, with that list. */
function listing(sessions: readonly object[]): Driver {
  const driver = new Driver()
  driver.event({ kind: 'spawned' })
  driver.answer('initialize', initResult())
  driver.answer('session/list', { sessions })
  return driver
}

const changed = (driver: Driver, app: object | null) =>
  driver.line({
    jsonrpc: '2.0',
    method: '_ai.localix/sessions/changed',
    params: { op: 'updated', sessionId: SID, session: from(app) },
  })

describe('the app a session is asked from', () => {
  test('is in its row, and its picture is asked once for all of them', () => {
    const driver = listing([from(MAIL), from(MAIL, 's2'), from(null, 's3')])
    expect(driver.view.sessions.map(({ app }) => app)).toEqual([MAIL, MAIL, undefined])
    expect(driver.count(ICON)).toBe(1)
    expect(driver.last(ICON)?.params).toEqual({ id: MAIL.id })
    driver.answer(ICON, { icon: 'iVBORw0KGgo=' })
    expect(driver.view.apps).toEqual({ [MAIL.id]: 'iVBORw0KGgo=' })
    changed(driver, MAIL)
    expect(driver.count(ICON)).toBe(1)
  })

  test('one with no picture is not asked at each change', () => {
    const driver = listing([from(null)])
    changed(driver, MAIL)
    driver.answer(ICON, { icon: null })
    changed(driver, MAIL)
    expect(driver.count(ICON)).toBe(1)
    expect(driver.view.apps).toEqual({ [MAIL.id]: null })
  })

  test('is said to localixd by the page it is asked from, with its picture', () => {
    const driver = new Driver().ready()
    driver.intent({ type: 'session.app', session: SID, app: MAIL, picture: 'iVBORw0KGgo=' })
    expect(driver.last('_ai.localix/session/app')?.params).toEqual({
      sessionId: SID,
      app: { ...MAIL, icon: 'iVBORw0KGgo=' },
    })
    driver.intent({ type: 'session.app', session: SID, app: MAIL, picture: null })
    expect(driver.last('_ai.localix/session/app')?.params).toEqual({ sessionId: SID, app: MAIL })
  })
})

const server = (everyChat: boolean) => ({
  type: 'acp' as const,
  name: 'window',
  serverId: 'window',
  _meta: { 'ai.localix/everyChat': everyChat },
})

function linked(everyChat: boolean, takes: boolean): Driver {
  const driver = new Driver()
  driver.event({ kind: 'mcp', servers: [server(everyChat)] })
  const { _meta: said, ...rest } = initResult()
  const daemon = { ...said['ai.localix/daemon'], ...(takes ? { mcpServe: true } : {}) }
  driver.event({ kind: 'spawned' })
  driver.answer('initialize', { ...rest, _meta: { 'ai.localix/daemon': daemon } })
  return driver
}

describe('the window’s tools for every chat', () => {
  test('are offered once it is linked, with no chat open', () => {
    const driver = linked(true, true)
    expect(driver.count('session/new')).toBe(0)
    expect(driver.last('_ai.localix/mcp/serve')?.params).toEqual({
      name: 'window',
      serverId: 'window',
    })
  })

  test('are not, where another window serves them or the daemon does not take them', () => {
    expect(linked(false, true).count('_ai.localix/mcp/serve')).toBe(0)
    expect(linked(true, false).count('_ai.localix/mcp/serve')).toBe(0)
  })
})
