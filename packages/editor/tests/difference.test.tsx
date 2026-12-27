/**
 * The difference of two texts: only what changed and three lines around it, each line with its
 * number on the side it is in; a text that is new or gone; and two that are the same.
 */
import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { Difference, DiffHunks } from '../src/index.ts'

/** Each line drawn: its kind, its numbers and its text. */
function linesOf(html: string): readonly string[] {
  return html
    .split('<div class="lx-diff-line"')
    .slice(1)
    .map((line) => {
      const kind = /data-kind="(\w+)"/.exec(line)?.[1]
      const spans = [...line.matchAll(/<span class="lx-diff-(?:num|mark|code)">(.*?)<\/span>/g)]
      return [kind, ...spans.map(([, text]) => (text ?? '').trim())].filter(Boolean).join(' ')
    })
}

const draw = (before: string, after: string, path = 'bot.txt') =>
  renderToStaticMarkup(<Difference path={path} before={before} after={after} />)

const TEN = Array.from({ length: 10 }, (_, at) => `line ${at + 1}`)

test('a changed line is out and in, with three lines around it', () => {
  const after = TEN.with(4, 'changed').join('\n')
  expect(linesOf(draw(TEN.join('\n'), after))).toEqual([
    'context 2 2 line 2',
    'context 3 3 line 3',
    'context 4 4 line 4',
    'removed 5 − line 5',
    'added 5 + changed',
    'context 6 6 line 6',
    'context 7 7 line 7',
    'context 8 8 line 8',
  ])
})

test('a new text is all added, a text that went all removed', () => {
  expect(linesOf(draw('', 'a\nb\n'))).toEqual(['added 1 + a', 'added 2 + b'])
  expect(linesOf(draw('a\n', ''))).toEqual(['removed 1 − a'])
})

test('two texts that are the same say so in a line', () => {
  const html = draw('same\n', 'same\n')
  expect(html).toContain('No changes')
  expect(html).not.toContain('lx-diff-hunks')
})

test('the code is coloured by the file’s name, and markup in it is text', () => {
  const html = draw('', "const a = '<b>'\n", 'bot.js')
  expect(html).toContain('hljs-keyword')
  expect(html).toContain('&lt;b&gt;')
  expect(html).not.toContain('<b>')
})

/** A difference whose greatest line number is `line`. */
const at = (line: number) =>
  renderToStaticMarkup(
    <DiffHunks
      file={{
        path: 'a.txt',
        hunks: [{ header: '@@', lines: [{ kind: 'context', old: 9, new: line, text: 'a' }] }],
      }}
    />,
  )

test('the numbers’ column has room for the greatest number', () => {
  expect(at(12)).toContain('--lx-diff-digits:2')
  expect(at(1204)).toContain('--lx-diff-digits:4')
})
