/**
 * What the ui knows of speaking: the languages the computer hears, as it says them, and who can
 * record here. A host whose page is given no microphone says so in its slots (`Slots.microphone`),
 * and the computer records in its place; where neither can, nothing of voice shows.
 */
import type { VoiceSource, VoiceView } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { createContext, useContext, useMemo } from 'react'

import { useSlots } from '../slots.tsx'

export interface VoiceHere {
  readonly view: VoiceView
  readonly source: VoiceSource
}

const VoiceContext = createContext<VoiceHere | null>(null)

export function VoiceProvider(props: {
  readonly view: VoiceView | null
  readonly children: ReactNode
}) {
  const { view, children } = props
  const { microphone } = useSlots()
  const here = useMemo((): VoiceHere | null => {
    if (view === null) return null
    if (microphone !== 'computer') return { view, source: 'client' }
    return view.microphone ? { view, source: 'machine' } : null
  }, [view, microphone])
  return <VoiceContext.Provider value={here}>{children}</VoiceContext.Provider>
}

/** Null where a message cannot be spoken. */
export const useVoice = (): VoiceHere | null => useContext(VoiceContext)
