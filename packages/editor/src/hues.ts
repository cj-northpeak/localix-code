/**
 * The hues code is written in, from the tokens alone (`--lx-code-*`), so they follow the page's
 * theme in light and dark: the language's tags mapped onto them. The rest of the editor's look is
 * its sheet's (`styles.css`).
 */
import { HighlightStyle } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { tags } from '@lezer/highlight'

export const HUES = HighlightStyle.define([
  {
    tag: [
      tags.keyword,
      tags.modifier,
      tags.operatorKeyword,
      tags.controlKeyword,
      tags.definitionKeyword,
      tags.moduleKeyword,
    ],
    color: 'var(--lx-code-keyword)',
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.character, tags.regexp, tags.escape],
    color: 'var(--lx-code-string)',
  },
  { tag: [tags.comment, tags.meta, tags.processingInstruction], color: 'var(--lx-code-comment)' },
  {
    tag: [tags.number, tags.bool, tags.null, tags.atom, tags.unit, tags.color],
    color: 'var(--lx-code-number)',
  },
  {
    tag: [
      tags.constant(tags.name),
      tags.standard(tags.name),
      tags.propertyName,
      tags.attributeName,
    ],
    color: 'var(--lx-code-literal)',
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.macroName,
      tags.labelName,
    ],
    color: 'var(--lx-code-function)',
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace, tags.self, tags.annotation],
    color: 'var(--lx-code-type)',
  },
  { tag: [tags.tagName, tags.inserted], color: 'var(--lx-code-tag)' },
  { tag: [tags.invalid, tags.deleted], color: 'var(--lx-error)' },
  { tag: [tags.heading, tags.strong], fontWeight: '600' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], color: 'var(--lx-code-literal)', textDecoration: 'underline' },
])

/** The go-to-line panel's words in the ui's title case, as every control's are; find and replace
 * draw their own (`search-panel.ts`). */
export const PHRASES = EditorState.phrases.of({ 'Go to line': 'Go to Line', go: 'Go' })
