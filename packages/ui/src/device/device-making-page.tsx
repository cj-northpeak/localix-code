/**
 * A new device on its way (TERM-200), on the screen every step of a start stands on: first what its
 * system needs and how much of it there is, asked once; then the ring, with each part under it and its
 * bytes; then the device itself. What only the person can do has its button here, and so has a stop, with
 * why. It is one page for the first device and for a system whose parts went missing later.
 */
import type { Devices, DeviceSetup, SetupAct } from '@localix-code/contracts'
import type { ReactNode } from 'react'

import { Button, LinkButton } from '../controls/button.tsx'
import { Parts, useStopped } from '../first-run/agent-coming.tsx'
import { FirstHint } from '../first-run/first-parts.tsx'
import type { StartPart } from '../first-run/start-parts.ts'
import { shareOf } from '../first-run/start-parts.ts'
import { StartRing } from '../first-run/start-ring.tsx'
import { StartScreen } from '../first-run/start-screen.tsx'
import { sizeOf } from '../home/machine-section.tsx'
import type { Making, MakingWays } from './device-making.ts'
import { setupOf } from './device-making.ts'
import { devicePart, personStep, setupParts } from './device-parts.ts'
import { glyphOf, NEW } from './device-words.tsx'

/** The terms the person's yes accepts, each to be read. */
function Terms({ licenses }: Pick<DeviceSetup, 'licenses'>) {
  return licenses.length === 0 ? null : (
    <FirstHint>
      By setting it up you accept the{' '}
      {licenses.map(({ name, url }, at) => (
        <span key={url}>
          {at === 0 ? '' : at === licenses.length - 1 ? ' and ' : ', '}
          <a
            className="lx-link-button"
            href={url}
            target="_blank"
            rel="noreferrer"
            data-lx-asked=""
          >
            {name}
          </a>
        </span>
      ))}
      .
    </FirstHint>
  )
}

/** What will come and how much of it, and the one button that says yes. */
function Asks(props: {
  readonly making: Making
  readonly setup: DeviceSetup
  readonly ways: MakingWays
}) {
  const { making, setup, ways } = props
  const { one, system } = NEW[making.os]
  const much = setup.download === null || setup.download === 0 ? null : sizeOf(setup.download)
  const brings =
    personStep(setup)?.said ??
    (much === null
      ? 'Localix Code brings it, only this once.'
      : `Localix Code downloads it, ${much}, only this once.`)
  return (
    <StartScreen
      at="devices"
      order={1}
      head={{ back: () => ways.leave(making) }}
      still
      title={`Set Up ${system}`}
      lead={`This is what ${one} needs on this computer. ${brings}`}
      foot={
        <>
          <Terms licenses={setup.licenses} />
          <Button look="ink" block onClick={() => ways.approve(making)}>
            Set Up
          </Button>
        </>
      }
    >
      <Parts parts={setupParts(setup)} />
    </StartScreen>
  )
}

interface Words {
  readonly title: string
  readonly lead: string
}

function wordsOf(making: Making, person: string | null): Words {
  const { system, yours } = NEW[making.os]
  const sets = making.brought || making.at === 'look'
  if (making.why !== null)
    return {
      title:
        making.at === 'make' && making.start === null
          ? `${yours} Was Not Made`
          : 'The Setup Stopped',
      lead: making.why,
    }
  if (person !== null) return { title: `Setting Up ${system}`, lead: person }
  return sets
    ? { title: `Setting Up ${system}`, lead: 'It takes a few minutes, only this once.' }
    : { title: `Making ${yours}`, lead: 'It opens here once it is ready.' }
}

/** The button of what only the person can do: a page of the maker's, or the computer's own dialog. */
function ActButton({ act, again }: { readonly act: SetupAct; readonly again: () => void }) {
  return act.url === null ? (
    <Button look="ink" block onClick={again}>
      {act.label}
    </Button>
  ) : (
    <LinkButton look="ink" block asked href={act.url}>
      {act.label}
    </LinkButton>
  )
}

/** The parts of one under way: its system's, then the device; none where nothing had to come. */
function partsOf(making: Making, setup: DeviceSetup | null): readonly StartPart[] {
  if (!making.brought || setup === null) return []
  const name = making.start ?? NEW[making.os].yours
  const at = making.at === 'make' ? (making.why === null ? 'running' : 'stopped') : 'waiting'
  return [...setupParts(setup), devicePart(name, at)]
}

const programShare = (program: Extract<Devices, { kind: 'coming' }> | null): number | null =>
  program === null || !program.size ? null : program.received / program.size

function Goes(props: {
  readonly making: Making
  readonly setup: DeviceSetup | null
  /** The program that runs devices, while it is on its way. */
  readonly program: Extract<Devices, { kind: 'coming' }> | null
  readonly ways: MakingWays
}) {
  const { making, setup, program, ways } = props
  const parts = partsOf(making, setup)
  const step = personStep(setup)
  const waits = making.why === null && making.at === 'setup' ? step : null
  const { title, lead } = wordsOf(making, waits?.said ?? null)
  const stopped = making.why !== null
  // A step a person has yet to do is what a stop is mended by, where there is one.
  const act = stopped || waits !== null ? (step?.act ?? null) : null
  useStopped(making.why)
  const foot: ReactNode =
    act === null ? (
      stopped ? (
        <Button look="ink" block onClick={() => ways.again(making)}>
          Try Again
        </Button>
      ) : (
        <FirstHint>You can leave. This goes on by itself.</FirstHint>
      )
    ) : (
      <ActButton act={act} again={() => ways.again(making)} />
    )
  return (
    <StartScreen
      at="making"
      order={2}
      head={{ back: () => ways.leave(making) }}
      moment
      still
      mark={
        <StartRing
          share={parts.length === 0 ? programShare(program) : shareOf(parts)}
          label={title}
          stopped={stopped}
          waits={!stopped && parts.length > 0 && !parts.some((part) => part.runs)}
        >
          {glyphOf(making.os, 40)}
        </StartRing>
      }
      title={title}
      lead={lead}
      foot={foot}
    >
      {parts.length === 0 ? null : <Parts parts={parts} />}
    </StartScreen>
  )
}

export function MakingPage(props: {
  readonly making: Making
  /** The computer's devices, with what each system needs, as last told. */
  readonly devices: Devices | null
  readonly ways: MakingWays
}) {
  const { making, devices, ways } = props
  const setup = setupOf(devices, making.os)
  const program = devices !== null && 'received' in devices ? devices : null
  return making.at === 'ask' && setup !== null ? (
    <Asks {...{ making, setup, ways }} />
  ) : (
    <Goes {...{ making, setup, program, ways }} />
  )
}
