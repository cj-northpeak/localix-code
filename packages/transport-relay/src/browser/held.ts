/**
 * An access token as the page presents it (RFC 6750; RFC 9449 for one bound to a key): alone, as
 * `Bearer`, or as `DPoP` with that key's proof of the request, made anew for each. A proof is
 * dated, and a server takes one within a minute of its own clock, so a page whose clock is wrong
 * would be refused whatever it held: a refusal that carries the server's time dates the next proof
 * by it, once.
 */

/** The key tokens are bound to. */
export interface TokenKey {
  /** The proof of a `method` request to `address` with `token` (null: none yet, a token asked). */
  readonly proof: (method: string, address: string, token: string | null) => Promise<string>
  /** Hears the server's `Date` with a refusal: true when this page's clock was wrong by it, and
   *  the next proof is dated by the server's. */
  readonly retime: (date: string | null) => boolean
}

/** What is presented: a token, or none on a request for one, and its key when it has one. */
export interface Held {
  readonly token: string | null
  readonly key?: TokenKey | undefined
}

type Asker = (address: string, init: RequestInit) => Promise<Response>

/** `address` asked with what is `held`. */
export async function askHeld(
  held: Held,
  address: string,
  init: RequestInit = {},
  asker: Asker = (url, given) => fetch(url, given),
): Promise<Response> {
  const { token, key } = held
  const send = async (): Promise<Response> => {
    const headers = new Headers(init.headers)
    if (token !== null) headers.set('authorization', `${key ? 'DPoP' : 'Bearer'} ${token}`)
    // A proof names the address without its query.
    const bare = address.split('?', 1)[0] ?? address
    if (key) headers.set('dpop', await key.proof(init.method ?? 'GET', bare, token))
    return asker(address, { ...init, headers })
  }
  const answer = await send()
  const refused = answer.status === 400 || answer.status === 401
  return refused && key?.retime(answer.headers.get('date')) === true ? send() : answer
}
