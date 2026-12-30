/**
 * What a call of the window's `app` tool is called: the app it works in, as a person names it
 * ("Use Calculator"), and how much it does there. The tool's own name says nothing to them.
 */
type Input = Readonly<Record<string, unknown>>

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const stepsOf = ({ steps }: Input): readonly unknown[] => (Array.isArray(steps) ? steps : [])

/** The app a step opens: `open Calculator`, or the same as an object. */
function opened(step: unknown): string | null {
  if (typeof step === 'string')
    return text(/^\s*open\s+(.+)$/i.exec(step)?.[1]?.replace(/^(['"])(.*)\1$/, '$2'))
  return typeof step === 'object' && step !== null && 'app' in step ? text(step.app) : null
}

/** Whether `title` is that tool's name as a harness writes it. */
export const isAppTool = (title: string): boolean =>
  /^(?:mcp__)?window(?:__|[:/]\s?)app$/i.test(title)

export function appTitle(input: Input): string {
  const app =
    text(input['app']) ??
    stepsOf(input).reduce<string | null>((last, step) => opened(step) ?? last, null)
  return app === null ? 'Use an app' : `Use ${app}`
}

export function appSubject(input: Input): string {
  const count = stepsOf(input).length
  return count < 2 ? '' : `${count} steps`
}
