/**
 * How each kind of question is answered aloud (`voice/voice-answer.ts`): what to say, and what the
 * words do. A permission takes a yes, a no, a yes for good, an answer's number or all of its own words,
 * and never a part of them; a question of choices takes a part too, step by step, and any other words as the person's own answer where it
 * takes one; a form is filled value by value. A secret is never said aloud: it is typed.
 */
import type { Ask, FieldType, FieldValue, FormField } from '@localix-code/contracts'

import type { QuestionStep } from '../lib/question-steps.ts'
import { choiceIn, choicesIn, numberIn, wholeChoiceIn } from '../voice/spoken-choice.ts'
import type { SpokenStep } from '../voice/spoken-words.ts'
import { answerIn, bare, EXPECTED, isAlways, stepIn } from '../voice/spoken-words.ts'
import type { VoiceAnswer } from '../voice/voice-answer.ts'

type Options = Extract<Ask, { kind: 'permission' }>['options']

/** `pick`: the option at that place; `refuse`: what the card's close does. */
export function permissionAloud(
  options: Options,
  acts: {
    readonly pick: (at: number) => void
    readonly refuse: () => void
    readonly mark: (at: number) => void
  },
): VoiceAnswer {
  const at = (choice: Options[number]['choice']) =>
    options.findIndex((option) => option.choice === choice)
  const always = at('allow_always')
  const once = at('allow_once')
  const placeOf = (text: string): number | null => {
    if (isAlways(text)) return always
    // A yes that is said is for this once.
    if (answerIn(text) === true) return once
    return wholeChoiceIn(
      text,
      options.map(({ name }) => name),
    )
  }
  return {
    hints: [always < 0 ? 'Say “yes” or “no”' : 'Say “yes”, “no” or “always”', 'Or say its number'],
    expects: [...EXPECTED.yesOrNo, ...EXPECTED.always, ...EXPECTED.numbers],
    leans: (text) => {
      const place = answerIn(text) === false ? at('reject_once') : placeOf(text)
      if (place !== null && place >= 0) acts.mark(place)
    },
    hears: (text) => {
      if (answerIn(text) === false) return (acts.refuse(), 'answer')
      const place = placeOf(text)
      if (place === null || place < 0) return 'none'
      acts.pick(place)
      return 'answer'
    },
  }
}

/** What a person said, as the answer they would have typed. */
const typedOf = (text: string): string => text.trim().replace(/\.$/u, '')

interface StepActs {
  /** Picks the answers there, with those already picked, or in their place where one is all. */
  readonly pick: (at: readonly number[]) => void
  readonly own: (text: string) => void
  /** Lights the answer there. */
  readonly mark: (at: number) => void
  /** Goes over to the next question; from the last one, sends them all. */
  readonly next: () => void
  readonly back: () => void
  readonly skip: () => void
}

/** `answered`: something is picked already; `last`: no question comes after this one. */
export function questionAloud(
  step: QuestionStep,
  { answered, last }: { readonly answered: boolean; readonly last: boolean },
  acts: StepActs,
): VoiceAnswer {
  const labels = step.field.choices.map(({ label }) => label)
  const over = last ? 'answer' : 'more'
  const steps: { readonly [S in SpokenStep]: () => 'answer' | 'more' | 'none' } = {
    next: () => (answered ? (acts.next(), over) : 'none'),
    back: () => (acts.back(), 'more'),
    skip: () => (acts.skip(), 'answer'),
  }
  const own = step.own === null ? [] : ['Or say an answer of your own']
  return {
    step: step.field.name,
    hints: step.many
      ? [`Say the answers, then “${last ? 'send' : 'next'}”`, ...own, 'Say “skip” to pass']
      : ['Say an answer or its number', ...own, 'Say “skip” to pass'],
    expects: [...labels, ...EXPECTED.numbers, ...EXPECTED.steps, ...EXPECTED.yesOrNo],
    leans: (text) => {
      const [place] = (step.many ? choicesIn(text, labels) : one(choiceIn(text, labels))) ?? []
      if (place !== undefined) acts.mark(place)
    },
    hears: (text) => {
      const picked = step.many ? choicesIn(text, labels) : one(choiceIn(text, labels))
      if (picked !== null) {
        acts.pick(picked)
        return step.many ? 'more' : over
      }
      const goes = stepIn(text)
      if (goes !== null) return steps[goes]()
      if (step.own === null) return 'none'
      acts.own(typedOf(text))
      return step.many ? 'more' : over
    },
  }
}

const one = (at: number | null): readonly number[] | null => (at === null ? null : [at])

const labelsOf = ({ choices }: FormField) => choices.map(({ label }) => label)
const valuesAt = ({ choices }: FormField, at: readonly number[]) =>
  at.flatMap((place) => choices[place]?.value ?? [])

const digits = (text: string): number | null => {
  const said = text.trim().replace(/\.$/u, '').replace(',', '.')
  return /^-?\d+(?:\.\d+)?$/u.test(said) ? Number(said) : numberIn(text)
}

/** What was said, as that kind of field holds it; null, it is no value of it. */
const VALUES: {
  readonly [T in FieldType]: (text: string, field: FormField) => FieldValue | null
} = {
  string: typedOf,
  number: digits,
  integer: (text) => {
    const number = digits(text)
    return number !== null && Number.isInteger(number) ? number : null
  },
  boolean: answerIn,
  choice: (text, field) => valuesAt(field, one(choiceIn(text, labelsOf(field))) ?? [])[0] ?? null,
  choices: (text, field) => {
    const at = choicesIn(text, labelsOf(field))
    return at === null ? null : valuesAt(field, at)
  },
}

const isEmpty = (value: FieldValue | undefined): boolean =>
  value === undefined || value === '' || (Array.isArray(value) && value.length === 0)

/** A value said after the name of what it is for: "attempts three". */
function namedIn(text: string, fields: readonly FormField[]): readonly [FormField, string] | null {
  const words = text.trim().split(/\s+/u)
  for (const field of fields) {
    const name = bare(field.title).split(' ')
    const [said, rest] = [words.slice(0, name.length), words.slice(name.length)]
    if (rest.length > 0 && bare(said.join(' ')) === name.join(' ')) return [field, rest.join(' ')]
  }
  return null
}

interface FormActs {
  /** Undefined takes the value out. */
  readonly set: (field: FormField, value: FieldValue | undefined) => void
  readonly send: () => void
  readonly skip: () => void
}

/** What a voice fills in: the first value there is none of yet, one that is asked for before any other, leaving
 *  out what is only typed; and any of them by its name. */
export function formAloud(
  {
    fields,
    values,
    ready,
  }: {
    readonly fields: readonly FormField[]
    readonly values: Readonly<Record<string, FieldValue>>
    readonly ready: boolean
  },
  acts: FormActs,
): VoiceAnswer {
  const said = fields.filter(({ secret }) => !secret)
  const empty = said.filter(({ name }) => isEmpty(values[name]))
  const now = empty.find(({ required }) => required) ?? empty[0]
  const last = said.filter(({ name }) => !isEmpty(values[name])).at(-1)
  const back = () => {
    if (last === undefined) return 'none' as const
    acts.set(last, undefined)
    return 'more' as const
  }
  const steps: { readonly [S in SpokenStep]: () => 'answer' | 'more' | 'none' } = {
    next: () => (ready ? (acts.send(), 'answer') : 'none'),
    back,
    skip: () => (acts.skip(), 'answer'),
  }
  const rest = ready ? ['Say “send”', 'Or a name and its value'] : ['Type the rest']
  const more = ready ? ['Or say “send”'] : ['Say “skip” to pass']
  return {
    step: now?.name ?? '',
    hints: now === undefined ? rest : [`Say a value for “${now.title}”`, ...more],
    expects: [
      ...(now === undefined ? [] : labelsOf(now)),
      ...said.map(({ title }) => title),
      ...EXPECTED.steps,
      ...EXPECTED.yesOrNo,
    ],
    hears: (text) => {
      const goes = stepIn(text)
      if (goes !== null) return steps[goes]()
      const [field, words] = namedIn(text, said) ?? [now, text]
      const value = field === undefined ? null : VALUES[field.type](words, field)
      if (field === undefined || value === null) return 'none'
      acts.set(field, value)
      return 'more'
    },
  }
}
