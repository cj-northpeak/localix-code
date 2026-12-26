/**
 * What a text is translated into: the language chosen last, or the system's own where the text is
 * in the chosen one already, and never the language it is in.
 */
import { expect, test } from 'bun:test'

import { isLanguage, languageName, LANGUAGES, targetOf, writtenIn } from '../src/write/language.ts'

test('the language chosen, whatever the text is in', () => {
  const languages = { chosen: 'en', own: ['ru-RU'] }
  expect(targetOf('Привет, как дела?', languages)).toBe('en')
  expect(targetOf('Wir sehen uns morgen um acht.', { chosen: 'en', own: ['de'] })).toBe('en')
})

test('a text in it already goes into the system’s own', () => {
  expect(targetOf('Thanks, we will look at it.', { chosen: 'en', own: ['ru-RU', 'en'] })).toBe('ru')
  expect(targetOf('Sounds good', { chosen: 'en', own: ['ru-RU', 'en'] })).toBe('ru')
  expect(targetOf('Спасибо, посмотрим', { chosen: 'ru', own: ['ru', 'el-GR'] })).toBe('el')
  // One who has English alone still gets another language.
  expect(targetOf('What is the price?', { chosen: 'en', own: ['en-GB'] })).toBe('es')
})

test('a system’s tag finds the language offered, by its script and its region', () => {
  expect(targetOf('How are you?', { chosen: 'en', own: ['zh-TW'] })).toBe('zh-Hant')
  expect(targetOf('How are you?', { chosen: 'en', own: ['zh-CN'] })).toBe('zh-Hans')
  expect(targetOf('How are you?', { chosen: 'en', own: ['nb-NO'] })).toBe('no')
  expect(targetOf('How are you?', { chosen: 'en', own: ['pt-PT'] })).toBe('pt-PT')
  expect(targetOf('How are you?', { chosen: 'en', own: ['xx'] })).toBe('es')
})

test('a name in other letters does not change what a text is in', () => {
  expect(writtenIn('Встретимся у Starbucks в пять', 'ru')).toBe(true)
  expect(writtenIn('Їдемо завтра', 'uk')).toBe(true)
  expect(writtenIn('Їдемо завтра', 'ru')).toBe(false)
  expect(writtenIn('12:30', 'en')).toBe(false)
})

test('each language is offered once, by its English name in order', () => {
  expect(new Set(LANGUAGES.map((each) => each.name)).size).toBe(LANGUAGES.length)
  expect(languageName('el')).toBe('Greek')
  expect(isLanguage('el')).toBe(true)
  expect(isLanguage('tlh')).toBe(false)
})
