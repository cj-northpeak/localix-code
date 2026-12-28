/**
 * A talk of the window over other apps as the text of a new chat in Localix Code, which knows
 * nothing of it: the app it was over, the text it was about, then what was asked and answered, as
 * the person read it (`spot-shown.ts`). It stands in the chat's field, where the person says what
 * comes next. Pure.
 */
import type { Item, SessionView } from '@localix-code/contracts'

import type { Look } from './spot-port.ts'
import { shownSession } from './spot-shown.ts'

/** A whole document is named by its window and quoted no further than this. */
const QUOTED = 4000

const cut = (text: string): string =>
  text.length > QUOTED ? `${text.slice(0, QUOTED).trimEnd()}…` : text

/** What a message says of the talk; a tool's run and a thought say nothing. */
function lineOf(item: Item): string {
  if ('echo' in item) {
    const words = item.parts.flatMap((part) =>
      'text' in part && !('label' in part) ? part.text.trim() : [],
    )
    return words.length === 0 ? '' : `I asked: ${words.join(' ')}`
  }
  const isSaid = 'markdown' in item && !('startedAt' in item) && item.subagent === null
  return isSaid && item.markdown.trim() !== '' ? `The answer: ${item.markdown.trim()}` : ''
}

/** The app, and the page or the file by where it is; one that has neither by its window's title. */
function placeOf({ app, window }: Look['spot']): string {
  const { title, file, address } = window
  const at = file ?? (title === '' ? null : `“${title}”`)
  return [app.name, at, address].filter((part) => part !== null).join(', ')
}

export function chatOfTalk(session: SessionView, { spot, text }: Look): string {
  const about = [spot.chosen.text, text].find((each) => each.trim() !== '') ?? ''
  return [
    `This began in Localix Wing over ${placeOf(spot)}`,
    about === '' ? '' : `The text there:\n${cut(about.trim())}`,
    ...shownSession(session).items.map(lineOf),
  ]
    .filter((part) => part !== '')
    .join('\n\n')
}
