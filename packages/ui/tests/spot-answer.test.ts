/**
 * What the agent's answer comes to in the window over other apps: a text put right by its wrong
 * lines alone, with what changed marked; a text to put in, and one that stands
 * in an answer of many words; and nothing of these where the chat is to be read.
 */
import { describe, expect, test } from 'bun:test'

import type { Item, SessionView, TurnState } from '@localix-code/contracts'

import type { Gives } from '../src/spot/deed.ts'
import { linesOf, mended, numbered } from '../src/spot/mend.ts'
import { piecesOf } from '../src/spot/pieces.ts'
import { bringsText, turnedOf } from '../src/spot/result.ts'
import { askedIn } from '../src/spot/spot-face.ts'
import { shownSession } from '../src/spot/spot-shown.ts'

const LONG = `First one is realy long, so that it goes past what one line may hold, and then some more of it. Second is right. Thrid is not!  And here is what comes after all of them, long too.

  - an item
`

describe('a text by its lines', () => {
  test('its lines make it up again to the letter', () => {
    for (const text of [LONG, '', 'one', '\n\n', 'a\r\nb', 'Привет. Как дела?'])
      expect(
        linesOf(text)
          .map(({ text: line, gap }) => line + gap)
          .join(''),
      ).toBe(text)
    expect(numbered(LONG).split('\n')).toHaveLength(5)
  })

  test('only the lines given back change, and their gaps and indents stay', () => {
    const given =
      '1| First one is really long, so that it goes past what one line may hold, and then some more of it.\n3| Third is not!\n5| - an entry'
    const right = mended(LONG, given, true)
    const wanted = LONG.replace('realy', 'really')
      .replace('Thrid', 'Third')
      .replace('item', 'entry')
    expect(right?.text).toBe(wanted)
    expect(right?.pieces.filter(({ typed, put }) => typed !== put)).toEqual([
      { typed: ' realy', put: ' really' },
      { typed: 'Thrid', put: 'Third' },
      { typed: ' item', put: ' entry' },
    ])
  })

  test('a line still coming is not put in yet; OK is no mistake; other words are no lines', () => {
    expect(mended('teh cat', '1| the c', false)?.text).toBe('teh cat')
    expect(mended('the cat', 'OK.', true)?.pieces).toEqual([{ typed: 'the cat', put: 'the cat' }])
    expect(mended('teh cat', 'I cannot help with that.', true)).toBeNull()
    expect(mended('one', '7| two', true)?.text).toBe('one')
  })

  test('pieces: what was left out, added and changed, each once', () => {
    const pieces = piecesOf('i has got it to', 'I got it too?')
    expect(pieces.map(({ typed }) => typed).join('')).toBe('i has got it to')
    expect(pieces.map(({ put }) => put).join('')).toBe('I got it too?')
    expect(pieces).toContainEqual({ typed: ' got it', put: ' got it' })
  })
})

const user = { kind: 'user', echo: 'confirmed' } as unknown as Item
const text = (markdown: string) => ({ kind: 'text', markdown, subagent: null }) as unknown as Item
const tool = (title: string) => ({ kind: 'tool', tool: 'read', title }) as unknown as Item

const turned = (items: readonly Item[], gives: Gives | null, state: TurnState = 'idle') =>
  turnedOf({ items, turn: { state, since: null, stopReason: null } }, gives, 'teh cat')

/** How the chat reads an answer given by a text's lines, to what `asks`. */
const byLines = (asks: string) => {
  const asked = { ...user, parts: [{ kind: 'text', text: ` ${asks}` }] }
  const items = [asked, { ...text('1| The cat.\n3| It is here.'), streaming: false }]
  const [, item] = shownSession({ items } as unknown as SessionView).items
  return item !== undefined && 'markdown' in item ? item.markdown : null
}

describe('an answer', () => {
  test('is what its question wanted, by the last turn alone', () => {
    const before = [user, text('old')]
    expect(turned([...before, user, text('1| the cat')], 'mends').result?.kind).toBe('mended')
    expect(turned([...before, user, text(' neu ')], 'instead').result).toEqual({
      kind: 'text',
      text: 'neu',
    })
    expect(turned([user, text('It is a cat.')], 'says').result).toBeNull()
  })

  test('has no text until its words come', () => {
    const reads = turned([user, tool('Read prices.md')], 'instead', 'running')
    expect([reads.result, reads.busy]).toEqual([null, true])
    expect(turned([user], 'mends', 'running')).toMatchObject({ result: null })
    expect(turned([user, tool('Read'), text('Yes.')], null)).toMatchObject({ said: 'Yes.' })
    // What was said before a tool's run is no part of the text.
    const items = [user, text('Let me look.'), tool('Read'), text('It is €5.')]
    expect(turned(items, 'instead').result).toEqual({ kind: 'text', text: 'It is €5.' })
  })

  test('to words of one’s own is a chat, and a text between its fences alone is that text', () => {
    expect(turned([user, text('Yes, on Friday.')], null).result).toBeNull()
    const put = '```insert\nSee you on Friday.\n```'
    const { result } = turned([user, text(put)], null)
    expect(result).toEqual({ kind: 'text', text: 'See you on Friday.' })
    // With words round it all of it is read, and Insert has the one text there is.
    const among = turned([user, text(`Here:\n${put}\nShorter?`)], null)
    expect([among.result, among.inside]).toEqual([null, 'See you on Friday.'])
    // Of a title and a body each has its own.
    const two = turned([user, text(`${put}\n\n${put}`)], null)
    expect([two.result, two.inside]).toEqual([null, null])
    expect([bringsText([user, text(put)]), bringsText([user, text('Yes.')])]).toEqual([true, false])
  })

  test('is read in the chat without its idea', () => {
    const shown = (markdown: string) => {
      const items = [{ ...text(markdown), streaming: false }]
      const [item] = shownSession({ items } as unknown as SessionView).items
      return item !== undefined && 'markdown' in item ? item.markdown : null
    }
    expect(shown('It is a cat.\nIDEA: feature | P2 | | Cats | More of them')).toBe('It is a cat.')
    // How a text for the app was marked is no language of it.
    expect(shown('Title:\n```insert\nCats\n```')).toBe('Title:\n```\nCats\n```')
    const app = {
      kind: 'context',
      source: 'view',
      label: 'Mail: Cats',
      text: 'All of it',
      ref: null,
    }
    const asked = { ...user, parts: [app, { kind: 'text', text: ' Fix' }] }
    const [ask] = shownSession({ items: [asked] } as unknown as SessionView).items
    expect(ask).toMatchObject({ parts: [{ kind: 'text', text: 'Fix' }] })
    // So does the window's first line, which has no room for what the agent was told of the app.
    expect(askedIn(ask === undefined ? [] : [ask])).toBe('Fix')
    const plain = text('As it came.')
    expect(shownSession({ items: [plain] } as unknown as SessionView).items[0]).toBe(plain)
  })

  test('to a press of Fix is read in the chat without the numbers of its lines', () => {
    expect(byLines('Fix')).toBe('The cat.\n\nIt is here.')
    expect(byLines('what is it')).toBe('1| The cat.\n3| It is here.')
  })

  test('that failed with no words has no text', () => {
    expect(turned([user], 'instead').result).toBeNull()
  })
})
