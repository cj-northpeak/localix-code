/**
 * The window over other apps while it is open: where the person is, what was asked last and what
 * the agent was told of it. A press of a button is a message of the window's session like any
 * other, its words the button's and its chip the app; the chip's text is written as the message
 * goes (`spot-view.ts`), from what the app shows just then; what the person chooses there meanwhile
 * is taken as they choose it. A window that is left loses nothing: its talk is the project's
 * (`spot-history.ts`) and goes on in whichever app it is opened over next, an agent at work going on
 * meanwhile, in the stack (`Work`); an answer that comes then unfolds it. What it draws is `spot-window.tsx`.
 */
import type { Intent, SessionId } from '@localix-code/contracts'

import type { PageStore } from '../page/store.ts'
import type { DeedId } from './deeds.ts'
import { dropHandsAsk } from './hands-ask.ts'
import { withOwnModel } from '../wing/own-model.ts'
import { chatOfTalk } from './spot-chat.ts'
import { SpotComing } from './spot-coming.ts'
import { SpotHistory } from './spot-history.ts'
import type { KeptTalk } from './spot-kept.ts'
import { answers, isStill } from './spot-kept.ts'
import { chipOf } from './spot-scope.ts'
import type { Look, SpotHears, SpotNow, SpotPort, SpotTold } from './spot-port.ts'
import { SpotPlaces } from './spot-places.ts'
import { SpotPuts } from './spot-puts.ts'
import { pickModel, turnTalk } from './spot-model.ts'
import { SpotHolds } from './spot-holds.ts'
import type { Later } from './spot-session.ts'
import { later, SpotSessions } from './spot-session.ts'
import type { SpotState, Work } from './spot-state.ts'
import { NOTHING, overIn } from './spot-state.ts'
import { OWN, SpotTurns } from './spot-turns.ts'
import { SpotTouches } from './spot-touches.ts'
import { SpotVoice } from './spot-voice.ts'
import { spotViews } from './spot-view.ts'

type Mine = { readonly [T in Intent['type']]?: (intent: Extract<Intent, { type: T }>) => void }

export class SpotTalk {
  private now = NOTHING
  /** A button pressed before its session was there. */
  private pending: DeedId | null = null
  readonly history = new SpotHistory()
  private readonly holds: SpotHolds
  readonly coming: SpotComing
  readonly voice: SpotVoice
  readonly puts: SpotPuts
  private readonly turns: SpotTurns
  readonly places: SpotPlaces
  private readonly touches: SpotTouches
  private readonly listeners = new Set<() => void>()
  private readonly sessions: SpotSessions
  private readonly views: ReturnType<typeof spotViews>
  private readonly stops: readonly (() => void)[]

  /** `languages`: the person's, their own first. */
  constructor(
    private readonly store: PageStore,
    private readonly port: SpotPort,
    languages: () => readonly string[] = () => navigator.languages,
    wait: Later = later,
  ) {
    this.views = spotViews(port, languages, (session) => this.holds.places(session))
    const window = {
      state: this.state,
      set: (next: Partial<SpotState>) => this.set(next),
      leave: () => this.leave(),
    }
    const isWritten = () => this.now.session !== null && this.isWritten(this.now.session)
    this.coming = new SpotComing(store, port, wait, {
      ...window,
      isWritten,
    })
    this.puts = new SpotPuts(port, { ...window, asked: () => this.places.asked() })
    this.voice = new SpotVoice(wait, window.set)
    this.holds = new SpotHolds(port.release)
    this.places = new SpotPlaces(port, this.holds, {
      ...window,
      isOpen: (session) => this.isOpen(session),
      sight: (look) => this.sight(look),
    })
    this.turns = new SpotTurns(store, port, wait, {
      ...window,
      used: () => this.sessions.used(),
      follow: () => this.follow(),
      holds: this.holds,
    })
    this.touches = new SpotTouches(port, this.turns, this.coming, {
      ...window,
      isWritten,
      speaks: this.voice.speaks,
      sight: (look) => this.sight(look),
    })
    this.sessions = new SpotSessions(store, () => {
      this.history.only(this.sessions.has)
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
    this.views(this.now.look === null ? (this.turns.sent ?? this.now) : this.now, at)

  readonly press = (id: DeedId): void => {
    const { look, session } = this.now
    this.pending = session === null ? id : null
    if (look !== null && session !== null) this.turns.press(id)
  }

  /** Every intent of the drawn window goes through here. */
  readonly post = (intent: Intent): void => {
    const own = this.mine[intent.type] as ((intent: Intent) => void) | undefined
    if (own === undefined) this.store.host.post(intent)
    else own(intent)
  }

  /** The window folds into its corner and nothing is lost: what was answered waits for its place, and
   *  an agent at work goes on. */
  readonly leave = (): void => {
    const { desk, turn } = this.now
    const works = this.stow()
    this.coming.leaves()
    // Before it is drawn folded, which the shell shows only once the window is left.
    this.port.leave(desk, true)
    this.set({ ...NOTHING, turn: turn + 1, works })
    this.sight(null)
    this.sessions.leave()
  }

  /** Keeps what the window is at; the stack then, that talk in it. `shares`: another begins in the same window. */
  private stow(shares = false): readonly Work[] {
    // First: what was said until now is a message that was begun here.
    this.voice.keep()
    const { session, asked, look, desk, now, works } = this.now
    this.pending = null
    if (desk === null) return works
    const isKept = session !== null && (this.sessions.has(session) || this.isWritten(session))
    const talked = isKept && look !== null && now !== null
    const hold = talked ? this.holds.of(session) : null
    if (talked) {
      // Words that were not sent are of this app too.
      this.sessions.used()
      this.history.keep({ session, asked, look, of: now, left: Date.now() })
    }
    if (session !== null && hold === null) this.drop(session)
    if (!shares && !this.holds.keeps(desk)) this.port.release(desk)
    if (session === null || hold === null) return this.now.works
    const ended = !this.turns.isBusy(session)
    return [...works, { session, ...hold, ended, seen: ended }]
  }

  /** The next message begins a session of its own, and the one there was is in the history. */
  readonly anew = (): void => {
    const { now } = this.now
    if (now !== null) this.turnsTo(undefined, now)
  }

  /** The person is in that project from now on, with its session. */
  readonly work = (folder: string): void => {
    const { now } = this.now
    if (now === null) return
    const there = { ...now, project: folder, folder }
    this.turnsTo(this.history.on(there), there)
  }

  /** They go back to a session of the history, over the app in front. */
  readonly pick = (session: string): void => {
    const talk = this.history.get(session)
    const { now } = this.now
    if (talk !== undefined && now !== null && session !== this.now.session)
      this.turnsTo(talk, { ...now, ...talk.of })
  }

  /** Another session stands in the window; none, a new one. */
  private turnsTo(talk: KeptTalk | undefined, now: SpotNow): void {
    const { session: last } = this.now
    const works = this.stow(true)
    if (last !== null && !this.turns.isBusy(last)) this.holds.rest(last)
    this.history.goes(now)
    this.sessions.leave()
    const { look, desk, stage, by } = this.now
    this.stands(talk, now, works, { look, desk, stage, by, asked: talk?.asked ?? null })
    if (talk === undefined) this.history.anew(now)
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

  /** The window is out of sight, its folded button too, until it is opened again. */
  readonly hide = (): void => {
    if (this.now.stage !== 'gone') this.leave()
    this.set({ away: true })
    this.port.leave(null, false)
  }

  /** By the keyboard or by voice. */
  readonly talkBy = (): void => turnTalk(this.port)

  /** The window a talk of the stack is of comes in front, with it. */
  readonly bring = ({ desk }: Work): void => this.port.bring(desk)

  /** The stack says no more of it; the talk stays with its app. */
  readonly dismiss = ({ session }: Work): void => {
    const work = this.now.works.find((each) => each.session === session)
    if (work === undefined) return
    this.drop(session)
    this.set({ works: this.now.works.filter((each) => each !== work) })
  }

  /** The person is at that talk now: what its agent does may take their keys for a moment. */
  readonly isOpen = (session: string): boolean =>
    this.now.stage === 'open' && this.now.session === session

  readonly stop = (): void => {
    for (const stop of this.stops) stop()
    this.sessions.stop()
  }

  private isWritten(id: SessionId): boolean {
    const { text, parts } = this.store.host.readDraft(id)
    return text.trim() !== '' || parts.length > 0
  }

  /** Its agent reaches nothing any more, and asks nothing. */
  private drop(session: SessionId): void {
    dropHandsAsk(session)
    this.holds.drop(session, this.now.desk)
  }

  /** The machine told something: a talk of the stack may be done. */
  private follow(): void {
    this.turns.heard()
    // What the hands ask goes with the turn that asked: over or stopped, it needs no answer.
    for (const id of this.holds.all()) if (!this.turns.isBusy(id)) dropHandsAsk(id)
    this.holds.settle(this.turns.isBusy)
    const works = overIn(this.now.works, this.turns.isBusy)
    if (works === null) return
    const done = works.find(({ ended }, at) => ended && this.now.works[at]?.ended === false)
    this.set({ works })
    if (this.now.stage !== 'open' && done !== undefined) this.coming.ended(done)
  }

  /** The window opens over an app, and goes on with the talk that is the person's now. */
  private open({
    desk,
    from,
    asked,
    look,
    now: told,
  }: Extract<SpotTold, { kind: 'opened' }>): void {
    // One that still stood is of another app, or its text is just being put in.
    const works = this.stow()
    this.sessions.leave()
    const stood = works.find((each) => each.desk === from)
    const talk = this.history.get(stood?.session ?? '') ?? this.history.on(this.history.now(told))
    if (talk !== undefined) this.history.goes(talk.of)
    const now = this.history.now(told)
    // What an agent has done in the page meanwhile is read as it ended, whatever stands there now.
    const isNews = works.some((each) => each.session === talk?.session && !each.seen)
    const isRead =
      talk !== undefined &&
      (isNews || this.turns.isBusy(talk.session) || answers(talk, look, isStill(talk, Date.now())))
    const by = this.coming.opened(asked)
    const { held } = this.now
    this.stands(talk, now, works, {
      stage: 'open',
      by,
      desk,
      look,
      held,
      asked: isRead ? talk.asked : null,
    })
    this.sight(look)
  }

  /** The window as it stands with that talk, or a new one; an agent at work goes on in the hold it began in,
   *  whose parts it has read. */
  private stands(
    talk: KeptTalk | undefined,
    now: SpotNow,
    works: readonly Work[],
    next: Partial<SpotState>,
  ): void {
    const goes = this.sessions.open(withOwnModel(now), talk?.session ?? null)
    const session = this.sessions.current()
    this.set({
      ...NOTHING,
      ...next,
      ...(goes ? {} : { asked: null }),
      turn: this.now.turn + 1,
      now,
      starting: goes && session !== null && this.turns.isStarting(session),
      session,
      works: goes ? works.filter((each) => each.session !== session) : works,
    })
  }

  private readonly told: SpotHears = {
    opened: (opened) => this.open(opened),
    touched: ({ desk }) => this.touches.touched(desk),
    now: ({ now }) => {
      const there = this.history.now(now)
      this.sessions.now(withOwnModel(there))
      const { look, session } = this.now
      // A talk stays in its project, whatever is opened in Localix Code meanwhile.
      if (look !== null && (session === null || !this.sessions.has(session)))
        this.set({ now: there })
    },
    refused: ({ why }) => {
      const { turn, works } = this.now
      this.set({ ...NOTHING, stage: 'refused', turn: turn + 1, why, works })
    },
    pointed: ({ is }) => this.coming.pointed(is),
    held: ({ is }) => this.set({ held: is }),
    // The person is in another app now.
    closed: () => (this.now.seeks ? this.coming.follows() : this.leave()),
  }

  /** The intents that are the window's own to answer; any other is the page's. */
  private readonly mine: Mine = {
    prompt: ({ parts }) => void this.turns.send(OWN, parts),
    'session.new': ({ model, harness }) => {
      // Another agent's model was picked: the window's next session is of it, and no chat is made.
      if (model === null) return
      pickModel(this.store, this.port, this.now.session, { ...model, harness })
      this.anew()
    },
    // A text among the words of an answer, by its own button.
    'code.insert': ({ text }) => this.puts.put(text, 'here'),
    option: (intent) => {
      const { option, value } = intent
      const { session, now } = this.now
      this.store.host.post(intent)
      const picked = typeof value === 'string' ? { harness: null, option, value } : null
      if (picked === null || !pickModel(this.store, this.port, session, picked)) return
      if (now !== null) this.sessions.agrees(withOwnModel(now))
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
}
