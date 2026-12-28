/**
 * The languages a text is translated into, and which one a text goes into: the one the person chose
 * last on this device, or, where the text is in that one already, the system's own. What a text is
 * in is told by its letters, and for English, the one most often chosen, by its commonest words: a
 * wrong guess costs one pick in the card's menu. Pure.
 */

/** Each by its tag, in the order of their English names. */
const TAGS = [
  'ar',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'es',
  'fi',
  'fr',
  'he',
  'hi',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'nl',
  'no',
  'pl',
  'pt-BR',
  'pt-PT',
  'ro',
  'ru',
  'sv',
  'th',
  'tr',
  'uk',
  'vi',
  'zh-Hans',
  'zh-Hant',
] as const

const NAMES = new Intl.DisplayNames(['en'], { type: 'language' })

/** A language's English name, as the menu lists it and the agent is asked for it. */
export const languageName = (tag: string): string => NAMES.of(tag) ?? tag

export const LANGUAGES: readonly { readonly tag: string; readonly name: string }[] = TAGS.map(
  (tag) => ({ tag, name: languageName(tag) }),
).toSorted((a, b) => a.name.localeCompare(b.name))

export const isLanguage = (value: unknown): value is string =>
  (TAGS as readonly unknown[]).includes(value)

/** What the person's languages are, the first the system's own, and the one they chose last. */
export interface Languages {
  readonly chosen: string
  readonly own: readonly string[]
}

const root = (tag: string): string => tag.split('-')[0] ?? tag

/** The offered language `tag` names, whatever its region. */
function offered(tag: string): string | undefined {
  const traditional = /^zh-(?:Hant|TW|HK|MO)/i.test(tag)
  if (root(tag) === 'zh') return traditional ? 'zh-Hant' : 'zh-Hans'
  // Norwegian by the written form a system names.
  if (root(tag) === 'nb') return 'no'
  return TAGS.find((each) => each === tag) ?? TAGS.find((each) => root(each) === root(tag))
}

/** Letters that only one of the offered languages is written in, or nearly so. */
const LETTERS: readonly (readonly [RegExp, readonly string[]])[] = [
  [/[іїєґ]/iu, ['uk']],
  [/\p{Script=Cyrillic}/u, ['ru', 'uk']],
  [/\p{Script=Greek}/u, ['el']],
  [/\p{Script=Arabic}/u, ['ar']],
  [/\p{Script=Hebrew}/u, ['he']],
  [/\p{Script=Devanagari}/u, ['hi']],
  [/\p{Script=Thai}/u, ['th']],
  [/\p{Script=Hangul}/u, ['ko']],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, ['ja']],
  [/\p{Script=Han}/u, ['zh-Hans', 'zh-Hant']],
]

/** English words that no other offered language writes so, met in almost any sentence of it. */
const ENGLISH =
  /\b(?:the|and|is|are|was|you|your|i'm|i’m|it's|it’s|this|that|with|have|has|we|they|what|how|can|will|would|not|of|for|please|thanks|hello)\b/giu

/** Whether at least half of the letters of `text` are Latin ones. */
function isLatin(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  const latin = letters.filter((letter) => /\p{Script=Latin}/u.test(letter)).length
  return latin > 0 && latin * 2 >= letters.length
}

/** Whether most of `text` is in the language `tag`, as far as its letters and words tell. */
export function writtenIn(text: string, tag: string): boolean {
  if (isLatin(text)) {
    const words = text.match(/[\p{L}'’]+/gu)?.length ?? 1
    return tag === 'en' && (text.match(ENGLISH)?.length ?? 0) * 8 >= words
  }
  const spoken = LETTERS.find(([script]) => script.test(text))?.[1] ?? []
  return spoken.includes(tag)
}

const OTHER_LETTERS = new Set(LETTERS.flatMap(([, tags]) => tags))

/** What `text` is translated into: the language chosen, or where it is in that one already the
 *  system's own, or the next the person has. */
export function targetOf(text: string, { chosen, own }: Languages): string {
  const theirs = own.flatMap((tag) => offered(tag) ?? [])
  // Latin letters of a person whose languages are written in others are English, even two words.
  const english = theirs.length > 0 && theirs.every((tag) => tag === 'en' || OTHER_LETTERS.has(tag))
  const already = writtenIn(text, chosen) || (chosen === 'en' && english && isLatin(text))
  if (!already) return chosen
  const others = [...theirs, 'en', 'es'].filter((tag) => root(tag) !== root(chosen))
  return others[0] ?? chosen
}
