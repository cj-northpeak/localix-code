/**
 * What the window over other apps writes down of its sessions, to go on with them once it was started
 * again: which they are, their folders, what was asked last and in which app, with its picture. Nothing
 * of what an app showed is among it; all that was said is the agent's own, which localixd opens again.
 */
import { sessionId } from '@localix-code/contracts'

import { knowPicture, pictureOf } from './app-icon.tsx'
import type { KeptTalk } from './spot-kept.ts'
import type { SpotPort } from './spot-port.ts'

interface Shelved {
  /** The last one first. */
  readonly talks: readonly KeptTalk[]
  /** One made ahead that nothing was asked in. */
  readonly spare: string | null
}

type Fields = Readonly<Record<string, unknown>>

const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? (value as Fields) : {}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const orNull = (value: unknown): string | null => (typeof value === 'string' ? value : null)

function talkOf(value: unknown): KeptTalk | null {
  const { id, title, app, picture, project, folder, left } = fieldsOf(value)
  const session = sessionId(text(id))
  const { id: at, name } = fieldsOf(app)
  if (session === null || text(folder) === '' || text(name) === '') return null
  if (typeof picture === 'string') knowPicture(text(at), picture)
  return {
    session,
    asked: 'own',
    look: null,
    app: { id: text(at), name: text(name) },
    title: text(title),
    of: { project: orNull(project), folder: text(folder) },
    left: typeof left === 'number' ? left : 0,
  }
}

const written = ({ session, title, app, of, left }: KeptTalk): Fields => ({
  id: session,
  title,
  app,
  picture: pictureOf(app.id),
  ...of,
  left,
})

function parsed(kept: string): Fields {
  try {
    return fieldsOf(JSON.parse(kept))
  } catch {
    return {}
  }
}

export class SpotShelf {
  private last: string | null

  constructor(private readonly place: SpotPort['shelf']) {
    this.last = place.read()
  }

  /** What was there as the window was started. */
  read(): Shelved {
    const { talks, spare } = parsed(this.last ?? '{}')
    const all = Array.isArray(talks) ? talks.map(talkOf) : []
    return { talks: all.filter((talk) => talk !== null), spare: orNull(spare) }
  }

  write({ talks, spare }: Shelved): void {
    // One with words that were not sent has nothing to go back to.
    const said = talks.filter(({ title }) => title !== '')
    const next = JSON.stringify({ talks: said.map(written), spare })
    if (next === this.last) return
    this.last = next
    this.place.write(next)
  }
}
