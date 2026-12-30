/**
 * Where a talk of the window over other apps is and was: an app is one place, and a hold of the shell's is of
 * one app, the one it has gone on to, so that no name leads to another app than its own.
 */
import { expect, test } from 'bun:test'
import { sessionId } from '@localix-code/contracts'

import { SpotHolds } from '../src/spot/spot-holds.ts'

const app = (name: string) => ({ id: `com.example.${name.toLowerCase()}`, name })
const id = sessionId('c1')
if (id === null) throw new Error('no id')

test('a hold that goes on to another app is no more of the one before', () => {
  const released: number[] = []
  const holds = new SpotHolds((desk) => void released.push(desk))
  holds.point(id, { desk: 1, app: app('Safari') })
  holds.point(id, { desk: 1, app: app('Preview') })
  expect(holds.places(id).map((hold) => hold.app.name)).toEqual(['Preview'])
  holds.point(id, { desk: 2, app: app('Safari') })
  expect(holds.places(id).map(({ desk }) => desk)).toEqual([1, 2])
  holds.settle(() => false)
  expect(released).toEqual([])
})
