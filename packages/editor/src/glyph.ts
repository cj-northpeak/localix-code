/**
 * A glyph of the editor's icon font (`@vscode/codicons`) for the parts drawn without React: the
 * find panel, a mistake's mark, a word's kind in a list. Hidden from assistive tools: the control
 * or the words beside it say what it means.
 */
export function glyph(name: string): HTMLElement {
  const node = document.createElement('span')
  node.className = `lx-editor-glyph codicon codicon-${name}`
  node.setAttribute('aria-hidden', 'true')
  return node
}
