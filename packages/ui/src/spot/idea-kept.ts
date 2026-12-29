/**
 * An idea an answer brought is kept in the project's folder, where the person has that on and a project
 * is open; one that is there already is not said again.
 */
import type { Idea } from './idea.ts'
import type { SpotPort } from './spot-port.ts'
import type { SpotState } from './spot-state.ts'
import { wantsIdea } from './spot-view.ts'

export function keepIdea(
  port: SpotPort,
  state: SpotState,
  idea: Idea,
  kept: (kept: NonNullable<SpotState['kept']>) => void,
): void {
  const { now, look } = state
  const project = now?.project ?? null
  if (project === null || look === null || !wantsIdea(state)) return
  void port.keep(project, idea, look.spot.window.address ?? look.spot.app.name).then(
    ({ file, again }) => (again ? undefined : kept({ title: idea.title, file })),
    (error: unknown) => port.warn(`the idea was not kept: ${String(error)}`),
  )
}
