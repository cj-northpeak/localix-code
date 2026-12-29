/**
 * The `window` tool of the small window's sessions: the app under it as the tab `app`, and what the
 * system shows over every app as the tab `system` (`system-page.ts`), driven by the hands every page
 * of the lab's is (`packages/hands`). It serves those sessions alone.
 */
import { fields, number, string } from '@localix-code/contracts'
import type { HandAction } from '@localix-code/hands'
import { answered, browserFields, description, HandActs, Reads } from '@localix-code/hands'
import type { Toolbox, WindowAct } from '@localix-code/runtime'
import { windowTool, withWindow } from '@localix-code/runtime'
import { askHands } from '@localix-code/ui'

import type { SpotShell } from '../platform/tauri-spot.ts'
import type { AppUnder } from './app-known.ts'
import { appNow as appOver, nothingKnown } from './app-known.ts'
import { appPage } from './app-page.ts'
import { SYSTEM, systemPage } from './system-page.ts'

const APP = 'app'
type Key = typeof APP | typeof SYSTEM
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

const picture = fields({ data: string, width: number, height: number })

/** What the system has open over every app, as it looks. */
async function pictureOf(shell: SpotShell, desk: number) {
  const seen = await shell.ask(desk, 'picture', { place: SYSTEM }).catch((error: unknown) => {
    const why = error instanceof Error ? error.message : String(error)
    if (why === 'sees') shell.allow('sees')
    throw new Error(why === 'sees' || why === 'unseen' ? UNSEEN[why] : why, { cause: error })
  })
  const read = picture(seen)
  if (read === null) throw new Error(UNSEEN.unseen)
  const { data, width, height } = read
  return { picture: { mimeType: 'image/jpeg', data }, width, height }
}

/** The tools of the session `chat`, over `app` as it is at each call; null: the person has taken
 *  it back, and nothing is reached. */
export function appWindow(shell: SpotShell, chat: string, app: () => AppUnder | null): Toolbox {
  const appNow = (): AppUnder => {
    const now = app()
    if (now === null) throw new Error('the person has left the app: nothing of it can be reached')
    return now
  }
  // The refs of one place are nothing in the other.
  const known = { [APP]: nothingKnown(), [SYSTEM]: nothingKnown() }
  let last: Key = APP
  /** The tab that is named; with none, the one used last. */
  const tab = (key: unknown): { readonly key: Key } => {
    if (typeof key === 'string' && key.trim() !== '') last = key.trim() === SYSTEM ? SYSTEM : APP
    return { key: last }
  }
  const asks = (words: string, yes: string) => askHands(chat, words, yes)
  const acts = new HandActs<{ readonly key: Key }>(
    {
      where: 'app',
      tabs: {
        names: [APP, SYSTEM],
        get: (key) => (appNow(), tab(key)),
        forOpen: never('no page opens here: `interact` in the tab `app`'),
        close: never('the app is the person’s to close'),
      },
      page: ({ key }) => (key === SYSTEM ? systemPage : appPage)(shell, appNow(), asks, known[key]),
      go: never('an app opens no address'),
      shoot: async ({ key }) => {
        // Its places are none to press: the outline names all there is.
        if (key === SYSTEM) return { ...(await pictureOf(shell, appNow().desk)), lies: null }
        const shot = await shell.shot(appNow().desk)
        if (!('data' in shot)) throw new Error(UNSEEN[shot.kind])
        const { mime: mimeType, data } = shot
        const size = await sizeOf(mimeType, data)
        known[key].picture = size
        // Its places are the desk's to find: it knows where the window stood as it was taken.
        return { picture: { mimeType, data }, ...size, lies: { x: 0, y: 0, scale: 1 } }
      },
      begins: () => () => void appNow(),
    },
    new Reads(),
  )
  const act =
    (action: HandAction): WindowAct =>
    async (input) => {
      // A picture is of the app alone: unnamed, it is what is meant, whichever tab was the last.
      if (action === 'screenshot' && input['tab'] === undefined) last = APP
      return answered(await acts.doers[action](input))
    }
  const tool = windowTool({
    kinds: [],
    description: description('app'),
    fields: browserFields('app'),
    state: () => [],
    tabs: () => {
      const now = app()
      if (now === null) return []
      return [
        { key: APP, kind: 'app', shown: true, detail: appOver(now, known[APP]).name },
        {
          key: SYSTEM,
          kind: 'app',
          shown: true,
          detail: 'the menu bar’s icons and what they open',
        },
      ]
    },
    acts: Object.fromEntries(ACTIONS.map((action) => [action, act(action)])),
  })
  return withWindow(tool, NO_OTHERS)
}
