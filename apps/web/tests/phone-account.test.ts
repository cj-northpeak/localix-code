/**
 * The account's sign-in in the phone app (RFC 8252): the issuer sends the person back to the
 * app's own private-use scheme, and only an address of that scheme that carries an answer is
 * read as one; the answer is then read as the Web reads it, its state checked.
 */
import { createHash } from 'node:crypto'

import { expect, test } from 'bun:test'

import { APP_CLIENT, LOCAL_STACK } from '../src/host/account-config.ts'
import { APP_SCHEME, isReturn } from '../src/host/app-account.ts'
import type { Entropy } from '../src/host/sign-in.ts'
import { asApp, FORGED, readReturn, startSignIn } from '../src/host/sign-in.ts'

let next = 0
const entropy: Entropy = {
  random: (bytes) => Uint8Array.from({ length: bytes }, () => (next += 1) % 256),
  sha256: (data) => Promise.resolve(new Uint8Array(createHash('sha256').update(data).digest())),
}

test('the sign-in asks to come back to the app’s own scheme', async () => {
  const { pending, address } = await startSignIn(
    LOCAL_STACK,
    asApp(APP_CLIENT, APP_SCHEME),
    entropy,
  )
  expect(pending.redirect).toBe('ai.localix.code:/signin')
  const asked = new URL(address).searchParams
  expect(asked.get('client_id')).toBe('code-app')
  expect(asked.get('scope')).toBe('openid email profile offline_access')
  expect(asked.get('redirect_uri')).toBe('ai.localix.code:/signin')
})

test('only the scheme’s address with a code or an error is an answer', () => {
  expect(isReturn('ai.localix.code:/signin?code=abc&state=s')).toBe(true)
  expect(isReturn('ai.localix.code:/signin?error=access_denied&state=s')).toBe(true)
  expect(isReturn('ai.localix.code:/')).toBe(false)
  expect(isReturn('ai.localix.code:/signin?state=s')).toBe(false)
  expect(isReturn('https://example.com/?code=abc')).toBe(false)
  expect(isReturn('ai.localix.codex:/?code=abc')).toBe(false)
})

test('an answer is read with its state checked, as on the Web', async () => {
  const { pending } = await startSignIn(LOCAL_STACK, asApp(APP_CLIENT, APP_SCHEME), entropy)
  expect(readReturn(`ai.localix.code:/signin?code=c1&state=${pending.state}`, pending)).toEqual({
    code: 'c1',
  })
  expect(readReturn('ai.localix.code:/signin?code=c1&state=other', pending)).toEqual({
    refused: FORGED,
  })
})
