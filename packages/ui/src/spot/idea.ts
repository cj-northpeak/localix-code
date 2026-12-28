/**
 * An idea for the project in an agent's answer: its last line, asked for with the answer itself, so
 * it costs no question of its own (`IDEA_ASK`). It is taken off before the answer is shown, also
 * while the line is still coming, and the shell keeps it in the project's folder (`src-tauri/ideas`),
 * for the agent only answers and writes no file. Pure.
 */

const CATEGORIES = ['feature', 'problem', 'quality', 'measure', 'growth', 'research'] as const
type Category = (typeof CATEGORIES)[number]

/** An agent's own word goes no higher than P1: what comes before all else a person says. */
const PRIORITIES = ['P1', 'P2', 'P3'] as const
type Priority = (typeof PRIORITIES)[number]

export interface Idea {
  readonly category: Category
  readonly priority: Priority
  /** The part of the project it is for; empty: all of it. */
  readonly area: string
  readonly title: string
  readonly thought: string
}

const MARK = 'IDEA:'

/** Told to the agent where the person has ideas kept for the project. */
export const IDEA_ASK = `If what the person has in front of them holds a thought worth keeping for their project (a need, a complaint, a comparison, a good question), end your answer with one more line:
${MARK} category | priority | part of the project | name in a few words | the thought and why it matters here, in a sentence or two
The category is one of ${CATEGORIES.join(', ')}. P1: many ask for it or it stops them. P2: of clear use. P3: perhaps. Write it in the language of the project's own notes, in your own words, and say nothing of it in the answer. Most of the time there is none: then leave the line out.`

const oneOf = <T extends string>(all: readonly T[], word: string, other: T): T =>
  all.find((one) => one.toLowerCase() === word.toLowerCase()) ?? other

function read(line: string): Idea | null {
  const [category = '', priority = '', area = '', title = '', ...rest] = line
    .split('|')
    .map((part) => part.trim())
  const thought = rest.join(' | ')
  // Half a line is no idea: a name with nothing said of it helps nobody later.
  if (title === '' || thought === '') return null
  return {
    category: oneOf(CATEGORIES, category, 'research'),
    priority: oneOf(PRIORITIES, priority, 'P3'),
    area,
    title,
    thought,
  }
}

export interface Told {
  /** The answer as the person sees it. */
  readonly text: string
  readonly idea: Idea | null
}

/** Takes the idea off `answer`; `whole`: all of it has come. */
export function ideaIn(answer: string, whole: boolean): Told {
  const trimmed = whole ? answer.trimEnd() : answer
  const from = trimmed.lastIndexOf('\n') + 1
  const last = trimmed.slice(from)
  const before = trimmed.slice(0, from).trimEnd()
  if (last.startsWith(MARK))
    return { text: before, idea: whole ? read(last.slice(MARK.length)) : null }
  // The mark may be on its way: its first letters are not shown to be taken back.
  const coming = !whole && last !== '' && MARK.startsWith(last)
  return { text: coming ? before : answer, idea: null }
}
