/**
 * The agent asks the person to open a page (a sign-in, a consent): its message, the address in
 * full so it can be read before it is opened, Open (Enter; the editor opens the link outside and
 * it answers yes) and Decline (Escape). Open is marked `data-lx-asked`: this card is the question,
 * so a host that asks before a link leaves (the phone) opens it without asking again.
 */
import type { Ask } from '@localix-code/contracts'
import { useRef } from 'react'

import { Button, Key } from '../controls/button.tsx'
import { Icon } from '../icons/icon.tsx'
import { outsideLink } from '../lib/outside-link.ts'
import { useSlots } from '../slots.tsx'
import { answerIn } from '../voice/spoken-words.ts'
import type { VoiceAnswer } from '../voice/voice-answer.ts'
import { useVoiceAnswer, yesOrNo } from '../voice/voice-answer.ts'
import type { AskViewProps } from './ask-frame.tsx'
import { AskFrame, useAnswer } from './ask-frame.tsx'

type LinkAsk = Extract<Ask, { kind: 'link' }>

export function LinkAskCard({ ask, session, place }: AskViewProps<LinkAsk>) {
  const answer = useAnswer({ ask, session })
  const link = useRef<HTMLAnchorElement>(null)
  const { browserAlerts: inTab } = useSlots()
  const open = () => link.current?.click()
  const decline = () => answer({ kind: 'decline' })
  const aloud = yesOrNo(open, decline)
  // A browser opens a page for a press alone: a yes that is said there would open nothing.
  const pressed: VoiceAnswer = {
    hints: ['Press Open, or say “no”'],
    expects: aloud.expects,
    hears: (text) => (answerIn(text) === true ? 'none' : aloud.hears(text)),
  }
  useVoiceAnswer(inTab ? pressed : aloud)
  return (
    <AskFrame
      place={place}
      label="asks to open a page"
      title={ask.message || 'Open this page'}
      onSubmit={open}
      onRefuse={decline}
      refuseLabel="Decline"
      footer={
        <>
          <Button look="quiet" hint="esc" onClick={decline}>
            Decline
          </Button>
          <a
            ref={link}
            className="lx-button lx-button-ink"
            href={outsideLink(ask.url) ?? undefined}
            target="_blank"
            rel="noreferrer"
            data-lx-asked=""
            onClick={() => answer({ kind: 'accept' })}
          >
            <Icon name="open" />
            <span className="lx-button-label">Open</span>
            <Key hint="⏎" />
          </a>
        </>
      }
    >
      <p className="lx-ask-url">{ask.url}</p>
    </AskFrame>
  )
}
