/**
 * One shortcut on its own, where a thing is set up by it: Keyboard's row for it, recorded and asked
 * about the same way (`settings-key-row.tsx`, `key-recorder.ts`).
 */
import type { WorkspaceKeyId } from '../workspace/key-table.ts'
import { WORKSPACE_KEYS } from '../workspace/key-table.ts'
import { onMac } from '../workspace/keys.ts'
import { clashes, useShortcuts } from '../workspace/shortcuts.ts'
import { useRecorder } from './key-recorder.ts'
import { KeyAsk, KeyRow } from './settings-key-row.tsx'

export function OneKey({ id }: { readonly id: WorkspaceKeyId }) {
  const mac = onMac()
  const { bound, changed } = useShortcuts()
  const recorder = useRecorder(bound, mac)
  const { asking } = recorder
  const key = WORKSPACE_KEYS.find((each) => each.id === id)
  if (key === undefined) return null
  const keys = bound[id]
  const hint = recorder.hint ?? { text: 'Press keys…', short: false }
  return (
    <>
      <KeyRow
        shortcut={key}
        keys={keys}
        changed={changed(id)}
        sharing={keys === null ? [] : clashes(id, keys, bound, mac)}
        recording={recorder.id === id ? hint : undefined}
        toggle={() => recorder.toggle(id)}
        stop={recorder.stop}
        mac={mac}
      />
      {asking === null ? null : (
        <KeyAsk asking={asking} title={key.title} cancel={recorder.cancelAsk} mac={mac} />
      )}
    </>
  )
}
