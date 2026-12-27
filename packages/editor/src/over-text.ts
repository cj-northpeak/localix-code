/**
 * Words said over the text without a pointer: shown at a place by a key or a press, and put away
 * by any step of the caret, any change of the text, or Escape. What is said is a hover tooltip's
 * own answer, so a place says the same however it was asked.
 */
import type { hoverTooltip, Command, EditorView } from '@codemirror/view'
import { activateHover, closeHoverTooltips, hasHoverTooltips } from '@codemirror/view'

/** Says what `tooltip` has to say at `pos`. */
export const say = (
  view: EditorView,
  pos: number,
  tooltip: ReturnType<typeof hoverTooltip>,
): void =>
  activateHover(view, pos, 1, {
    tooltip,
    until: (change) => change.docChanged || change.selection !== undefined,
  })

/** Puts the words away; leaves Escape to others when there are none. */
export const hush: Command = (view) => {
  if (!hasHoverTooltips(view.state)) return false
  view.dispatch({ effects: closeHoverTooltips })
  return true
}
