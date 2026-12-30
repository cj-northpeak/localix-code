/**
 * Rows of the `@` list's levels, pure: the kind rows at the top that lead into a level, and
 * the problems. The rows every host has (a folder's, Git's, the chats') are the runtime's.
 */
import { basename } from 'node:path'

import type { Suggestion, SuggestionIcon } from '@localix-code/contracts'
import type { Scope } from '@localix-code/runtime'
import { encodeScope, plural } from '@localix-code/runtime'

const lead = (scope: Scope, label: string, icon: SuggestionIcon, detail = ''): Suggestion => ({
  ref: null,
  scope: encodeScope(scope),
  label,
  detail,
  group: 'kinds',
  icon,
})

/** The kind rows at the top: Files & Folders (the first folder), Symbols, Git, … GitHub. */
export function kindRows(firstFolder: string | null, github: boolean): readonly Suggestion[] {
  return [
    ...(firstFolder === null
      ? []
      : [lead({ level: 'dir', path: firstFolder }, 'Files & Folders', 'folder')]),
    lead({ level: 'symbols' }, 'Symbols', 'symbol'),
    lead({ level: 'git' }, 'Git', 'git'),
    lead({ level: 'terminals' }, 'Terminals', 'terminal'),
    lead({ level: 'problems' }, 'Problems', 'problems'),
    lead({ level: 'sessions' }, 'Sessions', 'session'),
    ...(github ? [lead({ level: 'github' }, 'GitHub', 'github')] : []),
  ]
}

/** The problems level: the workspace's, then each file's with its count, most first. */
export function problemLevelRows(
  workspace: number,
  files: readonly { readonly path: string; readonly count: number; readonly where: string }[],
): readonly Suggestion[] {
  const all: Suggestion[] =
    workspace > 0
      ? [
          {
            ref: { kind: 'problems', path: null },
            scope: null,
            label: 'All problems',
            detail: plural(workspace, 'problem'),
            group: 'context',
            icon: 'problems',
          },
        ]
      : []
  const perFile = files
    .filter((file) => file.count > 0)
    .toSorted((a, b) => b.count - a.count || a.path.localeCompare(b.path))
    .map((file): Suggestion => ({
      ref: { kind: 'problems', path: file.path },
      scope: null,
      label: basename(file.path),
      detail: [plural(file.count, 'problem'), file.where]
        .filter((part) => part.length > 0)
        .join(' · '),
      group: 'context',
      icon: 'problems',
    }))
  return [...all, ...perFile]
}
