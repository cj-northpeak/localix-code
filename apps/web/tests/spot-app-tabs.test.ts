/**
 * A session that goes from app to app: one is opened by its name and is the tab the agent is in from
 * then on, those it has been in stay tabs under their own names, and one that came in front by what was
 * pressed takes the place of the one before it.
 */
import { expect, test } from 'bun:test'

import type { AppUnder } from '../src/host/spot/app-known.ts'
import { appWindow } from '../src/host/spot/app-window.ts'
import type { SpotShell } from '../src/host/platform/tauri-spot.ts'
import { SAFARI } from './support/desk-shell.ts'

const NOTES: AppUnder = { desk: 2, name: 'Notes', settings: false }

/** A desk of two apps, each with one button of its name. `comes`: what a press in Safari brings in front. */
function desks(comes: string | null = null) {
  const apps = [SAFARI]
  const did: string[] = []
  let front = 'Safari'
  const ask = (desk: number, what: string, args: Readonly<Record<string, unknown>> = {}) => {
    const name = desk === NOTES.desk ? 'Notes' : front
    if (what === 'act') {
      did.push(`${desk} ${String(args['ref'])}`)
      if (comes !== null) front = comes
      return Promise.resolve({ app: { id: '', name: desk === NOTES.desk ? 'Notes' : front } })
    }
    if (what !== 'outline') return Promise.resolve({ shown: true, ms: 0 })
    const elements = [{ ref: 'e1', role: 'button', name: `Of ${name}` }]
    const outline = `- button "Of ${name}" [ref=e1]`
    return Promise.resolve({ epoch: '1.1', title: name, url: '', outline, elements })
  }
  const moved: number[] = []
  const names = { go: 'notes' }
  const tools = appWindow({ ask, warn: () => undefined } as unknown as SpotShell, 's1', {
    under: () => apps,
    go: (app) => {
      if (app !== names.go) return Promise.reject(new Error(`no app is called ${app}`))
      apps.push(NOTES)
      return Promise.resolve(NOTES)
    },
    moved: (desk) => {
      moved.push(desk)
      apps[0] = { ...SAFARI, name: front }
      return Promise.resolve()
    },
  })
  const call = async (input: Readonly<Record<string, unknown>>) => (await tools.call(input)).text
  return { call, did, moved, names }
}

test('an app is opened by its name, and what is done next is done there', async () => {
  const at = desks()
  expect(await at.call({ action: 'open', app: 'notes' })).toContain('Of Notes')
  await at.call({ action: 'interact', click: 'Of Notes' })
  expect(at.did).toEqual(['2 e1'])
  const list = await at.call({ action: 'list' })
  expect(list).toContain('Notes (app) [shown]: the app this is about now')
  expect(list).toContain('Safari (app): where this was before')
})

test('the app before is still a tab by its name, in one call with the other', async () => {
  const at = desks()
  const steps = ['open notes', 'click "Of Notes"', 'click safari "Of Safari"']
  await at.call({ action: 'steps', steps })
  expect(at.did).toEqual(['2 e1', '1 e1'])
})

test('an app is a tab by the name it was asked for by too', async () => {
  const at = desks()
  at.names.go = 'My Notes'
  const steps = ['open My Notes', 'click My Notes "Of Notes"', 'click my notes "Of Notes"']
  await at.call({ action: 'steps', steps })
  expect(at.did).toEqual(['2 e1', '2 e1'])
})

test('one that is not there, or was never opened, is an error with what there is', async () => {
  const at = desks()
  expect(await at.call({ action: 'open', app: 'Mail' })).toContain('no app is called Mail')
  expect(await at.call({ action: 'interact', tab: 'Mail' })).toContain('`open` an app by its name')
})

test('what comes in front by a press is the tab from then on, by its own name', async () => {
  const at = desks('Preview')
  await at.call({ action: 'interact', click: 'Of Safari' })
  expect(at.moved).toEqual([1])
  expect(await at.call({ action: 'list' })).toContain('Preview (app) [shown]')
  // What was read of it in that press is known by its new name.
  expect(await at.call({ action: 'interact', tab: 'preview' })).toContain('Preview:')
})
