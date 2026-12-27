/**
 * What changed between two texts of one file: their difference as a compact unified diff
 * (`diff-hunks.tsx`), three lines around each change, or one quiet line when nothing did.
 */
import { createPatch, parsePatch } from '@localix-code/patch'
import { useMemo } from 'react'

import { DiffHunks } from './diff-hunks.tsx'

export interface DifferenceProps {
  /** The file's path or name: it tells the language, and names the difference. */
  readonly path: string
  readonly before: string
  readonly after: string
  /** At its full length, scrolled by the place it is in; else a short box that scrolls itself. */
  readonly whole?: boolean | undefined
}

export function Difference({ path, before, after, whole = true }: DifferenceProps) {
  const hunks = useMemo(
    () => parsePatch(createPatch(path, before, after).patch).flatMap((file) => file.hunks),
    [path, before, after],
  )
  return (
    <section className="lx-difference" aria-label={`Changes in ${path}`}>
      {hunks.length === 0 ? (
        <p className="lx-difference-none">No changes</p>
      ) : (
        <DiffHunks file={{ path, hunks }} whole={whole} />
      )}
    </section>
  )
}
