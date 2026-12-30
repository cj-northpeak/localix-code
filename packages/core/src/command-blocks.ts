/**
 * A message that begins with one of the agent's commands (`/review`), as the agent can read it. An
 * agent takes a command from a message that is one text, so what stands beside it (files, gathered
 * context) is written into that text: a link where it stood among the words, and what was gathered
 * after them. A picture cannot be written, and goes before the command. Pure.
 */
import type { CommandView } from '@localix-code/contracts'

import type { Block } from './queue-types.ts'
import { baseName, contextOf, locate } from './uris.ts'
import { child, str } from './wire.ts'

const COMMAND = /^\s*\/(\S+)/

/** What a block says among the words, and what it brings after them; null for one that has no words. */
interface Written {
  readonly here: string
  readonly after: string
}

/** A link by the name of what it leads to: gathered context's own, else the file's. */
const link = (uri: string): string =>
  `[@${contextOf(uri)?.label ?? baseName(locate(uri).path)}](${uri})`

const WRITTEN: Readonly<Record<string, (block: Block) => Written | null>> = {
  text: (block) => ({ here: str(block, 'text') ?? '', after: '' }),
  resource_link: (block) => ({ here: link(str(block, 'uri') ?? ''), after: '' }),
  resource: (block) => {
    const resource = child(block, 'resource')
    const uri = str(resource, 'uri') ?? ''
    const text = str(resource, 'text')
    if (text === null) return null
    return { here: link(uri), after: `\n\n<context ref="${uri}">\n${text}\n</context>` }
  },
}

/** Whether the message's first words are a command the agent has. */
function isCommand(blocks: readonly Block[], commands: readonly CommandView[]): boolean {
  const name = COMMAND.exec(str(blocks[0] ?? null, 'text') ?? '')?.[1]
  return name !== undefined && commands.some((command) => command.name === name)
}

/** The blocks to send: the message's own, or a command's with all it can hold in its one text. */
export function commandBlocks(
  blocks: readonly Block[],
  commands: readonly CommandView[],
): readonly Block[] {
  if (blocks.length < 2 || !isCommand(blocks, commands)) return blocks
  const each = blocks.map((block) => ({
    block,
    written: WRITTEN[str(block, 'type') ?? '']?.(block) ?? null,
  }))
  const said = each.flatMap(({ written }) => written ?? [])
  const words = said.map(({ here }) => here).join('')
  const after = said.map((one) => one.after).join('')
  const beside = each.filter(({ written }) => written === null).map(({ block }) => block)
  return [...beside, { type: 'text', text: words.trimEnd() + after }]
}
