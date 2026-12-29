/**
 * An app of the person's by its own picture, with how its talk stands in the corner of it: at work,
 * asking, done. The picture is asked of the shell once for each app; until it comes, and for an app
 * that has none, the first letter of its name stands there.
 */
import { useEffect, useState } from 'react'

import { Icon } from '../icons/icon.tsx'
import type { SpotPort } from './spot-port.ts'
import type { Spot } from './spot.ts'

export type Mark = 'spinner' | 'warn' | 'check'

const known = new Map<string, string>()

export const pictureOf = (app: string): string | null => known.get(app) ?? null
/** One that was written down: its app may not run now. */
export const knowPicture = (app: string, picture: string): void => void known.set(app, picture)

function usePicture(app: Spot['app'], desk: number | null, port: SpotPort): string | null {
  const [picture, setPicture] = useState(known.get(app.id) ?? null)
  useEffect(() => {
    if (picture !== null || desk === null) return undefined
    let left = false
    port.icon(desk).then(
      (came) => {
        known.set(app.id, came)
        if (!left) setPicture(came)
      },
      (error: unknown) => port.warn(`the app has no picture: ${String(error)}`),
    )
    return () => {
      left = true
    }
  }, [app.id, desk, port, picture])
  return picture
}

export function AppIcon(props: {
  readonly app: Spot['app']
  /** The hold on its window; null, there is none now. */
  readonly desk: number | null
  readonly port: SpotPort
  readonly mark?: Mark | null
}) {
  const { app, desk, port, mark = null } = props
  const picture = usePicture(app, desk, port)
  return (
    <span className="lx-app-icon" aria-hidden="true">
      {picture === null ? (
        <span className="lx-app-letter">{app.name.slice(0, 1)}</span>
      ) : (
        <img src={picture} alt="" draggable={false} />
      )}
      {mark === null ? null : (
        <span className="lx-app-mark" data-mark={mark}>
          {mark === 'spinner' ? <span className="lx-spinner" /> : <Icon name={mark} size={10} />}
        </span>
      )}
    </span>
  )
}
