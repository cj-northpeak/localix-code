/**
 * Settings, General, Other Apps: the one switch of the text of other apps (`write/write-on.ts`),
 * off until chosen and this device's, drawn only where the host has a way there. While it is on, a
 * row leads to its shortcuts, which Keyboard alone shows and changes, and one asks for the system's
 * leave to read other apps while that is missing: given in the system's own settings, it is looked
 * for as the window comes back in front. The leave to see the screen is asked at the first reply.
 */
import { SettingsRow, SettingsSection } from '@localix-code/ui-kit'
import { useEffect } from 'react'

import { Button } from '../controls/button.tsx'
import { useCoarse } from '../lib/screen.ts'
import { allowWrite, lookAgain, switchWrite, useWrite } from '../write/write-on.ts'
import { Row, SwitchRow } from './daemon-rows.tsx'
import { askKeys } from './settings-at.ts'

/** What Keyboard's search finds the shortcuts by: their titles end so, and no other's does. */
const KEYS = 'in any app'

function ReadsRow() {
  useEffect(() => {
    const look = () => void lookAgain()
    window.addEventListener('focus', look)
    return () => window.removeEventListener('focus', look)
  }, [])
  return (
    <SettingsRow
      label="Access to other apps"
      hint="The system has to let Localix Code read the text and put the answer there."
      inline
    >
      <Button onClick={() => allowWrite('reads')}>Allow…</Button>
    </SettingsRow>
  )
}

export function OtherApps() {
  const write = useWrite()
  // Under a finger Settings has no Keyboard to lead to.
  const touch = useCoarse()
  if (write === null) return null
  const { on, there } = write
  return (
    <SettingsSection title="Other Apps">
      <SwitchRow
        name="Fix and reply in any app"
        detail="Corrects, translates or continues your text, or suggests a reply."
        on={on}
        toggle={() => switchWrite(!on)}
      />
      {on && !there.reads ? <ReadsRow /> : null}
      {on && !touch ? <Row name="Shortcuts" open={() => askKeys(KEYS)} /> : null}
    </SettingsSection>
  )
}
