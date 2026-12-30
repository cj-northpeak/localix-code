/**
 * What a whole utterance says to the window and not to the agent: yes or no to a question that stands, how to
 * go on in one of several steps, or one of the few things a window does itself. Only all of it counts: "yes" is an answer, "yes, but
 * first look at the other one" is a message. Pure.
 */

export type SpokenCommand = 'anew' | 'before' | 'fold' | 'insert' | 'stop'

/** How a person goes on in a question: over to what comes next, back a step, or past all of it. */
export type SpokenStep = 'next' | 'back' | 'skip'

/** The words alone, as they are compared. */
export const bare = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replaceAll(/[^\p{L}\p{N}’' ]/gu, ' ')
    .replaceAll('’', "'")
    .replaceAll(/\s+/g, ' ')
    .trim()

const wordsOf = (...lines: readonly string[]): ReadonlySet<string> =>
  new Set(lines.flatMap((line) => line.split('|')))

const YES = wordsOf(
  "yes|yeah|yep|ok|okay|sure|allow|allow it|go ahead|do it|yes please|yes do it|that's fine",
  'да|ага|да да|давай|да давай|конечно|хорошо|ок|окей|можно|разрешаю|разреши|подтверждаю|делай|да делай',
  'дозволяю|добре|звісно|ja|ja bitte|oui|si|sí|claro|sim|tak|evet',
)

const NO = wordsOf(
  "no|nope|don't|don't do it|no don't|cancel|not now",
  'нет|неа|нет не надо|не надо|не нужно|отмена|отмени|не сейчас|запрещаю|нельзя',
  'ні|не треба|скасуй|nein|non|não|nie|hayır',
)

/** A yes for good, where a question has such an answer. */
const ALWAYS = wordsOf(
  "always|always allow|yes always|allow always|yes and don't ask again|don't ask again",
  'всегда|разрешай всегда|всегда разрешай|разрешить всегда|всегда разрешать|да всегда|больше не спрашивай|завжди',
)

const STEPS: { readonly [S in SpokenStep]: ReadonlySet<string> } = {
  next: wordsOf(
    "next|done|send|send it|continue|go on|ready|that's it|that's all|submit",
    'дальше|далее|готово|отправь|отправляй|отправить|продолжай|продолжить|это все|далі|надішли',
  ),
  back: wordsOf('back|go back|previous', 'назад|вернись|вернуться|шаг назад'),
  skip: wordsOf(
    'skip|skip it|skip this|cancel|never mind',
    'пропусти|пропустить|пропускай|отмена|отмени|не надо|неважно|скасуй',
  ),
}

const COMMANDS: { readonly [C in SpokenCommand]: ReadonlySet<string> } = {
  anew: wordsOf(
    'new session|new chat|start over',
    'новая сессия|новый чат|новый разговор|начни заново|начнем заново|нова сесія',
  ),
  before: wordsOf(
    'previous session|last session|go back to the previous session|previous chat',
    'прошлая сессия|предыдущая сессия|прошлый чат|предыдущий чат|вернись в прошлую сессию|попередня сесія',
  ),
  fold: wordsOf(
    "close|fold|hide|that's all|thanks|thank you",
    'сверни|свернись|закрой|закройся|скройся|все|это все|спасибо|все спасибо|спасибо все|дякую',
  ),
  insert: wordsOf(
    'insert|insert it|put it in|paste it|replace it',
    'вставь|вставляй|вставь это|вставь его|вставить|замени|заменяй|встав',
  ),
  stop: wordsOf('stop|cancel', 'стоп|остановись|останови|хватит|отмена|зупинись'),
}

/** What stops the agent, over a question too. */
const HALTS = ['stop', 'stop it', 'стоп', 'остановись', 'останови', 'остановите', 'зупинись']

/** The same at work, where nothing else is listened for and a "wait" can mean nothing but that. */
export const STOPS: readonly string[] = [
  ...HALTS,
  'wait',
  'hold on',
  'подожди',
  'погоди',
  'хватит',
  'прекрати',
]

const LONGEST_FIRST = STOPS.toSorted((a, b) => b.length - a.length)

/** What is left of `said` after the words that stop at its beginning, once or over again; null, it does not begin so. */
function afterStop(said: string): string | null {
  const word = LONGEST_FIRST.find((stop) => said === stop || said.startsWith(`${stop} `))
  if (word === undefined) return null
  const rest = said.slice(word.length).trim()
  return afterStop(rest) ?? rest
}

/** What people say right before a command, or after it: no part of what is to be done. */
const INTERJECTIONS = wordsOf(
  'no|oh|hey|ok|okay|please|well|so|um|uh|hmm|hm|ah',
  'нет|ой|эй|ну|так|ок|окей|пожалуйста|а|ах|эм|хм|все|ні',
)

const PAUSE = /[.,!?;:—–…-]/u

/** `text` from after the interjections it begins with; `parted`: with a pause between them and it, or with none of them. */
function begun(text: string): { readonly said: string; readonly parted: boolean } {
  const [all = '', word = '', gap = ''] = /^([\p{L}’']+)([^\p{L}\p{N}’']+)/u.exec(text) ?? []
  if (!INTERJECTIONS.has(bare(word))) return { said: text, parted: true }
  const next = begun(text.slice(all.length))
  const isLast = next.said.length === text.length - all.length
  return isLast ? { said: next.said, parted: PAUSE.test(gap) } : next
}

const isInterjection = (text: string): boolean =>
  bare(text)
    .split(' ')
    .every((word) => word === '' || INTERJECTIONS.has(word))

/** Said to a question: not an answer to it, but an end to the work it is asked for. */
export const isHalt = (text: string): boolean => isAmong(text, HALTS)

/** Said to an agent at work. "Stop, use the other file" stops it, and what comes after the pause is the next message; with no
 *  pause to part them ("stop the server") it stops too, and the message is all of it. Interjections may stand before the word;
 *  with no pause after them it is to be said by itself ("no stop signs" is no command). Null, it was no stop. */
export function stopIn(text: string): { readonly rest: string } | null {
  const { said, parted } = begun(text.trim())
  const rest = afterStop(bare(said))
  if (rest === null) return null
  if (isInterjection(rest)) return { rest: '' }
  const cut = /^[^.,!?;:—–…-]*[.,!?;:—–…-]+\s*/u.exec(said)?.[0] ?? ''
  if (afterStop(bare(cut)) === '') return { rest: said.slice(cut.length) }
  return parted ? { rest: said } : null
}

/** Nothing but a word that stops. */
export const isStop = (text: string): boolean => stopIn(text)?.rest === ''

/** Short answers as they are most often said: told to the computer ahead, it hears one word better. */
export const EXPECTED = {
  yesOrNo: ['yes', 'no', 'да', 'нет', 'не надо'],
  always: ['always', 'always allow', 'всегда', 'разрешай всегда'],
  numbers: ['one', 'two', 'three', 'the second one', 'первый', 'второй', 'третий', 'четвертый'],
  steps: ['next', 'send', 'skip', 'back', 'дальше', 'готово', 'отправь', 'пропусти', 'назад'],
} as const

/** Null, it is neither. */
export function answerIn(text: string): boolean | null {
  const said = bare(text)
  if (YES.has(said)) return true
  return NO.has(said) ? false : null
}

/** Whether it is one of `words`, said by itself. */
export const isAmong = (text: string, words: readonly string[]): boolean =>
  words.some((word) => bare(word) === bare(text))

export const isAlways = (text: string): boolean => ALWAYS.has(bare(text))

function among<K extends string>(
  sets: { readonly [Key in K]: ReadonlySet<string> },
  text: string,
): K | null {
  const said = bare(text)
  const all = Object.entries(sets) as [K, ReadonlySet<string>][]
  return all.find(([, words]) => words.has(said))?.[0] ?? null
}

/** Null, it is an answer, or nothing of the question's. */
export const stepIn = (text: string): SpokenStep | null => among(STEPS, text)

/** Null, it is for the agent. */
export const commandIn = (text: string): SpokenCommand | null => among(COMMANDS, text)
