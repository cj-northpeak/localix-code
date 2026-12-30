/**
 * Whether a place is in front of the person: its window has the keys, and it is drawn there, neither behind a
 * document's tab nor under a dialog. A voice nobody asked for is listened to only there.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

import { atPage, followAtPage } from '../lib/at-page.ts'
import { dialogOver } from '../lib/dialog-over.ts'

/** What a person does last before a dialog comes or goes. */
const ACTS = ['click', 'keyup'] as const

function follow(turned: () => void): () => void {
  // Once what they did has been drawn.
  const later = () => void setTimeout(turned)
  for (const act of ACTS) document.addEventListener(act, later)
  const stop = followAtPage(turned)
  return () => {
    for (const act of ACTS) document.removeEventListener(act, later)
    stop()
  }
}

/** Hidden, it takes no room at all. */
function useDrawn(place: Element | null): boolean {
  const [drawn, setDrawn] = useState(true)
  useEffect(() => {
    if (place === null || typeof ResizeObserver !== 'function') return undefined
    const sizes = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setDrawn(entry.contentRect.width > 0)
    })
    sizes.observe(place)
    return () => sizes.disconnect()
  }, [place])
  return drawn
}

/** The window over other apps is out of sight while Localix Code is in front. */
const isSeen = (): boolean => typeof document === 'undefined' || !document.hidden

/** `over`: the place is over other apps, and in front of them all without the keys, but for who is `aside`, at
 *  something in the app under it. */
export function useInFront(place: Element | null, over: boolean, aside: boolean): boolean {
  const isFree = useCallback(() => place === null || !dialogOver(place), [place])
  const free = useSyncExternalStore(follow, isFree)
  const has = useSyncExternalStore(follow, atPage)
  const seen = useSyncExternalStore(follow, isSeen)
  const drawn = useDrawn(place)
  return free && (over ? seen && (has || !aside) : has && drawn)
}
