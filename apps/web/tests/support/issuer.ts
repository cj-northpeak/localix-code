/**
 * A fake issuer for the session's tests: its token endpoint and revocation over a `fetch`, the
 * tab's store, and a clock whose one timer the test fires. Access tokens are JWTs whose payload
 * the page reads; their signature is never checked by the page.
 */
import type { TabStore } from '../../src/host/session-grant.ts'
import type { SessionDeps } from '../../src/host/session.ts'

export const jwt = (claims: object): string =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`

/** What the fake issuer answers and what it was asked. */
export interface Issuer {
  readonly asked: Record<string, string>[]
  readonly revoked: string[]
  /** The next answers, in order; once used up, a new token for each refresh. */
  readonly answers: { status: number; body: object }[]
  /** False: every request fails as a network does. */
  reachable: boolean
  /** How many tokens it issued. */
  issued: number
  /** What UserInfo answers; null, a 401. */
  profile: object | null
  /** The tokens UserInfo was asked with. */
  readonly userinfo: string[]
  /** Each request's proof of the app's key, as `<path> <htm> <htu> <ath>`; empty without one. */
  readonly proofs: string[]
  /** Refuses a proof made this many ms away from the issuer's clock; null, none. */
  clockMs: (() => number) | null
}

export function fakeIssuer(): Issuer {
  return {
    asked: [],
    revoked: [],
    answers: [],
    reachable: true,
    issued: 0,
    profile: {
      sub: 'person-1',
      name: 'Ana Lima',
      email: 'ana@example.com',
      email_verified: true,
      preferred_username: 'ana',
      picture: 'https://pictures.example/ana.png',
    },
    userinfo: [],
    proofs: [],
    clockMs: null,
  }
}

export function memoryStore(): TabStore & { readonly items: Map<string, string> } {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  }
}

/** The issuer's answer to one token request. */
function answerOf(issuer: Issuer): Response {
  const next = issuer.answers.shift()
  if (next) return new Response(JSON.stringify(next.body), { status: next.status })
  issuer.issued += 1
  const n = issuer.issued
  const access = jwt({ sub: 'person-1', exp: 10_000 + n, aud: 'http://localhost:8787/relay' })
  return Response.json({ access_token: access, refresh_token: `r${n}`, expires_in: 600 })
}

/** The refusal of a request whose proof is missing or dated wrong, with the issuer's time. */
async function unproven(issuer: Issuer, url: string, init?: RequestInit): Promise<Response | null> {
  const headers = new Headers(init?.headers)
  const proof = headers.get('dpop')
  const claims = JSON.parse(
    Buffer.from(proof?.split('.')[1] ?? 'bnVsbA', 'base64url').toString(),
  ) as { htm: string; htu: string; iat: number; ath?: string } | null
  const said = claims ? `${claims.htm} ${claims.htu} ${claims.ath ?? ''}` : ''
  issuer.proofs.push(`${new URL(url).pathname} ${said}`.trim())
  const now = issuer.clockMs?.()
  if (now === undefined || (claims && Math.abs(claims.iat * 1000 - now) <= 60_000)) return null
  const date = new Date(now).toUTCString()
  return Response.json({ error: 'invalid_dpop_proof' }, { status: 400, headers: { date } })
}

/** The session's deps over `issuer`, with the clock at `clock.now` and its timer in `clock.due`. */
export function issuerDeps(
  issuer: Issuer,
  store: TabStore,
  clock: { now: number; due: { at: number; run: () => void } | null },
  heard: string[],
): SessionDeps {
  const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
    if (!issuer.reachable) throw new TypeError('network')
    const refused = url.endsWith('/oauth/revoke') ? null : await unproven(issuer, url, init)
    if (refused) return refused
    const body = init?.body instanceof URLSearchParams ? init.body : new URLSearchParams()
    const form = Object.fromEntries(body)
    if (url.endsWith('/oauth/userinfo')) {
      const bearer = new Headers(init?.headers).get('authorization') ?? ''
      issuer.userinfo.push(bearer.replace(/^(Bearer|DPoP) /, ''))
      return issuer.profile === null
        ? new Response('{}', { status: 401 })
        : Response.json(issuer.profile)
    }
    if (url.endsWith('/oauth/revoke')) {
      issuer.revoked.push(form['token'] ?? '')
      return Response.json({})
    }
    issuer.asked.push(form)
    return answerOf(issuer)
  }
  return {
    config: {
      issuer: 'http://localhost:8787',
      relay: 'http://localhost:8787/relay',
      clientId: 'localix-web',
      ways: ['github'],
      page: 'http://localhost:8787/code',
    },
    fetch: fetcher,
    store,
    now: () => clock.now,
    at: (at, run) => {
      const due = { at, run }
      clock.due = due
      return () => {
        if (clock.due === due) clock.due = null
      }
    },
    random: (bytes) => new Uint8Array(bytes).fill(7),
    sha256: (data) =>
      crypto.subtle.digest('SHA-256', data as BufferSource).then((d) => new Uint8Array(d)),
    refreshed: () => heard.push('refreshed'),
    signedOut: (refused) => heard.push(refused ? 'ended' : 'signed out'),
  }
}
