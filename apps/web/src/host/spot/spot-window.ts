/**
 * The small window over other apps, put together: an ordinary client of this computer's localixd
 * with a store of its own (`machine-window.ts`), its sessions no chats of the person's; the app
 * each was asked in as its chip's text and as the one tab of its `window` tool; and the ui's own page.
 */
import type { Product, Toolbox } from '@localix-code/runtime'
import { isSettings, mountSpot, SpotTalk } from '@localix-code/ui'

import { machineWindow } from '../machine-window.ts'
import type { Reaching } from '../platform/port.ts'
import type { SpotShell } from '../platform/tauri-spot.ts'
import type { AppUnder } from './app-known.ts'
import { appWindow } from './app-window.ts'

/** What the window makes is Localix Wing's, no chat of Localix Code's. */
const LOCALIX_WING: Product = { key: 'localix-wing' }

/** Nothing of another app's is kept by the page: its storage ends with it. */
function ownStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const kept = new Map<string, string>()
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
  }
}

/** The most sessions whose tools are kept: the talks the window keeps are fewer. */
const TOOLED = 32

/** Each session's own tools: what it has read of its app is known at its next call. */
function toolsBy(make: (chat: string) => Toolbox): (chat: string) => Toolbox {
  const made = new Map<string, Toolbox>()
  return (chat) => {
    const tools = made.get(chat) ?? make(chat)
    made.set(chat, tools)
    const [oldest] = made.keys()
    if (made.size > TOOLED && oldest !== undefined) made.delete(oldest)
    return tools
  }
}

export function startSpot(root: HTMLElement, shell: SpotShell, connect: Reaching): () => void {
  const under = (chat: string): AppUnder | null => {
    const at = talk.under(chat)
    return at && { desk: at.desk, name: at.app.name, settings: isSettings(at.app) }
  }
  /** Where the person is not at the talk, its agent takes neither their keys nor what is in front, but
   *  for what they have just said yes to. */
  const minding = (chat: string): SpotShell => ({
    ...shell,
    ask: (desk, what, args) => shell.ask(desk, what, { quiet: !talk.isOpen(chat), ...args }),
  })
  const machine = machineWindow({
    // Each session names its own folder: the window has no project.
    at: { id: 'this', name: 'This Mac', folder: '', kept: 'lx-spot', closed: true },
    connect,
    product: LOCALIX_WING,
    acts: null,
    quiet: true,
    storage: ownStorage(),
    instead: {
      tools: toolsBy((chat) => appWindow(minding(chat), chat, () => under(chat))),
      view: (at) => talk.view(at),
    },
  })
  const talk = new SpotTalk(machine.store, shell)
  const unmount = mountSpot(root, { store: machine.store, talk, port: shell })
  return () => {
    unmount()
    talk.stop()
    machine.dispose()
    void machine.host.close()
  }
}
