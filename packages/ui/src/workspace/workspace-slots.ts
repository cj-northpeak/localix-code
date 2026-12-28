/**
 * What the workspace hands its own pages of the host's (`Slots`): the offer of agents, the keeper,
 * the app's Settings, the agents' window, the machines, what a new chat shows with no machine and
 * the window's stack of layers.
 */
import type { AppSettings } from '../home/settings-app.tsx'
import type { Slots } from '../slots.tsx'
import type { ReactNode } from 'react'

import type { Keeper } from '../home/keeper.ts'
import type { MachinesSlot } from '../machines/machine-list.ts'

/** What of the workspace's props its pages are handed. */
interface Offered {
  readonly keeper?: Keeper
  readonly keepsThis?: true
  readonly app?: AppSettings
  readonly agentWindow?: true
  readonly browserAlerts?: true
  readonly machines?: MachinesSlot
  readonly noDaemon?: ReactNode
  readonly openProject?: ((path: string) => void) | undefined
}

/** The workspace's own pages' slots: the host's keeper, where it has one,
 *  and the window's stack of layers its sheets and dialogs report themselves to (a phone's Back,
 *  `phone-layers.ts`). */
export const offerSlots = (props: Offered, useLayer: Slots['useLayer']): Slots => ({
  ...(useLayer ? { useLayer } : {}),
  ...(props.keeper ? { keeper: props.keeper } : {}),
  ...(props.keepsThis ? { keepsThis: props.keepsThis } : {}),
  ...(props.app ? { app: props.app } : {}),
  ...(props.agentWindow ? { agentWindow: true } : {}),
  ...(props.browserAlerts ? { browserAlerts: true } : {}),
  ...(props.machines ? { machines: props.machines } : {}),
  ...(props.noDaemon ? { noDaemon: props.noDaemon } : {}),
  ...(props.openProject ? { openProject: props.openProject } : {}),
})
