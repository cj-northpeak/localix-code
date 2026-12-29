/**
 * What of an app a message takes, in a few words for the window's first line: what the person has
 * chosen there, as a line chosen in an open file is, else what they have before them. Pure.
 */
import type { ContextRef } from '@localix-code/contracts'

import { basename } from '../lib/paths.ts'
import type { Look } from './spot-port.ts'

export interface Scope {
  readonly says: string
  /** The person chose it; else it is only what the window shows. */
  readonly chosen: boolean
}

/** More of a text than the line has room for. */
const SHOWN = 80

const counted = (many: number, of: string): string => `${many} ${of}${many === 1 ? '' : 's'}`

const picked = (says: string): Scope => ({ says, chosen: true })

/** What parts an app's name from the rest of its window's title. */
const PARTS = [' — ', ' – ', ' - ', ': ', ' · ', ' | ']

/** The window's title without the app's own name at either end: it stands before it in the line. */
function titled(title: string, app: string): string {
  if (title === app) return ''
  const named = PARTS.flatMap((part) => {
    if (title.startsWith(app + part)) return title.slice(app.length + part.length)
    return title.endsWith(part + app) ? title.slice(0, -(app.length + part.length)) : []
  })
  return named[0] ?? title
}

export function scopeOf({ spot }: Look): Scope {
  const { app, chosen, window } = spot
  const [file] = chosen.files
  if (file !== undefined)
    return picked(chosen.files.length === 1 ? basename(file) : counted(chosen.files.length, 'file'))
  const lines = chosen.text.split('\n').filter((line) => line.trim() !== '')
  const [first] = lines
  if (first !== undefined)
    return picked(
      lines.length > 1 ? counted(lines.length, 'line') : `“${first.trim().slice(0, SHOWN)}”`,
    )
  if (chosen.rows > 1) return picked(counted(chosen.rows, 'row'))
  return {
    says: window.file === null ? titled(window.title, app.name) : basename(window.file),
    chosen: false,
  }
}

const labelOf = ({ spot }: Look): string =>
  spot.window.title === '' ? spot.app.name : `${spot.app.name}: ${spot.window.title}`

/** The chip that stands for the app in a message; `at`: what its text is asked for by. */
export const chipOf = (look: Look, at: string): ContextRef => ({
  kind: 'view',
  at,
  label: labelOf(look),
})

/** The names a person may say of it: the app, what it shows, and the control they are in. */
export const namesIn = (look: Look): readonly string[] => {
  const { app, window, path } = look.spot
  return [
    app.name,
    titled(window.title, app.name),
    ...(window.file === null ? [] : [basename(window.file)]),
    ...path.map(({ name }) => name),
  ]
}

/** Whether the person has a text there, or has chosen something. */
export const hasSomething = ({ text, spot: { chosen } }: Look): boolean =>
  text !== '' || chosen.text !== '' || chosen.files.length > 0 || chosen.rows > 0
