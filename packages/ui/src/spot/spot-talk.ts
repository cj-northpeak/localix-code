/**
 * The window over other apps while it is open: where the person is, what was asked last and what
 * the agent was told of it. A press of a button is a message of the window's session like any
 * other, its words the button's and its chip the app; the chip's text is written as the message
 * goes (`spot-view.ts`), from what the app shows just then; what the person chooses there meanwhile
 * is taken as they choose it. A window that is left loses nothing: its talk is kept for its app
 * (`spot-kept.ts`) and stands in the stack (`Work`), an agent at work going on. What it draws is
 * `spot-window.tsx`.
 */
import type { DraftPart, Intent, SessionId } from '@localix-code/contracts'

import { newPromptKey } from '../lib/prompt-key.ts'
import { BUSY } from '../lib/session-facts.ts'
import type { PageStore } from '../page/store.ts'
import type { DeedId } from './deeds.ts'
import { DEEDS } from './deeds.ts'
import { dropHandsAsk } from './hands-ask.ts'
import type { Idea } from './idea.ts'
import { keepIdea } from './idea-kept.ts'
import { chatOfTalk } from './spot-chat.ts'
import type { KeptTalk } from './spot-kept.ts'
import { answers, others, putsIn, stillAsked, talkAt, touch } from './spot-kept.ts'
import { chipOf } from './spot-scope.ts'
import type { Look, SpotHow, SpotHears, SpotNow, SpotPort, SpotTold } from './spot-port.ts'
import { Folded } from './spot-folded.ts'
import type { Hold } from './spot-holds.ts'
import { SpotHolds } from './spot-holds.ts'
import type { Later } from './spot-session.ts'
import { later, SpotSessions } from './spot-session.ts'
import type { SpotState, Work } from './spot-state.ts'
import { NOTHING, overIn } from './spot-state.ts'
import { SpotVoice } from './spot-voice.ts'
import { hasBegun } from './result.ts'
import { deedOf, PICTURED, pictureOf, spotViews } from './spot-view.ts'

/** How long an agent may take to begin. */
const STARTS_MS = 30_000

/** The chip's address for the person's own words; a deed's is its id. */
const OWN = 'own'

type Mine = { readonly [T in Intent['type']]?: (intent: Extract<Intent, { type: T }>) => void }

export class SpotTalk {
  private now = NOTHING
  /** A button pressed before its session was there. */
  private pending: DeedId | null = null
  /** The talks that were left, the last one first. */
  private kept: readonly KeptTalk[] = []
  private readonly holds: SpotHolds
  private readonly folded: Folded
  readonly voice: SpotVoice
  /** Asked, and its agent has not begun yet: with how much the talk held as it was asked. */
  private readonly starting = new Map<SessionId, number>()
  /** The window as something was last asked in it: it may be left before the message goes. */
  private sent = NOTHING
  private readonly listeners = new Set<() => void>()
  private readonly sessions: SpotSessions
  private readonly views: ReturnType<typeof spotViews>
  private readonly stops: readonly (() => void)[]

  /** `languages`: the person's, their own first. */
  constructor(
    private readonly store: PageStore,
    private readonly port: SpotPort,
    languages: () => readonly string[] = () => navigator.languages,
    private readonly wait: Later = later,
  ) {
    this.views = spotViews(port, languages)
    this.folded = new Folded(wait, (next) => this.set(next))
    this.voice = new SpotVoice(wait, (next) => this.set(next))
    this.holds = new SpotHolds(port.release)
    this.sessions = new SpotSessions(store, () => {
      this.kept = this.kept.filter(({ session }) => this.sessions.has(session))
      for (const id of this.holds.all()) if (!this.sessions.has(id)) this.drop(id)
      this.set({
        session: this.sessions.current(),
        works: this.now.works.filter(({ session }) => this.sessions.has(session)),
      })
      if (this.pending !== null && this.now.session !== null) this.press(this.pending)
    })
    this.stops = [
      port.hear((what) => (this.told[what.kind] as (what: SpotTold) => void)(what)),
      store.subscribe(() => this.follow()),
    ]
  }

  readonly state = (): SpotState => this.now

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** The text of the chip at that address, as its message goes. */
  readonly view = (at: string): Promise<string | null> =>
    this.views(this.now.look === null ? this.sent : this.now, at)

  readonly press = (id: DeedId): void => {
    const { look, session } = this.now
    this.pending = session === null ? id : null
    if (look === null || session === null) return
    void this.send(id, [
      { kind: 'ref', ref: chipOf(look, id) },
      // The chip stands in the line as a word does.
      { kind: 'text', text: ` ${DEEDS[id].label}` },
    ])
  }

  /** Every intent of the drawn window goes through here. */
  readonly post = (intent: Intent): void => {
    const own = this.mine[intent.type] as ((intent: Intent) => void) | undefined
    if (own === undefined) this.store.host.post(intent)
    else own(intent)
  }

  readonly put = (text: string, how: SpotHow): void => {
    const { turn, desk } = this.now
    if (desk === null) return
    // Opened anew meanwhile, the window is of another text.
    const back = (note: string) => {
      if (turn === this.now.turn) this.set({ putting: false, note })
    }
    this.set({ putting: true })
    void this.port.put(desk, text, how).then(
      (put) => {
        if ('why' in put) back(put.why)
        else if (turn === this.now.turn) this.leave()
      },
      (error: unknown) => {
        this.port.warn(`the text was not put in: ${String(error)}`)
        back('Not put in. Copy it instead.')
      },
    )
  }

  readonly idea = (idea: Idea): void =>
    keepIdea(this.port, this.now, idea, (kept) => this.set({ kept }))

  readonly undo = (): void => {
    if (this.now.kept !== null) this.port.unkeep(this.now.kept.file)
    this.set({ kept: null })
  }

  /** The window folds into its corner and nothing is lost: what was answered waits for its place, and
   *  an agent at work goes on. */
  readonly leave = (): void => {
    const { desk, turn } = this.now
    const works = this.stow()
    this.folded.leaves()
    // Before it is drawn folded, which the shell shows only once the window is left.
    this.port.leave(desk, true)
    this.set({ ...NOTHING, turn: turn + 1, works })
    this.sight(null)
    this.sessions.leave()
  }

  /** Keeps what the window is at for its app; the stack then, that talk in it. */
  private stow(): readonly Work[] {
    // First: what was said until now is a message that was begun here.
    this.voice.keep()
    const { session, asked, look, desk, works } = this.now
    this.pending = null
    if (desk === null) return works
    const goesOn = session !== null && (this.sessions.has(session) || this.isWritten(session))
    const talked = goesOn && look !== null
    const hold = talked ? this.holds.of(session) : null
    if (talked) {
      // Words that were not sent are of this app too.
      this.sessions.used()
      this.kept = [{ session, asked, look }, ...others(this.kept, session)]
    }
    if (session !== null && hold === null) this.drop(session)
    if (desk !== hold?.desk) this.port.release(desk)
    if (session === null || hold === null) return this.now.works
    const ended = !this.isBusy(session)
    return [...works, { session, ...hold, ended, seen: ended }]
  }

  /** The talk goes for good and its app is begun with anew. */
  readonly anew = (): void => {
    if (this.now.now !== null) this.anewWith(this.now.now)
  }

  /** The next session is of that project: its agent works among its files. */
  readonly work = (folder: string): void => {
    const { now } = this.now
    if (now === null) return
    const there = { ...now, project: folder, folder }
    this.anewWith(there)
    this.set({ now: there })
  }

  /** The talk goes on as a chat of Localix Code's. The window shuts first: the keys it gives back to
   *  its app are then Localix Code's. */
  readonly chat = (): void => {
    const { session, look } = this.now
    const talk = session === null ? undefined : this.store.snapshot().view.open[session]
    if (talk === undefined || look === null) return
    this.leave()
    this.port.chat(chatOfTalk(talk, look))
  }

  /** The folded window is out of sight until it is opened again. */
  readonly hide = (): void => {
    this.set({ away: true })
    this.port.leave(null, false)
  }

  /** The window a talk of the stack is of comes in front, with it. */
  readonly bring = ({ desk }: Work): void => this.port.bring(desk)

  /** The stack says no more of it; the talk stays with its app. */
  readonly dismiss = ({ session }: Work): void => {
    const work = this.now.works.find((each) => each.session === session)
    if (work === undefined) return
    this.drop(session)
    this.set({ works: this.now.works.filter((each) => each !== work) })
  }

  /** What the agent of that session may reach; null, the person has taken it back. */
  readonly under = (session: string): Hold | null => this.holds.of(session as SessionId)

  /** The person is at that talk now: what its agent does may take their keys for a moment. */
  readonly isOpen = (session: string): boolean =>
    this.now.stage === 'open' && this.now.session === session

  readonly stop = (): void => {
    for (const stop of this.stops) stop()
    this.sessions.stop()
  }

  private anewWith(now: SpotNow): void {
    const { session } = this.now
    if (session !== null) {
      this.drop(session)
      this.sessions.forget(session)
    }
    this.set({ asked: null, starting: false, note: null, kept: null })
    this.sessions.open(now, null)
  }

  private isWritten(id: SessionId): boolean {
    const { text, parts } = this.store.host.readDraft(id)
    return text.trim() !== '' || parts.length > 0
  }

  /** Its agent is at work, or about to be. */
  private readonly isBusy = (id: SessionId): boolean =>
    BUSY[this.store.snapshot().view.open[id]?.turn.state ?? 'idle'] || this.starting.has(id)

  /** Its agent reaches nothing any more, and asks nothing. */
  private drop(session: SessionId): void {
    dropHandsAsk(session)
    this.holds.drop(session, this.now.desk)
  }

  private begun(id: SessionId): void {
    this.starting.delete(id)
    if (this.now.starting && this.now.session === id) this.set({ starting: false })
  }

  /** The machine told something: a talk of the stack may be done. */
  private follow(): void {
    const { open } = this.store.snapshot().view
    for (const [id, held] of this.starting) if (hasBegun(open[id], held)) this.begun(id)
    // What the hands ask goes with the turn that asked: over or stopped, it needs no answer.
    for (const id of this.holds.all()) if (!this.isBusy(id)) dropHandsAsk(id)
    this.holds.settle(this.isBusy)
    const works = overIn(this.now.works, this.isBusy)
    if (works === null) return
    this.set({ works })
    if (this.now.stage === 'gone') this.folded.ended()
  }

  /** The window opens for an app, and goes on with the talk that is kept for it. */
  private open({ desk, from, look, now }: Extract<SpotTold, { kind: 'opened' }>): void {
    // One that still stood is of another app, or its text is just being put in.
    const works = this.stow()
    this.sessions.leave()
    const asked = works.find((each) => each.desk === from)
    const talk =
      this.kept.find(({ session }) => session === asked?.session) ?? talkAt(this.kept, look)
    const on = this.sessions.open(now, talk?.session ?? null)
    const goes = on && talk !== undefined
    // What an agent has done in the page meanwhile is read as it ended, whatever stands there now.
    const isNews = asked?.seen === false
    const whole = goes && (isNews || this.isBusy(talk.session) || answers(talk, look))
    // An agent at work goes on in the hold it began in, whose parts it has read.
    if (goes) this.kept = others(this.kept, talk.session)
    this.set({
      ...NOTHING,
      stage: 'open',
      turn: this.now.turn + 1,
      desk,
      look,
      now,
      asked: whole ? talk.asked : null,
      held: this.now.held,
      starting: goes && this.starting.has(talk.session),
      session: this.sessions.current(),
      works: works.filter((each) => !goes || each.session !== talk.session),
    })
    this.sight(look)
  }

  /** The person did something in the app under the open window. What they have chosen there is what is
   *  asked about; else they have gone on with their own work, or the agent is at its, and the window
   *  goes out of the way. Never while they speak: they point at what they speak of. */
  private async touched(desk: number): Promise<void> {
    const { stage, session, asked, look, turn } = this.now
    if (stage !== 'open' || desk !== this.now.desk || look === null) return
    // An agent at work has its app to itself: only who speaks to it still points at something there.
    if (session !== null && this.isBusy(session)) return this.now.speaks ? undefined : this.leave()
    const next = await this.port.again(desk, !putsIn(asked))
    if (next === null || turn !== this.now.turn) return
    const begun = this.now.speaks || (session !== null && this.isWritten(session))
    const does = touch(next, { look, asked }, begun)
    if (does === 'leaves') this.leave()
    if (does !== 'takes') return
    this.set({ look: next, asked: stillAsked({ session, asked, look }, next), note: null })
    this.sight(next)
  }

  private readonly told: SpotHears = {
    opened: (opened) => this.open(opened),
    touched: ({ desk }) => {
      this.touched(desk).catch((error: unknown) =>
        this.port.warn(`the app was not looked at again: ${String(error)}`),
      )
    },
    now: ({ now }) => {
      this.sessions.now(now)
      if (this.now.look !== null) this.set({ now })
    },
    refused: ({ why }) => {
      const { turn, works } = this.now
      this.set({ ...NOTHING, stage: 'refused', turn: turn + 1, why, works })
    },
    pointed: ({ is }) => this.folded.pointed(is),
    held: ({ is }) => this.set({ held: is }),
    closed: this.leave,
  }

  /** The intents that are the window's own to answer; any other is the page's. */
  private readonly mine: Mine = {
    prompt: ({ parts }) => void this.send(OWN, parts),
    'session.new': ({ model, harness }) => {
      // Another agent's model was picked: the window's next session is of it, and no chat is made.
      const { now } = this.now
      if (now === null || model === null) return
      const { option, value } = model
      this.anewWith({ ...now, harness, options: [{ option, value }] })
    },
  }

  private set(next: Partial<SpotState>): void {
    this.now = { ...this.now, ...next }
    for (const listener of this.listeners) listener()
  }

  /** The chip that stands in the field from the start, for the person's own words. */
  private sight(look: Look | null): void {
    const sight = look === null ? null : chipOf(look, OWN)
    this.store.host.signal({ type: 'sight', sight })
  }

  private async send(at: DeedId | typeof OWN, parts: readonly DraftPart[]): Promise<void> {
    const { look, turn, desk } = this.now
    if (look === null || desk === null) return
    const picture = deedOf(at)?.sees === 'picture' ? await this.port.shot(desk) : null
    const first = picture === null ? null : PICTURED[picture.kind]
    if (first !== null) return this.set({ note: first })
    const { session } = this.now
    if (turn !== this.now.turn || session === null) return
    this.sessions.used()
    this.holds.point(session, { desk, app: look.spot.app })
    this.starting.set(session, this.store.snapshot().view.open[session]?.items.length ?? 0)
    // One that never says it has begun has failed, and the chat says why.
    this.wait(() => {
      this.begun(session)
      this.follow()
    }, STARTS_MS)
    this.set({ asked: at, starting: true, note: null, fell: null, kept: null })
    this.sent = this.now
    const all = [...parts, ...pictureOf(picture)]
    this.store.host.post({ type: 'prompt', session, key: newPromptKey(), parts: all })
  }
}
