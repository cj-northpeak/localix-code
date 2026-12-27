/**
 * The lines selected in each open file's editor, by the file's path: what the workspace tells the
 * chat as the open file's selection (`editor`), as VS Code and the desktop tell theirs.
 */
import type { Lines } from '@localix-code/contracts'
import { useSyncExternalStore } from 'react'

const chosen = new Map<string, Lines>()
const listeners = new Set<() => void>()

/** The selection now in the editor of `path`: its lines, or null for a caret alone. */
export function selected(path: string, lines: Lines | null): void {
  const was = chosen.get(path)
  if (lines === null ? was === undefined : was?.start === lines.start && was.end === lines.end) {
    return
  }
  if (lines === null) chosen.delete(path)
  else chosen.set(path, lines)
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The selection in the editor of `path`, as it changes; null when there is none. */
export function useSelected(path: string | null): Lines | null {
  return useSyncExternalStore(subscribe, () => (path === null ? null : (chosen.get(path) ?? null)))
}
