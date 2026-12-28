/**
 * Open a Device, a device's tab before it is one's (TERM-183): the devices to choose from, found by
 * a search once there are many, the program they need downloaded, and a new one made.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import type { DeviceSetup, SetupStep } from '@localix-code/contracts'
import { act } from 'react'

import { computer, devicePlace, here, phone } from './support/device-page.tsx'
import { openPage, typeInto } from './support/page.ts'

const page = openPage()
afterAll(() => page.close())

let place: ReturnType<typeof devicePlace>
beforeEach(() => {
  place = devicePlace()
})
// A page left open would go on offering its Back to the system.
afterEach(async () => {
  await act(async () => place.root.unmount())
})

describe('the choice of a device', () => {
  test('offers the devices, those that run first, and is told the one chosen', async () => {
    const { draw, rows, row } = place
    const { port } = computer(here(phone('stopped'), { ...phone('running'), id: 'b', name: 'b' }))
    const chosen: string[] = []
    await draw(port, null, (id) => void chosen.push(id))
    expect(rows()).toEqual([
      'b, iPhone · Running',
      'phone, iPhone',
      'New iPhone, A simulator of Xcode’s',
      'New Android Phone, With Google Play',
      'New Linux Machine, Ubuntu with a desktop',
    ])
    await act(async () => row('phone').click())
    expect(chosen).toEqual(['phone'])
  })

  test('downloads a newer program when asked, where the person’s own is too old, and shows how far it is', async () => {
    const { box, draw, button, row } = place
    const { port, said, refuse, tell } = computer({ kind: 'old', size: 7_400_000 })
    refuse('No space is left.')
    await draw(port, null)
    expect(box.textContent).toContain('7.1 MB')
    expect(said).toEqual([])
    await act(async () => button('Download').click())
    expect(said).toEqual(['install'])
    expect(box.textContent).toContain('No space is left.')
    await act(async () => tell({ kind: 'coming', received: 3_700_000, size: 7_400_000 }))
    expect(box.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('50')
    await act(async () => tell(here(phone('stopped'))))
    expect(row('phone')).toBeDefined()
  })

  test('finds a device by its name or its system once there are many', async () => {
    const { box, draw, rows } = place
    const many = Array.from({ length: 9 }, (_, at) => ({
      ...phone('stopped'),
      id: `p${at}`,
      name: `p${at}`,
    }))
    await draw(computer(here(...many.slice(1))).port, null)
    expect(box.querySelector('input')).toBeNull()
    await draw(
      computer(here(...many, { ...phone('running'), id: 'box', name: 'box', os: 'linux' })).port,
      null,
    )
    const field = box.querySelector('input') as HTMLInputElement
    const search = (words: string) => act(async () => typeInto(field, words))
    await search('linux')
    expect(rows().map((each) => each.split(',')[0])).toEqual(['box', 'New Linux Machine'])
    await search('nothing')
    expect(box.textContent).toContain('No device matches.')
  })

  test('says where devices are where the page has no way to them', async () => {
    const { box, draw } = place
    await draw(null, null)
    expect(box.textContent).toContain('on a computer')
  })
})

describe('a new device', () => {
  test('says it is on its way, though the tab was left, and why it was not made', async () => {
    const { box, draw, button, rows, row } = place
    const { port } = computer(here())
    const answers: ((made: { why: string }) => void)[] = []
    const slow = {
      ...port,
      create: () => new Promise<{ why: string }>((resolve) => void answers.push(resolve)),
    }
    await draw(slow, null)
    await act(async () => row('New Linux Machine').click())
    expect(box.textContent).toContain('Making Your Linux Machine')
    await draw(null, null)
    await draw(slow, null)
    expect(box.textContent).toContain('Making Your Linux Machine')
    await act(async () => answers[0]?.({ why: 'The disk is full.' }))
    expect(box.textContent).toContain('Your Linux Machine Was Not MadeThe disk is full.')
    await act(async () => button('Back').click())
    expect(rows()).toHaveLength(3)
  })

  test('becomes the device once it is made', async () => {
    const { box, draw, button, row } = place
    const { port, said, refuse } = computer(here())
    const chosen: string[] = []
    refuse('An iOS twin needs Xcode: install it from the App Store.')
    await draw(port, null, (id) => void chosen.push(id))
    await act(async () => row('New iPhone').click())
    expect(box.textContent).toContain('install it from the App Store')
    refuse(null)
    await act(async () => button('Try Again').click())
    expect(said).toEqual(['create ios', 'create ios'])
    expect(chosen).toEqual(['iphone'])
  })
})

/** What an Android phone needs, its one step in `state`. */
const android = (state: SetupStep['state'], more: Partial<DeviceSetup> = {}): DeviceSetup => ({
  os: 'android',
  ready: false,
  running: false,
  download: 2_400_000_000,
  licenses: [{ name: 'Android SDK License', url: 'https://example.com/terms' }],
  steps: [
    { id: 'a', name: 'Android', state, received: null, size: 2_400_000_000, said: null, act: null },
  ],
  ...more,
})
const needs = (setup: DeviceSetup) => ({ ...here(), setups: [setup] })

describe('what a system needs', () => {
  test('is asked for once, with how much and its terms, and then all goes by itself', async () => {
    const { box, draw, button, row } = place
    const { port, said, tell } = computer({ kind: 'missing', size: 7_400_000 })
    const brings: ((why: string | null) => void)[] = []
    const slow = {
      ...port,
      install: async () => {
        said.push('install')
        tell(needs(android('waiting')))
        return null
      },
      setup: async (os: string) => {
        said.push(`setup ${os}`)
        return new Promise<string | null>((resolve) => void brings.push(resolve))
      },
    }
    const chosen: string[] = []
    await draw(slow, null, (id) => void chosen.push(id))
    await act(async () => row('New Android Phone').click())
    expect(said).toEqual(['install'])
    expect(box.textContent).toContain('2.2 GB')
    expect(box.querySelector('a')?.getAttribute('href')).toBe('https://example.com/terms')
    await act(async () => button('Set Up').click())
    expect(said).toEqual(['install', 'setup android'])

    const [step] = android('running').steps
    const coming = { ...android('running', { running: true }) }
    if (step === undefined) throw new Error('no step')
    const told = { ...coming, steps: [{ ...step, received: 1_200_000_000 }] }
    await act(async () => tell(needs(told)))
    expect(box.textContent).toContain('1.1 GB of 2.2 GB')
    expect(box.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('48')

    // Left to go on: the devices stand in its place, with how far it is, and a press shows it again.
    await act(async () => button('Back').click())
    expect(place.rows()[1]).toBe('New Android Phone, Setting up, 50%')
    await act(async () => row('New Android Phone').click())
    expect(box.textContent).toContain('Setting Up Android')

    await act(async () => brings[0]?.(null))
    expect(said.at(-1)).toBe('create android')
    expect(chosen).toEqual(['iphone'])
  })

  test('that only the person can give has its button, and a stop says why and is tried again', async () => {
    const { box, draw, button, row } = place
    const { port, said, refuse, tell } = computer(needs(android('waiting')))
    refuse('The disk is full.')
    await draw(port, null)
    await act(async () => row('New Android Phone').click())
    await act(async () => button('Set Up').click())
    expect(box.textContent).toContain('The Setup StoppedThe disk is full.')
    const [step] = android('person').steps
    if (step === undefined) throw new Error('no step')
    const act1 = { label: 'Open the App Store', url: 'https://example.com/get' }
    const person = { ...android('person'), steps: [{ ...step, said: 'Get it.', act: act1 }] }
    await act(async () => tell(needs(person)))
    expect(box.querySelector('a.lx-button-ink')?.getAttribute('href')).toBe(act1.url)
    await act(async () => tell(needs(android('failed'))))
    await act(async () => button('Try Again').click())
    expect(said).toEqual(['setup android', 'setup android'])
  })

  test('is offered where a device did not start for want of it, and the device started after', async () => {
    const { draw, button } = place
    const own = { ...phone('stopped'), os: 'android' }
    const { port, said, refuse } = computer({ ...here(own), setups: [android('waiting')] })
    refuse('The emulator is gone.')
    await draw(port, 'phone')
    await act(async () => button('Start').click())
    await act(async () => button('Set Up').click())
    refuse(null)
    await act(async () => button('Set Up').click())
    expect(said).toEqual(['start phone', 'setup android', 'start phone'])
  })
})
