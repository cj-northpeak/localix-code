/**
 * Hands free: a pause ends what was said, a longer one after a word nobody ends with, silence alone is
 * not waited on for ever; and a whole utterance may be a yes, a no or a word for the window itself.
 */
import { expect, test } from 'bun:test'

import { answerIn, commandIn } from '../src/voice/spoken-words.ts'
import { isLeftOpen, Utterance } from '../src/voice/utterance.ts'

test('a pause after the last word ends it, counted anew with each word', () => {
  const said = new Utterance(0)
  said.heard('open', 1000)
  expect(said.due(1000)).toEqual({ does: 'done', within: 1200 })
  said.heard('open Safari', 2000)
  // The same words told again are no new ones.
  said.heard('open Safari', 2900)
  expect(said.due(2900)).toEqual({ does: 'done', within: 300 })
  expect(said.due(5000)).toEqual({ does: 'done', within: 0 })
})

test('a thought that is left open is waited for longer', () => {
  for (const text of ['write to Ada and', 'напиши Аде, что', 'first,', 'Открой почту и'])
    expect([text, isLeftOpen(text)]).toEqual([text, true])
  for (const text of ['open Safari', 'Что это?', 'напиши Аде.', ''])
    expect([text, isLeftOpen(text)]).toEqual([text, false])
  const said = new Utterance(0)
  said.heard('write to Ada and', 1000)
  expect(said.due(1000).within).toBe(2500)
})

test('while the voice goes on it is not over, but a loud room does not hold it', () => {
  const said = new Utterance(0)
  said.loud(0.8, 900)
  said.heard('open', 1000)
  said.loud(0.7, 2100)
  expect(said.due(2200).within).toBe(400)
  said.loud(0.05, 2500)
  expect(said.due(2600).within).toBe(0)
  for (let at = 2600; at < 9000; at += 100) said.loud(0.8, at)
  expect(said.due(4700).within).toBe(0)
})

test('who says nothing is not waited for long', () => {
  const said = new Utterance(500)
  expect(said.due(1500)).toEqual({ does: 'nobody', within: 7000 })
})

test('yes and no are the whole of what was said, in any of the languages', () => {
  for (const text of ['Да.', 'Yes!', 'Давай', 'okay'])
    expect([text, answerIn(text)]).toEqual([text, true])
  for (const text of ['Нет', 'Не надо.', 'No', 'Don’t'])
    expect([text, answerIn(text)]).toEqual([text, false])
  for (const text of ['Да, но сначала покажи', 'yes and send it', 'Так'])
    expect([text, answerIn(text)]).toEqual([text, null])
})

test('a few words are the window’s own', () => {
  expect(commandIn('Новая сессия.')).toBe('anew')
  expect(commandIn('Всё, спасибо')).toBe('fold')
  expect(commandIn('Прошлая сессия')).toBe('before')
  expect(commandIn('Стоп!')).toBe('stop')
  expect(commandIn('Стоп-кадр сделай')).toBeNull()
})
