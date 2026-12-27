/**
 * Help for whoever types, from a host that knows the text's language: the words that may stand at
 * the caret, listed as one types and by Ctrl-Space, with the chosen one's description beside it;
 * and what a word is, said over it when pointed at, or by F1 for the one at the caret, which is
 * read out too. The host is asked once a word: the list then narrows by what is typed of it. An
 * answer to a text that has changed since is dropped.
 */
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { acceptCompletion, autocompletion } from '@codemirror/autocomplete'
import type { Extension } from '@codemirror/state'
import { Prec } from '@codemirror/state'
import type { Command, Tooltip } from '@codemirror/view'
import { EditorView, hoverTooltip, keymap, logException } from '@codemirror/view'

import { besideTheList } from './float-place.ts'
import { glyph } from './glyph.ts'
import { hush, say } from './over-text.ts'
import type { Word } from './words.ts'
import { wordCard } from './words.ts'

/** Who helps: `at` counts UTF-16 units into `text`. */
export interface Hints {
  /** Every word that may stand at `at`, the likeliest first; the editor narrows them by what is
   *  typed of one already. */
  readonly complete: (text: string, at: number) => Promise<readonly Word[]>
  /** What the word that begins at `at` is; null when nothing is known of it. */
  readonly about: (text: string, at: number) => Promise<Word | null>
}

/** The glyph of each sort of word. */
const SORTS: Readonly<Record<string, string>> = {
  method: 'symbol-method',
  function: 'symbol-method',
  property: 'symbol-property',
  variable: 'symbol-variable',
  constant: 'symbol-constant',
  keyword: 'symbol-keyword',
  type: 'symbol-interface',
}

/** What is typed of a word, which narrows the list with no new question. */
const TYPED = /^[\w$]*$/

/** Where the words are asked for unbidden: in a word, after a dot, in a string just opened. */
const ASKS = /(?:[A-Za-z_$][\w$]*|\.|['"`])$/

const optionOf = (word: Word, index: number): Completion => ({
  label: word.name,
  type: word.sort,
  // Words that match alike keep the order the host gave them.
  sortText: String(index).padStart(6, '0'),
  ...(word.says ? { info: word.says } : {}),
})

/** The words at the caret, as the editor's list asks for them. */
const listed =
  (hints: () => Hints | null) =>
  async (context: CompletionContext): Promise<CompletionResult | null> => {
    const asked = hints()
    if (asked === null) return null
    if (!context.explicit && context.matchBefore(ASKS) === null) return null
    const words = await asked.complete(context.state.doc.toString(), context.pos)
    if (context.aborted || words.length === 0) return null
    const from = context.matchBefore(/[\w$]+/)?.from ?? context.pos
    return { from, options: words.map(optionOf), validFor: TYPED }
  }

/** What a word is, said over it, in an editor whose code is highlighted by `code`. */
function told(hints: () => Hints | null, code: string | null): Extension {
  /** What the host answered a key, for the card to show at once. */
  const answered = new WeakMap<EditorView, Tooltip>()
  const cardOf = (word: { readonly from: number; readonly to: number }, about: Word): Tooltip => ({
    pos: word.from,
    end: word.to,
    above: true,
    create: () => wordCard(about, code),
  })
  /** The word at `pos` and what the host says of it, unless the text changed meanwhile. */
  const ask = async (view: EditorView, pos: number) => {
    const { doc } = view.state
    const word = view.state.wordAt(pos)
    const about = word && (await hints()?.about(doc.toString(), word.from))
    return word && about && view.state.doc === doc ? { word, about } : null
  }
  const card = hoverTooltip((view, pos, side) => {
    const ready = answered.get(view)
    if (ready !== undefined) return ready
    const word = view.state.wordAt(pos)
    if (word === null || (pos === word.from && side < 0) || (pos === word.to && side > 0))
      return null
    return ask(view, pos).then((found) => found && cardOf(found.word, found.about))
  })
  const tell = async (view: EditorView): Promise<void> => {
    const { doc, selection } = view.state
    const found = await ask(view, selection.main.head)
    // Whoever asked has gone on: nothing is said of a place they have left.
    if (view.state.doc !== doc || !view.state.selection.eq(selection)) return
    if (found === null) {
      view.dispatch({ effects: EditorView.announce.of('Nothing is known of this word') })
      return
    }
    const { word, about } = found
    answered.set(view, cardOf(word, about))
    say(view, word.from, card)
    answered.delete(view)
    const words = about.says ? `${about.name}. ${about.says}` : about.name
    view.dispatch({ effects: EditorView.announce.of(words) })
  }
  const run: Command = (view) => {
    if (view.state.wordAt(view.state.selection.main.head) === null) return false
    tell(view).catch((error: unknown) => logException(view.state, error, 'what a word is'))
    return true
  }
  return [card, keymap.of([{ key: 'F1', run }])]
}

/** What an editor that helps is made with: `hints` answers who helps now, `code` is the name its
 *  language is highlighted by. */
export const hintsGiven = (hints: () => Hints | null, code: string | null): Extension => [
  autocompletion({
    override: [listed(hints)],
    icons: false,
    positionInfo: besideTheList,
    addToOptions: [
      { render: (option) => glyph(SORTS[option.type ?? ''] ?? 'symbol-misc'), position: 20 },
    ],
  }),
  told(hints, code),
  // Tab takes the chosen word while the list is open, before it is an indent.
  Prec.high(
    keymap.of([
      { key: 'Tab', run: acceptCompletion },
      { key: 'Escape', run: hush },
    ]),
  ),
]
