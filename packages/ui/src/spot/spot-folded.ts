/**
 * The folded window's own moments (`spot-stack.tsx`): it is lines while the pointer rests on it, and for
 * a while as a talk in it ends. On its way past the pointer changes nothing.
 */
import type { Later } from './spot-session.ts'
import type { SpotState } from './spot-state.ts'

/** A talk that ends says its last words so long. */
const NEWS_MS = 6000

/** The pointer rests so long on it before it unfolds, and is so long away before it folds. */
const COMES_MS = 120
const GOES_MS = 300

export class Folded {
  private isOver = false
  private news = 0

  constructor(
    private readonly wait: Later,
    private readonly set: (next: Pick<Partial<SpotState>, 'pointed' | 'news'>) => void,
  ) {}

  /** The window folds just now, maybe under the pointer: that is no wish to see more. */
  leaves(): void {
    this.isOver = false
  }

  /** The pointer came to it, or left it. */
  pointed(is: boolean): void {
    this.isOver = is
    this.wait(() => this.set({ pointed: this.isOver }), is ? COMES_MS : GOES_MS)
  }

  /** A talk in it is over. */
  ended(): void {
    const last = (this.news += 1)
    this.set({ news: true })
    this.wait(() => {
      if (last === this.news) this.set({ news: false })
    }, NEWS_MS)
  }
}
