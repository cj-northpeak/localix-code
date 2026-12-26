/**
 * The chat's actions as the editor's commands, for the sidebar's chat and for the one in the editor
 * tab in front (the `.editor` ids). Rename (a native input box, then the core's `session.rename`)
 * and Delete (a modal confirm, then `session.delete`, and the page goes home), Computers… and
 * Agents… are in the title's … menu (`view/title`, `editor/title`). A new chat, the history and
 * Settings are the page's own, in its corner, which a narrow side bar never hides as it does a
 * title's buttons; here they are commands for the palette and for a key.
 */
import type { CoreIntent, HostMessage, ViewId } from '@localix-code/contracts'
import * as vscode from 'vscode'

import type { RouteTitle } from '@localix-code/view'

export interface TitleDeps {
  readonly sidebar: ViewId
  readonly activePanel: () => ViewId | null
  readonly title: (view: ViewId) => RouteTitle
  /** Posts to a page (waiting for it when it is not up) and shows it. */
  readonly post: (view: ViewId, message: HostMessage) => Promise<void>
  readonly toCore: (view: ViewId, intent: CoreIntent) => void
}

async function rename(deps: TitleDeps, view: ViewId): Promise<void> {
  const { session, title } = deps.title(view)
  if (session === null) return
  const next = await vscode.window.showInputBox({
    title: 'Rename Session',
    value: title,
    validateInput: (text) => (text.trim().length === 0 ? 'A session needs a name' : null),
  })
  if (next === undefined || next.trim() === title) return
  deps.toCore(view, { type: 'session.rename', id: session, title: next.trim() })
}

async function remove(deps: TitleDeps, view: ViewId): Promise<void> {
  const { session, title } = deps.title(view)
  if (session === null) return
  const name = title.length > 0 ? title : 'this session'
  const choice = await vscode.window.showWarningMessage(
    `Delete “${name}”?`,
    { modal: true, detail: "The agent's history of it is removed too." },
    'Delete',
  )
  if (choice !== 'Delete') return
  deps.toCore(view, { type: 'session.delete', id: session })
  await deps.post(view, { type: 'route', route: { kind: 'home' } })
}

type Action = (deps: TitleDeps, view: ViewId) => Promise<void> | void

/** Said by a command alone: the page's corner has them on the screen. */
const IN_PAGE: Readonly<Record<string, Action>> = {
  'localix.history': (deps, view) => deps.post(view, { type: 'show', screen: 'history' }),
  'localix.settings': (deps, view) => deps.post(view, { type: 'show', screen: 'settings' }),
}

const IN_MENU: Readonly<Record<string, Action>> = {
  'localix.agents': (deps, view) => deps.post(view, { type: 'show', screen: 'agents' }),
  'localix.daemon': (deps, view) => deps.post(view, { type: 'show', screen: 'daemon' }),
  'localix.renameChat': rename,
  'localix.deleteChat': remove,
}

export function chatTitleCommands(deps: TitleDeps): vscode.Disposable[] {
  const inSidebar = (action: Action) => () => action(deps, deps.sidebar)
  const inPanel = (action: Action) => (): Promise<void> | void => {
    const view = deps.activePanel()
    return view === null ? undefined : action(deps, view)
  }
  return [
    ...Object.entries({ ...IN_PAGE, ...IN_MENU }).map(([id, action]) =>
      vscode.commands.registerCommand(id, inSidebar(action)),
    ),
    ...Object.entries(IN_MENU).map(([id, action]) =>
      vscode.commands.registerCommand(`${id}.editor`, inPanel(action)),
    ),
  ]
}
