/**
 * The one stretch where a text differs from another, as a change of the first: an editor applies
 * it, so the cursor, the undo history and what was not touched stay where they are.
 */
export function spliceOf(was: string, now: string) {
  let from = 0
  const most = Math.min(was.length, now.length)
  while (from < most && was.charCodeAt(from) === now.charCodeAt(from)) from += 1
  let endWas = was.length
  let endNow = now.length
  while (
    endWas > from &&
    endNow > from &&
    was.charCodeAt(endWas - 1) === now.charCodeAt(endNow - 1)
  ) {
    endWas -= 1
    endNow -= 1
  }
  return { from, to: endWas, insert: now.slice(from, endNow) }
}
