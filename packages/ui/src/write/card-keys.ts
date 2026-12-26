/**
 * What a key comes to on the card (`card-state.ts`). Its field has the focus, so what is typed is
 * typed; while the field is empty the keys that move and choose are the card's. Those with Command
 * (Ctrl off a Mac) are known by their place, the same in every layout. Pure.
 */
import type { CardAct, CardStage, CardState } from './card-state.ts'
import { piecesOf, rowsOf } from './card-state.ts'

export type CardKeyEvent = Pick<
  KeyboardEvent,
  'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'isComposing'
>

const OPEN: CardStage = 'open'

/** The keys pressed alone. */
const ALONE: Readonly<Record<string, (state: CardState) => CardAct | null>> = {
  Escape: () => ({ kind: 'escape' }),
  Enter: () => ({ kind: 'enter' }),
  ArrowDown: (state) => (rowsOf(state).length > 0 ? { kind: 'walk', by: 1 } : null),
  ArrowUp: (state) => (rowsOf(state).length > 0 ? { kind: 'walk', by: -1 } : null),
  ArrowRight: (state) => (walks(state) ? { kind: 'step', by: 1 } : null),
  ArrowLeft: (state) => (walks(state) ? { kind: 'step', by: -1 } : null),
  ' ': (state) => (walks(state) && state.word !== null ? { kind: 'word', at: state.word } : null),
}

/** The arrows go over the corrected words: nothing is typed they could go over instead. */
const walks = (state: CardState): boolean =>
  state.words === '' && !state.busy && piecesOf(state).length > 0

/** The keys pressed with Command, by their place. */
const COMMANDS: Readonly<Record<string, (state: CardState, selected: boolean) => CardAct | null>> =
  {
    // A text the person has selected is what they copy.
    KeyC: (_, selected) => (selected ? null : { kind: 'copy' }),
    Enter: () => ({ kind: 'chat' }),
    NumpadEnter: () => ({ kind: 'chat' }),
    Period: (state) => (state.busy ? { kind: 'stop' } : null),
  }

/** A digit chooses its row, unless it goes on with what is typed. */
function digit(state: CardState, key: string): CardAct | null {
  const row = /^[1-9]$/.test(key) ? Number(key) - 1 : -1
  const chooses = row >= 0 && row < rowsOf(state).length && state.words === ''
  return chooses ? { kind: 'choose', row } : null
}

/** A key with nothing held but Shift. */
function bare({ key, shiftKey }: CardKeyEvent, state: CardState): CardAct | null {
  if (state.stage !== OPEN) return key === 'Escape' ? { kind: 'escape' } : null
  if (key === 'Tab') return state.modes.length > 1 ? { kind: 'next', by: shiftKey ? -1 : 1 } : null
  return shiftKey ? null : (ALONE[key]?.(state) ?? digit(state, key))
}

/** The act `event` asks of the card; null where the key is the field's or a control's own. */
export function cardKey(
  event: CardKeyEvent,
  state: CardState,
  at: { readonly mac: boolean; readonly selected: boolean },
): CardAct | null {
  if (event.isComposing || event.altKey) return null
  const { metaKey, ctrlKey, shiftKey } = event
  if (!metaKey && !ctrlKey) return bare(event, state)
  const command = metaKey === at.mac && ctrlKey !== at.mac && !shiftKey
  if (!command || state.stage !== OPEN) return null
  return COMMANDS[event.code]?.(state, at.selected) ?? null
}
