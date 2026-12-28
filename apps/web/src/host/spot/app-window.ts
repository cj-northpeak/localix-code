/**
 * The `window` tool of the small window's sessions: the app under it as the one tab `app`, driven
 * by the hands every page of the lab's is (`packages/hands`). It serves those sessions alone.
 */
import type { HandAction } from '@localix-code/hands'
import { answered, browserFields, description, HandActs, Reads } from '@localix-code/hands'
import type { Toolbox, WindowAct } from '@localix-code/runtime'
import { windowTool, withWindow } from '@localix-code/runtime'
import { askHands } from '@localix-code/ui'

import type { SpotShell } from '../platform/tauri-spot.ts'
import type { AppUnder } from './app-page.ts'
import { appPage, nothingKnown } from './app-page.ts'

const TAB = { key: 'app' }
const ACTIONS: readonly HandAction[] = ['interact', 'screenshot', 'steps', 'guide']

const NO_OTHERS: Toolbox = {
  instructions: 'The app the person has in front of them.',
  list: () => [],
  call: (name) => Promise.resolve({ text: `no tool ${name}`, isError: true }),
}

/** Why there is no picture, told to the agent. */
const UNSEEN = {
  sees: 'the system asks the person now whether the app may be seen: try later',
  unseen: 'its window cannot be seen',
} as const

const never = (what: string) => () => Promise.reject(new Error(what))

/** The picture's size, which the agent is told with it. */
async function sizeOf(mime: string, data: string) {
  const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
  const { width, height } = await createImageBitmap(new Blob([bytes], { type: mime }))
  return { width, height }
}

/** The tools of the session `chat`, over `app` as it is at each call; null: the person has taken
 *  it back, and nothing is reached. */
export function appWindow(shell: SpotShell, chat: string, app: () => AppUnder | null): Toolbox {
  const appNow = (): AppUnder => {
    const now = app()
    if (now === null) throw new Error('the person has left the app: nothing of it can be reached')
    return now
  }
  const known = nothingKnown()
  const acts = new HandActs(
    {
      where: 'app',
      tabs: {
        get: () => (appNow(), TAB),
        forOpen: never('no page opens here: `interact` in the tab `app`'),
        close: never('the app is the person’s to close'),
      },
      page: () => appPage(shell, appNow(), (words, yes) => askHands(chat, words, yes), known),
      go: never('an app opens no address'),
      shoot: async () => {
        const shot = await shell.shot(appNow().desk)
        if (!('data' in shot)) throw new Error(UNSEEN[shot.kind])
        const { mime: mimeType, data } = shot
        return { picture: { mimeType, data }, ...(await sizeOf(mimeType, data)), lies: null }
      },
      begins: () => () => void appNow(),
    },
    new Reads(),
  )
  const act =
    (action: HandAction): WindowAct =>
    async (input) =>
      answered(action, await acts.doers[action](input))
  const tool = windowTool({
    kinds: [],
    description: description('app'),
    fields: browserFields('app'),
    state: () => [],
    tabs: () => {
      const now = app()
      return now === null ? [] : [{ ...TAB, kind: 'app', shown: true, detail: now.name }]
    },
    acts: Object.fromEntries(ACTIONS.map((action) => [action, act(action)])),
  })
  return withWindow(tool, NO_OTHERS)
}
