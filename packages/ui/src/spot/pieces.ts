/**
 * What changed in a text, word by word: the pieces that differ stand out and each can be given
 * back; those between are as typed. The longest run of words both have is kept. Pure.
 */

/** A piece of a corrected text, as typed and as it is to be: equal where nothing changed. */
export interface Piece {
  readonly typed: string
  readonly put: string
}

/** The words, each with the blank before it, and the blank a text ends with. */
const wordsOf = (text: string): readonly string[] => text.match(/\s*\S+|\s+$/g) ?? []

/** For each two ends of the lists, how many words they have in common. */
function common(a: readonly string[], b: readonly string[]): readonly Uint16Array[] {
  const rows = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const row = rows[i] as Uint16Array
      const next = rows[i + 1] as Uint16Array
      row[j] = a[i] === b[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  return rows
}

type Step = 'both' | 'typed' | 'put'

/** Whether the next word of both is the same, or whose next one the other text has not. */
function stepOf(was: string | undefined, is: string | undefined, dropping: boolean): Step {
  if (was === is) return 'both'
  if (was === undefined) return 'put'
  return is === undefined || dropping ? 'typed' : 'put'
}

/** Gathers words into pieces: those kept and those changed, each run one piece. */
class Runs {
  readonly pieces: Piece[] = []
  private typed = ''
  private put = ''
  private same = true

  add(typed: string, put: string, same: boolean): void {
    if (same !== this.same) this.end()
    this.same = same
    this.typed += typed
    this.put += put
  }

  end(): void {
    if (this.typed !== '' || this.put !== '') this.pieces.push({ typed: this.typed, put: this.put })
    this.typed = this.put = ''
  }
}

export function piecesOf(typed: string, put: string): readonly Piece[] {
  if (typed === put) return typed === '' ? [] : [{ typed, put }]
  const [a, b] = [wordsOf(typed), wordsOf(put)]
  const rows = common(a, b)
  const runs = new Runs()
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    const dropping = (rows[i + 1]?.[j] ?? 0) >= (rows[i]?.[j + 1] ?? 0)
    const step = stepOf(a[i], b[j], dropping)
    const typedOne = step === 'put' ? '' : (a[i++] ?? '')
    const putOne = step === 'typed' ? '' : (b[j++] ?? '')
    runs.add(typedOne, putOne, step === 'both')
  }
  runs.end()
  return runs.pieces
}
