/**
 * Localix Wing as Localix Code's own window has it, over the shell's commands and events
 * (`src-tauri/src/platform/macos/wing`): the person's switch, how Wing stands, what is open here, and
 * a text that goes on in a chat here. Wing's own page is `tauri-spot.ts`. What the shell tells is
 * parsed here (S18); what cannot be read is said to the log and dropped.
 */
import { boolean, fields, orNull, string } from '@localix-code/contracts'
import type { Decoder } from '@localix-code/contracts'
import type { WingPort, WingThere } from '@localix-code/ui'

import type { ShellCalls } from './port.ts'
import { hearUntil } from './tauri-hear.ts'

const there: Decoder<WingThere> = fields({
  runs: boolean,
  reads: boolean,
  sees: boolean,
  left: boolean,
})

export function tauriWing(shell: ShellCalls, warn: (text: string) => void): WingPort {
  const failed = (what: string) => (error: unknown) => warn(`${what}: ${String(error)}`)
  /** Asks the shell for `command`, saying in the log what did not go. */
  const ask = (command: string, args?: Readonly<Record<string, unknown>>): void =>
    void shell.invoke(command, args).catch(failed(command))
  /** How Wing stands, as the shell `said` it; null for none, or what cannot be read. */
  const stands = (said: unknown): WingThere | null => {
    const read = orNull(there)(said)
    if (read === null && said !== null) warn('how Localix Wing stands could not be read')
    return read
  }
  /** Hears the shell's event `name`, until the returned call. */
  const hears = (name: string, heard: (payload: unknown) => void) =>
    hearUntil<unknown>((each) => shell.listen(name, each), heard, failed(name))
  /** What Wing sent waits in the shell for the page that comes for it: what started this app was sent
   *  before any page was there. */
  const comesFor = (what: 'chat' | 'chosen', heard: (text: string) => void) => {
    const come = async () => {
      const text = orNull(string)(await shell.invoke(`wing_${what}`))
      if (text !== null) heard(text)
    }
    const comes = () => void come().catch(failed(`wing_${what}`))
    comes()
    return hears(`wing://${what}`, comes)
  }
  return {
    there: async () => stands(await shell.invoke('wing_there')),
    hear: (heard) =>
      hears('wing://there', (payload) => {
        const told = stands(payload)
        if (told !== null) heard(told)
      }),
    on: (on) => ask('wing_on', { on }),
    open: () => ask('wing_open'),
    look: () => ask('wing_look'),
    allow: (what) => ask('wing_allow', { what }),
    now: (now) => ask('wing_now', { now }),
    looks: (looks) => ask('wing_looks', { looks }),
    chosen: (heard) => comesFor('chosen', heard),
    chats: (heard) => comesFor('chat', heard),
  }
}
