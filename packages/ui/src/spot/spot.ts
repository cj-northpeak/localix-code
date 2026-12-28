/**
 * Where the person is in another app as they call the window over it: the control with the caret or
 * the focus, what it stands in, what is chosen there, the window and the app. Facts alone, in words
 * no system owns: each system's strategy says its own controls by these parts (the Mac's
 * accessibility, later others'), and what can be done there is read off them (`kinds.ts`).
 */

/** What a control is, whatever its system calls it. */
export const PARTS = [
  // Written in
  'line',
  'text',
  'search',
  'secret',
  // Set
  'choice',
  'choices',
  'switch',
  'number',
  'slider',
  'date',
  'colour',
  'file',
  'rating',
  // Pressed
  'button',
  'link',
  'menu',
  'tab',
  'fold',
  // Holds many
  'list',
  'table',
  'tree',
  'row',
  'cell',
  'heading-cell',
  // Read or looked at
  'words',
  'heading',
  'picture',
  'video',
  'formula',
  'progress',
  'level',
  // Stands round others
  'form',
  'dialog',
  'page',
  'toolbar',
  'group',
  'window',
  /** The app says nothing the strategy knows. */
  'unknown',
] as const
export type Part = (typeof PARTS)[number]

export interface Control {
  readonly part: Part
  /** Its name for a person: title, label or placeholder; empty where the app gives none. */
  readonly name: string
  /** What is typed or set in it; empty: nothing yet. Null where it holds none, or may not be read. */
  readonly value: string | null
  /** What the app lets be done with it, asked of the app and never guessed by its part. */
  readonly can: readonly Can[]
}

export const CANS = ['write', 'press', 'step', 'choose', 'unfold'] as const
export type Can = (typeof CANS)[number]

/** What the person has chosen there. */
interface Chosen {
  readonly text: string
  /** What replaces it stays: it is in a field and not on a page that is only read. */
  readonly editable: boolean
  /** Files, by their paths. */
  readonly files: readonly string[]
  /** Rows of a list or a table. */
  readonly rows: number
}

export interface Spot {
  readonly app: { readonly id: string; readonly name: string }
  readonly window: {
    readonly title: string
    /** The file it shows, by its path. */
    readonly file: string | null
    /** The address of the page in it. */
    readonly address: string | null
  }
  /** The control in focus first, then what it stands in, outwards. Empty: the app tells of none. */
  readonly path: readonly Control[]
  readonly chosen: Chosen
  /** How many fields stand in the same form, or on the same page where there is none. */
  readonly fields: number
}
