/**
 * The page of the window over other apps, drawn into its root: the window (`spot-window.tsx`) in
 * the scope every part of the ui stands in, over the page's own store. What it posts goes by its
 * talk, which knows what was asked where.
 */
import { StrictMode, useMemo, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'

import type { UiHost } from '../host.tsx'
import type { PageStore } from '../page/store.ts'
import { UiScope } from '../scope.tsx'
import type { Slots } from '../slots.tsx'
import type { SpotPort } from './spot-port.ts'
import type { SpotTalk } from './spot-talk.ts'
import { SpotWindow } from './spot-window.tsx'

interface SpotParts {
  readonly store: PageStore
  readonly talk: SpotTalk
  readonly port: SpotPort
}

const SLOTS: Slots = { pickerOverComposer: true }

function SpotPage({ store, talk, port }: SpotParts) {
  const { view } = useSyncExternalStore(store.subscribe, store.snapshot)
  const host = useMemo<UiHost>(() => ({ ...store.host, post: talk.post }), [store, talk])
  return (
    <UiScope state={view} host={host} place="sidebar" slots={SLOTS}>
      <SpotWindow talk={talk} port={port} view={view} />
    </UiScope>
  )
}

/** Draws it until the returned call. */
export function mountSpot(root: HTMLElement, parts: SpotParts): () => void {
  const at = createRoot(root)
  at.render(
    <StrictMode>
      <SpotPage {...parts} />
    </StrictMode>,
  )
  return () => at.unmount()
}
