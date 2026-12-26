/**
 * What a host's shell gives the page so that a text of any other app is put right, translated, gone
 * on with or replied to where it stands (docs/ui.md "Over other apps"): the text and its place, the
 * agent and the keys are the shell's; the page draws the card (`write-card.tsx`), its switch in
 * Settings (`home/settings-other-apps.tsx`), and says what is open (`open-now.ts`). A host whose
 * system has no way to other apps gives none, and nothing of it shows.
 */

/** What there is to do with a text; Tab goes from one to the next. */
export const WRITE_MODES = ['correct', 'translate', 'continue', 'reply'] as const
export type WriteMode = (typeof WRITE_MODES)[number]

/** What the agent is asked for; `into` is a language's English name. */
export type WriteWork =
  | { readonly kind: 'correct' }
  | { readonly kind: 'translate'; readonly into: string }
  | { readonly kind: 'continue' }
  | { readonly kind: 'reply' }

/** A piece of a corrected text, as typed and as it is to be: equal where nothing changed. */
export interface WritePiece {
  readonly typed: string
  readonly put: string
}

/** What is heard of the question under way: news of it, then one last thing. */
export type WriteEvent =
  /** All of the translation so far. */
  | { readonly kind: 'part'; readonly text: string }
  /** The replies, or the ways to go on, that are whole by now. */
  | { readonly kind: 'replies'; readonly replies: readonly string[] }
  /** What the agent does before it answers. */
  | { readonly kind: 'does'; readonly what: string }
  | { readonly kind: 'corrected'; readonly pieces: readonly WritePiece[] }
  | { readonly kind: 'translated'; readonly text: string }
  | { readonly kind: 'replied'; readonly replies: readonly string[] }
  /** No answer, and why; `localixd`: it is put right in Localix Code's own window. */
  | { readonly kind: 'problem'; readonly why: string; readonly localixd: boolean }

/** Why no text was read. */
export const WRITE_REFUSALS = ['secret', 'closed', 'long', 'silent', 'none', 'reads'] as const
export type WriteRefusal = (typeof WRITE_REFUSALS)[number]

/** Why the agent was not asked: no leave yet to see the text's window, the system asking the person
 *  for it just now; a window that cannot be seen; a shell that did not take the question. */
export const WRITE_UNASKED = ['sees', 'unseen', 'silent'] as const
export type WriteUnasked = (typeof WRITE_UNASKED)[number]

/** What the shell tells the card. */
export type WriteTold =
  | {
      readonly kind: 'opened'
      readonly text: string
      readonly app: string
      readonly mode: WriteMode
    }
  | { readonly kind: 'refused'; readonly why: WriteRefusal }
  /** The person went on elsewhere. */
  | { readonly kind: 'left' }
  /** The shortcut again: the card has the keys again. */
  | { readonly kind: 'back' }
  /** The shell closed the card. */
  | { readonly kind: 'closed' }
  | { readonly kind: 'heard'; readonly event: WriteEvent }
  /** The question of now went nowhere. */
  | { readonly kind: 'unasked'; readonly why: WriteUnasked }

/** In the place of what was read, or behind it. */
export type WriteHow = 'instead' | 'after'

export type WritePut =
  | { readonly kind: 'done' }
  /** Not put in: it is on the clipboard, and why. */
  | { readonly kind: 'copied'; readonly why: string }

/** What the system lets the app do: read other apps' text and put one there, see their windows. */
export interface WriteThere {
  readonly reads: boolean
  readonly sees: boolean
}
export type WriteLeave = keyof WriteThere

/** What is open in the window: nulls where there is none, or it is another computer's. */
export interface WriteNow {
  readonly project: string | null
  /** The open chat's model as `session/new` takes it, and its thought level's id. */
  readonly model: string | null
  readonly thinks: string | null
}

/** The card as it is drawn; `keys`: it wants the keyboard, else the app under it keeps it. */
interface WriteSize {
  readonly width: number
  readonly height: number
  readonly keys: boolean
}

/** What the card's own window asks of the shell. */
export interface WriteCardPort {
  /** Hears what the shell tells the card, until the returned call. */
  readonly hear: (heard: (told: WriteTold) => void) => () => void
  /** Asks the agent; the question before is given up. `picture`: the text's window goes too. */
  readonly ask: (work: WriteWork, text: string, picture: boolean) => void
  /** Has the last answer to that work another way. */
  readonly change: (work: WriteWork, wish: string) => void
  readonly stop: () => void
  /** Hides the card, and nothing of its text is kept. */
  readonly leave: () => void
  readonly put: (text: string, how: WriteHow) => Promise<WritePut>
  /** Shows the card at this size. */
  readonly size: (size: WriteSize) => void
  /** Brings Localix Code's window in front, on a new chat with this text in its field. */
  readonly chat: (text: string) => void
  readonly allow: (what: WriteLeave) => void
}

/** What the host's shell gives: the window's own part, and the card's. */
export interface WritePort {
  /** Null where this system has no way to other apps. */
  readonly there: () => Promise<WriteThere | null>
  /** The person's switch; `asked`: they pressed it just now, so the system may ask them. */
  readonly on: (on: boolean, asked: boolean) => void
  readonly allow: (what: WriteLeave) => void
  readonly now: (now: WriteNow) => void
  /** Hears each text the card sends to a new chat here, until the returned call. */
  readonly chats: (heard: (text: string) => void) => () => void
  readonly card: WriteCardPort
}
