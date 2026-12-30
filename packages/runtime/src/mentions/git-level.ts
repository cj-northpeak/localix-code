/**
 * The `@` list's Git levels, for every host: the repositories when there are several (one
 * repository goes straight to its menu), a repository's menu (`gitMenuRows`), its last 50 commits
 * (typed text filters subject and hash) and its changed files. The crumbs name each step: Git ›
 * shop › Commits.
 */
import type { Crumb, Suggestion } from '@localix-code/contracts'

import { fileRow } from './context-rows.ts'
import { commitRow, gitMenuRows, repoName, repoRows } from './git-rows.ts'
import type { ProjectGit } from './project-git.ts'
import { filterLevel } from './rank-suggestions.ts'
import type { Scope } from './scope.ts'
import { encodeScope } from './scope.ts'

const MAX_COMMITS = 50

type GitScope = Extract<Scope, { readonly level: 'git' | 'repo' | 'commits' | 'changed' }>

/** What the Git levels read: the window's Git, and a path as its rows say it. */
export interface GitFrom {
  readonly git: ProjectGit
  readonly relative: (path: string) => string
}

interface GitLevel {
  readonly results: readonly Suggestion[]
  readonly crumbs: readonly Crumb[]
}

type GitLevels = {
  readonly [K in GitScope['level']]: (
    from: GitFrom,
    scope: Extract<GitScope, { readonly level: K }>,
    text: string,
  ) => Promise<GitLevel>
}

const GIT: Crumb = { scope: encodeScope({ level: 'git' }), label: 'Git' }

/** Git, then the repository when there are several. */
async function repoCrumbs({ git }: GitFrom, folder: string): Promise<Crumb[]> {
  const several = (await git.folderList()).length > 1
  return several
    ? [GIT, { scope: encodeScope({ level: 'repo', folder }), label: repoName(folder) }]
    : [GIT]
}

const LEVELS: GitLevels = {
  git: async ({ git }, _scope, text) => {
    const repos = await git.repositories()
    const only = repos.length === 1 ? repos[0] : undefined
    const rows = only === undefined ? repoRows(repos) : gitMenuRows(only)
    return { results: filterLevel(text, rows), crumbs: [GIT] }
  },
  repo: async (from, { folder }, text) => {
    const [repo, crumbs] = await Promise.all([from.git.summary(folder), repoCrumbs(from, folder)])
    return { results: filterLevel(text, gitMenuRows(repo)), crumbs }
  },
  commits: async (from, scope, text) => {
    const [commits, above] = await Promise.all([
      from.git.commits(scope.folder, MAX_COMMITS),
      repoCrumbs(from, scope.folder),
    ])
    const now = Date.now()
    const rows = commits.map((commit) => commitRow(scope.folder, commit, now))
    const crumbs = [...above, { scope: encodeScope(scope), label: 'Commits' }]
    return { results: filterLevel(text, rows), crumbs }
  },
  changed: async (from, scope, text) => {
    const [files, above] = await Promise.all([
      from.git.changedFiles(scope.folder),
      repoCrumbs(from, scope.folder),
    ])
    const rows = files.map((path) => fileRow(path, from.relative(path), 'files'))
    const crumbs = [...above, { scope: encodeScope(scope), label: 'Changed files' }]
    return { results: filterLevel(text, rows), crumbs }
  },
}

/** The rows of a Git level narrowed by `text`, and the crumbs that lead to it. */
export function gitLevel(from: GitFrom, scope: GitScope, text: string): Promise<GitLevel> {
  const read = LEVELS[scope.level] as (
    from: GitFrom,
    scope: GitScope,
    text: string,
  ) => Promise<GitLevel>
  return read(from, scope, text)
}
