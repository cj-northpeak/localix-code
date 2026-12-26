/**
 * A chip in the composer: a ref (its glyph, label and dimmed suffix; the full path on hover; a
 * click opens files, selections and symbols in the editor, another chat here, and anything else
 * where the editor keeps it: Problems, a terminal, Source Control, GitHub) or a picture
 * (`picture-chip.tsx`), each with a remove button. The implicit chip is the focused editor offered as context: dimmed while
 * left out, with an eye that takes it in or leaves it out of this prompt.
 */
import type { ContextRef, DraftPart, Intent } from '@localix-code/contracts'
import { sessionId } from '@localix-code/contracts'
import type { FC, KeyboardEvent } from 'react'
import { useEffect, useRef } from 'react'

import { Icon } from '../icons/icon.tsx'
import { fileContext } from '../lib/vscode-context.ts'
import { nameOf } from './part-name.ts'
import { PictureChip } from './picture-chip.tsx'
import type { RefFace } from './ref-face.ts'
import { refFace } from './ref-face.ts'
import { AttachThumb } from './attaching-chip.tsx'
import { previewAt } from './use-attaching.ts'
import { RefGlyph } from './ref-glyph.tsx'

interface ChipProps {
  readonly part: DraftPart
  /** A comment's number on its page. */
  readonly n?: number | null
  /** What a picture is called where it stands (`part-name.ts`). */
  readonly name?: string | null
  readonly post: (intent: Intent) => void
  readonly remove: () => void
}

function Remove({ remove, name }: { readonly remove: () => void; readonly name: string }) {
  return (
    <button
      type="button"
      className="lx-chip-remove"
      aria-label={`Remove ${name}`}
      title="Remove"
      tabIndex={-1}
      onClick={remove}
    >
      <Icon name="cross" size={10} />
    </button>
  )
}

/** Backspace or Delete on a focused chip takes it out of the message, as in the editor's chat. */
function removeKey(event: KeyboardEvent, remove: () => void): void {
  if (event.key !== 'Backspace' && event.key !== 'Delete') return
  event.preventDefault()
  // The words it stands in take the keys back, the caret where it stood.
  const words = event.currentTarget.closest<HTMLElement>('.lx-composer-input')
  remove()
  words?.focus()
}

/** What the editor's menu needs of a chip that names a file or a folder. */
function contextOf(target: ContextRef, face: RefFace): string | undefined {
  if (face.open) return fileContext(face.open.path, face.open.lines, false, true)
  // A folder opens nothing in the editor but has a path its menu reveals.
  if (face.glyph === 'folder' && 'path' in target && typeof target.path === 'string') {
    return fileContext(target.path, null, true, true)
  }
  return undefined
}

/** What a file attached from this device looks like, while the page that picked it lives. */
const previewOf = (target: ContextRef) =>
  'path' in target && target.path !== null && 'lines' in target && target.lines === null
    ? previewAt(target.path)
    : null

/** Lines join the file's name (`cart.ts:3-9`); a folder is a word of its own (`Changes shop`). */
const beside = (suffix: string): string => (suffix.startsWith(':') ? suffix : ` ${suffix}`)

function RefBody({
  target,
  face,
  n = null,
  post,
  remove,
}: {
  readonly target: ContextRef
  readonly face: RefFace
  readonly n?: number | null
  readonly post: ChipProps['post']
  readonly remove?: () => void
}) {
  const open = face.open
  const preview = previewOf(target)
  const body = (
    <>
      {preview ? (
        <span className="lx-chip-media">
          <AttachThumb preview={preview} />
        </span>
      ) : n !== null ? (
        <span className="lx-chip-n">{n}</span>
      ) : (
        <RefGlyph glyph={face.glyph} size={13} path={'path' in target ? target.path : null} />
      )}
      <span className="lx-chip-name">
        {face.label}
        {face.suffix ? <span className="lx-chip-range">{beside(face.suffix)}</span> : null}
      </span>
    </>
  )
  return (
    <button
      type="button"
      className="lx-chip-main"
      title={face.title}
      onClick={(event) => post(showIntent(target, open, event.altKey))}
      onKeyDown={remove ? (event) => removeKey(event, remove) : undefined}
    >
      {body}
    </button>
  )
}

/**
 * What a click on a chip asks: a file at its lines (beside the editor with Alt), another chat
 * opened here, anything else shown where the editor keeps it (`ref.show`).
 */
function showIntent(target: ContextRef, open: RefFace['open'], side: boolean): Intent {
  if (open) return { type: 'file.open', path: open.path, lines: open.lines, side }
  const chat = 'session' in target ? sessionId(target.session) : null
  if (chat) return { type: 'route', route: { kind: 'session', session: chat } }
  return { type: 'ref.show', ref: target }
}

type Views = {
  readonly [K in DraftPart['kind']]: FC<
    ChipProps & { readonly part: Extract<DraftPart, { kind: K }> }
  >
}

const VIEWS: Views = {
  text: () => null,
  ref: function DraftRef({ part, n = null, post, remove }) {
    const face = refFace(part.ref)
    const chip = useRef<HTMLSpanElement>(null)
    // A comment made on a page comes into sight in the message, which may be longer than the field.
    useEffect(() => {
      if (n !== null) chip.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }, [n])
    return (
      <span
        ref={chip}
        className={previewOf(part.ref) ? 'lx-chip lx-chip-image' : 'lx-chip'}
        data-vscode-context={contextOf(part.ref, face)}
        data-comment={n === null ? undefined : ''}
      >
        <RefBody target={part.ref} face={face} n={n} post={post} remove={remove} />
        <Remove remove={remove} name={face.label} />
      </span>
    )
  },
  // A button either way: it is where the keyboard removes the chip.
  image: ({ part, name: called, post, remove }) => {
    const name = called ?? nameOf(part)
    return (
      <PictureChip
        part={part}
        name={name}
        post={post}
        onKeyDown={(event) => removeKey(event, remove)}
      >
        <Remove remove={remove} name={name} />
      </PictureChip>
    )
  },
}

export function RefChip(props: ChipProps) {
  const View = VIEWS[props.part.kind] as FC<ChipProps>
  return <View {...props} />
}

export interface ImplicitChipProps {
  readonly target: ContextRef
  readonly included: boolean
  readonly toggle: () => void
  readonly post: (intent: Intent) => void
}

export function ImplicitChip({ target, included, toggle, post }: ImplicitChipProps) {
  const face = refFace(target)
  const verb = included ? 'Leave out' : 'Include'
  return (
    <span className="lx-chip lx-chip-implicit" data-off={included ? undefined : ''}>
      <RefBody target={target} face={face} post={post} />
      <button
        type="button"
        className="lx-chip-remove"
        aria-label={`${verb} ${face.label}`}
        aria-pressed={included}
        title={included ? 'Sent with this prompt. Click to leave it out' : 'Click to include'}
        tabIndex={-1}
        onClick={toggle}
      >
        <Icon name={included ? 'eye' : 'eye-off'} size={12} />
      </button>
    </span>
  )
}
