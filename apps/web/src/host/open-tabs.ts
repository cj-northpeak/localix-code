/**
 * What the window has open beside a chat, as rows of the `@` list that attach it: a file and a
 * diff as the file, a terminal as its screen, a web page as its page, a device as its screen's
 * name for the agent's own hands; the one in front first. The board has a level of its own in the
 * list, a turn's changes are the chat's already, and a picture has nothing to be read by, so none
 * of these is a row.
 */
import type { PageRef, Suggestion } from '@localix-code/contracts'
import type { Request } from '@localix-code/runtime'
import { fileRow, pageRow, terminalRowsById } from '@localix-code/runtime'
import type { DocsStore } from '@localix-code/ui'
import { byKind, docKey, sessionOf, terminalOf } from '@localix-code/ui'

export interface TabsFrom {
  readonly docs: Pick<DocsStore, 'get'>
  readonly request: Request
  /** The project's folder, which the tabs' paths are under. */
  readonly folder: () => string | null
  /** The chat in front; null for a new one, whose tabs are the window's own. */
  readonly chat: () => string | null
  readonly pages?: () => readonly PageRef[]
}

/** How a device's chip says which one it is; the rest is its name. */
const DEVICE = 'device:'

const deviceRow = (name: string): Suggestion => ({
  ref: { kind: 'view', at: `${DEVICE}${name}`, label: name },
  scope: null,
  label: name,
  detail: 'Device',
  group: 'editors',
  icon: 'device',
})

/** What a device's chip tells the agent: which one, and that its own hands reach it. */
export const readDevice = async (at: string): Promise<string | null> =>
  at.startsWith(DEVICE)
    ? `The device "${at.slice(DEVICE.length)}" of this computer (a simulator, an emulator or a virtual machine) is open in the window beside this chat. The \`window\` tool opens it by that name (\`device\`), shows its screen and works in it.`
    : null

export function openTabs(from: TabsFrom): () => Promise<readonly Suggestion[]> {
  const { docs, request } = from
  return async () => {
    const chat = from.chat()
    const { docs: open, front } = docs.get(chat ?? sessionOf({ kind: 'home' }))
    const ordered = open.toSorted(
      (a, b) => Number(docKey(b) === front) - Number(docKey(a) === front),
    )
    // Asked only when a tab shows one: the names are localixd's.
    const shown = open.some((doc) => terminalOf(doc) !== null)
      ? await terminalRowsById(request)
      : new Map<string, Suggestion>()
    const pages = new Map(
      (from.pages?.() ?? []).flatMap((page) =>
        page.target !== null && 'id' in page.target ? [[page.target.id, page] as const] : [],
      ),
    )
    const root = from.folder()
    const file = (path: string): Suggestion | undefined =>
      root === null ? undefined : fileRow(`${root}/${path}`, path, 'editors')
    return ordered.flatMap((doc) => {
      const row = byKind<Suggestion | undefined>(doc, {
        file: ({ path }) => file(path),
        diff: ({ path }) => file(path),
        terminal: ({ id }) => shown.get(id),
        page: ({ id }) => {
          const page = pages.get(id)
          return page === undefined ? undefined : pageRow(page)
        },
        device: ({ id }) => (id === null ? undefined : deviceRow(id)),
        board: () => undefined,
        compare: () => undefined,
        image: () => undefined,
      })
      return row === undefined ? [] : [{ ...row, group: 'editors' as const }]
    })
  }
}
