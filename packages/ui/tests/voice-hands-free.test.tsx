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
import { useVoiceAnswer, VoiceAnswerProvider, yesOrNo } from '../src/voice/voice-answer.ts'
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
const fell: string[] = []
function Question() {
  useVoiceAnswer({
    ...yesOrNo(
      () => void said.push('yes'),
      () => void said.push('no'),
    ),
    expects: ['yes', 'Postgres'],
  })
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
  const free = useHandsFree({
    session: session.id,
    items: session.items,
    ...composer,
    written,
    covered: asks,
    place: null,
  })
  return asks ? (
    <VoiceAnswerProvider value={free.setAsks}>
      <Question />
    </VoiceAnswerProvider>
  ) : (
    <ComposerField c={composer} commands={[]} activeId={undefined} underWay />
  )
}

/** Each test its own session: whether one was spoken to is remembered. */
let made = 0
async function small(listens: boolean, isChat = false) {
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
  const told = (command: string) => {
    if (command !== 'insert') said.push(command)
    return command !== 'insert'
  }
  fell.length = 0
  const window = {
    fell: (why: string) => void fell.push(why),
    listens,
    told,
    held: false,
    asks: 'Ask',
    names: [],
  } as unknown as Small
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
          <SlotsProvider value={{ microphone: 'computer', ...(isChat ? {} : { small: window }) }}>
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
    /** What the last voice was told is likely to be said. */
    likely: () =>
      posted.flatMap((it) => (it.type === 'voice.start' ? [it.phrases] : [])).at(-1) ?? [],
    types: () => posted.map(({ type }) => type),
    prompts: () => posted.flatMap((it) => (it.type === 'prompt' ? [it.parts] : [])),
    hears: (text: string) => tells({ at: 'heard', settled: '', open: text, level: 0.5 }),
    /** Says it and falls silent, and the computer tells the last words. */
    says: async (text: string) => {
      await tells({ at: 'heard', settled: '', open: text, level: 0.5 })
      await act(async () => Bun.sleep(PAUSE_MS))
      expect(posted.at(-1)?.type).toBe('voice.finish')
      await tells({ at: 'finished', text })
    },
    comesToNothing: () => tells({ at: 'finished', text: '' }),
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

test('the answers to a question are told to the voice while it stands, and not after', async () => {
  const chat = await small(true)
  expect(chat.likely()).toEqual(['yes', 'no', 'да', 'нет', 'не надо'])
  await chat.draws('running', true)
  expect(chat.likely()).toContain('Postgres')
  await chat.says('Yes.')
  await chat.draws('running')
  await chat.draws('idle')
  expect([chat.starts(), chat.likely().includes('Postgres')]).toEqual([3, false])
})

test('what was heard and came to nothing is listened for again', async () => {
  const chat = await small(true)
  await chat.hears('Hm')
  await act(async () => Bun.sleep(PAUSE_MS))
  await chat.comesToNothing()
  expect([chat.starts(), chat.prompts()]).toEqual([2, []])
})

test('a word for the window is no message', async () => {
  const chat = await small(true)
  await chat.says('New session')
  expect([said, chat.prompts()]).toEqual([['anew'], []])
})

test('a word the window has nothing to do for is a message', async () => {
  const chat = await small(true)
  await chat.says('Insert')
  expect([said, chat.prompts()]).toEqual([[], [[{ kind: 'text', text: 'Insert' }]]])
})

test('it gives way to the hands, and is there again after the answer to a typed message', async () => {
  const chat = await small(true)
  await act(async () =>
    composer.voice.key(new page.KeyboardEvent('keydown', { key: 'a' }) as never),
  )
  expect([composer.voice.phase, chat.types().at(-1)]).toEqual(['idle', 'voice.cancel'])
  await act(async () => composer.type({ text: 'typed', parts: [] }, 5))
  await act(async () => void composer.send())
  await chat.draws('running')
  await chat.draws('idle')
  expect(chat.starts()).toBe(2)
  const other = await small(false)
  expect(other.starts()).toBe(0)
})

/** Whether the page has the keys, as the person goes to another app and comes back. */
let hasKeys = true
document.hasFocus = () => hasKeys
const goes = (back: boolean) =>
  act(async () => {
    hasKeys = back
    page.dispatchEvent(new page.Event(back ? 'focus' : 'blur'))
  })

test('in a chat an answer is listened after once, and one that came elsewhere as they are back', async () => {
  const chat = await small(false, true)
  expect(chat.starts()).toBe(0)
  await chat.draws('running')
  await goes(false)
  await chat.draws('idle')
  expect(chat.starts()).toBe(0)
  await goes(true)
  expect([chat.starts(), composer.voice.waits()]).toEqual([1, true])
  // They left before a word: it waits for them.
  await goes(false)
  expect(composer.voice.phase).toBe('idle')
  await goes(true)
  expect(chat.starts()).toBe(2)
  await act(async () => composer.voice.cancel())
  await goes(false)
  await goes(true)
  expect(chat.starts()).toBe(2)
})

test('in a chat thanks ends the talk and is no message, till the next answer', async () => {
  const chat = await small(false, true)
  await chat.draws('running')
  await chat.draws('idle')
  await chat.says('Thanks')
  expect([chat.prompts(), chat.starts(), composer.voice.phase]).toEqual([[], 1, 'idle'])
  await chat.draws('running')
  await chat.draws('idle')
  expect(chat.starts()).toBe(2)
})

const press = (key: string) =>
  act(async () => {
    const event = new page.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    document.body.dispatchEvent(event as never)
    return event.defaultPrevented
  })

test('over a question Escape drops what is said and refuses nothing; any other key shuts one that waits', async () => {
  const chat = await small(true)
  await chat.draws('running', true)
  await chat.hears('and what')
  await press('Escape')
  expect([composer.voice.phase, said]).toEqual(['idle', []])
  await chat.draws('running')
  await chat.draws('running', true)
  expect(composer.voice.waits()).toBe(true)
  await press('Shift')
  expect(composer.voice.waits()).toBe(true)
  await press('ArrowDown')
  expect(composer.voice.phase).toBe('idle')
})

test('a microphone that cannot be had is told once, not after each answer', async () => {
  const chat = await small(true)
  await chat.ends()
  for (const state of ['running', 'idle'] as const) await chat.draws(state)
  await chat.ends()
  expect([chat.starts(), fell]).toEqual([2, ['silent']])
  // Asked for by a press it is told again.
  await act(async () => composer.voice.start())
  await chat.ends()
  expect(fell).toEqual(['silent', 'silent'])
})

test('with the keyboard chosen it opens for a press alone, and sends nothing by itself', async () => {
  setPreference('talksBy', 'keyboard')
  const chat = await small(true)
  expect(chat.starts()).toBe(0)
  await act(async () => composer.voice.start())
  await act(async () => Bun.sleep(PAUSE_MS))
  expect(chat.types().at(-1)).toBe('voice.start')
})
