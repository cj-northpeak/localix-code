/**
 * Short steps: `click e12` is one `window` action in a few words, given as a string in `steps`. The
 * verbs are one table, which builds each step's action and is printed as the guide's `commands`
 * topic, so the short form and the action never drift apart. A verb Chrome cannot do (a script, a
 * size, a terminal) is not in it, nor `list`, the tool's own call.
 */
import type { KeyPrefix, TabWords } from './keys.ts'
import { CHROMES, tabKey, tabWords } from './keys.ts'
import { distance, words } from './short-words.ts'

type Action = Record<string, unknown>

/** A step's words as its verb reads them. */
interface Given {
  readonly tab: string | null
  readonly words: readonly string[]
  readonly flags: ReadonlyMap<string, string | null>
  readonly usage: (why: string) => Error
}

/** One verb: how it is written, what it does, and how its words become an action. */
interface Verb {
  readonly synopsis: string
  readonly says: string
  /** Whether its first word may name its tab: it does when it looks like one and what the verb
   *  needs still follows it. */
  readonly tab: boolean
  /** The words it needs after its tab, at least. */
  readonly needs: number
  /** The flags it takes; a name ending in `=` is followed by a value. */
  readonly flags: readonly string[]
  readonly build: (given: Given) => Action
}

const text = (given: Given, from = 0): string | undefined =>
  given.words.length > from ? given.words.slice(from).join(' ') : undefined

function number(given: Given, name: string): number | undefined {
  const value = given.flags.get(name)
  if (value === undefined || value === null) return undefined
  if (!/^\d+$/.test(value)) throw given.usage(`\`--${name}\` takes a number, not \`${value}\``)
  return Number(value)
}

/** The action `name` on the tab given, with only the fields that have a value. */
function action(name: string, given: Given, fields: Action = {}): Action {
  const set = Object.entries(fields).filter(([, value]) => value !== undefined)
  return {
    action: name,
    ...(given.tab === null ? {} : { tab: given.tab }),
    ...Object.fromEntries(set),
  }
}

/** The words of a step taken two and two: each control with what it is given. */
function paired(given: Given, field: string, lacks: string): Action {
  const fields: Record<string, string> = {}
  for (let at = 0; at < given.words.length; at += 2) {
    const [ref, value] = [given.words[at] ?? '', given.words[at + 1]]
    if (value === undefined) throw given.usage(`${ref} has no ${lacks}`)
    fields[ref] = value
  }
  return action('interact', given, { [field]: fields })
}

/** The controls a step names, one word each; `at 640,380` is two, and one place. */
function places(given: Given): string | string[] {
  const out: string[] = []
  for (let at = 0; at < given.words.length; at++) {
    const [word = '', next = ''] = [given.words[at], given.words[at + 1]]
    const point = word === 'at' && /^\d/.test(next)
    out.push(point ? `at ${next}` : word)
    if (point) at++
  }
  return out.length === 1 ? (out[0] ?? '') : out
}

/** A corner of the screen, which only the system's own place has, is two words and one place. */
function cornerOf({ tab, words: said }: Given): string | null {
  const corner = said.join(' ')
  const isCorner = /^(top|bottom) (left|right)$/i.test(corner)
  return isCorner && tab?.toLowerCase() === 'system' ? corner : null
}

/** A verb that does one thing to the controls it names. */
const pointer = (name: string, field: string, says: string): Verb => ({
  synopsis: `${name} [TAB] REF…`,
  says,
  tab: true,
  needs: 1,
  flags: [],
  build: (g) => action('interact', g, { [field]: places(g) }),
})

/** Every verb, each one `window` action, by name. */
const VERBS: Readonly<Record<string, Verb>> = {
  open: {
    synopsis: 'open URL',
    says: 'a page in a new tab: an address (localhost:3000)',
    tab: false,
    needs: 1,
    flags: [],
    build: (g) => action('open', g, { url: text(g) }),
  },
  goto: {
    synopsis: 'goto [TAB] URL',
    says: 'another address in a page',
    tab: true,
    needs: 1,
    flags: [],
    build: (g) => action('interact', g, { url: text(g) }),
  },
  click: pointer('click', 'click', 'click controls in order'),
  double: pointer('double', 'double_click', 'double-click'),
  right: pointer('right', 'right_click', 'right-click'),
  hover: {
    ...pointer('hover', 'hover', 'rest the pointer: a menu that opens on hover'),
    build: (g) => action('interact', g, { hover: cornerOf(g) ?? places(g) }),
  },
  drag: {
    synopsis: 'drag [TAB] REF REF',
    says: 'drag the first onto the second',
    tab: true,
    needs: 2,
    flags: [],
    build: (g) => paired(g, 'drag', 'place to go to'),
  },
  fill: {
    synopsis: 'fill [TAB] REF TEXT [REF TEXT]…',
    says: 'what fields are to hold',
    tab: true,
    needs: 1,
    flags: [],
    build: (g) => paired(g, 'fill', 'text'),
  },
  select: {
    synopsis: 'select [TAB] REF OPTION',
    says: 'pick an option',
    tab: true,
    needs: 2,
    flags: [],
    build: (g) => action('interact', g, { select: { [g.words[0] ?? '']: text(g, 1) ?? '' } }),
  },
  type: {
    synopsis: 'type [TAB] TEXT',
    says: 'text where the focus is, after what is there',
    tab: true,
    needs: 1,
    flags: [],
    build: (g) => action('interact', g, { type: text(g) }),
  },
  press: {
    synopsis: 'press [TAB] KEY… [--delay MS]',
    says: 'press keys: Enter, Tab, Ctrl+A',
    tab: true,
    needs: 1,
    flags: ['delay='],
    build: (g) => action('interact', g, { keys: [...g.words], key_delay_ms: number(g, 'delay') }),
  },
  find: {
    synopsis: 'find [TAB] TEXT [--in REF]',
    says: 'bring TEXT into sight, through a long list to it',
    tab: true,
    needs: 1,
    flags: ['in='],
    build: (g) => action('interact', g, { find: text(g), within: g.flags.get('in') ?? undefined }),
  },
  scroll: {
    synopsis: 'scroll [TAB] down|up|top|bottom [--in REF]',
    says: 'a screen on or back, or to an end',
    tab: true,
    needs: 1,
    flags: ['in='],
    build: (g) =>
      action('interact', g, { scroll: text(g), within: g.flags.get('in') ?? undefined }),
  },
  wait: {
    synopsis: 'wait [TAB] TEXT [--ms N]',
    says: 'until TEXT shows, at most N ms',
    tab: true,
    needs: 1,
    flags: ['ms='],
    build: (g) => action('interact', g, { wait_for: text(g), yield_ms: number(g, 'ms') }),
  },
  read: {
    synopsis: 'read [TAB] [--in REF] [--text [--from N]]',
    says: 'the page as it is; --in one part of it whole, --text its whole text too',
    tab: true,
    needs: 0,
    flags: ['in=', 'text', 'from='],
    build: (g) =>
      action('interact', g, {
        within: g.flags.get('in') ?? undefined,
        read: g.flags.has('text') ? true : undefined,
        offset: number(g, 'from'),
      }),
  },
  shot: {
    synopsis: 'shot [TAB] [--of REF]',
    says: 'a picture of a page, or of one element (a ref or CSS)',
    tab: true,
    needs: 0,
    flags: ['of='],
    build: (g) => action('screenshot', g, { selector: g.flags.get('of') ?? undefined }),
  },
}

/** The words and flags of `rest`, and where the words after `--` begin. */
function split(row: Verb, rest: readonly string[], usage: (why: string) => Error) {
  const flags = new Map<string, string | null>()
  const kept: string[] = []
  let literal = Infinity
  for (let at = 0; at < rest.length; at++) {
    const word = rest[at] ?? ''
    if (literal !== Infinity || !word.startsWith('--')) kept.push(word)
    else if (word === '--') literal = kept.length
    else {
      const flag = row.flags.find((one) => one.replace(/=$/, '') === word.slice(2))
      if (flag === undefined) throw usage(`no option \`${word}\``)
      const value = flag.endsWith('=') ? rest[++at] : null
      if (value === undefined) throw usage(`\`${word}\` needs a value`)
      flags.set(flag.replace(/=$/, ''), value)
    }
  }
  return { flags, kept, literal }
}

/** The keys that have a name, as one may be written in small letters. */
const KEYS = new Set(
  (
    'enter return tab escape esc space spacebar backspace delete del home end pageup pagedown ' +
    'up down left right arrowup arrowdown arrowleft arrowright'
  ).split(' '),
)

/** `rest`, the words after the verb, read by its row: flags by name, the tab (one of `tabs`) first. */
function read(name: string, row: Verb, rest: readonly string[], tabs: TabWords): Given {
  const usage = (why: string) => new Error(`${name}: ${why}: ${row.synopsis}`)
  const { flags, kept, literal } = split(row, rest, usage)
  const [first = ''] = kept
  const count = row.tab ? tabWords(kept.slice(0, literal), tabs) : 0
  const isTab = count > 0 && kept.length - count >= row.needs
  // Half of an app's name may be a tab too, and is not meant.
  if (count > 1 && !isTab) throw usage('needs more')
  const tab = isTab ? kept.splice(0, count).join(' ') : null
  if (kept.length < row.needs) throw usage('needs more')
  const isWord = /^[a-z]{3,}$/.test(first) && !KEYS.has(first)
  if (name === 'press' && tab === null && kept.length > 1 && isWord) {
    const all = tabs.names === undefined ? '' : `, which are ${tabs.names.join(' and ')}`
    throw usage(`\`${first}\` is no key and none of the tabs${all}`)
  }
  return { tab, words: kept, flags, usage }
}

/** One step written as a string, as its action, its tab one of `tabs`; an `Error` that
 *  says how it is written. */
export function stepOf(line: string, tabs: TabWords = CHROMES): Action {
  const [name, ...rest] = words(line)
  if (name === undefined) throw new Error('a step is empty')
  const row = VERBS[name]
  if (row === undefined) {
    const names = Object.keys(VERBS)
    const near = names
      .map((one) => ({ one, far: distance(one, name) }))
      .filter(({ far }) => far <= 2)
      .toSorted((a, b) => a.far - b.far)[0]
    const guess = near === undefined ? '' : `, did you mean \`${near.one}\`?`
    throw new Error(`no command \`${name}\`${guess} The commands: ${names.join(', ')}`)
  }
  return row.build(read(name, row, rest, tabs))
}

const LEAD = `Short steps: each a \`window\` action in a few words, given as a string in \`steps\`.
\`{"action": "steps", "steps": ["<step>", …]}\`, each step one of these, or an action's object:`

/** How a step finds its tab and runs, its keys under `prefix`. */
const rules = (prefix: KeyPrefix): string => {
  const [first, third] = [tabKey(prefix, 1), tabKey(prefix, 3)]
  return `TAB (\`${first}\`) comes first, and only when what the step needs still follows it: \`wait ${third}
ready\` waits in ${third} for "ready", \`wait ${third}\` waits for "${third}". With none, a step works in the page
the step before used, else the one you used last; each answer starts with its tab's id.
REF is a ref of the outline (\`e12\`) or a control's exact name (\`click "Create account"\`), so a
page you have not read is worked in one call. A step splits into words as a shell does, with no
substitution: quote a TEXT of several words. TEXT has no escapes: \`\\n\` is a backslash and an n;
Enter is \`press Enter\`. After \`--\` the rest of the step is values.

\`\`\`json
{"action": "steps", "steps": ["open localhost:3000", "click \\"Create account\\"", "wait Welcome"]}
{"action": "steps", "steps": ["fill e4 \\"it's me\\"", "click Save", "wait Saved"]}
\`\`\`

The steps run in order in one call, each checked before the first runs. The first that fails or
misses (a ref gone, a name no control has, text that never showed) stops the rest, and the call
is an error. The answer is a line a step and, once, the last step's tab: a page's changes told
against what you last read whole. At most 16 steps, a \`shot\` only last.`
}

/** The table, a line a verb. */
const listed = (verbs: Readonly<Record<string, Pick<Verb, 'synopsis' | 'says'>>> = VERBS): string =>
  Object.values(verbs)
    .map(({ synopsis, says }) => `- \`${synopsis}\`: ${says}.`)
    .join('\n')

/** What `open` opens where there are no addresses. */
const OPENS_APP = {
  synopsis: 'open APP',
  says: 'an app by its name, running or not; what follows is done there',
}

/** The guide's topic of the short commands: the table, then how steps find their tab (a key under
 *  `prefix`) and run. */
export function commandsGuide(prefix: KeyPrefix = ''): string {
  return `${LEAD}\n${listed()}\n\n${rules(prefix)}`
}

/** The same where the hands act in an app, which has no address: how steps run is `said` by it. */
export const appCommands = (said: string): string => {
  const { goto: _, ...verbs } = VERBS
  return `${LEAD}\n${listed({ ...verbs, open: OPENS_APP })}\n\n${said}`
}
