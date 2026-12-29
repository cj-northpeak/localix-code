/** Channels of one name, as `pageChannel` makes one for each page: what one says all the others hear at once. */
import type { PageChannel } from '../../src/lib/page-channel.ts'

export function channels(): () => Pick<PageChannel, 'say' | 'hear'> {
  const all = new Map<object, Set<(message: unknown) => void>>()
  return () => {
    const own = new Set<(message: unknown) => void>()
    const page = {
      say: (message: unknown) => {
        for (const [each, hears] of all)
          if (each !== page) for (const heard of hears) heard(structuredClone(message))
      },
      hear: (heard: (message: unknown) => void) => {
        own.add(heard)
        return () => void own.delete(heard)
      },
    }
    all.set(page, own)
    return page
  }
}
