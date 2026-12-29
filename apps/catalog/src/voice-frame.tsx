/**
 * Speaking a message (`?voice=<state>`): the composer while it listens, over a stand-in for the
 * computer that tells what a real engine told (`voice-heard.ts`) at its own pace; Settings' section
 * and the first run's step. `at=<ms>` stops the voice at that moment, for a still picture;
 * `repeat` begins it again for who watches;
 * `from=page` records with the page's own microphone and hears nothing.
 */
import { VOICE_HEARD, VOICE_HEARD_END, story, VOICES } from '@localix-code/fixtures'
import { createPageStore, mount, UiScope } from '@localix-code/ui'
import { VoiceSection, VoiceStep } from '@localix-code/ui/catalog'
import { createRoot } from 'react-dom/client'

import { comes, sized } from './frame.tsx'

type Store = ReturnType<typeof createPageStore>
type HostMessage = Parameters<Store['receive']>[0]
type Post = Parameters<typeof createPageStore>[0]['post']

type View = keyof typeof VOICES

export const VOICE_FRAMES: Readonly<
  Record<string, { readonly label: string; readonly view: View; readonly draws: Draws }>
> = {
  speak: { label: 'Speaking, as it goes', view: 'ready', draws: 'composer' },
  first: { label: 'The microphone, no language yet', view: 'none', draws: 'composer' },
  step: { label: 'The first run’s step', view: 'none', draws: 'step' },
  'step-coming': { label: 'The step, a language comes', view: 'coming', draws: 'step' },
  settings: { label: 'Settings, no language yet', view: 'none', draws: 'settings' },
  'settings-ready': { label: 'Settings, languages here', view: 'ready', draws: 'settings' },
  'settings-many': { label: 'Settings, every state', view: 'many', draws: 'settings' },
}

type Draws = 'composer' | 'step' | 'settings'

export const VOICE_FIT = { composer: 'window', step: 'page', settings: 'page' } as const

const LAST = VOICE_HEARD.at(-1)?.[0] ?? 0

/** The computer: tells the recorded voice from the moment one begins, up to `until`. */
function computer(tell: (message: HostMessage) => void, until: number): Post {
  let timers: ReturnType<typeof setTimeout>[] = []
  const stop = (): void => {
    for (const timer of timers) clearTimeout(timer)
    timers = []
  }
  const acts: Readonly<Record<string, (id: string) => void>> = {
    'voice.cancel': stop,
    'voice.finish': (id) => {
      stop()
      const said = { at: 'finished', text: VOICE_HEARD_END.text } as const
      timers = [setTimeout(() => tell({ type: 'voice', id, said }), 90)]
    },
    'voice.start': (id) => {
      let open = ''
      for (const [at, level, words] of VOICE_HEARD) {
        if (at > until) break
        open = words ?? open
        const said = { at: 'heard', settled: '', open, level } as const
        timers.push(setTimeout(() => tell({ type: 'voice', id, said }), at))
      }
    },
  }
  return (intent) => {
    if ('id' in intent && typeof intent.id === 'string') acts[intent.type]?.(intent.id)
  }
}

/** What a frame of its own shows, beside the composer. */
const PAGES = { step: <VoiceStep />, settings: <VoiceSection /> } as const

export function drawVoice(root: HTMLElement, name: string, query: URLSearchParams): void {
  const frame = VOICE_FRAMES[name] ?? VOICE_FRAMES['speak']
  if (frame === undefined) return
  sized(query)
  const chosen = story('composer', Date.now())
  const until = Number(query.get('at') ?? LAST)
  const post = computer((message) => store.receive(message), until)
  const store = createPageStore({
    post,
    saved: { route: chosen.route, drafts: chosen.drafts ?? {} },
    save: () => undefined,
  })
  const state = { ...chosen.state, voice: VOICES[frame.view], flags: {} }
  store.receive({ type: 'ops', ops: [{ op: 'snapshot', state }] })
  store.receive({ type: 'ops', ops: chosen.beats.flatMap((beat) => beat.ops) })
  const drawn = PAGES[frame.draws as keyof typeof PAGES]
  if (drawn === undefined) {
    root.className = 'catalog-frame'
    mount(root, store, query.get('from') === 'page' ? {} : { microphone: 'computer' })
    void comes(() => document.querySelector<HTMLElement>('[aria-label="Speak"]')).then((button) =>
      button?.click(),
    )
    // Begun again a while after its last word, for who watches it.
    if (query.has('repeat')) setTimeout(() => location.reload(), LAST + 3000)
    return
  }
  root.className = 'lx-ground catalog-page'
  createRoot(root).render(
    <UiScope state={state} host={store.host} place="editor">
      <div className="catalog-wide catalog-groups">{drawn}</div>
    </UiScope>,
  )
}
