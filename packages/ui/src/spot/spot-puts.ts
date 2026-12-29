/**
 * What is made of an answer in the window over other apps: its text put into the app it was asked in,
 * and an idea it brought kept for the project, or taken back.
 */
import type { Idea } from './idea.ts'
import { keepIdea } from './idea-kept.ts'
import type { SpotHow, SpotPort, SpotPut } from './spot-port.ts'
import type { SpotState } from './spot-state.ts'

/** What is said where the text is not in, and whether the person is to show its place; null, it is in. */
type Told = Pick<SpotState, 'note' | 'seeks'>

const TOLD: {
  readonly [K in SpotPut['kind']]: (put: Extract<SpotPut, { kind: K }>) => Told | null
} = {
  done: () => null,
  nowhere: () => ({ note: 'Copied. Click where it goes, then press Insert.', seeks: true }),
  copied: ({ why }) => ({ note: why, seeks: false }),
}

interface Window {
  readonly state: () => SpotState
  readonly set: (next: Partial<SpotState>) => void
  readonly leave: () => void
  /** The hold of the window the answer is of: the talk may be over another app by now. */
  readonly asked: () => number | null
}

export class SpotPuts {
  constructor(
    private readonly port: SpotPort,
    private readonly window: Window,
  ) {}

  readonly put = (text: string, how: SpotHow): void => {
    const { state, set, leave } = this.window
    const { turn } = state()
    const desk = this.window.asked()
    if (desk === null) return
    // Opened anew meanwhile, the window is of another text.
    const back = (told: Told) => {
      if (turn === state().turn) set({ putting: false, ...told })
    }
    set({ putting: true })
    void this.port.put(desk, text, how).then(
      (put) => {
        const told = (TOLD[put.kind] as (put: SpotPut) => Told | null)(put)
        if (told !== null) back(told)
        else if (turn === state().turn) leave()
      },
      (error: unknown) => {
        this.port.warn(`the text was not put in: ${String(error)}`)
        back({ note: 'Not put in. Copy it instead.', seeks: false })
      },
    )
  }

  readonly idea = (idea: Idea): void =>
    keepIdea(this.port, this.window.state(), idea, (kept) => this.window.set({ kept }))

  readonly undo = (): void => {
    const { kept } = this.window.state()
    if (kept !== null) this.port.unkeep(kept.file)
    this.window.set({ kept: null })
  }
}
