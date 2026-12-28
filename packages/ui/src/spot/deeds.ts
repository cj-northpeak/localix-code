/**
 * Every deed by its id, written once however many kinds have it; which of them a thing has is the
 * kinds' table (`kinds.ts`).
 */
import type { Deed } from './deed.ts'
import { PUTS } from './deeds-put.ts'
import { SAYS } from './deeds-say.ts'

export type DeedId = keyof typeof PUTS | keyof typeof SAYS

export const DEEDS: { readonly [D in DeedId]: Deed } = { ...PUTS, ...SAYS }
