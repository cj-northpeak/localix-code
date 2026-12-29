/**
 * The line between the app's own pages about the apps of the person's: a chat's agent asks Localix
 * Code's window, which serves every chat of this computer (`relay-host.ts`), and the page of the
 * window over other apps does it, since the hands, their questions and the chats' places are there. So a
 * call goes from the one to the other and its answer back, and the questions the hands put stand
 * in both. It is the channel every page of one origin has; what comes by it is read as it comes (S18).
 */
import {
  array,
  boolean,
  fields,
  literal,
  string,
  tagged,
  type Decoder,
} from '@localix-code/contracts'
import type { ToolOutput, WindowTool } from '@localix-code/runtime'
import type { HandsAskTold, PageChannel } from '@localix-code/ui'
import { pageChannel } from '@localix-code/ui'

type Input = Readonly<Record<string, unknown>>

/** What an agent asks of an app, and whose chat it is. */
export interface AppCall {
  readonly chat: string
  /** The chat's folder; empty, not known. */
  readonly folder: string
  /** The person has the chat before them in Localix Code's window, and it comes along with the app. */
  readonly seen: boolean
  readonly input: Input
}

type Said =
  | ({ readonly kind: 'call'; readonly id: string } & AppCall)
  | { readonly kind: 'done'; readonly id: string; readonly output: ToolOutput }
  | { readonly kind: 'asks'; readonly all: readonly HandsAskTold[] }
  | { readonly kind: 'word'; readonly ask: HandsAskTold; readonly is: boolean }
  /** A page of Localix Code's has begun, and hears what stands. */
  | { readonly kind: 'hello' }

const input: Decoder<Input> = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : null
const ask: Decoder<HandsAskTold> = fields({ chat: string, words: string, yes: string })
const images = array(fields({ data: string, mimeType: string }))
const output: Decoder<ToolOutput> = (value) => {
  const read = fields({ text: string, isError: boolean })(value)
  const pictures = images((value as { readonly images?: unknown } | null)?.images)
  return read && { ...read, ...(pictures === null ? {} : { images: pictures }) }
}
const said: Decoder<Said> = tagged<'kind', Said>('kind', {
  call: fields({
    kind: literal('call'),
    id: string,
    chat: string,
    folder: string,
    seen: boolean,
    input,
  }),
  done: fields({ kind: literal('done'), id: string, output }),
  asks: fields({ kind: literal('asks'), all: array(ask) }),
  word: fields({ kind: literal('word'), ask, is: boolean }),
  hello: fields({ kind: literal('hello') }),
})

const NAME = 'localix-apps'
/** What is half written goes by another (`followDraftWay`). */
export const DRAFTS = 'localix-drafts'

type Wire = Pick<PageChannel, 'say' | 'hear'>

let shared: Wire | undefined
/** This page's end of it. */
const wireOf = (): Wire => (shared ??= pageChannel(NAME))

type Hears = { readonly [K in Said['kind']]?: (what: Extract<Said, { kind: K }>) => void }

function hears(wire: Wire, heard: Hears): () => void {
  return wire.hear((message) => {
    const what = said(message)
    if (what !== null) (heard[what.kind] as ((what: Said) => void) | undefined)?.(what)
  })
}

/** localixd gives a call up after two minutes; the agent hears why a little before. */
const GIVEN_UP_MS = 110_000

const failed = (text: string): ToolOutput => ({ text, isError: true })

export interface AskingEnd {
  readonly call: (what: AppCall) => Promise<ToolOutput>
  readonly stop: () => void
}

/** The end of Localix Code's window: it asks, and `asks` hears the hands' questions that stand. */
export function appsAsked(
  asks: (all: readonly HandsAskTold[], answer: (ask: HandsAskTold, is: boolean) => void) => void,
  wire: Wire = wireOf(),
): AskingEnd {
  const page = Math.random().toString(36).slice(2, 10)
  const waiting = new Map<string, (output: ToolOutput) => void>()
  let calls = 0
  const say = (what: Said) => wire.say(what)
  const word = (about: HandsAskTold, is: boolean) => say({ kind: 'word', ask: about, is })
  const stop = hears(wire, {
    done: ({ id, output: given }) => waiting.get(id)?.(given),
    asks: ({ all }) => asks(all, word),
  })
  say({ kind: 'hello' })
  return {
    call: (what) =>
      new Promise((resolve) => {
        const id = `${page}-${(calls += 1)}`
        const end = (given: ToolOutput) => {
          clearTimeout(late)
          waiting.delete(id)
          resolve(given)
        }
        const late = setTimeout(() => end(failed('the app did not answer in time')), GIVEN_UP_MS)
        waiting.set(id, end)
        say({ kind: 'call', id, ...what })
      }),
    stop,
  }
}

export interface DoingEnd {
  /** Tells every window the questions that stand now. */
  readonly tell: () => void
  readonly stop: () => void
}

/** The end of the window over other apps: `tool` does what a chat's agent asks. */
export function appsDone(
  at: {
    readonly tool: (what: AppCall) => { readonly tool: WindowTool; readonly ends: () => void }
    readonly asks: () => readonly HandsAskTold[]
    readonly word: (ask: HandsAskTold, is: boolean) => void
  },
  wire: Wire = wireOf(),
): DoingEnd {
  const say = (what: Said) => wire.say(what)
  const tell = () => say({ kind: 'asks', all: at.asks() })
  const does = async (id: string, what: AppCall) => {
    const { tool, ends } = at.tool(what)
    try {
      say({ kind: 'done', id, output: await tool.call(what.input) })
    } catch (error) {
      say({ kind: 'done', id, output: failed(String(error)) })
    } finally {
      ends()
    }
  }
  const stop = hears(wire, {
    call: ({ id, ...what }) => void does(id, what),
    word: (what) => at.word(what.ask, what.is),
    hello: tell,
  })
  tell()
  return { tell, stop }
}
