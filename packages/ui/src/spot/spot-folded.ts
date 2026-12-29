/**
 * The window's own moments (`spot-stack.tsx`, `spot-talk.ts`): the pointer that rests on the folded one
 * unfolds it, and gone again folds it where nothing was done there; on its way past it changes
 * nothing. A talk that ends stands as a line for a while where its answer could not be shown.
 */
import type { Later } from './spot-session.ts'

/** A talk that ends says its last words so long. */
const NEWS_MS = 6000

/** The pointer rests so long on it before it unfolds, and is so long away before it folds. */
const COMES_MS = 180
const GOES_MS = 450
/** Folded just now it may be under the pointer: that is no wish to have it back. */
const LEFT_MS = 600

interface Acts {
  readonly news: (is: boolean) => void
  /** The pointer has come to rest on it. */
  readonly rests: () => void
  /** The pointer has left it. */
  readonly goes: () => void
}

export class Folded {
  private isOver = false
  private isLeft = false
  private news = 0

  constructor(
    private readonly wait: Later,
    private readonly acts: Acts,
  ) {}

  leaves(): void {
    this.isOver = false
    this.isLeft = true
    this.wait(() => {
      this.isLeft = false
    }, LEFT_MS)
  }

  /** The pointer came to it, or left it. */
  pointed(is: boolean): void {
    if (is && this.isLeft) return
    this.isOver = is
    this.wait(
      () => {
        if (this.isOver === is) this.acts[is ? 'rests' : 'goes']()
      },
      is ? COMES_MS : GOES_MS,
    )
  }

  /** A talk in it is over. */
  ended(): void {
    const last = (this.news += 1)
    this.acts.news(true)
    this.wait(() => {
      if (last === this.news) this.acts.news(false)
    }, NEWS_MS)
  }
}
