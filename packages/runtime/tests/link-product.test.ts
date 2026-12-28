/**
 * Whose the client is, said once as it greets localixd (`ai.localix/product`): its chats are kept under
 * that key, so every host of Localix Code says the same one, and a page of no product says none.
 */
import { expect, test } from 'bun:test'

import type { Transport } from '@localix-ai/localixd-sdk'

import type { Product } from '../src/index.ts'
import { LOCALIX_CODE } from '../src/index.ts'
import { DaemonLink } from '../src/link.ts'

const quiet = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }

/** What a client of `product` greets with. */
function greeting(product: Product | undefined): string {
  const sent: string[] = []
  const wire: Transport = { send: (text) => sent.push(text), start: () => {}, close: () => {} }
  const client = { name: 'test', version: '0' }
  void new DaemonLink({ feed: () => {}, log: quiet, client, product }).open(wire)
  return sent[0] ?? ''
}

test('a host of Localix Code says its key, and is shown the chats of no product too', () => {
  const said = { 'ai.localix/product': { key: 'localix-code', unclaimed: true } }
  expect(JSON.parse(greeting(LOCALIX_CODE))).toMatchObject({
    params: { capabilities: { _meta: said } },
  })
})

test('a page of no product says none, and is shown every one’s chats', () => {
  expect(greeting(undefined)).toContain('"initialize"')
  expect(greeting(undefined)).not.toContain('ai.localix/product')
})
