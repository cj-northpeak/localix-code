/**
 * The idea at an answer's end: taken off whole, never seen while it comes, and no reason to touch
 * an answer that has none.
 */
import { expect, test } from 'bun:test'

import { ideaIn } from '../src/spot/idea.ts'

const LINE = 'IDEA: problem | P1 | editor | Dark at night | People read at night | and ask for it.'

test('the last line is the idea, and the answer is without it', () => {
  expect(ideaIn(`It is a thread.\n\n${LINE}\n`, true)).toEqual({
    text: 'It is a thread.',
    idea: {
      category: 'problem',
      priority: 'P1',
      area: 'editor',
      title: 'Dark at night',
      thought: 'People read at night | and ask for it.',
    },
  })
})

test('nothing of it is seen while the answer comes', () => {
  const answer = `It is a thread.\n${LINE}`
  for (let end = 1; end <= answer.length; end += 1) {
    const { text, idea } = ideaIn(answer.slice(0, end), false)
    expect('It is a thread.\n'.startsWith(text)).toBe(true)
    expect(idea).toBeNull()
  }
})

test('an answer with none stays as it is, and half a line is dropped', () => {
  expect(ideaIn('One\nTwo\n', true)).toEqual({ text: 'One\nTwo\n', idea: null })
  expect(ideaIn('The word IDEA: stands here', true).text).toBe('The word IDEA: stands here')
  expect(ideaIn('One\nIDEA: a name alone', true)).toEqual({ text: 'One', idea: null })
})

test('a word of its own is the least sure one, and P0 is a person’s to say', () => {
  const { idea } = ideaIn('IDEA: Wish | P0 |  | Name | Thought', true)
  expect(idea).toMatchObject({ category: 'research', priority: 'P3', area: '' })
})
