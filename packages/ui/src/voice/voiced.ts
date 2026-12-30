/**
 * The sound of a microphone that is open for long: only what somebody says goes to the computer, with a
 * little before it and the silence that ends it. A phone's line and battery are spared the rest. What is louder than the
 * room by a step is a voice; the room is as loud as its quietest moments. Of who speaks from the first moment that is
 * known only as they fall silent: what was kept is then louder than the room by as much. Pure.
 */

/** Pieces of 64 ms: what is kept from before a voice, and what still goes after it. */
const BEFORE = 10
const AFTER = 20
/** So much louder than the room, of the 50 dB a voice moves in. */
const STEP = 0.16
/** How fast a room that has become louder is taken for one. */
const RISE = 0.01

interface Piece {
  readonly data: string
  readonly level: number
}

export class Voiced {
  private room: number | null = null
  private kept: readonly Piece[] = []
  private left = 0

  constructor(private readonly goes: (piece: string) => void) {}

  piece(data: string, level: number): void {
    const room = this.room ?? level
    this.room = level < room ? level : room + (level - room) * RISE
    const wasVoice = this.kept.some((piece) => piece.level > level + STEP)
    if (level > room + STEP || wasVoice) this.left = AFTER
    if (this.left === 0) {
      this.kept = [...this.kept, { data, level }].slice(-BEFORE)
      return
    }
    this.left -= 1
    for (const piece of this.kept) this.goes(piece.data)
    this.goes(data)
    this.kept = []
  }
}
