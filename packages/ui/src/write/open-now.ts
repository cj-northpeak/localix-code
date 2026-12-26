/**
 * What is open in the window, told to the shell for the text of other apps (docs/ui.md "Over other
 * apps"): the project's folder and the open chat's model and thought level, so an answer comes from
 * the same agent, knowing the same project, and neither is ever chosen for it. Told once it has
 * stood a second, since the shell begins sessions ahead by it and a person passes through chats;
 * again as it changes and as the window comes in front, of several the last one in front being the
 * one meant. A chat still opening is waited for. Nothing is told while that is off.
 */
import type { OptionView } from '@localix-code/contracts'

import { effortOption } from '../composer/model/model-catalog.ts'
import type { PageStore } from '../page/store.ts'
import { chatOf } from '../workspace/route.ts'
import type { Later } from '../workspace/when-linked.ts'
import type { WriteNow } from './write-port.ts'
import { followWrite, writeOn } from './write-on.ts'

const SETTLE_MS = 1000

const settled: Later = (run) => {
  const timer = setTimeout(run, SETTLE_MS)
  return () => clearTimeout(timer)
}

const nothing = () => {}
const NOTHING: WriteNow = { project: null, model: null, thinks: null }
const MODEL = 'model'

/** A select's value, as the daemon takes it. */
const valueOf = (option: OptionView | null | undefined): string | null =>
  option && 'choices' in option && option.value !== '' ? option.value : null

/** What is open; null while the chat has not said yet. */
function openNow({ view, route }: ReturnType<PageStore['snapshot']>): WriteNow | null {
  const project = view.workspace.folders[0]?.path ?? null
  const id = chatOf(route)
  if (id === null) return { ...NOTHING, project }
  const chat = Object.entries(view.open).find(([each]) => each === id)?.[1]
  if (chat === undefined || chat.options.length === 0) return null
  const model = valueOf(chat.options.find((option) => option.category === MODEL))
  return { project, model, thinks: valueOf(effortOption(chat.options)) }
}

/**
 * Tells `tell` what is open in `store`; `here` says whether its computer is this one, since a
 * project of another has no folder here. The returned call stops.
 */
export function followOpenNow(
  store: PageStore,
  here: boolean,
  tell: (now: WriteNow) => void,
  {
    later = settled,
    front = globalThis,
  }: { readonly later?: Later; readonly front?: EventTarget } = {},
): () => void {
  let told = ''
  let waits = ''
  let stopWait = nothing
  const again = () => {
    const now = writeOn() ? (here ? openNow(store.snapshot()) : NOTHING) : null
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
  const stops = [store.subscribe(again), followWrite(anew)]
  return () => {
    front.removeEventListener('focus', anew)
    stopWait()
    for (const stop of stops) stop()
  }
}
