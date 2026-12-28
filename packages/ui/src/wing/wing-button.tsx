/**
 * The door to Localix Wing at the side's foot, right of the account: a press opens its window over
 * the app in front. The first one, while Wing may not read other apps yet, asks for all it needs in
 * the ui's one dialog: the system's two leaves and the keys that open it from then on. Cancel leaves
 * Wing as it was. Nothing where the host has no Wing (`wing-on.ts`).
 */
import { useState } from 'react'

import { IconButton } from '../controls/button.tsx'
import { Dialog } from '../controls/dialog.tsx'
import { OneKey } from '../home/one-key.tsx'
import { withKeys } from '../workspace/keys.ts'
import { WingLeaves } from './wing-leaves.tsx'
import { openWing, switchWing, useWing } from './wing-on.ts'

const OPEN = 'Open Wing'

export function WingButton() {
  const wing = useWing()
  /** The first steps are up, and whether Wing was on before them. */
  const [steps, setSteps] = useState<{ readonly was: boolean } | null>(null)
  if (wing === null) return null
  const press = () => {
    if (wing.there.reads) return openWing()
    setSteps({ was: wing.on })
    // Only Wing itself can ask the system for its leaves, so it is started for them.
    switchWing(true)
  }
  const cancel = () => {
    if (steps?.was === false) switchWing(false)
    setSteps(null)
  }
  return (
    <>
      <IconButton
        icon="wing"
        label={OPEN}
        title={wing.on ? withKeys(OPEN, 'open-wing') : OPEN}
        onClick={press}
      />
      <Dialog
        open={steps !== null}
        tone="neutral"
        icon="wing"
        title="Localix Wing"
        detail="Your agent, in any Mac app: a small window that fixes, translates, answers and fills in, and knows the project you have open."
        body={
          <div className="lx-settings-rows">
            <WingLeaves wing={wing} />
            <OneKey id="open-wing" />
          </div>
        }
        yes={OPEN}
        off={!wing.there.reads}
        onYes={() => {
          setSteps(null)
          openWing()
        }}
        onClose={cancel}
      />
    </>
  )
}
