/**
 * Lines of a text as a host names them, and the lines a selection covers: a caret alone covers
 * none; a selection that ends at a line's start leaves that line out.
 */

/** 1-based, inclusive. */
export interface Lines {
  readonly start: number
  readonly end: number
}

/** The lines a selection from offset `from` to `to` covers, by `lineAt` (1-based numbers). */
export function linesOf(
  from: number,
  to: number,
  lineAt: (offset: number) => { readonly number: number; readonly from: number },
): Lines | null {
  if (from === to) return null
  const start = lineAt(from).number
  const last = lineAt(to)
  const end = last.from === to && last.number > start ? last.number - 1 : last.number
  return { start, end }
}
