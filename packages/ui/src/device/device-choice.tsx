/**
 * Open a Device, a device's tab before it is one's (TERM-183), on the screen every choice of a start
 * stands on: the computer's devices, those that run first, each opened with one press, and under
 * them the devices that can be made here. A search stands over them once there are more than a few.
 * One pressed there goes its whole way on this page (`device-making-page.tsx`).
 */
import type { Device, Devices, MadeSystem } from '@localix-code/contracts'
import { MADE_SYSTEMS } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { useState } from 'react'

import { SearchField } from '../controls/fields.tsx'
import { SkeletonRows } from '../controls/skeleton.tsx'
import { shareOf } from '../first-run/start-parts.ts'
import { StartRow } from '../first-run/start-row.tsx'
import { MachineWait } from '../home/machine-wait.tsx'
import { matchesQuery } from '../lib/paths.ts'
import { problemOf } from './device-list.ts'
import { aboutOf, glyphOf, inOrder, NEW } from './device-words.tsx'
import type { Making, MakingWays } from './device-making.ts'
import { setupOf, useMaking } from './device-making.ts'
import { MakingPage } from './device-making-page.tsx'
import { DevicePage } from './device-page.tsx'
import { setupParts } from './device-parts.ts'
import { Downloading } from './device-said.tsx'
import type { DevicesPort } from './devices-port.ts'

/** From how many devices the list offers its search. */
const SEARCH_FROM = 9

const NO_DEVICES: readonly Device[] = []

/** What a system's row says while its first device is on its way: how much of what it needs came, or
 *  that it stopped. */
function underWay(devices: Devices, all: readonly Making[], os: MadeSystem): string | null {
  const setup = setupOf(devices, os)
  if (setup?.running === true)
    return `Setting up, ${String(Math.round(shareOf(setupParts(setup)) * 100))}%`
  const making = all.find((each) => each.os === os)
  if (making === undefined) return null
  return making.why === null ? 'On its way' : 'The setup stopped'
}

function Rows(props: { readonly label: string; readonly children: readonly ReactNode[] }) {
  return props.children.length === 0 ? null : (
    <div className="lx-begin-agents" role="group" aria-label={props.label}>
      {props.children}
    </div>
  )
}

function Listed(props: {
  readonly devices: Devices
  readonly choose: (id: string) => void
  readonly ways: MakingWays
}) {
  const all = 'devices' in props.devices ? props.devices.devices : NO_DEVICES
  const [query, setQuery] = useState('')
  const devices = inOrder(all).filter((device) => matchesQuery(query, device.name, aboutOf(device)))
  const systems = MADE_SYSTEMS.filter((os) => matchesQuery(query, NEW[os].name))
  return (
    <DevicePage>
      {all.length >= SEARCH_FROM ? (
        <SearchField query={query} set={setQuery} label="Search devices" />
      ) : null}
      <Rows label="Devices">
        {devices.map((device) => (
          <StartRow
            key={device.id}
            mark={glyphOf(device.os, 24)}
            name={device.name}
            about={aboutOf(device, problemOf(props.devices, device.id))}
            onClick={() => props.choose(device.id)}
          />
        ))}
      </Rows>
      <Rows label="New device">
        {systems.map((os) => (
          <StartRow
            key={os}
            mark={glyphOf(os, 24)}
            name={NEW[os].name}
            about={underWay(props.devices, props.ways.all, os) ?? NEW[os].about}
            onClick={() => props.ways.make(os)}
          />
        ))}
      </Rows>
      {devices.length + systems.length === 0 ? (
        <p className="lx-begin-lead">No device matches.</p>
      ) : null}
    </DevicePage>
  )
}

export function DeviceChoice(props: {
  readonly port: DevicesPort
  /** The computer's devices, none yet where the program that runs them is not here; null until it
   *  first answered. */
  readonly devices: Extract<Devices, { kind: 'here' | 'missing' | 'coming' }> | null
  readonly choose: (id: string) => void
}) {
  const { devices, choose } = props
  const ways = useMaking(props.port, { made: choose })
  if (devices === null)
    return (
      <DevicePage>
        <MachineWait>
          <SkeletonRows count={4} />
        </MachineWait>
      </DevicePage>
    )
  const making = ways.all.find(({ start, away }) => start === null && !away)
  if (making !== undefined) return <MakingPage {...{ making, devices, ways }} />
  if ('received' in devices) return <Downloading {...devices} />
  return <Listed devices={devices} {...{ choose, ways }} />
}
