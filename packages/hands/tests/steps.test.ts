/**
 * Several steps in one call: every step checked before the first runs, at most 16, a screenshot
 * only last; they run in order and the first that fails or misses stops the rest; the answer is a
 * line a step and, once, the last step's page.
 */
import { describe, expect, test } from 'bun:test'

import type { Done } from '../src/page.ts'
import { planSteps, runSteps } from '../src/steps.ts'

/** What `work` failed with, or `no error`. */
const failure = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'no error',
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  )

const done = (report: string, over: Partial<Done> = {}): Done => ({
  report,
  state: `page after ${report}`,
  missed: false,
  ...over,
})

describe('planSteps', () => {
  test('reads strings and objects alike', () => {
    expect(planSteps(['open localhost:3000', { action: 'interact', click: 'e2' }])).toEqual([
      { action: 'open', url: 'localhost:3000' },
      { action: 'interact', click: 'e2' },
    ])
  })

  test('takes a step that names no action as one in the page', () => {
    expect(planSteps([{ fill: { e4: '2027-01-15' } }, { tab: 'w2', hover: 'e11' }])).toEqual([
      { action: 'interact', fill: { e4: '2027-01-15' } },
      { action: 'interact', tab: 'w2', hover: 'e11' },
    ])
    expect(() => planSteps([{}])).toThrow("step 1: a step's `action` is one of")
    expect(() => planSteps([{ script: 'x' }])).toThrow('step 1: a browser tab takes no `script`')
  })

  test('the tab the call names is that of its steps, until one names another or opens one', () => {
    const app = { prefix: '', names: ['app', 'system'] } as const
    expect(planSteps(['click e6', { click: 'e7' }], app, 'system')).toEqual([
      { action: 'interact', tab: 'system', click: 'e6' },
      { action: 'interact', tab: 'system', click: 'e7' },
    ])
    const tabs = planSteps(['click system Clock', 'read'], app, 'app').map((step) => step['tab'])
    expect(tabs).toEqual(['system', 'system'])
    expect(planSteps(['open a.example', 'click e1'], undefined, 'w1')).toEqual([
      { action: 'open', url: 'a.example' },
      { action: 'interact', click: 'e1' },
    ])
    expect(planSteps(['click e6'])).toEqual([{ action: 'interact', click: 'e6' }])
  })

  test('an app that a step opens is a tab for those after it', () => {
    const app = { prefix: '', names: ['app', 'system'] } as const
    const given = ['open Activity Monitor', 'click Activity Monitor CPU']
    expect(planSteps(given, app)[1]).toEqual({
      action: 'interact',
      tab: 'Activity Monitor',
      click: 'CPU',
    })
    const named = planSteps([{ action: 'open', app: 'System Settings' }, given[1] ?? ''], app)
    expect(named[1]?.['tab']).toBeUndefined()
  })

  test('refuses what is wrong before any step runs', () => {
    expect(() => planSteps([])).toThrow('`steps` is a list of steps')
    expect(() => planSteps(Array.from({ length: 17 }, () => 'click e1'))).toThrow(
      'a call runs at most 16 steps, not 17: nothing was done',
    )
    expect(() => planSteps(['click e1', 'clik e2'])).toThrow('step 2: no command `clik`')
    expect(() => planSteps(['shot', 'click e1'])).toThrow(
      'step 1: a screenshot is the last step only; nothing was done',
    )
    expect(() => planSteps([{ action: 'steps' }])).toThrow("step 1: a step's `action` is one of")
    expect(() => planSteps([{ action: 'list' }])).toThrow('not `list`')
    expect(() => planSteps([3])).toThrow(
      "step 1: a step is an action's object or a command's string, not 3",
    )
    expect(() => planSteps([{ action: 'interact', script: 'x' }])).toThrow(
      'step 1: a browser tab takes no `script`',
    )
  })
})

const personStops = () => {
  throw new Error('stopped')
}

describe('runSteps', () => {
  test('a line a step, and the last one whole', async () => {
    const out = await runSteps(planSteps(['click e1', 'click e2']), async (step) =>
      done(`w1: Clicked ${String(step['click'])}.`),
    )
    expect(out).toEqual({
      report: '1. w1: Clicked e1.\n2. w1: Clicked e2.',
      state: 'page after w1: Clicked e2.',
      missed: false,
    })
  })

  test('a step that misses stops the rest, with the page as it is', async () => {
    const ran: unknown[] = []
    const out = await runSteps(planSteps(['click e1', 'click e2', 'click e3']), async (step) => {
      ran.push(step['click'])
      return done('w1: Clicked e1 not done: gone', { missed: true })
    })
    expect(out).toEqual({
      report: '1. w1: Clicked e1 not done: gone\nStopped at step 1 of 3: steps 2-3 were not done.',
      state: 'page after w1: Clicked e1 not done: gone',
      missed: true,
    })
    expect(ran).toEqual(['e1'])
  })

  test('a step that fails stops the rest', async () => {
    const run = runSteps(planSteps(['click e1', 'click e2']), async (step) => {
      if (step['click'] === 'e2') throw new Error('there is no tab w9')
      return done('w1: Clicked e1.')
    })
    expect(await failure(run)).toContain('1. w1: Clicked e1.\n2. there is no tab w9')
  })

  test('each step is told whether it is the last, and one that ran late has its page read', async () => {
    const lasts: boolean[] = []
    const run = async (_: unknown, last: boolean): Promise<Done> => {
      lasts.push(last)
      return done('w1: Clicked.', {
        state: null,
        later: async () => done('read', { state: 'the page now' }),
      })
    }
    await runSteps(planSteps(['click e1', 'click e2']), run)
    expect(lasts).toEqual([false, true])
    const times = [0, 70_000]
    const late = await runSteps(planSteps(['click e1', 'click e2']), run, undefined, () =>
      Number(times.shift()),
    )
    expect(late.state).toBe('the page now')
    expect(late.report).toContain("The call's 60 s ran out")
    // The person stopped it: nothing more is looked at.
    const left = await runSteps(planSteps(['click e1', 'click e2']), run, personStops)
    expect([left.state, left.missed]).toEqual([null, true])
  })

  test('one step answers as itself', async () => {
    const out = await runSteps(planSteps(['click e1']), async () => done('w1: Clicked e1.'))
    expect(out.report).toBe('w1: Clicked e1.')
  })
})
