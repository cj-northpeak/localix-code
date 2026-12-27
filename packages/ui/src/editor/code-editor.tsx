/**
 * The product's code editor (`@localix-code/editor`) in a tab of the window: light or dark as the
 * person set it, at the lines something outside asked for (`go-to.ts`), its selection told to the
 * chat (`selection.ts`). Each file is its own editor, and so is a file of the same path in another
 * project: the caller keys it by `id` (`lib/project-key.ts`).
 */
import type { Lines } from '@localix-code/contracts'
import { CodeEditor as Editor } from '@localix-code/editor'

import { chosenDark, usePreferences } from '../lib/preferences.ts'
import { shown, useGoTo } from './go-to.ts'
import { selected } from './selection.ts'

export interface CodeEditorProps {
  /** What tells the file from every other, another project's of the same path too: its editor's
   *  state is kept under it. */
  readonly id: string
  /** The file's path in the project: its name tells the language and whether lines wrap. */
  readonly path: string
  readonly text: string
  readonly type: (text: string) => void
  readonly save: () => void
  readonly className?: string
}

export function CodeEditor(props: CodeEditorProps) {
  const { id, path } = props
  const asked = useGoTo(id)
  return (
    <Editor
      id={id}
      path={path}
      text={props.text}
      onType={props.type}
      onSave={props.save}
      dark={chosenDark(usePreferences())}
      show={asked?.lines}
      onShown={asked === null ? undefined : () => shown(asked)}
      onSelect={(lines: Lines | null) => selected(path, lines)}
      className={props.className}
    />
  )
}
