/**
 * Localix Wing's page (`index.html?card=1`), the window over other apps: the ui's own page of it, in
 * the person's look, over this computer's localixd and the shell's way to other apps. Wing is a
 * program of its own with a storage of its own, so what the person set in Localix Code comes to it
 * by the shell. No account, no project's window and no errors sent: it holds what the person has in
 * another app, and lives as the shell shows it.
 */
import { applyPreferences, takePreferences } from '@localix-code/ui'

import { currentPlatform } from '../src/host/platform/index.ts'
import { followGround } from '../src/host/platform/tauri-ground.ts'
import type { SpotShell } from '../src/host/platform/tauri-spot.ts'
import { startSpot } from '../src/host/spot/spot-window.ts'

export function startCard(root: HTMLElement, shell: SpotShell): void {
  // The document is clear round the window (`page.css`), and its width says nothing of the screen,
  // so no phone's type and layout.
  const { dataset } = document.documentElement
  dataset['card'] = ''
  dataset['frame'] = ''
  applyPreferences()
  shell.looks(takePreferences)
  followGround(shell.look)
  const machine = currentPlatform().thisMachine
  if (machine === null) throw new Error('this computer has no localixd to reach')
  startSpot(root, shell, machine.connect)
}
