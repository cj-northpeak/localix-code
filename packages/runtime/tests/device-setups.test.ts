/**
 * What the computer says its devices need and what is wrong with them (TERM-200), as a window reads
 * it: a link only where it is a web page's, a word not known here as the nearest one; and both put right.
 */
import { describe, expect, test } from 'bun:test'
import { RpcError } from '@localix-ai/localixd-sdk'

import { standIn } from '../src/daemon-files.ts'
import { devicesOf } from '../src/devices/devices.ts'
import { HostNotes } from '../src/host-notes.ts'

const devices = (answers: Readonly<Record<string, unknown>>) =>
  devicesOf(
    standIn((method) => {
      const answer = answers[method.replace('_ai.localix/screens/', '')]
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
    }),
    new HostNotes(),
    null,
  )

const act = (url: string) => ({ label: 'Get It', url })
const step = (id: string, state: string, more: object = {}) => ({ id, name: id, state, ...more })

describe('the devices', () => {
  test('come with what their systems need and what is wrong, a word not known here read as the nearest', async () => {
    const setup = {
      ready: false,
      running: true,
      licenses: [
        { name: 'Terms', url: 'https://example.com/terms' },
        { name: 'Script', url: 'javascript:alert(1)' },
      ],
      steps: [
        step('a', 'person', { said: 'get it', act: act('macappstore://example.com/get') }),
        step('b', 'dreaming', { received: 3, size: 9, act: act('file:///etc/passwd') }),
      ],
    }
    const read = await devices({
      list: {
        twin: 'here',
        devices: [],
        setups: [
          { ...setup, os: 'android' },
          { ...setup, os: 'beos' },
        ],
        problems: [
          { id: 'p', device: 'phone', os: 'ios', said: 'an older one runs it', fix: 'restart' },
          { id: 'q', said: 'odd', fix: 'update' },
        ],
      },
    }).list()
    if (!('setups' in read)) throw new Error('no devices')
    expect(read.setups).toEqual([
      {
        os: 'android',
        ready: false,
        running: true,
        download: null,
        licenses: [{ name: 'Terms', url: 'https://example.com/terms' }],
        steps: [
          {
            id: 'a',
            name: 'a',
            state: 'person',
            received: null,
            size: null,
            said: 'Get it.',
            act: act('https://example.com/get'),
          },
          {
            id: 'b',
            name: 'b',
            state: 'running',
            received: 3,
            size: 9,
            said: null,
            act: { label: 'Get It', url: null },
          },
        ],
      },
    ])
    expect(read.problems).toEqual([
      { id: 'p', device: 'phone', os: 'ios', said: 'An older one runs it.', fix: 'restart' },
      { id: 'q', device: null, os: null, said: 'Odd.', fix: null },
    ])
  })

  test('are set up with the terms accepted and mended by the problem’s name, or say why not', async () => {
    const calls = devices({
      setup: {},
      mend: new RpcError(-32600, 'Refused', { reason: 'there is no such problem' }),
    })
    expect(await calls.setup('android')).toBeNull()
    expect(await calls.mend('p')).toBe('There is no such problem.')
  })
})
