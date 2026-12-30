/**
 * The tools this window has for every chat of its computer (`ai.localix/everyChat`), said to localixd
 * as soon as it is linked (`_ai.localix/mcp/serve`): a chat begun on a phone finds them though no chat
 * is open here, which is otherwise what tells of them (`mcpServers`, `tx.ts`).
 */
import type { CallError } from './link.ts'
import type { Tx } from './tx.ts'
import { call, log } from './tx.ts'
import { bool, child, obj, str } from './wire.ts'

export function serveTools(tx: Tx): void {
  for (const server of tx.state.mcp) {
    const said = obj(server)
    const [name, serverId] = [str(said, 'name'), str(said, 'serverId')]
    const isEvery = bool(child(said, '_meta'), 'ai.localix/everyChat') === true
    if (isEvery && name !== null && serverId !== null)
      call(tx, '_ai.localix/mcp/serve', { name, serverId }, { kind: 'serve' })
  }
}

/** Refused to a window of another computer: its chats have the tools it declares with each. */
export function onServeFailed(tx: Tx, error: CallError): void {
  log(tx, 'debug', `the window's tools are not served to every chat: ${error.message}`)
}
