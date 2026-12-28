/**
 * The agent's answer: a document at full width with no frame, drawn by flowdown as it streams.
 * Once it settles, a quiet Copy appears under it on hover or focus; the small window over another
 * app has its own.
 */
import type { TextItem } from '@localix-code/contracts'
import { memo } from 'react'

import { useSlots } from '../../slots.tsx'
import { messageContext } from '../../lib/vscode-context.ts'
import { CopyText } from './copy-text.tsx'
import { Markdown } from './markdown.tsx'

export const AgentText = memo(function AgentText({ item }: { readonly item: TextItem }) {
  const { small } = useSlots()
  return (
    <div
      className="lx-agent"
      data-vscode-context={item.streaming ? undefined : messageContext(item.markdown)}
    >
      <Markdown text={item.markdown} streaming={item.streaming} reply={item.id} />
      {item.streaming || small ? null : (
        <div className="lx-agent-actions">
          <CopyText label="Copy" text={() => item.markdown} />
        </div>
      )}
    </div>
  )
})
