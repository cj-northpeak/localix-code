// relay bound tokens (docs/RELAY.md, "A bound token"): the installed app's token (`code-app`) is
// bound to the app's own key, and is taken only with that key's proof of the very request. The
// proof is made here with node:crypto (lib/issuer.mjs), a second implementation of RFC 9449. The
// app signed in by an older release (`localix-web`, a token bound to nothing) goes on from the
// same origin.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APP_PAGE, LIMIT, PAGE, device, useRelay } from '../lib/relay.mjs'
import { dialWs } from '../lib/ws.mjs'
import { person, tokenKey } from '../lib/issuer.mjs'

const env = useRelay({ pages: true })
const ENROLL = JSON.stringify({ purpose: 'enroll' })
const REFUSED = 'DPoP error="invalid_dpop_proof", algs="ES256"'

// `method path` as the app asks it: `scheme` before the token, `proofs` as the `DPoP` headers.
async function ask(e, method, path, { token, proofs = [], scheme = 'DPoP', origin = APP_PAGE, body }) {
  const headers = new Headers({ authorization: `${scheme} ${token}`, origin, 'content-type': 'application/json' })
  for (const proof of proofs) headers.append('dpop', proof)
  const res = await fetch(`${e.origin}${path}`, { method, headers, body })
  const text = await res.text()
  return { status: res.status, asks: res.headers.get('www-authenticate'), headers: res.headers, text }
}

test('relay bound: the app\'s token with its key\'s proof reads the machines and gets a ticket that opens its socket', LIMIT, async () => {
  const e = await env()
  const key = tokenKey()
  const token = await e.appToken(person(), key)
  const read = await ask(e, 'GET', '/v1/machines', { token, proofs: [key.proof(token, 'GET', `${e.origin}/v1/machines`)] })
  assert.deepEqual([read.status, read.text], [200, '[]'])
  const got = await ask(e, 'POST', '/v1/ticket', { token, body: ENROLL, proofs: [key.proof(token, 'POST', `${e.origin}/v1/ticket`)] })
  assert.equal(got.status, 200)
  const { ticket } = JSON.parse(got.text)
  const opened = await dialWs(`${e.relay.url}/v1/enroll?ticket=${ticket}`, { headers: [['Origin', APP_PAGE]] })
  assert.equal(opened.status, 101)
  const renewed = await ask(e, 'POST', '/v1/renew', { token, body: JSON.stringify({ device: device().id }), proofs: [key.proof(token, 'POST', `${e.origin}/v1/renew`)] })
  assert.equal(renewed.status, 200)
})

test('relay bound: without the proof of this very request it is 401, and says which proof it wants', LIMIT, async () => {
  const e = await env()
  const [key, other] = [tokenKey(), tokenKey()]
  const user = person()
  const token = await e.appToken(user, key)
  const address = `${e.origin}/v1/machines`
  const now = Math.floor(Date.now() / 1000)
  const good = () => key.proof(token, 'GET', address)
  const wrong = {
    'no proof': [],
    'two proofs': [good(), good()],
    'another key': [other.proof(token, 'GET', address)],
    'another method': [key.proof(token, 'POST', address)],
    'another address': [key.proof(token, 'GET', `${e.origin}/v1/log`)],
    'another token': [key.proof(await e.appToken(user, key), 'GET', address)],
    'an old one': [key.proof(token, 'GET', address, { iat: now - 120 })],
    'one ahead': [key.proof(token, 'GET', address, { iat: now + 120 })],
    'no name of its own': [key.proof(token, 'GET', address, { jti: '' })],
    'not a JWT': ['nothing'],
  }
  for (const [what, proofs] of Object.entries(wrong)) {
    const r = await ask(e, 'GET', '/v1/machines', { token, proofs })
    assert.deepEqual([r.status, r.asks], [401, REFUSED], what)
  }
  const plain = await ask(e, 'GET', '/v1/machines', { token, scheme: 'Bearer' })
  assert.deepEqual([plain.status, plain.asks], [401, REFUSED], 'the token alone')
  const once = good()
  assert.equal((await ask(e, 'GET', '/v1/machines', { token, proofs: [once] })).status, 200)
  assert.equal((await ask(e, 'GET', '/v1/machines', { token, proofs: [once] })).status, 401, 'a proof is taken once')
})

test('relay bound: a page may send the proof and read the relay\'s time; the token is the app\'s origin\'s alone', LIMIT, async () => {
  const e = await env()
  const key = tokenKey()
  const token = await e.appToken(person(), key)
  const preflight = await fetch(`${e.origin}/v1/ticket`, { method: 'OPTIONS', headers: { origin: APP_PAGE } })
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers.get('access-control-allow-headers'), /dpop/)
  const proof = () => key.proof(token, 'GET', `${e.origin}/v1/machines`)
  const mine = await ask(e, 'GET', '/v1/machines', { token, proofs: [proof()] })
  assert.match(mine.headers.get('access-control-expose-headers'), /date/)
  assert.ok(mine.headers.get('date'), 'the answer is dated')
  assert.equal((await ask(e, 'GET', '/v1/machines', { token, proofs: [proof()], origin: PAGE })).status, 403)
})

test('relay bound: an app signed in by an older release goes on from the same origin, its token bound to nothing', LIMIT, async () => {
  const e = await env()
  const old = await e.appToken()
  assert.equal((await ask(e, 'GET', '/v1/machines', { token: old, scheme: 'Bearer' })).status, 200)
  const key = tokenKey()
  const dressed = await ask(e, 'GET', '/v1/machines', { token: old, proofs: [key.proof(old, 'GET', `${e.origin}/v1/machines`)] })
  assert.equal(dressed.status, 401, 'a proof of a key the token does not name')
})
