/**
 * The computer's own engine as the app that keeps it tells it (TERM-200), in the middle of a window
 * with no project (`?server=engine…`): on its way with its bytes, starting, not to be had, an older one
 * in its place; and the first project once it runs.
 */
import { story } from '@localix-code/fixtures'
import type { Keeper, KeeperTold } from '@localix-code/ui'
import { createPageStore, UiScope } from '@localix-code/ui'
import { ProjectChoice } from '@localix-code/ui/catalog'
import type { ReactNode } from 'react'

const none = () => undefined
type ViewState = ReturnType<typeof story>['state']

/** The middle of a computer's window with no project, its engine as the app's keeper tells it. */
const middle = (told: Partial<KeeperTold>, link?: Partial<ViewState['connection']>) => {
  const says = {
    used: null,
    installing: null,
    failed: null,
    looking: true,
    step: null,
    down: null,
    ...told,
  }
  const keeper = {
    told: () => Promise.resolve(says),
    watch: () => none,
    install: () => Promise.resolve(says),
    mend: () => Promise.resolve(link !== undefined),
  } as unknown as Keeper
  const { state } = story('agents', Date.now())
  const ready = says.used !== null
  const view: ViewState = {
    ...state,
    projects: [],
    sessions: [],
    listing: 'complete',
    flags: { 'first-agent.later': true },
    connection: { ...state.connection, phase: ready ? 'ready' : 'starting', ...link },
  }
  const store = createPageStore({ post: none, saved: null, save: none })
  store.receive({ type: 'ops', ops: [{ op: 'snapshot', state: view }] })
  return (
    <UiScope state={view} host={store.host} place="editor" slots={{ keeper, keepsThis: true }}>
      <ProjectChoice store={store} />
    </UiScope>
  )
}

export const ENGINE_STATES = {
  engine: {
    label: 'A computer, its engine comes',
    draw: () =>
      middle({
        installing: '0.21.0',
        step: { at: 'download', received: 7_400_000, size: 19_255_616 },
      }),
  },
  'engine-start': {
    label: 'A computer, its engine starts',
    draw: () => middle({ installing: '0.21.0', step: { at: 'start' } }),
  },
  'engine-failed': {
    label: 'A computer, its engine did not come',
    draw: () => middle({ looking: false, down: 'The network could not be reached.' }),
  },
  'engine-older': {
    label: 'A computer, an older engine runs',
    draw: () =>
      middle(
        { looking: false, used: { from: 'kept' } },
        {
          phase: 'failed',
          problem: { title: 'localixd 0.19.0 is older', detail: '', actions: ['install', 'logs'] },
        },
      ),
  },
  project: {
    label: 'A computer, the first project',
    draw: () => middle({ looking: false, used: { from: 'kept' } }),
  },
} satisfies Readonly<Record<string, { readonly label: string; readonly draw: () => ReactNode }>>
