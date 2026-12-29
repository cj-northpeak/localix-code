/**
 * How the window over other apps comes and goes with nobody asking: an answer that comes while it is folded
 * unfolds it over the app in front, so the person goes on from there, and so does the pointer that rests on
 * the folded one. It takes no keys then, since they may be typing. One the pointer unfolded folds as
 * the pointer goes, unless something was done in it.
 */
import type { PageStore } from '../page/store.ts'
import { handsAskNow } from './hands-ask.ts'
import { Folded } from './spot-folded.ts'
import type { SpotPort } from './spot-port.ts'
import type { Later } from './spot-session.ts'
import type { SpotState, Work } from './spot-state.ts'

/** An answer that unfolds by itself is seen at least so long, whatever the person types meanwhile. */
const SEEN_MS = 6000

/** A click in another app has it in front by then. */
const CLICKED_MS = 250

interface Window {
  readonly state: () => SpotState
  readonly set: (next: Partial<SpotState>) => void
  readonly leave: () => void
  /** Words stand in its field that were not sent. */
  readonly isWritten: () => boolean
}

export class SpotComing {
  private readonly folded: Folded
  /** What it is being opened by, where the person has not asked for it. */
  private coming: SpotState['by'] = 'answer'
  /** When it was opened last. */
  private since = 0

  constructor(
    private readonly store: PageStore,
    private readonly port: SpotPort,
    private readonly wait: Later,
    private readonly window: Window,
  ) {
    this.folded = new Folded(wait, {
      news: (news) => window.set({ news }),
      rests: () => this.rests(),
      goes: () => this.goes(),
    })
  }

  readonly pointed = (is: boolean): void => this.folded.pointed(is)

  leaves(): void {
    this.folded.leaves()
  }

  /** It is open now; by whom. */
  opened(asked: boolean): SpotState['by'] {
    this.since = Date.now()
    return asked ? 'person' : this.coming
  }

  /** It has come with an answer just now, maybe under the hands of who types. */
  isJustSeen(): boolean {
    return this.window.state().by === 'answer' && Date.now() - this.since < SEEN_MS
  }

  /** The person does something in it: whatever had opened it, it is theirs. */
  readonly stay = (): void => {
    if (this.window.state().by !== 'person') this.window.set({ by: 'person' })
  }

  /** The person has clicked where a text of its answer goes: it is there again, over that place. */
  follows(): void {
    this.window.leave()
    this.wait(() => {
      if (this.window.state().stage === 'gone') this.opens('answer', null)
    }, CLICKED_MS)
  }

  /** A talk of the folded window is over. */
  ended({ desk }: Work): void {
    // Its line stands where the window cannot open: over an app that is left alone.
    this.folded.ended()
    const { away, works } = this.window.state()
    if (!away && !works.some(this.asks)) this.opens('answer', desk)
  }

  /** A chat comes here from Localix Code's window, with the app its agent has opened. */
  brings(desk: number): void {
    this.opens('answer', desk)
  }

  private readonly asks = ({ session }: Work): boolean =>
    handsAskNow(session) !== null ||
    (this.store.snapshot().view.open[session]?.asks?.length ?? 0) > 0

  /** Under a question nothing unfolds: that is there to be answered. */
  private rests(): void {
    const { stage, works } = this.window.state()
    if (stage !== 'open' && !works.some(this.asks)) this.opens('pointer', null)
  }

  private goes(): void {
    const { stage, by, speaks } = this.window.state()
    if (stage === 'open' && by === 'pointer' && !speaks && !this.window.isWritten())
      this.window.leave()
  }

  private opens(by: SpotState['by'], desk: number | null): void {
    this.coming = by
    this.port.open(desk, false)
  }
}
