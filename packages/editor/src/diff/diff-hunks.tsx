/**
 * A file's change as a compact unified diff: each hunk's header, then its lines highlighted in the
 * theme's syntax hues (carrying parser state separately on the old and new sides so edits inside
 * multiline comments or strings stay accurate) with aligned line numbers in the gutter on a green
 * or red wash. In the chat it is shorter still: one column of numbers (a line's own, the new file's
 * where it has both), a hunk's header down to the function it is in, and the first lines with a
 * button for the rest.
 */
import { highlight } from '@localix-ai/flowdown/highlight'
import type { CSSProperties } from 'react'
import { useMemo, useState } from 'react'

import { codeNameOf } from '../language.ts'

/** The line of a difference: in both texts, or in one of them alone. */
type LineKind = 'context' | 'added' | 'removed'

interface DiffLine {
  readonly kind: LineKind
  readonly text: string
  /** Its number in the old and the new text; null on the side it is not in. */
  readonly old: number | null
  readonly new: number | null
}

export interface DiffHunk {
  /** `@@ -a,b +c,d @@ …`, as a patch has it. */
  readonly header: string
  readonly lines: readonly DiffLine[]
}

/** What is drawn of a file's change; a host's own shape of one may hold more. */
export interface DiffShown {
  /** Its name tells the language. */
  readonly path: string
  readonly hunks: readonly DiffHunk[]
}

/** The lines a change shows in the chat, and as a document, before it is asked for the rest. */
const SHOWN = { chat: 16, whole: 160 } as const

const MARK: { readonly [K in LineKind]: string } = { context: ' ', added: '+', removed: '−' }

type LineReader = NonNullable<ReturnType<typeof highlight.lines>>

type HighlightState = LineReader['start']

interface HighlightStep {
  readonly html: string
  readonly oldState: HighlightState
  readonly newState: HighlightState
}

const STEP: {
  readonly [K in LineKind]: (
    reader: LineReader,
    text: string,
    oldState: HighlightState,
    newState: HighlightState,
  ) => HighlightStep
} = {
  removed: (reader, text, oldState, newState) => {
    const read = reader.line(text, oldState)
    return { html: read.html, oldState: read.end, newState }
  },
  added: (reader, text, oldState, newState) => {
    const read = reader.line(text, newState)
    return { html: read.html, oldState, newState: read.end }
  },
  context: (reader, text, oldState, newState) => {
    const readOld = reader.line(text, oldState)
    const readNew = reader.line(text, newState)
    return { html: readNew.html, oldState: readOld.end, newState: readNew.end }
  },
}

/** Highlights each hunk's lines while keeping old-side and new-side lexer states apart. */
function highlightHunks(path: string, hunks: readonly DiffHunk[]): (readonly string[])[] | null {
  const language = codeNameOf(path)
  const reader = language ? highlight.lines(language) : null
  if (!reader) return null
  return hunks.map((hunk) => {
    let oldState = reader.start
    let newState = reader.start
    return hunk.lines.map((line) => {
      const next = STEP[line.kind](reader, line.text, oldState, newState)
      oldState = next.oldState
      newState = next.newState
      return next.html
    })
  })
}

/** Whether a file has only one side's line numbers (pure add or pure delete), saving gutter room. */
function onlySide(hunks: readonly DiffHunk[]): 'added' | 'removed' | undefined {
  let hasOld = false
  let hasNew = false
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.old !== null) hasOld = true
      if (line.new !== null) hasNew = true
      if (hasOld && hasNew) return undefined
    }
  }
  if (hasNew && !hasOld) return 'added'
  if (hasOld && !hasNew) return 'removed'
  return undefined
}

/** The numbers a line shows: both sides', the one side a change has, or in the chat its own. */
function numbersOf(line: DiffLine, only: Side): readonly (number | null)[] {
  if (only === 'own') return [line.new ?? line.old]
  return [...(only === 'added' ? [] : [line.old]), ...(only === 'removed' ? [] : [line.new])]
}

type Side = 'added' | 'removed' | 'own' | undefined

/** How many digits the greatest line number has: its column holds it on one line. */
function digitsOf(hunks: readonly DiffHunk[]): number {
  let most = 0
  for (const hunk of hunks)
    for (const line of hunk.lines) most = Math.max(most, line.old ?? 0, line.new ?? 0)
  return String(most).length
}

function Line({
  line,
  html,
  only,
}: {
  readonly line: DiffLine
  readonly html: string | undefined
  readonly only: Side
}) {
  return (
    <div className="lx-diff-line" data-kind={line.kind} data-only={only}>
      {numbersOf(line, only).map((number, side) => (
        // The old side then the new: the position is the side.
        // oxlint-disable-next-line react/no-array-index-key
        <span key={side} className="lx-diff-num">
          {number ?? ''}
        </span>
      ))}
      <span className="lx-diff-mark">{MARK[line.kind]}</span>
      {html === undefined ? (
        <span className="lx-diff-code">{line.text}</span>
      ) : (
        // The highlighter escapes the text and adds only its own spans.
        <span className="lx-diff-code" dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  )
}

/** Slices `hunks` to at most `budget` lines so syntax highlighting runs only on visible lines. */
function visibleHunks(hunks: readonly DiffHunk[], most: number | null): readonly DiffHunk[] {
  if (most === null) return hunks
  let budget = most
  const shown: DiffHunk[] = []
  for (const hunk of hunks) {
    if (budget <= 0) break
    const lines = hunk.lines.length <= budget ? hunk.lines : hunk.lines.slice(0, budget)
    budget -= lines.length
    shown.push(lines === hunk.lines ? hunk : { ...hunk, lines })
  }
  return shown
}

/** A hunk's header: as it is in a document; in the chat only the function it is in, or a gap
 *  between two hunks, since each line has its number. */
function headerOf(hunk: DiffHunk, index: number, whole: boolean): string {
  if (whole) return hunk.header
  return hunk.header.replace(/^@@.*?@@ ?/, '') || (index > 0 ? '⋯' : '')
}

/**
 * A file's hunks. In the chat they keep to their first lines; a document of its own (`whole`, a
 * diff's tab or sheet) shows them at full length, scrolled by the document.
 */
export function DiffHunks(props: { readonly file: DiffShown; readonly whole?: boolean }) {
  const { file, whole = false } = props
  const [all, setAll] = useState(false)
  const most = whole ? SHOWN.whole : SHOWN.chat
  const digits = useMemo(() => digitsOf(file.hunks), [file.hunks])
  const total = useMemo(
    () => file.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0),
    [file.hunks],
  )
  // A few lines past the cut are shown: a button for them would take their room.
  const cut = !all && total > most + 4
  const shown = useMemo(() => visibleHunks(file.hunks, cut ? most : null), [file.hunks, cut, most])
  const coloured = useMemo(() => highlightHunks(file.path, shown), [file.path, shown])
  const only = useMemo(() => (whole ? onlySide(file.hunks) : 'own'), [file.hunks, whole])
  return (
    <div
      className="lx-diff-hunks"
      data-whole={whole ? '' : undefined}
      data-only={only}
      style={{ '--lx-diff-digits': digits } as CSSProperties}
    >
      {shown.map((hunk, index) => (
        // Hunks of one patch keep their order: the position is their identity.
        // oxlint-disable-next-line react/no-array-index-key
        <div key={index} className="lx-diff-hunk">
          {headerOf(hunk, index, whole) === '' ? null : (
            <div className="lx-diff-header">{headerOf(hunk, index, whole)}</div>
          )}
          {hunk.lines.map((line, at) => (
            // oxlint-disable-next-line react/no-array-index-key
            <Line key={at} line={line} html={coloured?.[index]?.[at]} only={only} />
          ))}
        </div>
      ))}
      {cut ? (
        <button
          type="button"
          className="lx-diff-more"
          aria-expanded={false}
          onClick={() => setAll(true)}
        >
          Show {total - most} more lines
        </button>
      ) : null}
    </div>
  )
}
