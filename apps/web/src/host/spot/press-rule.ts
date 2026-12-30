/**
 * What the agent may not do in an app of the person's without their word: what cannot be taken back
 * (a message sent, money paid, a thing deleted or published, a leave given), told by the words on a
 * control, a menu's command or a key. All else is done: a question that need not be asked teaches
 * the person to say yes unread. So a name is grave by what its press does, not by a word it has
 * somewhere ("Order by date", a post in a list), and only a name in a script these words are not in is
 * asked about unread. In the system's own settings a switch and a button are asked: there it may be the
 * firewall, or what another app may see. Pure.
 */
import type { ActOp } from '@localix-code/hands'

import { chordOf } from './app-chord.ts'

/** Such words as a control is named by them; the last lines, the same in languages people have
 *  their apps in. */
const GRAVE = new RegExp(
  [
    String.raw`\b(send|submit|pay|buy|purchase|(place|complete) (the |your |my )?order|order now|book now|donate|bid|withdraw|transfer`,
    String.raw`|delete|remove|erase|discard|trash|empty|clear all|replace|overwrite|reset|revoke`,
    String.raw`|publish|post|tweet|merge|deploy|confirm|sign(?! ?(in|up)\b)|agree|allow|approve|authori[sz]e`,
    String.raw`|subscribe|leave|block|deactivate|uninstall|log ?out|sign ?out|don.t save)\b`,
    '|отправ|оплат|заплат|купить|заказать|оформить заказ|заброн|пожертв|(вывести|перевести) (деньг|средств)',
    '|удал|стереть|очист|(переместить|перенести|убрать) в корзин|замени|перезапис|сброс|отозв',
    '|опублик|подтверд|подпис|соглас|разреш|одобр|покинуть|заблок|выйти|не сохран',
    '|enviar|envoyer|senden|absenden|invia|verzenden|wyślij|gönder|надісл|надішл',
    '|pagar|payer|bezahlen|zahlen|kaufen|comprar|acheter|bestellen|zapłać|kupuję|satın al|сплат|купити',
    '|eliminar|borrar|supprimer|löschen|entfernen|elimina|excluir|verwijder|usuń|видал',
    '|publicar|publier|veröffentlich|pubblica|confirmar|confirmer|bestätig|conferma|onayla|akzeptier|aceptar|accepter',
  ].join(''),
  'iu',
)

/** So many words name what a press does; more tell of something, whose first ones do. */
const NAME_WORDS = 5
const FIRST_WORDS = 2

/** Whether a press on what is so named does such a thing. */
function isGrave(name: string): boolean {
  const words = name.trim().split(/\s+/u)
  const does = words.length > NAME_WORDS ? words.slice(0, FIRST_WORDS) : words
  return GRAVE.test(does.join(' '))
}

/** Letters of a script none of these words is in. */
const UNREAD = /[^\p{Script=Latin}\p{Script=Cyrillic}\P{L}]/u

/** Roles whose press only sets, chooses or shows, whatever their names speak of. */
const SETS = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'spinbutton',
  'slider',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'option',
  'row',
  'cell',
  'listitem',
  'treeitem',
  'heading',
  'text',
  'icon',
])

const PRESSES: ReadonlySet<ActOp> = new Set<ActOp>(['click', 'double'])

/** In the system's settings: roles that may give or take away what cannot be told by the name. */
const TURNS = new Set(['switch', 'checkbox', 'button'])

/** Buttons there that lead back, by their whole name; one that ends in dots leads on. */
const LEAVES =
  /^(back|forward|cancel|close|search|show details|назад|впер[её]д|отмен(а|ить)|закрыть|поиск)$|(…|\.{3})$/iu

/** What changes nothing there, whatever it is done to. */
const LOOKS: ReadonlySet<ActOp> = new Set<ActOp>(['hover', 'context'])

/** What gives another program a leave of the system's, or takes one from it. */
const LEAVE = new RegExp(
  [
    String.raw`\b(allow|authori[sz]e|erlauben|zulassen|autoriser|permitir|consenti|toestaan|zezwól|izin ver)`,
    '|разреш|запрет|дозвол|заборон|允许|允許|許可|허용',
  ].join(''),
  'iu',
)

/** Whether a control of the system's own, by its name, answers its question about a permission: that
 *  is the person's alone, and no agent is asked about for. */
export const isLeave = (name: string): boolean => LEAVE.test(name)

export interface Pressed {
  readonly op: ActOp
  readonly role: string
  readonly name: string
  /** It is a line that leads on to what it names (`Control`). */
  readonly leads?: boolean
}

/** Whether the person is asked before it in the system's settings. */
export function asksInSettings({ op, role, name, leads = false }: Pressed): boolean {
  if (LOOKS.has(op) || !TURNS.has(role)) return false
  // What stands behind it is asked about there.
  if (role === 'button' && leads) return isGrave(name)
  return role !== 'button' || isGrave(name) || !LEAVES.test(name.trim())
}

/** Whether the person is asked before it. */
export function asksFirst({ op, role, name }: Pressed): boolean {
  if (!PRESSES.has(op) || SETS.has(role)) return false
  // A link in such a script is one of a page that is read, as any other text of it.
  return isGrave(name) || (role !== 'link' && UNREAD.test(name))
}

/** Whether the person is asked before that is picked, by its words, in a control of that role: a menu that a
 *  button opens has commands in it, and so may a list to pick from. */
export const asksChoice = (role: string, value: string): boolean =>
  isGrave(value) || (!SETS.has(role) && UNREAD.test(value))

/** Whether the person is asked before something is dropped on a control of that name: on the Trash it
 *  is deleted, on a person or a channel it may be sent. */
export const asksDrop = (onto: string): boolean => GRAVE.test(onto) || UNREAD.test(onto)

/** Whether the person is asked before that command of the app's menu, told by its own name: what
 *  stands before it in the path only says where it is. */
export function asksOfMenu(path: readonly string[]): boolean {
  const name = path.at(-1) ?? ''
  return isGrave(name) || UNREAD.test(name)
}

/** What is done to all that is chosen in the app, by its name: a file moved to the Trash, a message
 *  sent; and what is not, though it has such a word (Empty Trash, Delete All). */
const OF_CHOSEN =
  /\b(delete|remove|erase|(to|into) (the )?(trash|bin)|send|share|publish|post|merge)\b|удал|в корзин|отправ|подел|опублик/iu
const OF_ALL = /\b(all|every|empty)\b|\bвсе\b|(^|\s)всё?(\s|$)|очист/iu

/** Whether a command of that name is of what is chosen, which the person is then told. */
export const isOfChosen = (name: string): boolean => OF_CHOSEN.test(name) && !OF_ALL.test(name)

const ERASES = new Set(['backspace', 'delete'])
/** What presses the control it stands on. */
const PRESSING = new Set(['enter', 'space'])

/** Whether keys pressed together delete what is chosen. */
export const deletes = (chord: string): boolean => ERASES.has(chordOf(chord).key)

/** The control the keys go to; null, nobody knows which. */
export type At = Pick<Pressed, 'role' | 'name'> | null

/** Fields where Return sends what is written: a chat's, a comment's; and those that only find in them. */
const TALKS =
  /\b(message|reply|comment|chat|prompt|ask)\b|сообщ|ответ|коммент|напис|nachricht|mensaje|messaggio|wiadomo|повідом/iu
const FINDS = /\b(search|find|filter|address|url)\b|поиск|найти|фильтр|адрес/iu

/** Whether Return or Space there is asked about: it sends in a chat's field, and presses a button. */
function asksThere(key: string, at: At, settings: boolean): boolean {
  const isReturn = key === 'enter'
  if (settings) return isReturn || at === null || asksInSettings({ op: 'click', ...at })
  if (at === null) return isReturn
  if (at.role === 'textbox') return isReturn && TALKS.test(at.name) && !FINDS.test(at.name)
  return asksFirst({ op: 'click', ...at })
}

function asksKey(chord: string, at: At, settings: boolean): boolean {
  const { held: all, key } = chordOf(chord)
  const held = all.filter((part) => part !== 'shift')
  const shift = held.length < all.length
  // With Shift it breaks a line; with another key held it sends wherever it is.
  if (held.length === 0) return PRESSING.has(key) && !shift && asksThere(key, at, settings)
  if (key === 'enter') return true
  // Of words it takes a line; of anything else, what is chosen.
  if (ERASES.has(key)) return shift || at?.role !== 'textbox'
  // A mail is sent by it.
  return key === 'd' && shift
}

/** The first of `keys` the person is asked about: Return where it sends, what presses a grave button, and
 *  the shortcuts that send or delete; null, none. `at`: where the keys go; `settings`: in the system's own. */
export const keyToAsk = (keys: readonly string[], at: At = null, settings = false): string | null =>
  keys.find((chord) => asksKey(chord, at, settings)) ?? null

/** Whether what a key does is told by the control it goes to. */
function mindsFocus(chord: string): boolean {
  const { held, key } = chordOf(chord)
  return held.length === 0 ? PRESSING.has(key) : ERASES.has(key)
}

/** Whether the keys may go to another control after it: any but one that writes or takes back a letter. */
export function movesFocus(chord: string): boolean {
  const { held, key } = chordOf(chord)
  const isPlain = held.every((part) => part === 'shift')
  return !(isPlain && (key.length === 1 || ERASES.has(key) || (key === 'enter' && held.length > 0)))
}

/** How many of `keys` can be judged by where they go now: up to one whose doing is told by a focus that those
 *  before it may have moved. */
export function runOf(keys: readonly string[]): number {
  const moved = keys.findIndex(movesFocus)
  if (moved < 0) return keys.length
  const next = keys.findIndex((chord, at) => at > moved && mindsFocus(chord))
  return next < 0 ? keys.length : next
}
