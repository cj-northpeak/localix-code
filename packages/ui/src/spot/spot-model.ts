/** What the person chooses in the window over other apps for good, kept here and told to Localix Code, whose Settings
 *  have it too: the model, Wing's from then on, and whether they talk by voice, everywhere. */
import type { SessionId } from '@localix-code/contracts'

import { preferences, setPreference } from '../lib/preferences.ts'
import type { PageStore } from '../page/store.ts'
import { modelPicked } from '../wing/own-model.ts'
import type { SpotPort } from './spot-port.ts'

/** Keeps it; false, what was picked is no model and nothing of one. */
export function pickModel(
  store: PageStore,
  port: SpotPort,
  session: SessionId | null,
  picked: Parameters<typeof modelPicked>[2],
): boolean {
  const { view } = store.snapshot()
  const at = session === null ? undefined : view.open[session]
  const wingModel = at === undefined ? null : modelPicked(view, at, picked)
  if (wingModel === null) return false
  setPreference('wingModel', wingModel)
  port.prefer({ wingModel })
  return true
}

/** Turns between the keyboard and the voice. */
export function turnTalk(port: SpotPort): void {
  const talksBy = preferences().talksBy === 'voice' ? 'keyboard' : 'voice'
  setPreference('talksBy', talksBy)
  port.prefer({ talksBy })
}
