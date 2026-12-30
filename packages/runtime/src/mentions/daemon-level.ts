/**
 * The `@` list of a host whose chat's folder is where localixd runs (the phone, the browser): its top is
 * everything a chat may be given (`top-level.ts`), and each row that leads somewhere opens one of
 * the levels here: a folder (of the chat's project or another), Git and its commits and changed
 * files, the machine's sessions, terminals and projects, the board, the window's web pages. Typed
 * text narrows a level. The rows and crumbs are the runtime's, shared with the editor.
 */
import type { FilesListResult } from '@localix-ai/localixd-sdk'
import type { Crumb, Suggestion } from '@localix-code/contracts'

import type { Request } from '../daemon-files.ts'
import { leadsTo } from '../entry-kind.ts'
import { kindOf } from '../project-files.ts'
import { boardCards } from './board-level.ts'
import { boardCrumb } from './board-rows.ts'
import { fileRow, folderRow } from './context-rows.ts'
import type { DirEntry } from './dir-level.ts'
import { dirCrumbs, dirRows, joinPath, within } from './dir-level.ts'
import { gitLevel } from './git-level.ts'
import { pageRows, pagesCrumb } from './page-rows.ts'
import { basename, trimmed } from './paths.ts'
import { filterLevel } from './rank-suggestions.ts'
import type { Scope } from './scope.ts'
import { encodeScope, parseScope } from './scope.ts'
import type { MentionFrom } from './top-level.ts'
import { openProjects, openSessions, openTerminals, topRows } from './top-level.ts'

export interface MentionLevel {
  readonly results: readonly Suggestion[]
  /** Empty at the top. */
  readonly crumbs: readonly Crumb[]
  /** A source was late or failed: its rows are left out. */
  readonly partial: boolean
}

/** As many entries of one folder as the editor shows. */
const MAX_ENTRIES = 300

/** The row of what `files/search` found, by its kind; one of a kind not known here has none. */
const FOUND_ROWS: Readonly<
  Record<string, ((path: string, relative: string) => Suggestion) | undefined>
> = {
  dir: folderRow,
  file: (path, relative) => fileRow(path, relative, 'files'),
}

/** A `files/list` entry the `@` list can hold: a folder or a file, a link being what it leads to
 *  (one that leads nowhere is attached as a file). */
const LISTED: Readonly<Record<string, boolean | undefined>> = {
  dir: true,
  file: false,
  link: false,
}

const entriesOf = ({ entries }: FilesListResult): readonly DirEntry[] =>
  entries.flatMap((entry) => {
    const folder = LISTED[leadsTo(entry)]
    return folder === undefined ? [] : [{ name: entry.name, folder }]
  })

/** `path` as localixd reads a folder: under the chat's folder when inside it, else as a root. */
function placeOf(folder: string, path: string): { readonly root: string; readonly path: string } {
  const root = trimmed(folder)
  const at = trimmed(path)
  if (at === root) return { root, path: '' }
  return at.startsWith(`${root}/`)
    ? { root, path: at.slice(root.length + 1) }
    : { root: at, path: '' }
}

/** The listing of `path`: one that a link leads out of the chat's folder to is refused as a path
 *  under it, so it is read as any folder outside is, by its own root, where the daemon lets it. */
async function listed(request: Request, folder: string, path: string): Promise<FilesListResult> {
  const place = placeOf(folder, path)
  try {
    return await request('_ai.localix/files/list', place)
  } catch (error) {
    if (place.path === '' || kindOf(error) !== 'outside') throw error
    return request('_ai.localix/files/list', { root: trimmed(path), path: '' })
  }
}

async function folderLevel(
  request: Request,
  folder: string,
  path: string,
  text: string,
): Promise<readonly Suggestion[]> {
  const answer = await listed(request, folder, path)
  return filterLevel(text, dirRows(trimmed(path), entriesOf(answer))).slice(0, MAX_ENTRIES)
}

/** What localixd finds of `text` in the whole folder. */
async function found(request: Request, folder: string, text: string) {
  const { matches } = await request('_ai.localix/files/search', {
    root: folder,
    query: text,
    limit: 30,
  })
  return matches.flatMap(
    ({ path, kind }) =>
      FOUND_ROWS[kind]?.(path.startsWith('/') ? path : joinPath(folder, path), path) ?? [],
  )
}

/** What a level answers: its rows, the crumbs that lead to it, whether a source was left out. */
const whole = (results: readonly Suggestion[], ...crumbs: readonly Crumb[]): MentionLevel => ({
  results,
  crumbs,
  partial: false,
})

/** The crumbs down to `path`: from the chat's folder, else by the project that holds it. */
function crumbsTo(from: MentionFrom, folder: string | null, path: string): readonly Crumb[] {
  const root = folder === null ? null : trimmed(folder)
  if (root !== null && within(trimmed(path), root)) {
    return dirCrumbs(path, [{ name: basename(root) || root, path: root }])
  }
  const projects = from.now?.()?.projects ?? []
  const crumbs = dirCrumbs(path, projects)
  const held = projects.some((project) => within(trimmed(path), project.path))
  return held ? [PROJECTS, ...crumbs] : crumbs
}

/** A path as a row says it: the project's own when inside it. */
const relativeTo =
  (folder: string | null) =>
  (path: string): string => {
    const root = folder === null ? '' : `${trimmed(folder)}/`
    return root !== '' && path.startsWith(root) ? path.slice(root.length) : path
  }

const SESSIONS: Crumb = { scope: encodeScope({ level: 'sessions' }), label: 'Sessions' }
const TERMINALS: Crumb = { scope: encodeScope({ level: 'terminals' }), label: 'Terminals' }
const PROJECTS: Crumb = { scope: encodeScope({ level: 'projects' }), label: 'Projects' }

/** What a level is answered from: the sources, the chat's folder (null: none), what is typed. */
interface Ask<S extends Scope = Scope> {
  readonly from: MentionFrom
  readonly folder: string | null
  readonly text: string
  readonly scope: S
}

type Answers = {
  readonly [K in Scope['level']]?: (
    ask: Ask<Extract<Scope, { readonly level: K }>>,
  ) => Promise<MentionLevel>
}

async function top({ from, folder, text }: Ask): Promise<MentionLevel> {
  const typed = text.trim() !== ''
  const files = async (): Promise<readonly Suggestion[]> => {
    if (from.own) return from.own(typed ? text : '')
    if (folder === null) return []
    if (typed) return found(from.request, folder, text)
    // One group, as the folder lies: its folders are not a kind of their own here.
    const rows = await folderLevel(from.request, folder, folder, '')
    return rows.map((row) => ({ ...row, group: 'files' }))
  }
  const { rows, partial } = await topRows(from, folder, text, files())
  return { results: rows, crumbs: [], partial }
}

/** A Git level; of a host that reads no Git, nothing. */
async function gitAt({
  from,
  folder,
  text,
  scope,
}: Ask<Parameters<typeof gitLevel>[1]>): Promise<MentionLevel> {
  if (from.git === undefined) return whole([])
  const at = await gitLevel({ git: from.git, relative: relativeTo(folder) }, scope, text)
  return whole(at.results, ...at.crumbs)
}

/** The levels this list has; a scope of any other host's reads as the top. */
const ANSWERS: Answers = {
  top,
  dir: async ({ from, folder, text, scope }) =>
    whole(
      await folderLevel(from.request, folder ?? scope.path, scope.path, text),
      ...crumbsTo(from, folder, scope.path),
    ),
  git: gitAt,
  repo: gitAt,
  commits: gitAt,
  changed: gitAt,
  sessions: async ({ from, folder, text }) =>
    whole(filterLevel(text, openSessions(from, folder)), SESSIONS),
  terminals: async ({ from, folder, text }) =>
    whole(filterLevel(text, await openTerminals(from, folder)), TERMINALS),
  projects: async ({ from, folder, text }) =>
    whole(filterLevel(text, openProjects(from, folder)), PROJECTS),
  board: async ({ from, folder, text }) =>
    whole(
      folder === null ? [] : filterLevel(text, await boardCards(from.request, folder)),
      boardCrumb(),
    ),
  pages: async ({ from, text }) => whole(filterLevel(text, pageRows(from.pages)), pagesCrumb()),
}

/** The `@` rows for `text` at `scope` (null: the top), the chat's folder being `folder` (null:
 *  none chosen, so there are no files, Git or board to attach from). */
export function mentionLevel(
  from: MentionFrom,
  folder: string | null,
  text: string,
  scope: string | null,
): Promise<MentionLevel> {
  const parsed = parseScope(scope)
  const answer = (ANSWERS[parsed.level] ?? top) as (ask: Ask) => Promise<MentionLevel>
  return answer({ from, folder, text, scope: parsed })
}
