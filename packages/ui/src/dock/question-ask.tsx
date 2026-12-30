/**
 * A form that is a set of questions (`question-steps.ts`), one a step. A question of one answer
 * moves on when it is picked; one of several waits for Next. Enter picks the marked answer of a
 * one-answer question when none is picked yet, then moves on, and Send on the last step; → does the same but on the last
 * step, which it never sends. Back, or ←, goes to the step before, keeping what was answered. Escape, the close and Skip decline the whole form.
 */
import type { Ask, FieldValue } from '@localix-code/contracts'
import { useState } from 'react'

import { Button } from '../controls/button.tsx'
import type { QuestionStep } from '../lib/question-steps.ts'
import { answered, pickedOf, sendable } from '../lib/question-steps.ts'
import type { VoiceAnswer } from '../voice/voice-answer.ts'
import { useVoiceAnswer } from '../voice/voice-answer.ts'
import type { AskViewProps } from './ask-frame.tsx'
import { AskFrame, useAnswer } from './ask-frame.tsx'
import { questionAloud } from './ask-voice.ts'
import { ChoiceList, choiceKey, toOwn } from './choice-list.tsx'
import { initialValues } from './form-fields.tsx'

export type FormAsk = Extract<Ask, { kind: 'form' }>
export type Values = Record<string, FieldValue>

/** A question's title, under the form's own message on the first step. */
function Title({ lead, title }: { readonly lead: string | null; readonly title: string }) {
  if (!lead) return <>{title}</>
  return (
    <>
      <span className="lx-ask-intro">{lead}</span>
      {title}
    </>
  )
}

/** The values with `value` picked in a step: the only one, or ticked on and off among several. */
function withPick(values: Values, step: QuestionStep, value: string): Values {
  const now = pickedOf(values, step.field.name)
  if (!step.many) return { ...values, [step.field.name]: value }
  const next = now.includes(value) ? now.filter((one) => one !== value) : [...now, value]
  return { ...values, [step.field.name]: next }
}

function useSteps(ask: FormAsk, steps: readonly QuestionStep[], send: (now: Values) => void) {
  const [at, setAt] = useState(0)
  const [values, setValues] = useState<Values>(() => initialValues(ask.fields))
  const [marked, setMarked] = useState(0)
  const go = (to: number, now: Values) => {
    if (to >= steps.length) return send(now)
    const field = steps[to]?.field
    const first = pickedOf(now, field?.name ?? '')[0]
    setAt(to)
    setMarked(Math.max(field?.choices.findIndex((one) => one.value === first) ?? 0, 0))
  }
  return { at, values, setValues, marked, setMarked, go }
}

/** The step's field for an answer of the person's own, bound to the values; null when none. */
function ownOf(
  step: QuestionStep,
  values: Values,
  setValues: (change: (now: Values) => Values) => void,
) {
  const own = step.own
  if (!own) return null
  const text = values[own.name]
  return {
    field: own,
    text: typeof text === 'string' ? text : '',
    set: (next: string) => setValues((now) => ({ ...now, [own.name]: next })),
  }
}

/** How the step is answered aloud. Several said at once are all picked; one alone turns on and off, as by its key.
 *  Where one answer is all, the last one said stands in the place of any before. */
function aloudOf(
  { at, values, setValues, setMarked, go }: ReturnType<typeof useSteps>,
  steps: readonly QuestionStep[],
  skip: () => void,
): VoiceAnswer | null {
  const step = steps[at]
  if (!step) return null
  const { field, many, own } = step
  const put = (next: Values) => (setValues(next), many ? undefined : go(at + 1, next))
  return questionAloud(
    step,
    { answered: answered(step, values), last: at === steps.length - 1 },
    {
      pick: (places) => {
        const said = places.flatMap((place) => field.choices[place]?.value ?? [])
        const had = pickedOf(values, field.name)
        if (!many) put(withPick(own ? { ...values, [own.name]: '' } : values, step, said[0] ?? ''))
        else if (said.length === 1) put(withPick(values, step, said[0] ?? ''))
        else put({ ...values, [field.name]: [...new Set([...had, ...said])] })
      },
      mark: setMarked,
      own: (text) => {
        if (own) put({ ...values, ...(many ? {} : { [field.name]: '' }), [own.name]: text })
      },
      next: () => go(at + 1, values),
      back: () => (at > 0 ? go(at - 1, values) : undefined),
      skip,
    },
  )
}

/** What a key does in a step, outside its field; whether it was used. */
function stepKey(
  key: string,
  { field, own }: QuestionStep,
  { at, values, marked, setMarked, go }: ReturnType<typeof useSteps>,
  acts: { readonly pick: (value: string) => void; readonly on: (() => void) | null },
): boolean {
  const past = key === 'ArrowDown' && marked === field.choices.length - 1
  if (own && past && toOwn()) return true
  if (key === 'ArrowLeft' && at > 0) return (go(at - 1, values), true)
  if (key === 'ArrowRight' && acts.on) return (acts.on(), true)
  const act = choiceKey(key, marked, field.choices.length)
  if (act === null) {
    // A letter begins an answer of one's own: the field has the caret by the time it is typed.
    if (own && key.length === 1) toOwn()
    return false
  }
  if ('mark' in act) setMarked(act.mark)
  else acts.pick(field.choices[act.pick]?.value ?? '')
  return true
}

export function QuestionAsk(
  props: AskViewProps<FormAsk> & { readonly steps: readonly QuestionStep[] },
) {
  const { ask, place, steps } = props
  const answer = useAnswer(props)
  const s = useSteps(ask, steps, (now) => answer({ kind: 'form', values: sendable(now) }))
  const skip = () => answer({ kind: 'decline' })
  useVoiceAnswer(aloudOf(s, steps, skip))
  const step = steps[s.at]
  if (!step) return null
  const { field } = step
  const last = s.at === steps.length - 1
  const pick = (value: string) => {
    const next = withPick(s.values, step, value)
    s.setValues(next)
    if (!step.many) s.go(s.at + 1, next)
  }
  const advance = () => {
    const choice = field.choices[s.marked]
    const keep = step.many || answered(step, s.values) || !choice
    const next = keep ? s.values : withPick(s.values, step, choice.value)
    s.setValues(next)
    s.go(s.at + 1, next)
  }
  const lead = ask.message.trim() !== field.title.trim() && s.at === 0 ? ask.message.trim() : ''
  return (
    <AskFrame
      place={{ ...place, at: place.at + s.at, of: place.of + steps.length - 1 }}
      label="asks"
      title={<Title lead={lead || null} title={field.title} />}
      onSubmit={advance}
      onRefuse={skip}
      refuseLabel="Skip"
      step={s.at}
      onKey={(key) => stepKey(key, step, s, { pick, on: last ? null : advance })}
      footer={
        <>
          {s.at > 0 ? (
            <Button look="quiet" onClick={() => s.go(s.at - 1, s.values)}>
              Back
            </Button>
          ) : null}
          <Button look="quiet" hint="esc" onClick={skip}>
            Skip
          </Button>
          <Button look="ink" hint="⏎" onClick={advance}>
            {last ? 'Send' : 'Next'}
          </Button>
        </>
      }
    >
      {field.description && field.description !== field.title ? (
        <p className="lx-ask-lead">{field.description}</p>
      ) : null}
      <ChoiceList
        key={field.name}
        field={field}
        many={step.many}
        picked={pickedOf(s.values, field.name)}
        marked={s.marked}
        setMarked={s.setMarked}
        pick={pick}
        own={ownOf(step, s.values, s.setValues)}
      />
    </AskFrame>
  )
}
