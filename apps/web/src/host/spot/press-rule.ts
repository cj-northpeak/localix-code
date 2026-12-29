/**
 * What the agent may not do in an app of the person's without their word: what cannot be taken back
 * (a message sent, money paid, a thing deleted or published, a leave given), told by the words on a
 * control, a menu's command or a key. All else is done, and a name nobody can read (none at all, or
 * in a script these words are not in) is asked about, since it may be one of them. In the system's
 * own settings all that changes one is asked, a switch as much as a button: there it may be the
 * firewall, or what another app may see. Pure.
 */
import type { ActOp } from '@localix-code/hands'

/** Such words, wherever they stand in a name; the last lines, the same in languages people have
 *  their apps in. */
const GRAVE = new RegExp(
  [
    String.raw`\b(send|submit|pay|buy|order|purchase|checkout|book|donate|bid|withdraw|transfer`,
    String.raw`|delete|remove|erase|discard|trash|empty|clear all|replace|overwrite|reset|revoke`,
    String.raw`|publish|post|share|tweet|merge|deploy|confirm|sign|accept|agree|allow|approve|authori[sz]e`,
    String.raw`|subscribe|unsubscribe|leave|block|deactivate|install|uninstall|quit|log ?out|sign ?out`,
    String.raw`|don.t save)\b`,
    '|отправ|оплат|заплат|купить|заказ|заброн|пожертв|вывест|перевест|удал|стереть|очист|корзин',
    '|замен|перезапис|сброс|отозв|опублик|поделит|подтверд|подпис|отпис|принять|соглас|разреш|одобр',
    '|покинуть|заблок|установ|выйти|завершить|не сохран',
    '|enviar|envoyer|senden|absenden|invia|verzenden|wyślij|gönder|надісл|надішл',
    '|pagar|payer|bezahlen|zahlen|kaufen|comprar|acheter|bestellen|zapłać|kupuję|satın al|сплат|купити',
    '|eliminar|borrar|supprimer|löschen|entfernen|elimina|excluir|verwijder|usuń|видал',
    '|publicar|publier|veröffentlich|pubblica|confirmar|confirmer|bestätig|conferma|onayla|akzeptier|aceptar|accepter',
  ].join(''),
  'iu',
)

/** They say yes to what stands beside them, which the name does not tell. */
const YES = /^(ok|okay|yes|да|ок|oui|sí|sim|ja|tak)$/iu

/** Letters of a script none of these words is in. */
const UNREAD = /[^\p{Script=Latin}\p{Script=Cyrillic}\P{L}]/u

/** Roles whose press only sets, chooses or shows. */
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
  'link',
])

const PRESSES: ReadonlySet<ActOp> = new Set<ActOp>(['click', 'double'])

/** In the system's settings: roles whose press only leads to another page of them; and an icon of the
 *  menu bar, which shows what it has. */
const LEADS = new Set([
  'tab',
  'row',
  'cell',
  'listitem',
  'treeitem',
  'heading',
  'text',
  'link',
  'icon',
])

/** Buttons there that lead back, by their whole name. */
const LEAVES =
  /^(back|forward|cancel|close|search|show details|назад|впер[её]д|отмен(а|ить)|закрыть|поиск)$/iu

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
}

/** Whether the person is asked before it in the system's settings. */
export function asksInSettings({ op, role, name }: Pressed): boolean {
  if (LOOKS.has(op) || role === 'searchbox') return false
  if (!PRESSES.has(op) || GRAVE.test(name)) return true
  return !LEADS.has(role) && !LEAVES.test(name.trim())
}

/** Whether the person is asked before it. */
export function asksFirst({ op, role, name }: Pressed): boolean {
  if (!PRESSES.has(op)) return false
  if (GRAVE.test(name)) return true
  if (SETS.has(role)) return false
  const words = name.trim()
  return words === '' || YES.test(words) || UNREAD.test(words)
}

/** Whether the person is asked before something is dropped on a control of that name: on the Trash it
 *  is deleted, on a person or a channel it may be sent. */
export const asksDrop = (onto: string): boolean => GRAVE.test(onto) || UNREAD.test(onto)

/** Whether the person is asked before that command of the app's menu, told by its own name: what
 *  stands before it in the path only says where it is. */
export function asksOfMenu(path: readonly string[]): boolean {
  const name = path.at(-1) ?? ''
  return GRAVE.test(name) || UNREAD.test(name)
}

/** What is done to all that is chosen in the app, by its name: a file moved to the Trash, a message
 *  sent; and what is not, though it has such a word (Empty Trash, Delete All). */
const OF_CHOSEN =
  /\b(delete|remove|erase|(to|into) (the )?(trash|bin)|send|share|publish|post|merge)\b|удал|в корзин|отправ|подел|опублик/iu
const OF_ALL = /\b(all|every|empty)\b|\bвсе\b|(^|\s)всё?(\s|$)|очист/iu

/** Whether a command of that name is of what is chosen, which the person is then told. */
export const isOfChosen = (name: string): boolean => OF_CHOSEN.test(name) && !OF_ALL.test(name)

/** Whether keys pressed together delete what is chosen. */
export const deletes = (chord: string): boolean => /(^|\+)(backspace|delete)$/i.test(chord)

/** What a control the keys went to last says of Return there. */
export type At = Pick<Pressed, 'role' | 'name'> | null

/** Return there finds, chooses or goes, and sends nothing. */
const FINDS = new Set(['searchbox', 'combobox', 'option', 'listitem', 'treeitem', 'row', 'link'])
const FINDS_BY_NAME = /\b(search|find|filter|address|url)\b|поиск|найти|фильтр|адрес/iu

const findsAt = (at: At): boolean =>
  at !== null && (FINDS.has(at.role) || FINDS_BY_NAME.test(at.name))

/** With a modifier held they delete, end the app or shut a window without saving. */
const GRAVE_KEYS = new Set(['backspace', 'delete', 'q', 'd'])
const isArrow = (key: string): boolean => /^(arrow)?(up|down|left|right)$|^(home|end)$/.test(key)

function asksKey(chord: string, at: At): boolean {
  const parts = chord.toLowerCase().split('+')
  const key = parts.pop() ?? ''
  const held = parts.filter((part) => part !== 'shift')
  const shift = held.length < parts.length
  // With Shift it breaks a line; with another key held it sends wherever it is.
  if (key === 'enter' || key === 'return') return held.length > 0 || (!shift && !findsAt(at))
  if (key === 'space' || key === ' ') return !shift && !findsAt(at)
  if (held.length === 0 || isArrow(key)) return false
  // Two keys held are an app's own shortcut, which some send by.
  return GRAVE_KEYS.has(key) || (held.length + (shift ? 1 : 0) > 1 && key !== 'z')
}

/** The first of `keys` the person is asked about: Return and Space, which press and send, and the
 *  shortcuts that delete, end or may send; null, none. `at`: where the keys go. */
export const keyToAsk = (keys: readonly string[], at: At = null): string | null =>
  keys.find((chord) => asksKey(chord, at)) ?? null
