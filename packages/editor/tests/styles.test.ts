/**
 * The one sheet: every token it reads is the ui-kit's (or a part's own, with a fallback), it names
 * no colour of its own, each of its classes has one plain rule, and the classes the components
 * write are the ones it draws.
 */
import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PACKAGE = join(import.meta.dir, '..')
const read = (path: string) => readFileSync(join(PACKAGE, path), 'utf8')
const SHEET = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '')
const TOKENS = read('../ui-kit/src/styles/tokens.css')

/** The code of every component, as one text. */
const CODE = readdirSync(join(PACKAGE, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path))
  .map((path) => read(join('src', path)))
  .join('\n')

const namesIn = (text: string, pattern: RegExp): string[] =>
  [...new Set([...text.matchAll(pattern)].map(([, name]) => name ?? ''))].toSorted()

test('a token it reads with no fallback is the kit’s or its own', () => {
  const bare = namesIn(SHEET, /var\((--[\w-]+)\)/g)
  const known = (name: string) => TOKENS.includes(`${name}:`) || SHEET.includes(`${name}:`)
  expect(bare.length).toBeGreaterThan(30)
  expect(bare.filter((name) => !known(name))).toEqual([])
})

test('it names no colour of its own', () => {
  expect(SHEET.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|light-dark)\(/gi)).toBeNull()
})

test('each class has one plain rule outside the media that change it', () => {
  const plain = [...SHEET.matchAll(/^\.(lx-[\w-]+)\s*\{/gm)].map(([, name]) => name)
  expect(plain.filter((name, at) => plain.indexOf(name) !== at)).toEqual([])
})

test('the classes the components write are drawn, and those drawn are written', () => {
  const drawn = namesIn(SHEET, /\.(lx-[\w-]+)/g)
  const written = namesIn(CODE, /(?<!-)\b(lx-[a-z][\w-]*)/g)
  // A box with no look of its own, a name to be found by.
  const plain = ['lx-difference']
  expect(drawn.filter((name) => !written.includes(name))).toEqual([])
  expect(
    written.filter(
      (name) => !drawn.includes(name) && !plain.includes(name) && !CODE.includes(`--${name}`),
    ),
  ).toEqual([])
})
