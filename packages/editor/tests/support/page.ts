/**
 * A page for a test file that draws the editor (`openPage`), the editor drawn in it as a host draws
 * it (`stage`), its keys pressed as a person's (`press`), and waiting for what comes after an
 * await of its own, never for a number of milliseconds (`until`).
 */
import { EditorView, runScopeHandlers } from '@codemirror/view'
import { Window } from 'happy-dom'
import type { ReactNode } from 'react'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { createRoot } from 'react-dom/client'

/** Whether the system of the page is dark, and who hears it change. */
export const system = {
  dark: false,
  listeners: new Set<() => void>(),
  turn(dark: boolean) {
    system.dark = dark
    for (const listener of system.listeners) listener()
  },
}

/** A new page, made the globals React and the editor draw into; the file closes it at its end. */
export function openPage(): Window {
  const page = new Window()
  Object.assign(globalThis, {
    window: page,
    Window: page.Window,
    document: page.document,
    navigator: page.navigator,
    HTMLElement: page.HTMLElement,
    Element: page.Element,
    Node: page.Node,
    DOMParser: page.DOMParser,
    MutationObserver: page.MutationObserver,
    ResizeObserver: page.ResizeObserver,
    IntersectionObserver: page.IntersectionObserver,
    getComputedStyle: page.getComputedStyle.bind(page),
    requestAnimationFrame: page.requestAnimationFrame.bind(page),
    cancelAnimationFrame: page.cancelAnimationFrame.bind(page),
    matchMedia: () => ({
      get matches() {
        return system.dark
      },
      addEventListener: (_: string, listener: () => void) => system.listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => system.listeners.delete(listener),
    }),
    IS_REACT_ACT_ENVIRONMENT: true,
  })
  return page
}

/** One place of a page: what it draws is replaced where it stands. */
export function stage() {
  const node = document.createElement('div')
  document.body.append(node)
  const root: Root = createRoot(node)
  const view = (): EditorView => {
    const found = node.querySelector<HTMLElement>('.cm-content')
    const made = found === null ? null : EditorView.findFromDOM(found)
    if (made === null) throw new Error('no editor')
    return made
  }
  return {
    node,
    view,
    draw: (what: ReactNode) => act(async () => root.render(what)),
    /** Drawn with no turn of the loop given: nothing asked for has come yet. */
    drawAtOnce: (what: ReactNode) => act(() => root.render(what)),
    clear: async () => {
      await act(async () => root.unmount())
      node.remove()
    },
    /** What the editor's live region reads out. */
    read: () => node.querySelector('.cm-announced')?.textContent ?? '',
    /** The words that stand over the text, each card's. */
    said: () => Array.from(node.querySelectorAll('.lx-said')).map((card) => card.textContent),
  }
}

/** A key pressed in the editor; whether the editor took it. */
export async function press(
  view: EditorView,
  key: string,
  held: {
    readonly shiftKey?: boolean
    readonly metaKey?: boolean
    readonly ctrlKey?: boolean
  } = {},
): Promise<boolean> {
  let taken = false
  await act(async () => {
    const page = window as unknown as Window
    const event = new page.KeyboardEvent('keydown', { key, ...held }) as unknown as KeyboardEvent
    taken = runScopeHandlers(view, event, 'editor')
  })
  return taken
}

/** The longest a test waits for one thing, in ms: far past any honest answer. */
const MOST_MS = 5000

/** Waits a turn of the event loop at a time inside React's `act` until the condition holds. */
export async function until(ready: () => boolean, what: string): Promise<void> {
  const end = Date.now() + MOST_MS
  while (!ready()) {
    if (Date.now() > end) throw new Error(`until: ${what} never came`)
    await act(async () => new Promise<void>((turn) => setTimeout(turn, 0)))
  }
}
