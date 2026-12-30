/**
 * The `@` list's rows of what the machine has beside the chat's folder, pure: its sessions, its
 * terminals and its projects, each kind a level of its own that a row at the top leads into with
 * its count. What is the chat's folder's own comes first in each; the chat asked from is no row,
 * since a chat attaches no chat to itself.
 */
import type {
  ProjectRow,
  SessionId,
  SessionRow,
  Suggestion,
  SuggestionIcon,
  TerminalEntry,
} from '@localix-code/contracts'
import { terminalNames } from '@localix-code/core'

import { terminalRow } from './context-rows.ts'
import { within } from './dir-level.ts'
import { ago, plural } from './labels.ts'
import { basename } from './paths.ts'
import type { Scope } from './scope.ts'
import { encodeScope } from './scope.ts'

/** What the machine has now, as the page's core knows it, and the chat the list is asked from. */
export interface MachineNow {
  readonly sessions: readonly SessionRow[]
  readonly projects: readonly ProjectRow[]
  readonly chat: SessionId | null
}

/** A row at the top that attaches nothing and leads into a level. */
export const leadRow = (
  scope: Scope,
  label: string,
  icon: SuggestionIcon,
  detail = '',
): Suggestion => ({
  ref: null,
  scope: encodeScope(scope),
  label,
  detail,
  group: 'context',
  icon,
})

/** The row that leads into `count` things of a kind; none when there is nothing to lead to. */
export const countedLead = (
  scope: Scope,
  label: string,
  icon: SuggestionIcon,
  { count, one }: { readonly count: number; readonly one: string },
): readonly Suggestion[] => (count === 0 ? [] : [leadRow(scope, label, icon, plural(count, one))])

/** The chats, those in `folders` first, each the last heard first; `chat` itself left out. */
export function sessionRows(
  rows: readonly SessionRow[],
  folders: readonly string[],
  now: number,
  chat: SessionId | null = null,
): readonly Suggestion[] {
  const own = (row: SessionRow): boolean => folders.some((folder) => within(row.cwd, folder))
  return rows
    .filter((row) => row.id !== chat)
    .toSorted((a, b) => Number(own(b)) - Number(own(a)) || b.updatedAt - a.updatedAt)
    .map((row) => {
      const label = row.title.length > 0 ? row.title : 'Untitled session'
      // Where the chat works, said of one that works elsewhere: two may be named alike.
      const where = folders.length === 0 || own(row) ? undefined : basename(row.cwd)
      return {
        ref: { kind: 'session', session: row.id, label },
        scope: null,
        label,
        detail: [where, row.harness?.name, ago(row.updatedAt, now)]
          .filter((part) => part !== undefined && part.length > 0)
          .join(' · '),
        group: 'sessions',
        icon: 'session',
      }
    })
}

/** The folder a terminal is in now. */
const at = (entry: TerminalEntry): string => entry.folder ?? entry.cwd

/** The terminals by the names their tabs have, those in `folder` first, each with its folder. */
export function terminalRows(
  entries: readonly TerminalEntry[],
  folder: string | null,
): readonly Suggestion[] {
  const names = terminalNames(entries)
  const own = (entry: TerminalEntry): boolean => folder !== null && within(at(entry), folder)
  return entries
    .toSorted((a, b) => Number(own(b)) - Number(own(a)))
    .flatMap((entry) => {
      const name = names.get(entry.id)
      return name === undefined ? [] : [terminalRow(name, basename(at(entry)))]
    })
}

/** The projects but the chat's own, as the machine lists them: each attaches as its folder and
 *  leads into it. */
export const projectRows = (
  projects: readonly ProjectRow[],
  folder: string | null,
): readonly Suggestion[] =>
  projects
    .filter((project) => project.path !== folder)
    .map((project) => ({
      ref: { kind: 'folder', path: project.path },
      scope: encodeScope({ level: 'dir', path: project.path }),
      label: project.name,
      detail: project.path,
      group: 'context',
      icon: 'folder',
    }))
