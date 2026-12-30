/**
 * The `@` list's rows at a level (`scope.ts`): the top (`top-level.ts`), a folder, symbols,
 * terminals, problems, chats (`levels.ts`), Git (the runtime's `gitLevel`) and GitHub (`github-level.ts`),
 * each with the crumbs that lead to it. One table typed over the levels says who answers which.
 */
import type * as vscode from 'vscode'

import { githubLevels } from './github-level.ts'
import { relativePath } from '../workspace-path.ts'
import { simpleLevels } from './levels.ts'
import type { Found, LevelQuery, Levels, MentionSources } from './level-types.ts'
import { topLevel } from './top-level.ts'
import { gitLevel, parseScope } from '@localix-code/runtime'

/** Git's levels, which every host shares. */
const git = async ({
  scope,
  text,
  sources,
}: LevelQuery<Parameters<typeof gitLevel>[1]>): Promise<Found> => ({
  ...(await gitLevel({ git: sources.git, relative: relativePath }, scope, text)),
  partial: false,
})

const LEVELS: Levels = {
  top: (query) => topLevel(query.text, query.sources, query.token),
  ...simpleLevels,
  git,
  repo: git,
  commits: git,
  changed: git,
  ...githubLevels,
  // The board, the web pages and the machine's projects are the app's: the editor lists none of its
  // own, so it never leads there.
  board: () => Promise.resolve({ results: [], crumbs: [], partial: false }),
  pages: () => Promise.resolve({ results: [], crumbs: [], partial: false }),
  projects: () => Promise.resolve({ results: [], crumbs: [], partial: false }),
}

/** The rows for `text` at the level `scope` names; `token` is cancelled by a newer query. */
export function findMentions(
  text: string,
  scope: string | null,
  sources: MentionSources,
  token: vscode.CancellationToken,
): Promise<Found> {
  const parsed = parseScope(scope)
  const answer = LEVELS[parsed.level] as (query: LevelQuery) => Promise<Found>
  return answer({ scope: parsed, text, sources, token })
}
