/**
 * Keys pressed in an app of the person's. What Return or Space does is told by the control it goes to, and keys
 * before it may have moved there: they are pressed up to such a one, the desk says what has the focus by
 * then, and the rest is judged by that (`press-rule.ts`).
 */
import { readActed, readPressed } from '@localix-code/hands'

import { forChosen, keysOf } from './app-asked.ts'
import type { Args, AppUnder, Known } from './app-known.ts'
import { appNow, focusIn } from './app-known.ts'
import type { Allowed } from './app-word.ts'
import { deletes, keyToAsk, movesFocus, runOf } from './press-rule.ts'

interface KeyPorts {
  readonly ask: (what: string, args: Args) => Promise<unknown>
  readonly allowed: Allowed
  readonly known: Known
  readonly app: AppUnder
}

/** Why the rest was not pressed, for an agent that would press all of them again. */
function withDone(error: unknown, done: number, rest: readonly string[]): unknown {
  if (done === 0 || !(error instanceof Error)) return error
  const were = done === 1 ? '1 of the keys is' : `${done} of the keys are`
  const words = `${error.message} (${were} pressed already: what is left is ${JSON.stringify(rest)})`
  return new Error(words, { cause: error })
}

/** `came`: what there is to say of an app that has come in front by them. */
export function keysIn({ ask, allowed, known, app }: KeyPorts) {
  const agreed = async (keys: readonly string[]): Promise<void> => {
    const grave = keyToAsk(keys, known.at, appNow(app, known).settings)
    if (grave === null) return
    const of = deletes(grave) ? () => forChosen(ask) : undefined
    await allowed(`Press ${keysOf(grave)}`, 'Press', of)
  }
  return async (keys: readonly string[], delay: number) => {
    let [pressed, rest]: [number, readonly string[]] = [0, keys]
    let came: string | null = null
    while (rest.length > 0) {
      const run = rest.slice(0, runOf(rest))
      try {
        await agreed(run)
      } catch (error) {
        throw withDone(error, pressed, rest)
      }
      const reply = await ask('keys', { keys: run, delay })
      if (run.some(movesFocus)) known.at = focusIn(reply)
      came = readActed(reply).adds ?? came
      const now = readPressed(reply)
      pressed += now
      // The person has left, or it took too long.
      if (now < run.length) break
      rest = rest.slice(run.length)
    }
    return { pressed, came }
  }
}
