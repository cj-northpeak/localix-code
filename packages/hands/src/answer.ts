/**
 * An action's `Done` as the `window` tool answers it, the same in every host: its report and page
 * as one text, with the picture when there is one; one that missed is the agent's to read as an
 * error.
 */
import type { WindowAnswer } from '@localix-code/runtime'

import type { Done } from './page.ts'

/** A call's report and page, as one text. */
const doneText = (done: Done): string =>
  [done.report, done.state ?? ''].filter((part) => part.trim() !== '').join('\n\n')

/** A call's `Done` as the tool answers it: its text, and a picture when there is one. */
const answerOf = (done: Done): WindowAnswer =>
  done.shot === undefined ? doneText(done) : { text: doneText(done), images: [done.shot] }

/** An action's answer: one that missed what it was to do is an `Error` with what it did. */
export function answered(done: Done): WindowAnswer {
  if (done.missed) throw new Error(doneText(done))
  return answerOf(done)
}
