/**
 * While the host sets up localixd (installs, updates or starts it), how far it is: the page the Mac
 * has for the same (`first-run/engine-page.tsx`), its parts by the host's `setup` signal; null when
 * nothing is being set up.
 */
import type { EngineStep } from '@localix-code/contracts'
import { useEffect, useState } from 'react'

import { listenTo } from '../composer/signals.ts'
import { ENGINE_COMES, EnginePage } from '../first-run/engine-page.tsx'
import { partsAt } from '../first-run/engine-parts.ts'
import { useHost } from '../host.tsx'

/** The host's current setup step; null while none runs. */
export function useSetupStep(): EngineStep | null {
  const host = useHost()
  const [step, setStep] = useState<EngineStep | null>(null)
  useEffect(() => listenTo(host, { setup: (signal) => setStep(signal.step) }), [host])
  return step
}

export const SetupProgress = ({ step }: { readonly step: EngineStep }) => (
  <EnginePage {...ENGINE_COMES} parts={partsAt(step)} />
)
