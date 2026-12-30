/**
 * The top of the `@` list of a host whose chat's folder is where localixd runs: everything a chat
 * may be given, by one list. Nothing typed: what the window has open, then a row for each kind the
 * machine has (the changes, Git, sessions, terminals, web pages, the board, projects) that leads
 * into its level, then the chat's folder as it lies. Typed text is looked for in all of them at
 * once, each found by its own name with no level opened first. A source that fails or is late
 * leaves its rows out and the answer says so (`partial`): the list always answers.
 */
import type { Suggestion, SuggestionGroup } from '@localix-code/contracts'
import { terminalEntries } from '@localix-code/core'

import type { Request } from '../daemon-files.ts'
import { boardCards } from './board-level.ts'
import { boardRow } from './board-rows.ts'
import { SLOW_BUDGET_MS, withinBudget } from './budget.ts'
import { commitRow } from './git-rows.ts'
import { plural } from './labels.ts'
import type { MachineNow } from './machine-rows.ts'
import { countedLead, leadRow, projectRows, sessionRows, terminalRows } from './machine-rows.ts'
import type { OpenPages } from './page-rows.ts'
import { pageRows, pagesTop } from './page-rows.ts'
import type { ProjectGit } from './project-git.ts'
import { GROUP_CAPS, rankSuggestions } from './rank-suggestions.ts'
import { encodeScope } from './scope.ts'

/** The host's rows for what is typed at the top; they are ranked here as every row is. */
export type OwnRows = (text: string) => readonly Suggestion[]

/** Where the `@` rows come from: localixd, and what else the host has; a kind it does not give is
 *  not offered, so a chip the list attaches is one the host's readers can read. */
export interface MentionFrom {
  readonly request: Request
  /** The window's open web pages. */
  readonly pages?: OpenPages
  /** What the window has open beside the chat, the one in front first. */
  readonly open?: () => Promise<readonly Suggestion[]>
  /** The Git of the chat's folder. */
  readonly git?: ProjectGit
  /** localixd's terminals are read into a message. */
  readonly terminals?: boolean
  /** The machine's sessions and projects; null before the machine has said them. */
  readonly now?: () => MachineNow | null
  /** The top of the list as the host knows its folder itself (a vault's notes, by their other
   *  names too), in place of localixd's listing and search of it. */
  readonly own?: OwnRows
  /** A source that did not answer, for the log. */
  readonly missed?: (what: string, error: unknown) => void
}

export interface Rows {
  readonly rows: readonly Suggestion[]
  readonly partial: boolean
}

/** As many open tabs as the top shows: the rest are a word away. */
const OPEN_SHOWN = 5
/** Commits are looked through from this many letters: fewer are in every subject. */
const COMMIT_LETTERS = 3
const COMMITS_SEARCHED = 50

/** With text typed every kind answers at once, so each keeps to its best few. */
const FOUND_CAPS: Readonly<Record<SuggestionGroup, number>> = {
  ...GROUP_CAPS,
  files: 12,
  folders: 5,
  git: 6,
  sessions: 8,
}

/** The machine's terminals, those of the chat's folder first. */
export async function openTerminals(
  { request, terminals }: MentionFrom,
  folder: string | null,
): Promise<readonly Suggestion[]> {
  if (terminals !== true) return []
  return terminalRows(terminalEntries(await request('_ai.localix/terminals/list', {})), folder)
}

/** The machine's chats but the one asked from, those of its folder first. */
export function openSessions(from: MentionFrom, folder: string | null): readonly Suggestion[] {
  const now = from.now?.()
  if (!now) return []
  return sessionRows(now.sessions, folder === null ? [] : [folder], Date.now(), now.chat)
}

/** The machine's projects but the chat's own. */
export const openProjects = (from: MentionFrom, folder: string | null): readonly Suggestion[] =>
  projectRows(from.now?.()?.projects ?? [], folder)

/** The changes, ready to attach, and the way into Git; one row that leads to them all where the
 *  folder holds several repositories. */
async function gitTop({ git }: MentionFrom): Promise<readonly Suggestion[]> {
  const folders = (await git?.folderList()) ?? []
  const only = folders.length === 1 ? folders[0] : undefined
  if (git === undefined || folders.length === 0) return []
  if (only === undefined) {
    return [leadRow({ level: 'git' }, 'Git', 'git', `${folders.length} repositories`)]
  }
  const repo = await git.summary(only)
  const files = repo.working
  return [
    ...(files === 0
      ? []
      : [
          {
            ref: { kind: 'changes', folder: only, scope: 'working' },
            scope: encodeScope({ level: 'changed', folder: only }),
            label: 'Changes',
            detail: plural(files, 'file'),
            group: 'context',
            icon: 'changes',
          } satisfies Suggestion,
        ]),
    leadRow({ level: 'git' }, 'Git', 'git', repo.branch ?? ''),
  ]
}

/** The commits `text` may be of, in the folder's one repository. */
async function commitsOf({ git }: MentionFrom, text: string): Promise<readonly Suggestion[]> {
  if (git === undefined || text.trim().length < COMMIT_LETTERS) return []
  const [folder, ...others] = await git.folderList()
  if (folder === undefined || others.length > 0) return []
  const now = Date.now()
  return (await git.commits(folder, COMMITS_SEARCHED)).map((one) => commitRow(folder, one, now))
}

const led = (lead: readonly Suggestion[], rows: readonly Suggestion[]): Kind => ({ lead, rows })

/** Each kind's rows with the row that leads to them, in the order the top shows the kinds. */
function kindSources(
  from: MentionFrom,
  folder: string | null,
): readonly (readonly [string, Promise<Kind> | Kind])[] {
  const sessions = openSessions(from, folder)
  const projects = openProjects(from, folder)
  return [
    ['git', gitTop(from).then((lead) => led(lead, []))],
    [
      'sessions',
      led(
        countedLead({ level: 'sessions' }, 'Sessions', 'session', {
          count: sessions.length,
          one: 'session',
        }),
        sessions,
      ),
    ],
    [
      'terminals',
      openTerminals(from, folder).then((rows) =>
        led(
          countedLead({ level: 'terminals' }, 'Terminals', 'terminal', {
            count: rows.length,
            one: 'terminal',
          }),
          rows,
        ),
      ),
    ],
    ['pages', led(pagesTop(from.pages), pageRows(from.pages))],
    [
      'board',
      (folder === null ? Promise.resolve([]) : boardCards(from.request, folder)).then((rows) =>
        led(rows.length === 0 ? [] : [boardRow(rows.length)], rows),
      ),
    ],
    [
      'projects',
      led(
        countedLead({ level: 'projects' }, 'Projects', 'folder', {
          count: projects.length,
          one: 'project',
        }),
        projects,
      ),
    ],
  ]
}

/** A kind of thing: the row at the top that leads to it, and its things themselves. */
interface Kind {
  readonly lead: readonly Suggestion[]
  readonly rows: readonly Suggestion[]
}

/** `work` within the budget; null when it is late or failed, which the host is told. */
async function inTime<T>(from: MentionFrom, what: string, work: T | Promise<T>): Promise<T | null> {
  try {
    const late = (): void => from.missed?.(what, new Error(`no answer in ${SLOW_BUDGET_MS} ms`))
    return (await withinBudget(Promise.resolve(work), SLOW_BUDGET_MS, late))?.value ?? null
  } catch (error) {
    from.missed?.(what, error)
    return null
  }
}

/** The folder's own rows, waited for as long as they take: they are what the list is for. */
async function inFull(from: MentionFrom, files: Promise<readonly Suggestion[]>) {
  try {
    return await files
  } catch (error) {
    from.missed?.('files', error)
    return null
  }
}

/**
 * The top's rows for `text`: `files` are the folder's own, listed when nothing is typed and
 * searched for otherwise.
 */
export async function topRows(
  from: MentionFrom,
  folder: string | null,
  text: string,
  files: Promise<readonly Suggestion[]>,
): Promise<Rows> {
  const typed = text.trim() !== ''
  const [open, found, commits, ...kinds] = await Promise.all([
    inTime(from, 'open tabs', from.open?.() ?? []),
    inFull(from, files),
    typed ? inTime(from, 'commits', commitsOf(from, text)) : [],
    ...kindSources(from, folder).map(([what, work]) => inTime(from, what, work)),
  ])
  const partial = [open, found, commits, ...kinds].includes(null)
  const leads = kinds.flatMap((kind) => kind?.lead ?? [])
  if (!typed) {
    return { rows: [...(open ?? []).slice(0, OPEN_SHOWN), ...leads, ...(found ?? [])], partial }
  }
  const things = kinds.flatMap((kind) => kind?.rows ?? [])
  const all = [...(open ?? []), ...(found ?? []), ...leads, ...things, ...(commits ?? [])]
  return { rows: rankSuggestions(text, all, FOUND_CAPS), partial }
}
