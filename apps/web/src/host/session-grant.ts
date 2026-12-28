/**
 * The grant a session lives by, as its store keeps it, and what is asked of the issuer with it
 * (localix-platform `docs/CONTRACT.md` section 5). An app signs in as a program, `code-app`: its
 * grant is bound to a key of the app's own (`SessionDeps.key`), every request carries that key's
 * proof, and the refresh token stays the same however often it is used, so an answer that was lost
 * or two windows asking at once cost nothing. A page in a tab holds no such key and is the page
 * client, whose refresh token is replaced at each use; so is an app that signed in before it had a
 * key, until that grant ends and the person signs in again.
 */
import type { TokenKey } from '@localix-code/transport-relay'
import { askHeld, timeoutSignal } from '@localix-code/transport-relay'

import type { AccountConfig, Fetch } from './account-config.ts'
import { APP_CLIENT } from './account-config.ts'
import type { TokenAnswer } from './tokens.ts'
import { readTokenAnswer } from './tokens.ts'

/** Where a session is kept: `sessionStorage` in a tab, the Mac app's own storage; in the phone app,
 *  the app's private files kept by its shell, since the system ends its process when it likes
 *  (`phone/kept.ts`). */
export type TabStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** What a session holds between tokens: its refresh token, and whether a key goes with it. */
export interface Grant {
  readonly refresh: string
  readonly bound: boolean
}

const UNBOUND = 'localix.web.refresh'
const BOUND = 'localix.app.refresh'

/** The grant the store keeps. */
export function keptGrant(store: TabStore): Grant | null {
  const bound = store.getItem(BOUND)
  if (bound !== null) return { refresh: bound, bound: true }
  const refresh = store.getItem(UNBOUND)
  return refresh === null ? null : { refresh, bound: false }
}

/** Keeps `grant`, the only one from here on. */
export function keepGrant(store: TabStore, grant: Grant): void {
  store.setItem(grant.bound ? BOUND : UNBOUND, grant.refresh)
  store.removeItem(grant.bound ? UNBOUND : BOUND)
}

export function forgetGrant(store: TabStore): void {
  store.removeItem(BOUND)
  store.removeItem(UNBOUND)
}

/** Whom the issuer is asked by. */
export interface Asker {
  readonly config: AccountConfig
  readonly fetch: Fetch
  /** The app's own key; absent on a page that signs in as a page. */
  readonly key?: (() => Promise<TokenKey>) | undefined
}

/** The client a grant is, or a new sign-in will be. */
const clientOf = (deps: Asker, bound: boolean): string =>
  bound ? APP_CLIENT : deps.config.clientId

/** The key a grant's requests are proven by; none for one that is not bound. */
export const keyFor = async (deps: Asker, bound: boolean): Promise<TokenKey | undefined> =>
  bound ? deps.key?.() : undefined

/** A token request of a grant, `bound` or not, or of the sign-in that makes one. */
export async function askToken(
  deps: Asker,
  bound: boolean,
  form: Record<string, string>,
): Promise<TokenAnswer> {
  const signal = timeoutSignal()
  const answer = await askHeld(
    { token: null, key: await keyFor(deps, bound) },
    `${deps.config.issuer}/oauth/token`,
    {
      method: 'POST',
      body: new URLSearchParams({ ...form, client_id: clientOf(deps, bound) }),
      ...(signal === undefined ? {} : { signal }),
    },
    deps.fetch,
  )
  return readTokenAnswer(answer.status, await answer.text())
}

/** Asks the issuer to end `grant`. One that fails leaves a token no page holds any more; nothing
 *  more to do. */
export async function endGrant(deps: Asker, grant: Grant): Promise<void> {
  const signal = timeoutSignal()
  const body = new URLSearchParams({
    token: grant.refresh,
    client_id: clientOf(deps, grant.bound),
  })
  await deps
    .fetch(`${deps.config.issuer}/oauth/revoke`, {
      method: 'POST',
      body,
      ...(signal === undefined ? {} : { signal }),
    })
    .catch(() => undefined)
}
