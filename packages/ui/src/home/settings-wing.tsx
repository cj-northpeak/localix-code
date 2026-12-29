/**
 * Settings, Localix Wing: the one switch of the window over other apps (`wing/wing-on.ts`), off until
 * chosen and this device's; a section only where the host has a Wing. While it is on: what the
 * system does not let it do yet, the shortcut that opens it, which Keyboard alone shows and changes,
 * the model that answers there, the open chat's own until another is chosen, and whether thoughts for
 * the project are kept.
 */
import { SettingsRow, SettingsSection } from '@localix-code/ui-kit'

import { useAgents } from '../agents-context.tsx'
import { catalogOf } from '../composer/model/model-catalog.ts'
import { Button } from '../controls/button.tsx'
import { Menu } from '../controls/menu.tsx'
import { setPreference, usePreferences } from '../lib/preferences.ts'
import { WingLeaves } from '../wing/wing-leaves.tsx'
import { switchWing, useWing } from '../wing/wing-on.ts'
import { Row, SwitchRow } from './daemon-rows.tsx'
import { askKeys } from './settings-at.ts'

/** What Keyboard's search finds the shortcut by: its title, and no other's. */
const KEYS = 'open wing'

/** The menu's first row: no model of its own. */
const SAME = 'same'
const SAME_WORDS = 'Same as the open chat'

function ModelRow() {
  const { wingModel } = usePreferences()
  const { draftModel, harnesses } = useAgents()
  const { entries } = catalogOf(draftModel, harnesses, null)
  const pick = (id: string) => {
    const entry = entries.find(({ value }) => value === id)
    const model =
      entry === undefined || draftModel === null
        ? null
        : {
            harness: entry.tab.id,
            option: draftModel.id,
            value: entry.value,
            name: entry.short,
            level: null,
          }
    setPreference('wingModel', model)
  }
  return (
    <SettingsRow label="Model" hint="A quick one answers sooner." inline>
      <Menu
        label="Model"
        filter="Find a model"
        align="end"
        fixed
        entries={[
          { id: SAME, label: SAME_WORDS, checked: wingModel === null },
          ...entries.map(({ value, name, tab }) => ({
            id: value,
            label: name,
            group: tab.name,
            disabled: !tab.available,
            checked: value === wingModel?.value,
          })),
        ]}
        pick={({ id }) => pick(id)}
        trigger={(trigger) => (
          <Button {...trigger} trail="chevron-down">
            {wingModel?.name ?? SAME_WORDS}
          </Button>
        )}
      />
    </SettingsRow>
  )
}

export function WingSection() {
  const wing = useWing()
  const { keepIdeas } = usePreferences()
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
          {wing.there.runs ? <WingLeaves wing={wing} missing /> : null}
          <Row name="Shortcut" open={() => askKeys(KEYS)} />
          <ModelRow />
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
