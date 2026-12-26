/**
 * The app's window (TERM-120): the shared ui in the Tauri shell or a browser, with what its
 * platform gives it started first (`src/host/platform/`). It reaches no rig: its machines are this
 * computer's and the account's.
 */
import { applyPreferences, followOtherWindows } from '@localix-code/ui'
import { consoleLog, followPresence, followReturns, momentNow } from '@localix-code/runtime'
import type { ReactNode } from 'react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ACCOUNT } from '../src/host/account-place.ts'
import { appAccount, MAC_PAGE } from '../src/host/app-account.ts'
import { Machines } from '../src/host/machines.ts'
import type { PageAccount } from '../src/host/page-account.ts'
import { startErrors } from '../src/host/page-errors.ts'
import type { Platform } from '../src/host/platform/index.ts'
import { browseOf, currentPlatform, startPlatform } from '../src/host/platform/index.ts'
import type { ThisMachine } from '../src/host/platform/port.ts'
import { signInLater } from '../src/host/sign-in-later.ts'
import { SignInFirst } from './account-steps.tsx'
import { NoMachine, noneParts } from './no-machine.tsx'
import { browserWindow } from './this-computer.tsx'
import { phoneWindow } from './phone.tsx'
import { thisComputerWindow } from './this-computer-window.tsx'

/** How long the Mac is taken to have slept when its shell tells that it woke, at the least: long
 *  enough that no connection is trusted unasked. */
const SLEPT_MS = 10_000

/** The account the Mac app signs in to itself, by its own scheme; none where the shell hears no
 *  address the app is opened by. */
function macAccount(on: Platform): PageAccount | null {
  const { returns } = on
  if (returns === null) return null
  return appAccount({
    config: ACCOUNT,
    browse: browseOf(on),
    returns,
    // The app's own storage, which no site shares: the session outlives a restart.
    store: localStorage,
    refreshed: () => undefined,
    warn: (text) => consoleLog.warn(text),
    ...MAC_PAGE,
  })
}

/** What the window is drawn by: its parts as they come, and why they could not. */
interface Drawing {
  readonly show: (window: ReactNode) => void
  /** The window with no machine yet, when the platform's own machines could not be read. */
  readonly fallBack: (what: string) => (error: unknown) => void
}

/** The Mac's window on its own localixd: signed in first (TERM-122), then the window. */
function macWindow(platform: Platform, machine: ThisMachine, { show, fallBack }: Drawing): void {
  // Wire wake/network/shell-wake to every local and remote-through-Mac daemon host so minimizing
  // or sleeping recovers immediately.
  const machines = new Machines()
  const account = macAccount(platform)
  if (account !== null) {
    const refreshIfStale = () =>
      void account
        .opened()
        ?.session.refreshIfStale?.()
        .catch(() => undefined)
    followReturns(window, refreshIfStale)
    platform.wake?.(refreshIfStale)
  }
  // The app lives on behind its window and tells what an agent asks: its connections stand.
  machines.holds('host', platform.tellsHidden())
  followPresence(window, (moment) => machines.presence(moment))
  platform.wake?.(() => machines.presence(momentNow(window, SLEPT_MS)))
  if (account === null) {
    thisComputerWindow(platform, { machine, machines }).then(show, fallBack("this Mac's window"))
    return
  }
  show(
    <SignInFirst
      account={account}
      self="this Mac"
      // Not Now: this Mac's own localixd needs no account (TERM-162).
      later={{
        kept: signInLater(localStorage),
        window: () => thisComputerWindow(platform, { machine, machines }),
      }}
      open={() => thisComputerWindow(platform, { machine, machines, signed: account })}
      // Its own localixd needs no relay: the window opens once the person is signed in.
      signedIn={() => thisComputerWindow(platform, { machine, machines, signed: account })}
    />,
  )
}

export function startWindow(element: HTMLElement): void {
  // First, so an error of anything after reaches Sentry where the build names a project.
  startErrors()
  applyPreferences()
  followOtherWindows()
  const platform = currentPlatform()
  const started = startPlatform(platform)
  const root = createRoot(element)
  const show = (window: ReactNode) => root.render(<StrictMode>{window}</StrictMode>)
  const fallBack = (what: string) => (error: unknown) => {
    consoleLog.warn(`${what}: ${String(error)}`)
    show(<NoMachine parts={noneParts(null)} ways={<p className="lx-quiet">No Computers</p>} />)
  }
  const { thisMachine, phone, servers, kept, returns } = platform
  // This computer's own localixd, where the shell reaches it; on a phone, the account's computers
  // (`phone.tsx`); in a browser, the same, the one here found with no code (`this-computer.tsx`).
  if (thisMachine !== null) macWindow(platform, thisMachine, { show, fallBack })
  else if (phone !== null && servers !== null && kept !== null && returns !== null)
    phoneWindow({
      shell: phone,
      servers,
      kept,
      // Opens an address in the person's own browser: an agent's sign-in, the account's.
      browse: browseOf(platform),
      returns,
      haptics: platform.haptics !== null,
      cues: started.cues,
      notices: platform.notices,
      shared: platform.shared,
      recents: platform.recents,
    }).then(show, fallBack("this phone's window"))
  else browserWindow(platform).then(show, fallBack('this computer'))
}
