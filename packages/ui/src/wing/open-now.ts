/**
 * What is open in the window, told to the shell for Localix Wing (docs/ui.md "Localix
 * Wing"): the open chat's own folder, its agent, its model and its thought level, or the new
 * chat's, so an answer comes from the same agent, knowing the same project. A model the person has
 * chosen for it in Settings goes before the chat's. Told once it has stood a second, since a session
 * is made ready by it and a person passes through chats; again as it changes and as the window comes
 * in front, of several the last one in front being the one meant. A chat still opening is told by its
 * row, so the project before it is never meant. Nothing is told while that is off.
 */
import type { OptionView } from '@localix-code/contracts'

import { effortOption } from '../composer/model/model-catalog.ts'
import { preferences, watchPreferences } from '../lib/preferences.ts'
import type { PageStore } from '../page/store.ts'
import { chatOf } from '../workspace/route.ts'
import type { Later } from '../workspace/when-linked.ts'
import type { WingNow } from './wing-port.ts'
import { followWing, wingOn } from './wing-on.ts'

const SETTLE_MS = 1000

const settled: Later = (run) => {
  const timer = setTimeout(run, SETTLE_MS)
  return () => clearTimeout(timer)
}

const nothing = () => {}
const NOTHING: WingNow = { project: null, harness: null, options: [] }

/** A select's value as a session starts with it; none where it is not chosen. */
const startOf = (option: OptionView | null | undefined): WingNow['options'] =>
  option && 'choices' in option && option.value !== ''
    ? [{ option: option.id, value: option.value }]
    : []

const startsOf = (options: readonly OptionView[]): WingNow['options'] => [
  ...startOf(options.find((option) => option.category === 'model')),
  ...startOf(effortOption(options)),
]

type Snapshot = ReturnType<PageStore['snapshot']>

/** The open chat, by its row while it is still opening; the new chat's where none is. */
function chatNow({ view, route }: Snapshot): WingNow {
  const id = chatOf(route)
  if (id === null) {
    const { harness, options } = view.draft
    return { project: null, harness, options: startsOf(options) }
  }
  const chat = Object.values(view.open).find((each) => each.id === id)
  const row = view.sessions.find((each) => each.id === id)
  const known = [chat, row].flatMap((each) => each ?? [])
  return {
    project: known.find(({ cwd }) => cwd)?.cwd ?? null,
    harness: known.find(({ harness }) => harness !== null)?.harness?.id ?? null,
    options: startsOf(chat?.options ?? []),
  }
}

/** What is open, with the person's own model for it where one is chosen. */
function openNow(shown: Snapshot): WingNow {
  const chat = chatNow(shown)
  const project = chat.project ?? shown.view.workspace.folders[0]?.path ?? null
  const own = preferences().wingModel
  if (own === null) return { ...chat, project }
  return { project, harness: own.harness, options: [{ option: own.option, value: own.value }] }
}

/**
 * Tells `tell` what is open in `store`; `here` says whether its computer is this one, since a
 * project of another has no folder here. The returned call stops.
 */
export function followOpenNow(
  store: PageStore,
  here: boolean,
  tell: (now: WingNow) => void,
  {
    later = settled,
    front = globalThis,
  }: { readonly later?: Later; readonly front?: EventTarget } = {},
): () => void {
  let told = ''
  let waits = ''
  let stopWait = nothing
  /** A project of another computer has no folder here, and its agent may be none of this one's. */
  const shown = (): WingNow => {
    const now = openNow(store.snapshot())
    if (here) return now
    return preferences().wingModel === null ? NOTHING : { ...now, project: null }
  }
  const again = () => {
    const now = wingOn() ? shown() : null
    const said = now === null ? '' : JSON.stringify(now)
    if (said === waits) return
    waits = said
    stopWait()
    stopWait = nothing
    if (now === null || said === told) return
    stopWait = later(() => {
      told = said
      tell(now)
    })
  }
  const anew = () => {
    stopWait()
    told = waits = ''
    again()
  }
  again()
  front.addEventListener('focus', anew)
  const stops = [store.subscribe(again), followWing(anew), watchPreferences(again)]
  return () => {
    front.removeEventListener('focus', anew)
    stopWait()
    for (const stop of stops) stop()
  }
}
