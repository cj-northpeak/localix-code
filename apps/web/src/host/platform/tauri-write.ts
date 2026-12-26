/**
 * The text of other apps over the shell's commands and events (`src-tauri/src/anywhere`, the
 * capability `write`): one implementation for the window's part and the card's own window. What
 * the shell tells is parsed here (S18); what cannot be read is said to the log and dropped, and a
 * question the shell did not take is told to the card with why, so it never waits for nothing.
 */
import {
  array,
  boolean,
  fields,
  literal,
  oneOf,
  orNull,
  string,
  tagged,
} from '@localix-code/contracts'
import type { Decoder } from '@localix-code/contracts'
import type {
  WriteEvent,
  WritePiece,
  WritePort,
  WritePut,
  WriteThere,
  WriteTold,
} from '@localix-code/ui'
import { WRITE_MODES, WRITE_REFUSALS, WRITE_UNASKED } from '@localix-code/ui'

import type { ShellCalls } from './port.ts'
import { hearUntil } from './tauri-hear.ts'

const piece: Decoder<WritePiece> = fields({ typed: string, put: string })
const replies = array(string)

const event: Decoder<WriteEvent> = tagged<'kind', WriteEvent>('kind', {
  part: fields({ kind: literal('part'), text: string }),
  replies: fields({ kind: literal('replies'), replies }),
  does: fields({ kind: literal('does'), what: string }),
  corrected: fields({ kind: literal('corrected'), pieces: array(piece) }),
  translated: fields({ kind: literal('translated'), text: string }),
  replied: fields({ kind: literal('replied'), replies }),
  problem: fields({ kind: literal('problem'), why: string, localixd: boolean }),
})

const put: Decoder<WritePut> = tagged<'kind', WritePut>('kind', {
  done: fields({ kind: literal('done') }),
  copied: fields({ kind: literal('copied'), why: string }),
})

const there: Decoder<WriteThere> = fields({ reads: boolean, sees: boolean })
const chat = fields({ text: string })

const opened = fields({ text: string, app: string, mode: oneOf(WRITE_MODES) })
const refused = fields({ why: oneOf(WRITE_REFUSALS) })

/** Each event of the card, read into what the card is told; null for one that cannot be read. */
const TOLD: {
  readonly [K in Exclude<WriteTold['kind'], 'unasked'>]: (payload: unknown) => WriteTold | null
} = {
  opened: (payload) => {
    const read = opened(payload)
    return read && { kind: 'opened', ...read }
  },
  refused: (payload) => {
    const read = refused(payload)
    return read && { kind: 'refused', ...read }
  },
  left: () => ({ kind: 'left' }),
  back: () => ({ kind: 'back' }),
  closed: () => ({ kind: 'closed' }),
  heard: (payload) => {
    const read = event(payload)
    return read && { kind: 'heard', event: read }
  },
}

const unasked = oneOf(WRITE_UNASKED)

export function tauriWrite(shell: ShellCalls, warn: (text: string) => void): WritePort {
  const failed = (what: string) => (error: unknown) => warn(`${what}: ${String(error)}`)
  /** Asks the shell for `command`, saying in the log what did not go. */
  const ask = (command: string, args?: Readonly<Record<string, unknown>>): void =>
    void shell.invoke(command, args).catch(failed(command))
  /** Hears the event `name`, each payload read by `read`. */
  const hear = <T>(
    name: string,
    read: (payload: unknown) => T | null,
    heard: (told: T) => void,
  ): (() => void) =>
    hearUntil<unknown>(
      (each) => shell.listen(`write://${name}`, each),
      (payload) => {
        const told = read(payload)
        if (told === null) warn(`write://${name} could not be read`)
        else heard(told)
      },
      failed(`write://${name}`),
    )
  const cards = new Set<(told: WriteTold) => void>()
  /** A question of the card's: one the shell did not take has no answer to come, and says why. */
  const question = (command: string, args: Readonly<Record<string, unknown>>) =>
    void shell.invoke(command, args).catch((error: unknown) => {
      failed(command)(error)
      for (const heard of cards) heard({ kind: 'unasked', why: unasked(error) ?? 'silent' })
    })
  const allow = (what: string) => ask('write_allow', { what })
  return {
    there: async () => {
      const said = await shell.invoke('write_there')
      const read = orNull(there)(said)
      if (read === null && said !== null) warn('what the system allows could not be read')
      return read
    },
    on: (on, asked) => ask('write_on', { on, asked }),
    allow,
    now: (now) => ask('write_now', { now }),
    chats: (heard) => hear('chat', chat, ({ text }) => heard(text)),
    card: {
      hear: (heard) => {
        cards.add(heard)
        const stops = Object.entries(TOLD).map(([name, read]) => hear(name, read, heard))
        return () => {
          cards.delete(heard)
          for (const stop of stops) stop()
        }
      },
      ask: (work, text, picture) => question('write_ask', { work, text, picture }),
      change: (work, wish) => question('write_change', { work, wish }),
      stop: () => ask('write_stop'),
      leave: () => ask('write_leave'),
      put: async (text, how) => {
        const read = put(await shell.invoke('write_put', { text, how }))
        if (read === null) throw new Error('write_put could not be read')
        return read
      },
      size: (size) => ask('write_size', { ...size }),
      chat: (text) => ask('write_chat', { text }),
      allow,
    },
  }
}
