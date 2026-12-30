/**
 * Everything a chat may be given is in the one `@` list: the folder's Git, the machine's sessions,
 * terminals and projects, what the window has open, beside the folder's files. A kind is offered
 * only where there is something of it and the host can read it, each leads into its level, typed
 * text finds a thing of any kind with no level opened first, and a source that fails takes away
 * its own rows alone.
 */
import { describe, expect, test } from 'bun:test'

import type { ProjectRow, SessionId, SessionRow } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'

import { standIn } from '../src/daemon-files.ts'
import { fileRow } from '../src/mentions/context-rows.ts'
import { mentionLevel } from '../src/mentions/daemon-level.ts'
import { ProjectGit } from '../src/mentions/project-git.ts'
import type { MentionFrom } from '../src/mentions/top-level.ts'

const CHAT = sessionId('here') as SessionId

const session = (id: string, title: string, cwd: string, updatedAt: number) =>
  ({ id: sessionId(id), title, cwd, harness: null, updatedAt }) as unknown as SessionRow

const project = (path: string, name: string): ProjectRow => ({
  path,
  name,
  pinned: false,
  openedAt: 1,
  repo: true,
})

const COMMIT = { subject: 'Fix the cart total', author: 'Ana', date: '2026-12-01T10:00:00Z' }

const ANSWERS: Readonly<Record<string, unknown>> = {
  'files/list': { entries: [{ name: 'src', kind: 'dir' }], truncated: false },
  'files/search': { matches: [{ path: 'src/cart.ts', kind: 'file' }], truncated: false },
  'work/list': { work: [] },
  'git/repositories': { repositories: [''], truncated: false },
  'git/status': {
    repository: true,
    branch: 'cart',
    defaultBranch: 'origin/main',
    ahead: 0,
    behind: 0,
    files: [{ path: 'src/cart.ts', index: 'unmodified', worktree: 'modified' }],
  },
  'git/log': { commits: [{ hash: 'abcdef1234', ...COMMIT }], more: false },
  'terminals/list': {
    terminals: [
      { terminalId: 't1', cwd: '/w/api', foreground: { pid: 1, argv: ['vim'] } },
      { terminalId: 't2', cwd: '/w/shop', foreground: { pid: 2, argv: ['zsh'] } },
    ],
  },
}

function machine(broken: readonly string[] = []) {
  const missed: string[] = []
  const request = standIn((method) => {
    const name = method.replace('_ai.localix/', '')
    return broken.includes(name)
      ? Promise.reject(new Error(`${name} failed`))
      : Promise.resolve(ANSWERS[name])
  })
  const from: MentionFrom = {
    request,
    git: new ProjectGit(request, () => ['/w/shop']),
    terminals: true,
    open: async () => [fileRow('/w/shop/src/cart.ts', 'src/cart.ts', 'editors')],
    now: () => ({
      sessions: [
        session('here', 'This chat', '/w/shop', 9),
        session('far', 'Cart of the api', '/w/api', 8),
        session('near', 'Totals', '/w/shop', 1),
      ],
      projects: [project('/w/shop', 'shop'), project('/w/api', 'api')],
      chat: CHAT,
    }),
    missed: (what) => missed.push(what),
  }
  return { from, missed }
}

const at = (from: MentionFrom, text: string, scope: string | null = null) =>
  mentionLevel(from, '/w/shop', text, scope)

const labels = (level: { readonly results: readonly { readonly label: string }[] }) =>
  level.results.map((row) => row.label)

describe('the top of the @ list', () => {
  test('nothing typed: what is open, each kind there is, then the folder', async () => {
    const level = await at(machine().from, '')
    expect(level.results.map((row) => [row.label, row.detail, row.group])).toEqual([
      ['cart.ts', 'src', 'editors'],
      ['Changes', '1 file', 'context'],
      ['Git', 'cart', 'context'],
      ['Sessions', '2 sessions', 'context'],
      ['Terminals', '2 terminals', 'context'],
      ['Projects', '1 project', 'context'],
      ['src', '', 'files'],
    ])
    expect(level.partial).toBe(false)
  })

  test('typed text finds a file, a session and a commit at once', async () => {
    const found = await at(machine().from, 'cart')
    expect(found.results.map((row) => row.ref?.kind)).toEqual(['file', 'session', 'commit'])
  })

  test('a source that fails takes its own rows alone, and is told', async () => {
    const { from, missed } = machine(['terminals/list', 'git/repositories'])
    const level = await at(from, '')
    expect(labels(level)).toEqual(['cart.ts', 'Sessions', 'Projects', 'src'])
    expect(level.partial).toBe(true)
    expect(missed.toSorted()).toEqual(['git', 'terminals'])
  })

  test('with no folder chosen the machine’s own things are still there', async () => {
    const { from } = machine()
    const { git: _git, open: _open, ...bare } = from
    const level = await mentionLevel(bare, null, '', null)
    expect(labels(level)).toEqual(['Sessions', 'Terminals', 'Projects'])
  })
})

describe('the levels', () => {
  test('sessions: this folder’s first, the chat asked from left out', async () => {
    const level = await at(machine().from, '', 'sessions')
    expect(labels(level)).toEqual(['Totals', 'Cart of the api'])
    expect(level.results[0]?.ref).toEqual({ kind: 'session', session: 'near', label: 'Totals' })
  })

  test('terminals by their tabs’ names, this folder’s first', async () => {
    const level = await at(machine().from, '', 'terminals')
    expect(level.results.map((row) => [row.ref, row.detail])).toEqual([
      [{ kind: 'terminal', terminal: 'zsh' }, 'shop'],
      [{ kind: 'terminal', terminal: 'vim' }, 'api'],
    ])
  })

  test('Git: the changes, the branch, the commits', async () => {
    const { from } = machine()
    expect(labels(await at(from, '', 'git'))).toEqual([
      'Working changes',
      'Branch vs origin/main',
      'Commits',
      'Changed files',
    ])
    const commits = await at(from, '', 'git/commits:/w/shop')
    expect(labels(commits)).toEqual(['Fix the cart total'])
    expect(commits.crumbs.map((crumb) => crumb.label)).toEqual(['Git', 'Commits'])
  })

  test('a project attaches as its folder and leads into it, with the way back', async () => {
    const { from } = machine()
    const [api] = (await at(from, '', 'projects')).results
    expect(api).toMatchObject({ ref: { kind: 'folder', path: '/w/api' }, scope: 'dir:/w/api' })
    const inside = await at(from, '', 'dir:/w/api')
    expect(inside.crumbs.map((crumb) => crumb.label)).toEqual(['Projects', 'api'])
  })
})
