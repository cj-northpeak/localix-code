/**
 * What a whole utterance says to the window and not to the agent: yes or no to a question that stands, or
 * one of the few things a small window does. Only all of it counts: "yes" is an answer, "yes, but
 * first look at the other one" is a message. Pure.
 */

export type SpokenCommand = 'anew' | 'fold' | 'stop'

const bare = (text: string): string =>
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
  "no|nope|don't|don't do it|no don't|cancel|not now|stop",
  'нет|неа|нет не надо|не надо|не нужно|отмена|отмени|не сейчас|запрещаю|стоп|нельзя',
  'ні|не треба|скасуй|nein|non|não|nie|hayır',
)

const COMMANDS: { readonly [C in SpokenCommand]: ReadonlySet<string> } = {
  anew: wordsOf(
    'new session|new chat|start over',
    'новая сессия|новый чат|новый разговор|начни заново|начнем заново|нова сесія',
  ),
  fold: wordsOf(
    "close|fold|hide|that's all|thanks|thank you",
    'сверни|свернись|закрой|закройся|скройся|все|это все|спасибо|все спасибо|спасибо все|дякую',
  ),
  stop: wordsOf('stop|cancel', 'стоп|остановись|останови|хватит|отмена|зупинись'),
}

/** Null, it is neither. */
export function answerIn(text: string): boolean | null {
  const said = bare(text)
  if (YES.has(said)) return true
  return NO.has(said) ? false : null
}

/** Null, it is for the agent. */
export function commandIn(text: string): SpokenCommand | null {
  const said = bare(text)
  const all = Object.entries(COMMANDS) as readonly (readonly [SpokenCommand, ReadonlySet<string>])[]
  return all.find(([, words]) => words.has(said))?.[0] ?? null
}
