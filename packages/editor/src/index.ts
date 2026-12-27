/**
 * The lab's code editor and difference of two texts, for every page that shows a file: Localix
 * Code's and any other. It knows no session, no project and no disk: all it needs comes by a prop.
 * Its look is one sheet (`styles.css`) on the ui-kit's tokens, which the host loads before it;
 * React is the host's.
 */
export { CodeEditor } from './code-editor.tsx'
export type { CodeEditorProps } from './code-editor.tsx'
export { DiffHunks } from './diff/diff-hunks.tsx'
export type { DiffHunk, DiffShown } from './diff/diff-hunks.tsx'
export { Difference } from './diff/difference.tsx'
export type { DifferenceProps } from './diff/difference.tsx'
export { FIND_ROW } from './find-row.ts'
export type { Hints } from './hints.ts'
export type { Lines } from './lines.ts'
export type { Mistake } from './mistakes.ts'
export type { Word } from './words.ts'
