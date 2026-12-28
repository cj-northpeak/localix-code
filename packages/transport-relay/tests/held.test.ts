/**
 * A token as the page presents it: alone as `Bearer`, or as `DPoP` with a proof its own key signed
 * for the one request; and a wrong clock set right once by the server's.
 */
import { expect, test } from 'bun:test'

import { askHeld } from '../src/browser/held.ts'
import { keyOf } from '../src/browser/token-key.ts'

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
  'sign',
  'verify',
])
const NOW = 1_800_000_000_000

const decoded = (part: string | undefined): Record<string, unknown> =>
  JSON.parse(Buffer.from(part ?? '', 'base64url').toString()) as Record<string, unknown>

/** A server that answers `statuses` in turn, then 200, and what it was asked with. */
function server(statuses: number[], date: number | null) {
  const asked: Headers[] = []
  const asker = (_: string, init: RequestInit) => {
    asked.push(new Headers(init.headers))
    const headers = date === null ? {} : { date: new Date(date).toUTCString() }
    return Promise.resolve(new Response('', { status: statuses.shift() ?? 200, headers }))
  }
  return { asked, asker }
}

test('a token bound to nothing goes as a bearer, with no proof', async () => {
  const s = server([401], NOW + 600_000)
  const answer = await askHeld({ token: 't' }, 'https://r.test/v1/log', {}, s.asker)
  expect(answer.status).toBe(401)
  expect(s.asked.map((h) => [h.get('authorization'), h.get('dpop')])).toEqual([['Bearer t', null]])
})

test('a bound token goes with a proof of the request, signed by its key', async () => {
  const s = server([], null)
  const key = await keyOf(pair, () => NOW)
  const init = { method: 'POST', headers: { 'content-type': 'application/json' } }
  await askHeld({ token: 'tok', key }, 'https://r.test/v1/ticket?a=1', init, s.asker)
  const headers = s.asked[0]
  expect(headers?.get('authorization')).toBe('DPoP tok')
  expect(headers?.get('content-type')).toBe('application/json')
  const [head, body, signature] = headers?.get('dpop')?.split('.') ?? []
  const { jwk, ...rest } = decoded(head) as { jwk: JsonWebKey }
  expect(rest).toEqual({ typ: 'dpop+jwt', alg: 'ES256' })
  expect(Object.keys(jwk).toSorted()).toEqual(['crv', 'kty', 'x', 'y'])
  const { jti, ...claims } = decoded(body)
  expect(jti).toMatch(/^[\w-]{22}$/)
  const hash = new Bun.CryptoHasher('sha256').update('tok').digest('base64url')
  const htu = 'https://r.test/v1/ticket'
  expect(claims).toEqual({ htm: 'POST', htu, iat: NOW / 1000, ath: hash })
  const verified = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pair.publicKey,
    Buffer.from(signature ?? '', 'base64url'),
    Buffer.from(`${head}.${body}`),
  )
  expect(verified).toBe(true)
})

test('a proof is made anew for each request', async () => {
  const key = await keyOf(pair, () => NOW)
  const made = await Promise.all([1, 2].map(() => key.proof('GET', 'https://r.test/', null)))
  expect(made[0]).not.toBe(made[1])
  expect(decoded(made[0]?.split('.')[1])).not.toHaveProperty('ath')
})

test('a refusal from a server whose clock is another is asked once more by that clock', async () => {
  const key = await keyOf(pair, () => NOW)
  const behind = server([401], NOW + 600_000)
  const held = { token: 't', key }
  const answer = await askHeld(held, 'https://r.test/', {}, behind.asker)
  expect(answer.status).toBe(200)
  const iats = behind.asked.map((h) => decoded(h.get('dpop')?.split('.')[1])['iat'])
  expect(iats).toEqual([NOW / 1000, NOW / 1000 + 600])
  // The clocks agree now: a refusal is a refusal, and none is asked twice.
  const again = server([401, 401], NOW + 600_000)
  expect((await askHeld(held, 'https://r.test/', {}, again.asker)).status).toBe(401)
  expect(again.asked).toHaveLength(1)
})

test('a refusal that names no time, and an answer that is none, are asked once', async () => {
  for (const [status, date] of [
    [401, null],
    [503, NOW + 600_000],
  ] as const) {
    const s = server([status], date)
    const key = await keyOf(pair, () => NOW)
    const answer = await askHeld({ token: 't', key }, 'https://r.test/', {}, s.asker)
    expect([answer.status, s.asked.length]).toEqual([status, 1])
  }
})
