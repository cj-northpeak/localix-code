/**
 * Settings, Localix Wing: the one switch of the window over other apps (`wing/wing-on.ts`), off until
 * chosen and this device's; a section only where the host has a Wing. While it is on: what the
 * system does not let it do yet, its shortcuts, which Keyboard alone shows and changes, its button in the corner,
 * and whether thoughts for the project are kept. What else there is to set is the chat's own.
 */
import { SettingsSection } from '@localix-code/ui-kit'

import { setPreference, usePreferences } from '../lib/preferences.ts'
import { WingLeaves } from '../wing/wing-leaves.tsx'
import { switchWing, useWing } from '../wing/wing-on.ts'
import { Row, SwitchRow } from './daemon-rows.tsx'
import { askKeys } from './settings-at.ts'

/** What Keyboard's search finds its shortcuts by: the group they stand in. */
const KEYS = 'localix wing'

export function WingSection() {
  const wing = useWing()
  const { keepIdeas, wingCorner, wingFull } = usePreferences()
  if (wing === null) return null
  return (
    <SettingsSection>
      <SwitchRow
        name="Localix Wing"
        detail="A small window over the app you are in: fixes, translates, answers, fills in."
        on={wing.on}
        toggle={() => switchWing(!wing.on)}
      />
      {wing.on ? (
        <>
          <WingLeaves wing={wing} missing />
          <Row name="Shortcuts" open={() => askKeys(KEYS)} />
          <SwitchRow
            name="Shortcuts over full screen"
            detail="Turn off to leave the keys to a game or an app in full screen."
            on={wingFull}
            toggle={() => setPreference('wingFull', !wingFull)}
          />
          <SwitchRow
            name="Button in the corner"
            detail="Stays there while Wing is folded. Off, you see only an agent at work."
            on={wingCorner}
            toggle={() => setPreference('wingCorner', !wingCorner)}
          />
          <SwitchRow
            name="Keep ideas for the project"
            detail="A useful thought met in other apps goes into the project’s “ideas” folder."
            on={keepIdeas}
            toggle={() => setPreference('keepIdeas', !keepIdeas)}
          />
        </>
      ) : null}
    </SettingsSection>
  )
}
