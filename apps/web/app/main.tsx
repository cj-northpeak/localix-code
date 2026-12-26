/**
 * The Web's page as the app builds it (TERM-120): the shared ui in the Tauri shell (`src-tauri`)
 * or a browser. One build is both the app's window (`window.tsx`) and the card over other apps in
 * the shell's own small window (`card.tsx`), which starts nothing of the first.
 */
// A stylesheet is imported for its effect: Vite bundles it.
// oxlint-disable-next-line import/no-unassigned-import
import '@localix-code/ui/styles.css'
// oxlint-disable-next-line import/no-unassigned-import
import '@localix-code/ui/page.css'
// oxlint-disable-next-line import/no-unassigned-import
import '../src/styles/tailwind.css'
// oxlint-disable-next-line import/no-unassigned-import
import '../src/styles/face.css'

import { cardHere } from '../src/host/platform/index.ts'
import { startCard } from './card.tsx'
import { startWindow } from './window.tsx'

const root = document.getElementById('root')
if (root === null) throw new Error('the page has no root')
const card = cardHere()
if (card === null) startWindow(root)
else startCard(root, card)
