/**
 * The engine's page on a computer whose app keeps localixd: nothing while the app only looks for a
 * copy, its parts while the first one comes, held until the computer answers and its agents are known;
 * one that did not come or start says why, and one press mends it and connects; an older one is
 * renewed, asking first where it runs work; none for a copy found, or on another computer.
 */
import type { ConnectionView, Phase } from '@localix-code/contracts'
import { EMPTY_STATE } from '@localix-code/view'
import { afterAll, afterEach, expect, test } from 'bun:test'
import { MotionGlobalConfig } from 'motion/react'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { engineAt, engineParts } from '../src/first-run/engine-parts.ts'
import { useEngineDown, useEngineStep } from '../src/first-run/engine-step.tsx'
import type { Keeper, KeeperTold } from '../src/home/keeper.ts'
import { NOTHING_TOLD } from '../src/home/keeper.ts'
import type { UiHost } from '../src/host.tsx'
import { HostProvider } from '../src/host.tsx'
import { UiScope } from '../src/scope.tsx'
import { SlotsProvider } from '../src/slots.tsx'
import { openPage } from './support/page.ts'

const page = openPage()
MotionGlobalConfig.skipAnimations = true
afterAll(() => page.happyDOM.close())

let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  document.body.innerHTML = ''
})

const posted: unknown[] = []
const HOST = {
  listen: () => () => undefined,
  post: (intent: unknown) => posted.push(intent),
} as unknown as UiHost

const linked = (phase: Phase, problem: ConnectionView['problem'] = null) =>
  ({ phase, problem, harnesses: [] }) as unknown as ConnectionView

function Middle(props: { readonly on: ConnectionView; readonly settled: boolean }) {
  return useEngineStep(props.on, props.settled) ?? <p>what comes next</p>
}

/** What an ask to mend comes to: an older one left at its work, or a failure. */
type Mends = (force: boolean) => Promise<boolean>

async function start(first: KeeperTold, mends: Mends = async () => false, here = true) {
  const heard = new Set<(told: KeeperTold) => void>()
  const asked: boolean[] = []
  posted.length = 0
  const keeper = {
    told: async () => first,
    watch: (hear: (told: KeeperTold) => void) => {
      heard.add(hear)
      return () => heard.delete(hear)
    },
    mend: (force: boolean) => {
      asked.push(force)
      return mends(force)
    },
  } as unknown as Keeper
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  const draw = (on: ConnectionView, settled: boolean) =>
    act(async () =>
      root?.render(
        <HostProvider value={HOST}>
          <SlotsProvider value={{ keeper, ...(here ? { keepsThis: true } : {}) }}>
            <Middle on={on} settled={settled} />
          </SlotsProvider>
        </HostProvider>,
      ),
    )
  const tell = (told: Partial<KeeperTold>) =>
    act(async () => {
      for (const hear of heard) hear({ ...first, ...told })
    })
  const press = () => act(async () => node.querySelector('button')?.click())
  await draw(linked('starting'), false)
  return { node, asked, draw, tell, press }
}

const HERE = { from: 'kept up to date by Localix Code' }
const ring = (node: Element) => node.querySelector('[role="progressbar"]')

test('the first copy is seen from its start until the computer’s agents are known', async () => {
  const at = await start(NOTHING_TOLD)
  expect(at.node.textContent).toBe('what comes next')
  await at.tell({
    installing: '0.20.0',
    step: { at: 'download', received: 7_400_000, size: 19_255_616 },
  })
  expect(at.node.textContent).toContain('7 of 19 MB')
  expect(ring(at.node)?.getAttribute('aria-valuenow')).toBe('13')
  await at.tell({ used: HERE, looking: false, step: { at: 'start' } })
  expect(ring(at.node)).not.toBeNull()
  await at.draw(linked('ready'), false)
  expect(ring(at.node)).not.toBeNull()
  await at.draw(linked('ready'), true)
  expect(at.node.textContent).toBe('what comes next')
})

const ats = (told: Partial<KeeperTold>) =>
  engineParts({ ...NOTHING_TOLD, ...told }).map((part) => part.at)

test('each part is done, at work or waiting by the step the app is at', () => {
  expect(ats({ installing: '1' })).toEqual(['running', 'waiting', 'waiting'])
  expect(ats({ installing: '1', step: { at: 'check' } })).toEqual(['done', 'running', 'waiting'])
  expect(ats({ used: HERE, step: { at: 'start' } })).toEqual(['done', 'done', 'running'])
  expect(ats({ used: HERE })).toEqual(['done', 'done', 'running'])
})

test('one that did not come says why, and one press mends it and connects', async () => {
  const at = await start({ ...NOTHING_TOLD, looking: false, down: 'No network.' })
  expect(at.node.textContent).toContain('No network.')
  await at.press()
  expect(at.asked).toEqual([false])
  expect(posted).toEqual([{ type: 'daemon', action: 'retry' }])
})

test('one that is here and does not start says so in its own words, not a wait with no end', async () => {
  const at = await start({ ...NOTHING_TOLD, looking: false, used: HERE, down: 'The disk is full.' })
  expect(at.node.textContent).toContain('Localix Did Not Start')
  expect(at.node.textContent).toContain('The disk is full.')
  // The app tries by itself all the while: the reason stands still meanwhile.
  await at.tell({ step: { at: 'start' } })
  expect(at.node.textContent).toContain('The disk is full.')
})

test('a drop while the app itself starts it is that start, never a failure to press at', () => {
  const problem = { title: 'gone', detail: '', actions: ['retry'] } as const
  const told = { ...NOTHING_TOLD, looking: false, used: HERE }
  const dropped = linked('stopped', problem)
  expect(engineAt({ ...told, step: { at: 'start' } }, dropped)).toBe('coming')
  expect(engineAt(told, dropped)).toBe('here')
  expect(engineAt({ ...told, step: { at: 'start' } }, linked('starting'))).toBe('here')
})

test('an older one is renewed, and its work ends only once the person said so', async () => {
  const at = await start({ ...NOTHING_TOLD, looking: false, used: HERE }, async (force) => !force)
  const problem = { title: 'older', detail: '', actions: ['install', 'logs'] } as const
  await at.draw(linked('failed', problem), false)
  await at.press()
  expect(at.asked).toEqual([false])
  expect(at.node.textContent).toContain('An agent or a terminal may be running in it.')
  expect(posted).toEqual([])
  await at.press()
  expect(at.asked).toEqual([false, true])
  expect(posted).toEqual([{ type: 'daemon', action: 'retry' }])
})

test('a copy found, or an update of one, is no first start; nor is another computer’s', async () => {
  const found = await start({ ...NOTHING_TOLD, looking: false, used: HERE })
  await found.draw(linked('ready'), true)
  await found.tell({ installing: '0.21.0' })
  expect(found.node.textContent).toBe('what comes next')
  const far = await start({ ...NOTHING_TOLD, down: 'No network.' }, undefined, false)
  expect(far.node.textContent).toBe('what comes next')
})

function Down() {
  return useEngineDown(linked('stopped')) ?? <p>the connection’s own page</p>
}

test('a chat’s pane, which draws its own scope, has the same page as the window around it', async () => {
  const told = { ...NOTHING_TOLD, looking: false, down: 'No network.' }
  const keeper = { told: async () => told, watch: () => () => undefined } as unknown as Keeper
  const node = document.createElement('div')
  root = createRoot(node)
  const scope = { state: EMPTY_STATE, host: HOST, place: 'sidebar' } as const
  await act(async () =>
    root?.render(
      <UiScope {...scope} slots={{ keeper, keepsThis: true }}>
        <UiScope {...scope} slots={{ ownAccount: true }}>
          <Down />
        </UiScope>
      </UiScope>,
    ),
  )
  expect(node.textContent).toContain('No network.')
})
