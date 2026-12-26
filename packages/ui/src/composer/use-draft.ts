/**
 * The composer's unsent message for one session, kept by the host across a reload (the page's
 * saved state), and fed by the host's signals: parts to insert (the editor's selection, picked
 * context, files from disk) and a request for focus. The field shows every change of it the moment
 * it is made, not at the next drawing, so what is typed meanwhile is never written over. Things to
 * attach go where the caret is, a file that was on its way where it was awaited, a message that
 * comes back after what is there.
 */
import type { DraftPart } from '@localix-code/contracts'
import type { RefObject } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { Draft } from '../host.tsx'
import { EMPTY_DRAFT, useHost } from '../host.tsx'
import { hasWords, inserted, newTo } from './draft-parts.ts'
import type { Placed } from './draft-text.ts'
import { placeAt } from './draft-text.ts'
import type { MessageField } from './field/message-field.ts'
import { listenTo } from './signals.ts'
import { offerCaret, offerCaretIfFree } from '../lib/caret.ts'

/** A change of the draft; one that says a caret puts it there. */
export type DraftChange = (draft: Draft) => Draft | Placed

export interface DraftState {
  readonly draft: Draft
  /** Changes the message; `arrived` is the awaited file the change puts in its place. */
  readonly update: (change: DraftChange, arrived?: string) => void
  /** Puts things into the message at the caret, each it does not hold yet. */
  readonly attach: (parts: readonly DraftPart[]) => void
  readonly clear: () => void
}

/** The composer's field while it is on the screen: an ask may stand in its place. */
export type FieldRef = RefObject<MessageField | null>

/** The draft with `parts` at `at`, or after everything it holds where no field says a caret. */
function attached(draft: Draft, parts: readonly DraftPart[], at: number | null): Draft | Placed {
  const fresh = newTo(draft, parts)
  if (fresh.length === 0) return draft
  const place = at ?? draft.text.length
  return placeAt(draft, { from: place, to: place }, fresh)
}

const caretSaid = (draft: Draft | Placed): number | undefined =>
  'caret' in draft ? draft.caret : undefined

/** The draft alone, without the caret an edit said. */
function kept(draft: Draft | Placed): Draft {
  if (!('caret' in draft)) return draft
  const { caret: _, ...rest } = draft
  return rest
}

export function useDraft(key: string, field: FieldRef): DraftState {
  const host = useHost()
  const [draft, setDraft] = useState<Draft>(() => host.readDraft(key))
  const latest = useRef(draft)
  const update = useCallback(
    (change: DraftChange, arrived?: string) => {
      const made = change(latest.current)
      if (made === latest.current) return
      const next = kept(made)
      latest.current = next
      setDraft(next)
      host.writeDraft(key, next)
      field.current?.show(next, caretSaid(made), arrived)
    },
    [host, key, field],
  )
  const attach = useCallback(
    (parts: readonly DraftPart[]) =>
      update((now) => attached(now, parts, field.current?.caret().to ?? null)),
    [update, field],
  )
  const clear = useCallback(() => update(() => EMPTY_DRAFT), [update])
  // What came between this field's first drawing and its listening is in the kept draft already.
  // So is what another part of the ui changes in it later (a page's comments).
  useEffect(() => {
    const read = () => {
      const outside = host.readDraft(key)
      if (outside === latest.current) return
      latest.current = outside
      setDraft(outside)
      field.current?.show(outside)
    }
    read()
    return host.followDrafts?.(read)
  }, [host, key, field])
  useEffect(
    () =>
      listenTo(host, {
        insert: (signal) => {
          // On its way off the screen: the words are for the chat that takes its place.
          if (signal.into !== undefined && signal.into !== key) return
          const file = signal.attached ?? ''
          const awaited = field.current?.awaitedAt(file) ?? null
          if (hasWords(signal.parts) || signal.back) update((now) => inserted(now, signal))
          // A file that was awaited leaves the caret where the person has it by now.
          else if (awaited !== null)
            update((now) => kept(attached(now, signal.parts, awaited)), file)
          else attach(signal.parts)
          const offer = signal.back ? offerCaretIfFree : offerCaret
          offer(field.current?.node)
        },
        focus: () => offerCaret(field.current?.node),
      }),
    [host, key, update, attach, field],
  )
  return { draft, update, attach, clear }
}
