/**
 * The key an app's tokens are bound to (RFC 9449): P-256, made by the engine and never readable,
 * by this page or a copy of its storage, and kept in IndexedDB beside the device's own keys. One
 * for the app, whichever account signs in: its windows share it, and the grants it holds are told
 * apart by their tokens. Every engine the app runs in keeps this kind of key as its own handle.
 */
import { base64url, plain, utf8 } from '../protocol/bytes.ts'
import type { TokenKey } from './held.ts'
import { inStores, result } from './idb.ts'

const P256 = { name: 'ECDSA', namedCurve: 'P-256' } as const
const ES256 = { name: 'ECDSA', hash: 'SHA-256' } as const

/** Its place among the devices' keys, whose own places are a scope of four words each. */
const PLACE = ['token-key']

/** How far the server's clock may be from the page's before the page's is taken for wrong: well
 *  within the minute a proof is good for. */
const CLOCK_OFF_MS = 30_000

const readPair = (step: IDBTransaction) =>
  result(step.objectStore('devices').get(PLACE) as IDBRequest<CryptoKeyPair | undefined>)

/** The pair kept, or a fresh one: of two windows that both made one, the first to keep it wins. */
async function keptPair(): Promise<CryptoKeyPair> {
  const kept = await inStores(['devices'], 'readonly', readPair)
  if (kept) return kept
  const fresh = await crypto.subtle.generateKey(P256, false, ['sign', 'verify'])
  return inStores(['devices'], 'readwrite', async (step) => {
    const won = await readPair(step)
    if (won) return won
    step.objectStore('devices').put(fresh, PLACE)
    return fresh
  })
}

const part = (value: unknown): string => base64url(utf8(JSON.stringify(value)))

/** The key over `pair`, by the clock `now` (ms). */
export async function keyOf(pair: CryptoKeyPair, now: () => number): Promise<TokenKey> {
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey)
  const header = part({ typ: 'dpop+jwt', alg: 'ES256', jwk: { kty, crv, x, y } })
  let ahead = 0
  return {
    proof: async (method, address, token) => {
      const claims: Record<string, unknown> = {
        jti: base64url(crypto.getRandomValues(new Uint8Array(16))),
        htm: method,
        htu: address,
        iat: Math.floor((now() + ahead) / 1000),
      }
      if (token !== null) {
        const hash = await crypto.subtle.digest('SHA-256', plain(utf8(token)))
        claims['ath'] = base64url(new Uint8Array(hash))
      }
      const input = `${header}.${part(claims)}`
      const signed = await crypto.subtle.sign(ES256, pair.privateKey, plain(utf8(input)))
      return `${input}.${base64url(new Uint8Array(signed))}`
    },
    retime: (date) => {
      const off = Date.parse(date ?? '') - now()
      if (!(Math.abs(off - ahead) > CLOCK_OFF_MS)) return false
      ahead = off
      return true
    },
  }
}

let made: Promise<TokenKey> | null = null

/** The app's key: the one it kept, or one made now. A store that failed is asked again later. */
export function tokenKey(): Promise<TokenKey> {
  made ??= keptPair()
    .then((pair) => keyOf(pair, () => Date.now()))
    .catch((error: unknown) => {
      made = null
      throw error
    })
  return made
}
