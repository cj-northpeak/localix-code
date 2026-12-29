/** The channel the pages of one app speak to each other by: what one says all the others hear. */
export interface PageChannel {
  readonly say: (message: unknown) => void
  /** Hears the others, until the returned call. */
  readonly hear: (heard: (message: unknown) => void) => () => void
  readonly close: () => void
}

export function pageChannel(name: string): PageChannel {
  const channel = new BroadcastChannel(name)
  return {
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- it reaches this origin's pages alone, and takes no target
    say: (message) => channel.postMessage(message),
    hear: (heard) => {
      const each = ({ data }: MessageEvent) => heard(data)
      channel.addEventListener('message', each)
      return () => channel.removeEventListener('message', each)
    },
    close: () => channel.close(),
  }
}
