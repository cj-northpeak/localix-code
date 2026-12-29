/**
 * What the agent may not do in an app without the person, said in one line and answered by a press:
 * in the place of the window's field, and in the stack while the person is elsewhere.
 */
import { Button } from '../controls/button.tsx'
import { useVoiceAnswer, yesOrNo } from '../voice/voice-answer.ts'
import type { HandsAsk } from './hands-ask.ts'

export function HandsAsked({ ask }: { readonly ask: HandsAsk }) {
  useVoiceAnswer(yesOrNo(ask.allow, ask.refuse))
  return (
    <div className="lx-hands-asked" role="alertdialog" aria-label={ask.words}>
      <span className="lx-spot-words">{ask.words}</span>
      <Button small onClick={ask.refuse}>
        Don’t
      </Button>
      <Button small look="ink" onClick={ask.allow}>
        {ask.yes}
      </Button>
    </div>
  )
}
