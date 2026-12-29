/**
 * A window that is left loses nothing: its talk waits for its app, one for each, until the person
 * begins a new one; an agent at work goes on in the stack and reaches only the window it was asked
 * in; and what is done with gives its hold back.
 */
import { expect, test } from 'bun:test'

import type { SessionView } from '@localix-code/contracts'

import { askHands, handsAskNow } from '../src/spot/hands-ask.ts'
import type { Look } from '../src/spot/spot-port.ts'
import { SpotTalk } from '../src/spot/spot-talk.ts'
import { atRest } from '../src/spot/spot-state.ts'
import { LOOK, machine, opened, shell, turns } from './support/spot.ts'

const turn = (state: 'idle' | 'running'): Pick<SessionView, 'turn'> => ({
  turn: { state, since: null, stopReason: state === 'idle' ? 'end_turn' : null },
})
const titled = (title: string, window = 'w1', text = LOOK.text): Look => ({
  text,
  window,
  spot: { ...LOOK.spot, window: { ...LOOK.spot.window, title } },
})
/** The same place in another app. */
const inApp = (name: string, look: Look = LOOK): Look => ({
  ...look,
  window: name,
  spot: { ...look.spot, app: { id: name, name } },
})

function begun(again?: () => Look | null) {
  const at = machine()
  const sh = shell(again)
  const due: (() => void)[] = []
  const wait = (run: () => void) => (due.push(run), () => undefined)
  const talk = new SpotTalk(at.store, sh.port, () => ['en'], wait)
  const now = () => [String(talk.state().session), talk.state().asked]
  /** Asked in a place and left; the agent goes on where nothing says it is done. */
  const asks = async (look: Look, desk: number, session: string, done: boolean) => {
    sh.tell(opened(look, desk))
    if (talk.state().session === null) at.answer()
    talk.press('fix')
    await turns()
    at.tells(session, turn('running'))
    if (done) at.tells(session, turn('idle'))
    talk.leave()
    at.answer()
  }
  return { ...at, ...sh, talk, now, asks, due }
}

test('each app has its own talk, whatever window and page it shows', async () => {
  const { tell, talk, now, asks } = begun()
  await asks(titled('Cats'), 1, 's1', true)
  await asks(inApp('Slack'), 2, 's2', true)
  // How many are unread says nothing of which conversation it is.
  tell(opened(titled('Cats (3)'), 3))
  expect(now()).toEqual(['s1', 'fix'])
  talk.leave()
  tell(opened(inApp('Slack'), 4))
  expect(now()).toEqual(['s2', 'fix'])
  talk.leave()
  // Another conversation in another window: the talk goes on, and the buttons are offered for it.
  tell(opened(titled('Birds', 'w9'), 5))
  expect(now()).toEqual(['s1', null])
  // Nothing was asked this time, and it is there the next all the same.
  talk.leave()
  tell(opened(titled('Birds', 'w9'), 6))
  expect(now()).toEqual(['s1', null])
})

test('of another text the talk goes on, and the buttons are offered anew', async () => {
  const { tell, now, asks } = begun()
  await asks(LOOK, 1, 's1', true)
  tell(opened({ ...LOOK, text: 'the cat' }, 2))
  expect(now()).toEqual(['s1', null])
})

test('in a field they went to since, the buttons are for that field', async () => {
  const { tell, now, asks } = begun()
  const page: Look = { ...LOOK, text: '', spot: { ...LOOK.spot, path: [] } }
  await asks(page, 1, 's1', true)
  tell(opened(page, 2))
  expect(now()).toEqual(['s1', 'fix'])
  tell(opened(LOOK, 3))
  expect(now()).toEqual(['s1', null])
})

test('words that were not sent wait in their app', () => {
  const { tell, talk, now, answer, writes } = begun()
  tell(opened(titled('Cats'), 1))
  answer()
  writes('s1', 'say that')
  talk.leave()
  answer()
  tell(opened(inApp('Slack'), 2))
  expect(now()).toEqual(['s2', null])
  talk.leave()
  tell(opened(titled('Cats'), 3))
  expect(now()).toEqual(['s1', null])
})

test('left at work it goes on in the stack, and says it is done until they come to it', async () => {
  const { tell, talk, asks, tells, called, now } = begun()
  await asks(LOOK, 1, 's1', false)
  const [work] = talk.state().works
  expect(talk.state().stage).toBe('gone')
  expect(work).toMatchObject({ session: 's1', desk: 1, app: { name: 'Mail' }, ended: false })
  expect(talk.under('s1')?.desk).toBe(1)
  // Its place is drawn anew at once, so nothing blinks.
  expect(called).toEqual(['folds'])
  tells('s1', turn('idle'))
  expect(atRest(talk.state().works)).toMatchObject([{ ended: true, seen: false }])
  tell(opened(titled('Sent'), 2, 1))
  expect(now()).toEqual(['s1', 'fix'])
  talk.leave()
  // Read, it is behind the folded window's button, and in the stack where the window is open elsewhere.
  expect(called.at(-1)).toBe('folds')
  expect(atRest(talk.state().works)).toEqual([])
  tell(opened(inApp('Slack'), 3))
  expect(talk.state().works).toMatchObject([{ session: 's1', seen: true }])
})

test('put away from the stack, a talk is still its app’s', async () => {
  const { tell, talk, now, asks, tells, called } = begun()
  await asks(LOOK, 1, 's1', false)
  tells('s1', turn('idle'))
  const [work] = talk.state().works
  if (work === undefined) throw new Error('the stack is empty')
  talk.dismiss(work)
  expect(called.at(-1)).toBe('release 1')
  tell(opened(LOOK, 2))
  expect(now()).toEqual(['s1', 'fix'])
})

test('what they choose in the app under the open window is what is asked about', async () => {
  let sees: Look | null = null
  const { tell, talk, called } = begun(() => sees)
  tell(opened(titled('Cats'), 1))
  const chosen = { ...LOOK.spot.chosen, text: 'Do you like it?' }
  sees = { ...LOOK, text: '', spot: { ...LOOK.spot, chosen } }
  tell({ kind: 'touched', desk: 1 })
  await turns()
  expect(called).toEqual(['again 1 any'])
  expect(talk.state().stage).toBe('open')
  expect(talk.state().look?.spot.chosen.text).toBe('Do you like it?')
})

test('a click in the app leaves an answer to be put in where it is', async () => {
  const { tell, talk, asks, called, now } = begun(() => ({
    ...LOOK,
    text: '',
  }))
  await asks(LOOK, 1, 's1', true)
  tell(opened(LOOK, 2))
  tell({ kind: 'touched', desk: 2 })
  await turns()
  expect(called.at(-1)).toBe('again 2')
  expect(now()).toEqual(['s1', 'fix'])
  expect(talk.state().look?.text).toBe(LOOK.text)
})

test('a click in the app where the agent is at work folds the window, and does not stop it', async () => {
  const { tell, talk, asks, of } = begun()
  await asks(LOOK, 1, 's1', false)
  tell(opened(LOOK, 2))
  tell({ kind: 'touched', desk: 2 })
  await turns()
  expect(talk.state().stage).toBe('gone')
  expect(talk.state().works).toMatchObject([{ session: 's1', ended: false }])
  expect(of('cancel')).toEqual([])
})

test('the person who goes on in the app folds the window, and one who chooses there does not', async () => {
  let sees = LOOK
  const { tell, tells, talk, writes, answer } = begun(() => sees)
  const page: Look = { ...LOOK, text: '', spot: { ...LOOK.spot, path: [] } }
  const touches = async (look: Look) => {
    sees = look
    tell({ kind: 'touched', desk: Number(talk.state().desk) })
    await turns()
    return talk.state().stage
  }
  tell(opened(page, 1))
  answer()
  // Another field is what they would ask about; typing in it is their own work.
  expect(await touches(LOOK)).toBe('open')
  expect(await touches({ ...LOOK, text: 'teh cat s' })).toBe('gone')
  // A question half written waits while they look something up.
  tell(opened(page, 2))
  writes('s1', 'is it true that')
  expect(await touches(page)).toBe('open')
  writes('s1', '')
  expect(await touches(page)).toBe('gone')
  // An answer that is only read is left by a click, and stays where words are chosen.
  tell(opened(inApp('Slack', page), 3))
  if (talk.state().session === null) answer()
  const session = talk.state().session ?? ('' as never)
  const parts = [{ kind: 'text', text: 'what is this?' }] as const
  talk.post({ type: 'prompt', session, key: 'k' as never, parts })
  await turns()
  tells(session, turn('running'))
  tells(session, turn('idle'))
  const chosen = { ...page.spot.chosen, text: 'Do you like it?' }
  expect(await touches({ ...page, spot: { ...page.spot, chosen } })).toBe('open')
  expect(await touches(page)).toBe('gone')
})

test('folded, it says what has ended for a moment, and is lines under the pointer', async () => {
  const { tell, tells, talk, asks, due } = begun()
  await asks(LOOK, 1, 's1', false)
  due.length = 0
  tells('s1', turn('idle'))
  expect(talk.state().news).toBe(true)
  for (const run of due.splice(0)) run()
  expect(talk.state().news).toBe(false)
  tell({ kind: 'pointed', is: true })
  expect(talk.state().pointed).toBe(false)
  for (const run of due.splice(0)) run()
  expect(talk.state().pointed).toBe(true)
  // On its way past the pointer changes nothing.
  tell({ kind: 'pointed', is: false })
  tell({ kind: 'pointed', is: true })
  for (const run of due.splice(0)) run()
  expect(talk.state().pointed).toBe(true)
})

test('put away, the folded window is back the next time it is opened', () => {
  const { tell, talk, called } = begun()
  talk.hide()
  expect([talk.state().away, called.at(-1)]).toEqual([true, 'leave'])
  tell(opened())
  talk.leave()
  expect([talk.state().away, called.at(-1)]).toEqual([false, 'folds'])
})

test('one just asked is at work before its agent has said so', async () => {
  const { tell, talk, answer } = begun()
  tell(opened())
  answer()
  talk.press('fix')
  await turns()
  expect(talk.state().starting).toBe(true)
  talk.leave()
  expect(talk.state().works).toHaveLength(1)
  // What the message is about is still told, though the window is shut.
  expect(await talk.view('fix')).toContain('1| teh cat')
})

test('a question of its hands goes with the turn that asked it, seen or not', async () => {
  const { talk, asks, tells } = begun()
  await asks(LOOK, 1, 's1', false)
  tells('s1', turn('running'))
  const asked = askHands('s1', 'Press “Send” in Mail?', 'Press')
  tells('s1', turn('running'))
  expect(handsAskNow('s1')).not.toBeNull()
  tells('s1', turn('idle'))
  expect(await asked).toBe(false)
  expect([handsAskNow('s1'), talk.state().works[0]?.ended]).toEqual([null, true])
})

test('brought back from the corner, its agent goes on in the hold it began in', async () => {
  const { tell, tells, talk, now, asks, called, due } = begun()
  await asks(titled('Cats'), 1, 's1', false)
  const [work] = talk.state().works
  if (work === undefined) throw new Error('nothing is at work')
  talk.bring(work)
  expect(called.at(-1)).toBe('bring 1')
  // The agent has gone to another page of that window meanwhile.
  tell(opened(titled('Sent'), 2, 1))
  expect(now()).toEqual(['s1', 'fix'])
  expect(talk.state().works).toEqual([])
  expect(talk.isOpen('s1')).toBe(true)
  // However long its question waited, what it was about can still be done.
  tells('s1', turn('running'))
  for (const run of due) run()
  expect(talk.under('s1')?.desk).toBe(1)
  expect(called).not.toContain('release 1')
  talk.leave()
  expect(talk.isOpen('s1')).toBe(false)
  expect(called.slice(-2)).toEqual(['release 2', 'folds'])
  expect(talk.state().works).toMatchObject([{ session: 's1', desk: 1 }])
  // Asked anew it is in the new hold, and the old one ends as the agent does.
  tell(opened(titled('Sent'), 3, 1))
  talk.press('fix')
  await turns()
  tells('s1', turn('running'))
  expect(talk.under('s1')?.desk).toBe(3)
  expect(called).not.toContain('release 1')
  tells('s1', turn('idle'))
  expect(called.at(-1)).toBe('release 1')
})

test('the shortcut in a window that is worked in brings its talk, whatever the page', async () => {
  const { tell, now, asks } = begun()
  await asks(titled('Cats'), 1, 's1', false)
  tell(opened(titled('Sent'), 2))
  expect(now()).toEqual(['s1', 'fix'])
})

test('two agents work at once, each in its own window', async () => {
  const { talk, asks } = begun()
  await asks(titled('Cats'), 1, 's1', false)
  await asks(inApp('Slack'), 2, 's2', false)
  expect(talk.state().works.map(({ session }) => String(session))).toEqual(['s1', 's2'])
  expect([talk.under('s1')?.desk, talk.under('s2')?.desk]).toEqual([1, 2])
})

test('a new session begins the app anew', async () => {
  const { tell, talk, now, asks, answer, of } = begun()
  await asks(LOOK, 1, 's1', true)
  tell(opened(LOOK, 2))
  talk.anew()
  expect(of('session.delete')).toEqual([{ type: 'session.delete', id: 's1' as never }])
  if (talk.state().session === null) answer()
  expect(now()).toEqual(['s2', null])
  talk.leave()
  tell(opened(LOOK, 3))
  expect(now()).toEqual(['s2', null])
})
