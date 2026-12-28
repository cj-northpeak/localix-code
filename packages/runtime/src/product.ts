/**
 * The product Localix Code is to localixd (`ai.localix/product`), said by every host of it: the app, the
 * page, the phone and the extensions show the same chats, so they say one key. It is shown the chats of
 * no product too, those made before localixd kept whose a chat is among them.
 */
import type { ProductMeta } from '@localix-ai/localixd-sdk'

/** A product, by the key it says, and whether it is shown the chats of none beside its own. */
export type Product = ProductMeta

export const LOCALIX_CODE: Product = { key: 'localix-code', unclaimed: true }
