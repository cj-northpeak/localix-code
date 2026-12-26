/**
 * The page of the card over other apps (`index.html?card=1`): the ui's card alone, in the
 * person's look, over the shell's way to other apps. No account, no machine, no store and no
 * errors sent: the card holds what the person types elsewhere, and lives as the shell shows it.
 */
import type { WriteCardPort } from '@localix-code/ui'
import { applyPreferences, followOtherWindows, WriteCard } from '@localix-code/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

export function startCard(root: HTMLElement, port: WriteCardPort): void {
  // The document is clear round the card (`page.css`), and the window's width is the card's: it says
  // nothing of the screen, so no phone's type and layout.
  const { dataset } = document.documentElement
  dataset['card'] = ''
  dataset['frame'] = ''
  applyPreferences()
  followOtherWindows()
  createRoot(root).render(
    <StrictMode>
      <WriteCard port={port} />
    </StrictMode>,
  )
}
