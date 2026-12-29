/**
 * The sessions of the window over other apps, as the person has them: one for a project, gone on with
 * in whatever app the window is opened over and however long after, until they begin a new one. Those
 * before it are its history, any of which they go back to. Which project is theirs now is Localix
 * Code's open one, until it opens another there; one chosen in the window itself stands till then.
 */
import type { SessionId } from '@localix-code/contracts'

import type { KeptTalk } from './spot-kept.ts'
import type { SpotNow } from './spot-port.ts'

type Folder = Pick<SpotNow, 'project' | 'folder'>

export class SpotHistory {
  /** The talks that were left, the last one first. */
  private kept: readonly KeptTalk[] = []
  /** What Localix Code has open, by what it told last. */
  private told: string | null = null
  /** The project chosen in the window; null, Localix Code's. */
  private chosen: Folder | null = null
  /** The projects whose next message begins a session. */
  private readonly anews = new Set<string>()

  /** Those of before the window was started again. */
  restore(kept: readonly KeptTalk[]): void {
    this.kept = kept
  }

  /** What is open, in the project the person is in. */
  now(now: SpotNow): SpotNow {
    if (now.folder !== this.told) this.chosen = null
    this.told = now.folder
    return { ...now, ...this.chosen }
  }

  /** The person is in that project from now on. */
  goes({ project, folder }: Folder): void {
    this.chosen = folder === this.told ? null : { project, folder }
  }

  /** The session of that project that goes on; none, its next message begins one. */
  on({ folder }: Folder): KeptTalk | undefined {
    return this.anews.has(folder) ? undefined : this.kept.find(({ of }) => of.folder === folder)
  }

  readonly get = (session: string): KeptTalk | undefined =>
    this.kept.find((each) => each.session === session)

  /** All that were left, the last one first. */
  readonly all = (): readonly KeptTalk[] => this.kept

  anew({ folder }: Folder): void {
    this.anews.add(folder)
  }

  /** It is the one that goes on in its project. */
  keep(talk: KeptTalk): void {
    this.anews.delete(talk.of.folder)
    this.kept = [talk, ...this.kept.filter(({ session }) => session !== talk.session)]
  }

  /** Those that are no more go. */
  only(has: (session: SessionId) => boolean): void {
    this.kept = this.kept.filter(({ session }) => has(session))
  }
}
