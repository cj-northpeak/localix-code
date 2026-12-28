/**
 * The app's session, which signs in as a program with a key of its own: every request carries the
 * key's proof, the refresh token stays the same, so a lost answer or two windows at once leave it
 * signed in, and a clock that is wrong is set right by the issuer's own. An app signed in before
 * it had a key goes on as it was until that grant ends.
 */
import { expect, test } from 'bun:test'

import { keyOf } from '../../../packages/transport-relay/src/browser/token-key.ts'
import type { SessionDeps } from '../src/host/session.ts'
import { AccountSession, forgetSession, signIn } from '../src/host/session.ts'
import { claimsOf } from '../src/host/tokens.ts'
import { fakeIssuer, issuerDeps, memoryStore } from './support/issuer.ts'

const SCHEME = 'ai.localix.code:'
const ISSUER = 'http://localhost:8787'
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
  'sign',
  'verify',
])

function setUp() {
  const issuer = fakeIssuer()
  const store = memoryStore()
  const clock: { now: number; due: { at: number; run: () => void } | null } = { now: 0, due: null }
  const heard: string[] = []
  const page = issuerDeps(issuer, store, clock, heard)
  const key = keyOf(pair, () => clock.now)
  const deps: SessionDeps = { ...page, key: () => key }
  return { issuer, store, clock, heard, page, deps }
}

/** The answers of an issuer that keeps a proven holder's token. */
const kept = (n: number) => ({
  status: 200,
  body: {
    access_token: `e30.${Buffer.from(JSON.stringify({ sub: 'person-1', exp: 10_000 + n })).toString('base64url')}.sig`,
    refresh_token: 'rt',
    expires_in: 600,
  },
})

async function signedIn(s: ReturnType<typeof setUp>): Promise<AccountSession> {
  const state = new URL(await signIn(s.deps, SCHEME)).searchParams.get('state') ?? ''
  s.issuer.answers.push(kept(1), kept(2))
  const session = await AccountSession.returned(s.deps, `${SCHEME}/signin?code=c1&state=${state}`)
  if (session === null) throw new Error('not signed in')
  return session
}

test('the app signs in as a program, each request proven for its method, address and token', async () => {
  const s = setUp()
  const session = await signedIn(s)
  const [exchange, relay] = s.issuer.asked
  expect(exchange?.['client_id']).toBe('code-app')
  expect(exchange?.['redirect_uri']).toBe('ai.localix.code:/signin')
  expect([relay?.['client_id'], relay?.['refresh_token']]).toEqual(['code-app', 'rt'])
  const token = `/oauth/token POST ${ISSUER}/oauth/token`
  expect(s.issuer.proofs).toHaveLength(3)
  expect([s.issuer.proofs[0], s.issuer.proofs[2]]).toEqual([token, token])
  // UserInfo is asked with a token, so the proof names its digest.
  expect(s.issuer.proofs[1]).toMatch(/^\/oauth\/userinfo GET \S+\/oauth\/userinfo [\w-]{43}$/)
  expect(s.store.items.get('localix.app.refresh')).toBe('rt')
  expect(session.held().key).toBeDefined()
  // The device stays the one its account knows, whichever client signs it in.
  expect(session.scope[3]).toBe('localix-web')
})

test('an answer that was lost, and two windows at once, leave the app signed in', async () => {
  const s = setUp()
  const session = await signedIn(s)
  s.issuer.reachable = false
  await session.refresh()
  s.issuer.reachable = true
  // The other window is the same store with a session of its own.
  s.issuer.answers.push(kept(3), kept(4))
  const other = await AccountSession.resumed(s.deps)
  await session.refresh()
  expect(s.issuer.asked.slice(1).map((form) => form['refresh_token'])).toEqual(['rt', 'rt', 'rt'])
  expect(claimsOf(session.token())?.exp).toBe(10_004)
  expect(other?.token()).not.toBe('')
  expect(s.heard).toEqual(['refreshed'])
})

test('a clock that is wrong is set right by the issuer, and the app signs in', async () => {
  const s = setUp()
  s.issuer.clockMs = () => s.clock.now + 7 * 60_000
  const session = await signedIn(s)
  expect(session.token()).not.toBe('')
  // One refused proof, then every one is dated by the issuer's clock.
  expect(s.issuer.proofs).toHaveLength(4)
  s.issuer.answers.push(kept(3))
  await session.refresh()
  expect(s.issuer.proofs).toHaveLength(5)
})

test('an app signed in before it had a key goes on, and signs in as a program after', async () => {
  const s = setUp()
  s.store.setItem('localix.web.refresh', 'r0')
  const session = await AccountSession.resumed(s.deps)
  expect(s.issuer.asked.at(-1)?.['client_id']).toBe('localix-web')
  expect(s.issuer.proofs.every((proof) => !proof.includes(' '))).toBe(true)
  expect(session?.held().key).toBeUndefined()
  expect(s.store.items.get('localix.web.refresh')).toBe('r2')
  await signedIn(s)
  expect(s.store.items.has('localix.web.refresh')).toBe(false)
  expect(s.store.items.get('localix.app.refresh')).toBe('rt')
})

test('signing out ends the grant as the client it was given to, and forgets it', async () => {
  const s = setUp()
  const session = await signedIn(s)
  await session.signOut()
  expect(s.issuer.revoked).toEqual(['rt'])
  expect(s.store.items.has('localix.app.refresh')).toBe(false)
  await signedIn(s)
  forgetSession(s.deps)
  expect(await AccountSession.resumed(s.deps)).toBeNull()
})
