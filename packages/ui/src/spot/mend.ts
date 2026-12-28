/**
 * A text put right by its lines: the agent is given them numbered and gives back only those that
 * were wrong, each whole, so a long text costs its mistakes and not its length, and nothing that
 * was right can come back changed. A line here is a sentence, or a line of the person's own where
 * that ends sooner. Pure.
 */
import type { Piece } from './pieces.ts'
import { piecesOf } from './pieces.ts'

interface Line {
  readonly text: string
  /** What stands between it and the next one: it goes to nobody and stays as it was. */
  readonly gap: string
}

/** Past this a line is cut at the ends of its sentences. */
const LONG = 160

const SENTENCES = /[^.!?…。！？]*[.!?…。！？]+["'”»)\]]*\s+|.+$/gsu

/** The line without the blanks at its end, which are its gap. */
function lineOf(whole: string): Line {
  const text = whole.trimEnd()
  return { text, gap: whole.slice(text.length) }
}

/** `text` as its lines, which make it up again to the letter. */
export function linesOf(text: string): readonly Line[] {
  const own = text.match(/[^\n]*\n+|[^\n]+$/g) ?? []
  return own.flatMap((line) =>
    line.trimEnd().length > LONG ? (line.match(SENTENCES) ?? [line]).map(lineOf) : [lineOf(line)],
  )
}

/** The lines as the agent is given them. */
export const numbered = (text: string): string =>
  linesOf(text)
    .map((line, at) => `${at + 1}| ${line.text}`)
    .join('\n')

/** The lines the agent gave back, as they are read: each on its own, without its number. */
export const unnumbered = (answer: string): string =>
  answer.replace(/(^|\n)\s*\d+\s*\|\s?/g, (_, before: string) => (before === '' ? '' : '\n\n'))

const GIVEN = /^\s*(\d+)\s*\|\s?(.*)$/

export interface Mended {
  readonly text: string
  readonly pieces: readonly Piece[]
}

/** `text` with the lines of `answer` in their places; `whole`: all of it has come, else its last
 *  line may be half of one. Null: the answer is neither lines nor a word that all is right. */
export function mended(text: string, answer: string, whole: boolean): Mended | null {
  const come = whole ? answer : answer.slice(0, answer.lastIndexOf('\n') + 1)
  const given = new Map<number, string>()
  for (const line of come.split('\n')) {
    const [, number, right] = GIVEN.exec(line) ?? []
    if (number !== undefined && right !== undefined) given.set(Number(number) - 1, right.trimEnd())
  }
  const right = /^\W*ok\W*$/i.test(answer)
  if (whole && given.size === 0 && !right) return null
  const lines = linesOf(text).map((line, at) => {
    const put = given.get(at) ?? line.text
    // Its own indent is no mistake, and an agent leaves it out.
    const indent = /^\s*/.exec(line.text)?.[0] ?? ''
    return { line, put: put === line.text ? put : indent + put.trimStart() }
  })
  return {
    text: lines.map(({ line, put }) => put + line.gap).join(''),
    pieces: lines.flatMap(({ line, put }) => [
      ...piecesOf(line.text, put),
      ...(line.gap === '' ? [] : [{ typed: line.gap, put: line.gap }]),
    ]),
  }
}
