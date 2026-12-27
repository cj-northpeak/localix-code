/**
 * A file's text to edit: line numbers, the language's colours in the theme's code hues, the file's
 * own indent, brackets closed and matched, find and replace (⌘F), undo, and ⌘S to save. The text
 * is the host's: what is typed goes up through `onType`, and a text that changes from outside (a
 * reload, the disk followed) is applied as the one stretch that differs, so the cursor and the
 * undo history stay. Lines the host asks for (`show`) are selected and scrolled to. A host that
 * checks the text gives its `mistakes`, one that knows its language its `hints`; without them the
 * editor has neither. Each file is its own editor, kept under its `id` while the page lives.
 */
import type { Compartment, Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { RefObject } from 'react'
import { useEffect, useRef, useSyncExternalStore } from 'react'

import type { Heard } from './extensions.ts'
import { NOTHING } from './extensions.ts'
import { loadLanguage } from './grammars.ts'
import type { Hints } from './hints.ts'
import { hintsGiven } from './hints.ts'
import type { Kept } from './kept.ts'
import { keep, opened } from './kept.ts'
import { codeNameOf, languageOf } from './language.ts'
import type { Lines } from './lines.ts'
import type { Mistake } from './mistakes.ts'
import { mistakesShown, tellMistakes } from './mistakes.ts'
import { spliceOf } from './splice.ts'

export interface CodeEditorProps {
  /** What tells the file from every other, where its path does not (another project's file of the
   *  same path): its editor is kept under it. The path without it. */
  readonly id?: string
  /** The file's path: its name tells the language and whether lines wrap, and names the editor. */
  readonly path: string
  readonly text: string
  readonly onType: (text: string) => void
  /** ⌘S, or Ctrl-S. */
  readonly onSave: () => void
  /** Whether the page is dark; the system's appearance without it. */
  readonly dark?: boolean | undefined
  /** Lines to select and scroll to, until `onShown` says it was done. */
  readonly show?: Lines | null | undefined
  readonly onShown?: (() => void) | undefined
  /** The lines selected, as they change; null for a caret alone and for an editor that went. */
  readonly onSelect?: ((lines: Lines | null) => void) | undefined
  /** What a check found in the text, an empty list for nothing. A new check gives a new list. */
  readonly mistakes?: readonly Mistake[] | undefined
  /** Who helps whoever types. */
  readonly hints?: Hints | undefined
  readonly className?: string | undefined
}

type ViewRef = RefObject<EditorView | null>
type KeptRef = RefObject<Kept | null>

const NOOP = () => undefined
const DEAF: Heard = { save: NOOP, type: NOOP, select: NOOP, hints: null }

const DARK = '(prefers-color-scheme: dark)'
const watchSystem = (listener: () => void): (() => void) => {
  const system = matchMedia(DARK)
  system.addEventListener('change', listener)
  return () => system.removeEventListener('change', listener)
}

/** The names the types a word's card shows are highlighted by, in a file of plain JavaScript. */
const TYPED: Readonly<Record<string, string>> = { js: 'ts', jsx: 'tsx' }

/** Puts `what` in one of the editor's slots; what is there already changes nothing. */
function put(view: EditorView, slot: Compartment, what: Extension): void {
  if (slot.get(view.state) !== what) view.dispatch({ effects: slot.reconfigure(what) })
}

export function CodeEditor(props: CodeEditorProps) {
  const { path, text } = props
  const id = props.id ?? path
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const kept = useRef<Kept | null>(null)
  const lastTyped = useRef<string | null>(null)
  // The handlers of the last draw, read when a key is pressed: the view is made once.
  const latest = useRef(props)
  latest.current = props
  useEffect(() => {
    const parent = host.current
    if (parent === null) return () => undefined
    lastTyped.current = null
    // Whoever mounted this file's editor hears that it went, not whoever is drawn next.
    const { text: first, onSelect } = latest.current
    const name = path.split('/').at(-1) ?? path
    const entry = opened(id, name, first, {
      save: () => latest.current.onSave(),
      type: (next) => {
        lastTyped.current = next
        latest.current.onType(next)
      },
      select: (lines) => latest.current.onSelect?.(lines),
      hints: latest.current.hints ?? null,
    })
    const place = entry.scroll === null ? {} : { scrollTo: entry.scroll }
    const made = new EditorView({ parent, state: entry.state, ...place })
    view.current = made
    kept.current = entry
    const current = made.state.doc.toString()
    if (current !== first) made.dispatch({ changes: spliceOf(current, first) })
    // Its place is taken as it scrolls: once out of the page an element has no scroll.
    made.scrollDOM.addEventListener('scroll', () => {
      entry.scroll = made.scrollSnapshot()
    })
    let live = true
    if (!entry.languageLoaded) {
      void loadLanguage(languageOf(name, first)).then((extension) => {
        // An editor gone meanwhile takes no language: the next one of the file asks for it again.
        if (!live) return
        entry.languageLoaded = true
        made.dispatch({ effects: entry.slots.grammar.reconfigure(extension) })
      })
    }
    return () => {
      live = false
      lastTyped.current = null
      entry.state = made.state
      Object.assign(entry.heard, DEAF)
      keep(id, entry)
      made.destroy()
      view.current = null
      kept.current = null
      onSelect?.(null)
    }
  }, [id, path])
  useEffect(() => {
    if (text === lastTyped.current) {
      lastTyped.current = null
      return
    }
    lastTyped.current = null
    const made = view.current
    if (made === null) return
    const now = made.state.doc.toString()
    if (now !== text) made.dispatch({ changes: spliceOf(now, text) })
  }, [text])
  // Another file is another editor: what is put in it is put again.
  const file = `${id}\n${path}`
  useScheme(view, kept, props, file)
  useHelp(view, kept, props, file)
  useShowLines(view, props, file)
  return (
    <div
      ref={host}
      className={props.className ? `lx-code-editor ${props.className}` : 'lx-code-editor'}
    />
  )
}

const LIGHT = EditorView.darkTheme.of(false)
const NIGHT = EditorView.darkTheme.of(true)

/** The editor told light or dark: the host's word, else the system's appearance as it changes. */
function useScheme(view: ViewRef, kept: KeptRef, props: CodeEditorProps, file: string): void {
  const system = useSyncExternalStore(
    watchSystem,
    () => matchMedia(DARK).matches,
    () => false,
  )
  const dark = props.dark ?? system
  useEffect(() => {
    if (view.current && kept.current)
      put(view.current, kept.current.slots.scheme, dark ? NIGHT : LIGHT)
  }, [view, kept, dark, file])
}

/** The mistakes and the hints the host gives; an editor given neither is made with neither. */
function useHelp(view: ViewRef, kept: KeptRef, props: CodeEditorProps, file: string): void {
  const { hints, mistakes, path } = props
  useEffect(() => {
    if (view.current === null || kept.current === null) return
    put(view.current, kept.current.slots.mistakes, mistakes ? mistakesShown : NOTHING)
    if (mistakes) tellMistakes(view.current, mistakes)
  }, [view, kept, mistakes, file])
  const helped = hints !== undefined
  useEffect(() => {
    const entry = kept.current
    if (view.current === null || entry === null) return
    const code = codeNameOf(path)
    const given = helped
      ? hintsGiven(() => entry.heard.hints, code === null ? null : (TYPED[code] ?? code))
      : NOTHING
    put(view.current, entry.slots.hints, given)
  }, [view, kept, helped, path, file])
  useEffect(() => {
    if (kept.current) kept.current.heard.hints = hints ?? null
  }, [kept, hints, file])
}

/** The lines asked for selected and scrolled to the middle, once the editor is made. */
function useShowLines(view: ViewRef, props: CodeEditorProps, file: string): void {
  const { show } = props
  const done = useRef(props.onShown)
  done.current = props.onShown
  useEffect(() => {
    const made = view.current
    if (made === null || !show) return
    const { doc } = made.state
    const line = (at: number) => doc.line(Math.min(Math.max(at, 1), doc.lines))
    const from = line(show.start).from
    made.dispatch({
      selection: { anchor: from, head: line(show.end).to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    })
    done.current?.()
  }, [view, show, file])
}
