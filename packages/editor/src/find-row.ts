/**
 * A find row's parts, by their classes: its buttons (a finger's 44, a fine pointer's 28), the
 * toggles inside the field, the field itself and its input. The editor's find panel is made of
 * them, and so is any other find of a host that is to look the same (a terminal's).
 */
export const FIND_ROW = {
  button: 'lx-find-button lx-find-act',
  toggle: 'lx-find-button lx-find-toggle',
  field: 'lx-find-field',
  input: 'lx-find-input',
} as const
