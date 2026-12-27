/**
 * Where what floats over the text may stand: anywhere in the window but its last few points, so no
 * card touches the edge; and the chosen word's description beside the list where it fits, else
 * under the whole list, else over it, never on the list's own rows.
 */
import type { Extension } from '@codemirror/state'
import type { EditorView, Rect } from '@codemirror/view'
import { tooltips } from '@codemirror/view'

/** Between a card and the window's edge, and between the list and its description. */
const GAP = 4
/** The description's greatest width, beside the list. */
const WIDEST = 400

export const insideTheWindow: Extension = tooltips({
  tooltipSpace: (view) => {
    const { clientWidth, clientHeight } = view.dom.ownerDocument.documentElement
    return { left: GAP, top: GAP, right: clientWidth - GAP, bottom: clientHeight - GAP }
  },
})

/** The style of the description of a list's chosen row. */
export function besideTheList(
  _view: EditorView,
  ...[list, option, info, space]: readonly [Rect, Rect, Rect, Rect]
): { readonly style: string } {
  const [width, height] = [info.right - info.left, info.bottom - info.top]
  const right = space.right - list.right - GAP
  const left = list.left - space.left - GAP
  if (width <= Math.max(right, left)) {
    const top = Math.max(space.top, Math.min(option.top, space.bottom - height)) - list.top
    const side = width <= right ? 'left' : 'right'
    const room = Math.min(WIDEST, side === 'left' ? right : left)
    return { style: `top: ${top}px; ${side}: calc(100% + ${GAP}px); max-width: ${room}px` }
  }
  const under = space.bottom - list.bottom - GAP >= height || space.bottom - list.bottom > list.top
  const side = under ? 'top' : 'bottom'
  return {
    style: `${side}: calc(100% + ${GAP}px); left: 0; max-width: ${space.right - list.left}px`,
  }
}
