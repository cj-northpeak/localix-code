/**
 * What the editor's frames hold: a script as a person writes one, the same after a change, what a
 * check found in it, and a host that knows its words. All made up; no check and no language runs.
 */
import type { Hints, Mistake, Word } from '@localix-code/editor'

export const SCRIPT = `// Tells the room when it gets too warm, and says so once.
import { connect, every } from 'house'

const LIMIT = 24.5
const house = await connect('home')
const room = house.room('Study')

let told = false

every('5m', async () => {
  const now = await room.temperature()
  if (now <= LIMIT) {
    told = false
    return
  }
  if (told) return
  told = true
  await house.say(\`It is \${now}° in \${room.name}\`, { quiet: true })
})
`

export const CHANGED = SCRIPT.replace('24.5', '23')
  .replace("room('Study')", "room('Bedroom')")
  .replace('  await house.say(`It is ${now}° in ${room.name}`, { quiet: true })\n', '')
  .replace('  told = true\n', '  told = true\n  await room.open({ window: 1, for: "10m" })\n')

/** A script of so many lines, as a long one is: the same words again under new names. */
export const longScript = (lines: number): string =>
  Array.from({ length: lines }, (_, at) =>
    at % 8 === 7 ? '' : `const value${at} = await room.temperature() // reading ${at + 1}`,
  ).join('\n')

export const MISTAKES: readonly Mistake[] = [
  {
    line: 11,
    column: 26,
    says: "Property 'temperature' does not exist on type 'Room'. Did you mean 'warmth'?",
  },
  { line: 18, column: 15, says: "Property 'say' does not exist on type 'House'." },
]

export const LONG_MISTAKE: readonly Mistake[] = [
  {
    line: 6,
    column: 20,
    says: [
      "No overload matches this call: argument of type '\"Study\"' is not assignable to parameter of type 'RoomName'.",
      '  Type \'"Study"\' is not assignable to type \'"Bedroom" | "Kitchen" | "Hall" | "Children’s room on the second floor"\'.',
      ...Array.from(
        { length: 14 },
        (_, at) => `  Overload ${at + 1} of 14: '(name: RoomName): Room'.`,
      ),
    ].join('\n'),
  },
]

const WORDS: readonly Word[] = [
  { name: 'temperature', sort: 'method', says: 'How warm it is now, in degrees Celsius.' },
  {
    name: 'open',
    sort: 'method',
    says: 'Opens a window for a while. It shuts by itself when the time is over, when it rains, and when the house is left.',
  },
  { name: 'name', sort: 'property', says: 'As the person called it.' },
  { name: 'windows', sort: 'property', says: null },
  { name: 'onEntry', sort: 'function', says: 'Hears whoever comes in.' },
  { name: 'NORTH', sort: 'constant' },
  { name: 'Sensor', sort: 'type' },
  { name: 'nearestNeighbourOnTheSameFloorOrTheOneBelow', sort: 'method', says: 'A long name.' },
  { name: 'await', sort: 'keyword' },
  { name: 'something', sort: 'another sort' },
  { name: 'humidity', sort: 'method', says: 'How damp it is, in percent.' },
  { name: 'light', sort: 'property' },
  { name: 'sound', sort: 'property' },
]

export const HINTS: Hints = {
  complete: async () => WORDS,
  about: async () => ({
    name: '(method) Room.temperature(where?: Corner): Promise<number>',
    sort: 'method',
    says: 'How warm it is now, in degrees Celsius. Asks the sensor nearest to the corner given, or takes the middle of all of them.',
  }),
}
