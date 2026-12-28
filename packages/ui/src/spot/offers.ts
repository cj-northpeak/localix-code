/**
 * The buttons of the window over an app: the deeds at hand where the person is (`kind-of.ts`,
 * `kinds.ts`), and all there are, which the field's `/` finds. The nearest kind gives most of them,
 * each round it one of its own, so a field in a form offers itself and the form. Pure.
 */
import type { DeedId } from './deeds.ts'
import { DEEDS } from './deeds.ts'
import { kindsOf } from './kind-of.ts'
import { deedsOf } from './kinds.ts'
import { placeOf } from './places.ts'
import type { Spot } from './spot.ts'

/** So many buttons are read at a glance. */
const AT_HAND = 3
/** How many the nearest kind has of them. */
const NEAREST = 2

const labelOf = (deed: DeedId): string => DEEDS[deed].label

export interface Offers {
  readonly atHand: readonly DeedId[]
  /** Those too, and every other of the kinds, the nearest first. */
  readonly all: readonly DeedId[]
}

export function offersOf(spot: Spot): Offers {
  const place = placeOf(spot)
  const each = kindsOf(spot, place).map((kind) => deedsOf(kind, place))
  const [nearest = [], ...round] = each
  // Two kinds may each have a deed of one name (a text of theirs, a page that is read): the nearer.
  const all = [...new Set(each.flat())].filter(
    (deed, at, deeds) => deeds.findIndex((one) => labelOf(one) === labelOf(deed)) === at,
  )
  const first = new Set(nearest.slice(0, NEAREST))
  for (const deeds of round) {
    const own = deeds.find((deed) => !first.has(deed) && all.includes(deed))
    if (own !== undefined && first.size < AT_HAND) first.add(own)
  }
  // Where little stands round it the nearest has the room that is left.
  for (const deed of all) if (first.size < AT_HAND) first.add(deed)
  return { atHand: [...first], all }
}
