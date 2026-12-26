/**
 * What the person said: a card at the right, their words as they wrote them (folded past a dozen
 * lines, with Show more), what they attached standing among them where they put it, as the
 * composer's chips: a file or a snippet opens in the editor on a click, a page opens at its address
 * (`sent-opens.ts`), other gathered context opens under the card to show the text that was sent. Until the agent echoes the prompt back it
 * shows a touch lighter.
 */
import type { Intent, PromptPart, UserItem } from '@localix-code/contracts'
import type { ReactNode } from 'react'
import { Fragment, memo, useState } from 'react'

import { useAbilities } from '../../abilities.tsx'
import { PartChip } from '../../composer/part-chip.tsx'
import { pictureNames, sentName } from '../../composer/part-name.ts'
import { SOURCE_GLYPHS } from '../../composer/ref-face.ts'
import { RefGlyph } from '../../composer/ref-glyph.tsx'
import { messageContext } from '../../lib/vscode-context.ts'
import { Collapse } from '../../motion/collapse.tsx'
import { useSessionScope } from '../session-context.tsx'
import { sentOpens } from './sent-opens.ts'

const FOLD_LINES = 12
const FOLD_CHARS = 900

/** The person's own words: a text part (a snippet or context also has text, and a label). */
const wordsOf = (part: PromptPart): string | null =>
  'text' in part && !('label' in part) ? part.text : null

/** The message as words alone, each thing in it by its name: what is folded and copied by. */
function textOf(parts: readonly PromptPart[]): string {
  return parts.map((part) => wordsOf(part) ?? `@${sentName(part)}`).join('')
}

function isLong(text: string): boolean {
  return text.length > FOLD_CHARS || text.split('\n').length > FOLD_LINES
}

function Folding({ long, children }: { readonly long: boolean; readonly children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (!long) return <div className="lx-user-text">{children}</div>
  return (
    <>
      <div className="lx-user-text" data-folded={open ? undefined : ''}>
        {children}
      </div>
      <button
        type="button"
        className="lx-link-button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Show less' : 'Show more'}
      </button>
    </>
  )
}

type ContextPart = Extract<PromptPart, { kind: 'context' }>

/**
 * Gathered context (problems, a terminal, changes) as a chip that shows what was sent; a page,
 * in a host that has pages (one that reads them), opens it instead.
 */
function ContextChip(props: {
  readonly part: ContextPart
  readonly open: boolean
  readonly toggle: () => void
  readonly post: (intent: Intent) => void
}) {
  const { part, open, toggle, post } = props
  // A host that reads pages has them to show: elsewhere the chip shows what was sent.
  const hasPages = useAbilities().context.includes('page')
  const opens = hasPages ? sentOpens(part) : null
  const press = opens === null ? toggle : () => post(opens)
  const title =
    opens === null
      ? open
        ? 'Hide what was sent'
        : 'Show what was sent'
      : `Open ${part.ref ?? part.label}`
  return (
    <span className="lx-chip">
      <button
        type="button"
        className="lx-chip-main"
        title={title}
        aria-expanded={opens === null ? open : undefined}
        onClick={press}
      >
        <RefGlyph glyph={SOURCE_GLYPHS[part.source]} size={13} />
        <span className="lx-chip-name">{part.label}</span>
      </button>
    </span>
  )
}

const isContext = (part: PromptPart): part is ContextPart => 'source' in part && 'label' in part

/** One thing attached, in its place among the words. */
function Attached(props: {
  readonly part: PromptPart
  readonly name: string | null
  readonly open: boolean
  readonly toggle: () => void
}) {
  const { part, name, open, toggle } = props
  const { post } = useSessionScope()
  return (
    <span className="lx-in-text">
      {isContext(part) ? (
        <ContextChip part={part} open={open} toggle={toggle} post={post} />
      ) : (
        <PartChip part={part} name={name} post={post} />
      )}
    </span>
  )
}

export const UserMessage = memo(function UserMessage({ item }: { readonly item: UserItem }) {
  const { parts } = item
  const [shown, setShown] = useState<number | null>(null)
  const at = shown === null ? undefined : parts[shown]
  const opened = at && isContext(at) ? at : null
  const text = textOf(parts)
  const names = pictureNames(parts)
  return (
    <div className="lx-user" data-echo={item.echo} data-vscode-context={messageContext(text)}>
      {parts.length === 0 ? null : (
        <Folding long={isLong(text)}>
          {parts.map((part, index) => (
            // Parts of one sent message never reorder: the position is their identity.
            // oxlint-disable-next-line react/no-array-index-key
            <Fragment key={index}>
              {wordsOf(part) ?? (
                <Attached
                  part={part}
                  name={names[index] ?? null}
                  open={shown === index}
                  toggle={() => setShown(shown === index ? null : index)}
                />
              )}
            </Fragment>
          ))}
        </Folding>
      )}
      <Collapse open={opened !== null}>
        {opened ? <pre className="lx-user-context">{opened.text}</pre> : null}
      </Collapse>
    </div>
  )
})
