/**
 * What the drawn window asks for that is the window's own to answer, where in Localix Code it is the
 * page's: a message goes with what its app shows, another agent's model begins a session of the
 * window's and not a chat, and a text of an answer goes into the app.
 */
import type { Intent, DraftPart } from '@localix-code/contracts'

import type { PageStore } from '../page/store.ts'
import { withOwnModel } from '../wing/own-model.ts'
import { pickModel } from './spot-model.ts'
import type { SpotNow, SpotPort } from './spot-port.ts'
import type { SpotState } from './spot-state.ts'

export type Mine = {
  readonly [T in Intent['type']]?: (intent: Extract<Intent, { type: T }>) => void
}

interface Window {
  readonly state: () => SpotState
  readonly send: (parts: readonly DraftPart[]) => void
  readonly anew: () => void
  readonly put: (text: string) => void
  readonly agrees: (now: SpotNow) => void
}

export const mineOf = (store: PageStore, port: SpotPort, window: Window): Mine => ({
  prompt: ({ parts }) => window.send(parts),
  'session.new': ({ model, harness }) => {
    // Another agent's model was picked: the window's next session is of it, and no chat is made.
    if (model === null) return
    pickModel(store, port, window.state().session, { ...model, harness })
    window.anew()
  },
  // A text among the words of an answer, by its own button.
  'code.insert': ({ text }) => window.put(text),
  option: (intent) => {
    const { option, value } = intent
    const { session, now } = window.state()
    store.host.post(intent)
    const picked = typeof value === 'string' ? { harness: null, option, value } : null
    if (picked === null || !pickModel(store, port, session, picked)) return
    if (now !== null) window.agrees(withOwnModel(now))
  },
})
