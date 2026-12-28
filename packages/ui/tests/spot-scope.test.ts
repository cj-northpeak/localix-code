/** The window's first line says what a message takes: what the person chose, in any kind of app. */
import { expect, test } from 'bun:test'

import type { Look } from '../src/spot/spot-port.ts'
import { hasSomething, scopeOf } from '../src/spot/spot-scope.ts'
import { LOOK } from './support/spot.ts'

const NONE = { text: '', editable: false, files: [], rows: 0 }
const chosen = (what: Partial<Look['spot']['chosen']>): Look => ({
  text: '',
  window: 'w1',
  spot: { ...LOOK.spot, chosen: { ...NONE, ...what } },
})

test('what is chosen is named, by its kind', () => {
  const said = [
    chosen({ text: 'Do you like it?' }),
    chosen({ text: 'one\n\ntwo\nthree\n' }),
    chosen({ files: ['/w/shop/prices.md'] }),
    chosen({ files: ['/a', '/b'], rows: 2 }),
    chosen({ rows: 5 }),
  ].map(scopeOf)
  expect(said.map(({ says }) => says)).toEqual([
    '“Do you like it?”',
    '3 lines',
    'prices.md',
    '2 files',
    '5 rows',
  ])
  expect(said.every((scope) => scope.chosen)).toBe(true)
})

test('with nothing chosen it is what the window shows', () => {
  expect(scopeOf(chosen({}))).toEqual({ says: 'Cats', chosen: false })
  expect([hasSomething(chosen({})), hasSomething(chosen({ rows: 1 }))]).toEqual([false, true])
})

const titled = (title: string, name: string): string => {
  const { spot } = chosen({})
  const app = { ...spot.app, name }
  return scopeOf({ ...LOOK, spot: { ...spot, app, window: { ...spot.window, title } } }).says
}

test('a title that carries the app’s own name does not say it twice', () => {
  expect([
    titled('Localix Code — shop · New Session', 'Localix Code'),
    titled('Prices - Google Chrome', 'Google Chrome'),
    titled('Notes', 'Notes'),
    titled('Mailbox', 'Mail'),
  ]).toEqual(['shop · New Session', 'Prices', '', 'Mailbox'])
})
