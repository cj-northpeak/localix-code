/**
 * Who talks by voice needs no key: what they say goes as they fall silent, the microphone opens again
 * after the answer, a yes answers a question, and a few words are the window's own. With the
 * keyboard as their choice nothing of it happens by itself.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import type { Intent, SessionView, VoiceSaid } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

import { ComposerField } from '../src/composer/composer-field.tsx'
import { useComposer } from '../src/composer/use-composer.ts'
import { HostProvider } from '../src/host.tsx'
import { setPreference } from '../src/lib/preferences.ts'
import { createPageStore } from '../src/page/store.ts'
import type { Small } from '../src/slots.tsx'
import { SlotsProvider } from '../src/slots.tsx'
import { useHandsFree } from '../src/voice/hands-free.ts'
import { useVoiceAnswer, VoiceAnswerProvider } from '../src/voice/voice-answer.ts'
import { VoiceProvider } from '../src/voice/voice-context.tsx'
import { openPage } from './support/page.ts'

const page = openPage()
globalThis.requestAnimationFrame = (run) => page.requestAnimationFrame(run) as unknown as number
globalThis.cancelAnimationFrame = (at) => page.cancelAnimationFrame(at as never)
const realMatch = globalThis.matchMedia
globalThis.matchMedia = page.matchMedia.bind(page) as unknown as typeof matchMedia
let root: Root | null = null
beforeEach(() => setPreference('talksBy', 'voice'))
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  setPreference('talksBy', 'keyboard')
})
afterAll(async () => {
  globalThis.matchMedia = realMatch
  await page.happyDOM.close()
})

/** A little longer than the pause that ends an utterance. */
const PAUSE_MS = 1400

const said: string[] = []
function Question() {
  useVoiceAnswer({ yes: () => void said.push('yes'), no: () => void said.push('no') })
  return null
}

let composer: ReturnType<typeof useComposer>
function Chat({ session, asks }: { readonly session: SessionView; readonly asks: boolean }) {
  composer = useComposer(session, {
    enterSends: true,
    implicitContext: false,
    openModel: () => undefined,
  })
  const written = composer.draft.text !== ''
  const answers = useHandsFree({
    session: session.id,
    items: session.items,
    ...composer,
    written,
    covered: asks,
  })
  return asks ? (
    <VoiceAnswerProvider value={answers}>
      <Question />
    </VoiceAnswerProvider>
  ) : (
    <ComposerField c={composer} commands={[]} activeId={undefined} underWay />
  )
}

/** Each test its own session: whether one was spoken to is remembered. */
let made = 0
async function small(listens: boolean) {
  const id = sessionId(`s${(made += 1)}`)
  if (id === null) throw new Error('no id')
  said.length = 0
  const posted: Intent[] = []
  const store = createPageStore({
    post: (intent) => void posted.push(intent),
    saved: null,
    save: () => undefined,
  })
  store.host.navigate({ kind: 'session', session: id })
  const node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  const told = (command: string) => void said.push(command)
  const window = { listens, told, held: false, asks: 'Ask', names: [] } as unknown as Small
  const view = { engine: { at: 'ready' }, packs: [], languages: ['en'], microphone: true } as const
  let items: readonly unknown[] = []
  const draws = (state: 'idle' | 'running', asks = false) =>
    act(async () => {
      if (state === 'running')
        items = [
          { echo: 'k', parts: [] },
          { id: 'a', markdown: 'Done.' },
        ]
      const turn = { state, since: 1, stopReason: null }
      const session = { id, open: 'live', turn, items, commands: [] } as unknown as SessionView
      root?.render(
        <HostProvider value={store.host}>
          <SlotsProvider value={{ microphone: 'computer', small: window }}>
            <VoiceProvider view={view}>
              <Chat session={session} asks={asks} />
            </VoiceProvider>
          </SlotsProvider>
        </HostProvider>,
      )
    })
  const starts = () => posted.flatMap((it) => (it.type === 'voice.start' ? [it.id] : []))
  const tells = (words: VoiceSaid) =>
    act(async () => store.receive({ type: 'voice', id: starts().at(-1) ?? '', said: words }))
  await draws('idle')
  return {
    draws,
    starts: () => starts().length,
    types: () => posted.map(({ type }) => type),
    prompts: () => posted.flatMap((it) => (it.type === 'prompt' ? [it.parts] : [])),
    /** Says it and falls silent, and the computer tells the last words. */
    says: async (text: string) => {
      await tells({ at: 'heard', settled: '', open: text, level: 0.5 })
      await act(async () => Bun.sleep(PAUSE_MS))
      expect(posted.at(-1)?.type).toBe('voice.finish')
      await tells({ at: 'finished', text })
    },
    ends: () => tells({ at: 'ended', why: 'silent' }),
  }
}

test('what is said goes as they fall silent, and it listens again after the answer', async () => {
  const chat = await small(true)
  expect([chat.starts(), composer.voice.waits()]).toEqual([1, true])
  await chat.says('open Safari')
  expect(chat.prompts()).toEqual([[{ kind: 'text', text: 'open Safari' }]])
  await chat.draws('running')
  expect([chat.starts(), composer.voice.phase]).toEqual([1, 'idle'])
  await chat.draws('idle')
  expect([chat.starts(), composer.draft.text]).toEqual([2, ''])
})

test('a yes answers the question that stands, and other words are asked again', async () => {
  const chat = await small(true)
  await chat.draws('running', true)
  expect(chat.starts()).toBe(2)
  await chat.says('and what is it')
  expect([said, chat.starts()]).toEqual([[], 3])
  await chat.says('Yes.')
  expect([said, chat.prompts()]).toEqual([['yes'], []])
})

test('a word for the window is no message', async () => {
  const chat = await small(true)
  await chat.says('New session')
  expect([said, chat.prompts()]).toEqual([['anew'], []])
})

test('it gives way to the hands, and opens by itself for nobody else', async () => {
  const chat = await small(true)
  await act(async () =>
    composer.voice.key(new page.KeyboardEvent('keydown', { key: 'a' }) as never),
  )
  expect([composer.voice.phase, chat.types().at(-1)]).toEqual(['idle', 'voice.cancel'])
  await act(async () => composer.type({ text: 'typed', parts: [] }, 5))
  await act(async () => void composer.send())
  await chat.draws('running')
  await chat.draws('idle')
  // The message was typed: so is the next one.
  expect(chat.starts()).toBe(1)
  const other = await small(false)
  expect(other.starts()).toBe(0)
})

test('with the keyboard chosen it opens for a press alone, and sends nothing by itself', async () => {
  setPreference('talksBy', 'keyboard')
  const chat = await small(true)
  expect(chat.starts()).toBe(0)
  await act(async () => composer.voice.start())
  await act(async () => Bun.sleep(PAUSE_MS))
  expect(chat.types().at(-1)).toBe('voice.start')
})
