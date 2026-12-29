/**
 * Voice asked once, the first run's step (TERM-201), and the same dialog where the microphone is
 * pressed with no language yet: what it does in a sentence, the languages, Download. The download
 * goes on by itself, so the dialog can be put away at any moment; left open, it says when the first
 * word can be spoken.
 */
import type { VoiceView } from '@localix-code/contracts'
import { useState } from 'react'

import { Button } from '../controls/button.tsx'
import { Dialog } from '../controls/dialog.tsx'
import { usePageFlag } from '../flags.tsx'
import { askSettings } from '../home/settings-at.ts'
import { useHost } from '../host.tsx'
import { useSlots } from '../slots.tsx'
import { LanguageRows, PackComing, packsComing, useLanguageChoice } from './language-choice.tsx'
import { megabytes } from './languages.ts'
import type { VoiceHere } from './voice-context.tsx'
import { useVoice } from './voice-context.tsx'

/** The flag that marks the step answered, for every client of the computer. */
const VOICE_FLAG = 'voice-step'

const WHAT =
  'Say a message instead of typing it. Your computer turns speech into text itself; the recording never leaves your devices.'

const READY =
  'Press the microphone in the message field and speak. Press it and hold to talk only while it is held.'

/** The choice of languages, and the ask that brings them. */
function useBringing(view: VoiceView) {
  const host = useHost()
  const choice = useLanguageChoice(view)
  const bring = (): void => {
    for (const { id, languages } of choice.packs) {
      const mine = languages.map(({ code }) => code).filter((code) => choice.chosen.includes(code))
      host.post({ type: 'voice.add', pack: id, languages: mine })
    }
  }
  return { choice, bring }
}

/** The extensions' welcome has the same as a step of its own (`welcome/welcome.tsx`). */
export function VoiceWelcome() {
  const here = useVoice()
  return here === null ? null : <WelcomeBody view={here.view} />
}

function WelcomeBody({ view }: { readonly view: VoiceView }) {
  const { choice, bring } = useBringing(view)
  const coming = packsComing(view)
  const size = megabytes(choice.size)
  return (
    <>
      <h1 id="lx-welcome-title" className="lx-welcome-title">
        Speak your messages
      </h1>
      <p className="lx-welcome-lead">{WHAT}</p>
      <div className="lx-voice-welcome">
        {coming.length > 0 ? (
          coming.map((pack) => <PackComing key={pack.id} pack={pack} />)
        ) : (
          <LanguageRows view={view} choice={choice} />
        )}
        {coming.length === 0 && choice.packs.length > 0 ? (
          <Button block onClick={bring}>{`Download ${size}`}</Button>
        ) : null}
      </div>
    </>
  )
}

function Asking({ here, close }: { readonly here: VoiceHere; readonly close: () => void }) {
  const { view } = here
  const { small } = useSlots()
  const settings = small?.settings ?? (() => askSettings('voice'))
  const ready = small?.ready ?? READY
  const { choice, bring: ask } = useBringing(view)
  const coming = packsComing(view)
  const [asked, setAsked] = useState(false)
  const isReady = asked && coming.length === 0 && view.languages.length > 0
  const bring = (): void => {
    ask()
    setAsked(true)
  }
  if (isReady)
    return (
      <Dialog
        open
        solo
        tone="neutral"
        icon="mic"
        title="Voice Is Ready"
        detail={ready}
        yes="Done"
        onYes={close}
        onClose={close}
      />
    )
  const comes = coming.length > 0
  return (
    <Dialog
      open
      tone="neutral"
      icon="mic"
      title="Speak Your Messages"
      detail={WHAT}
      yes={comes ? 'Continue in Background' : `Download ${megabytes(choice.size)}`}
      no={comes ? 'Close' : 'Not Now'}
      solo={comes}
      off={!comes && choice.packs.length === 0}
      body={
        comes ? (
          coming.map((pack) => <PackComing key={pack.id} pack={pack} />)
        ) : (
          <>
            <LanguageRows view={view} choice={choice} />
            <button
              type="button"
              className="lx-link-button lx-voice-others"
              onClick={() => {
                close()
                settings()
              }}
            >
              Other languages
            </button>
          </>
        )
      }
      onYes={comes ? close : bring}
      onClose={close}
    />
  )
}

/** The dialog, wherever it is asked for. */
export function VoiceDialog(props: { readonly open: boolean; readonly close: () => void }) {
  const here = useVoice()
  return here !== null && props.open ? <Asking here={here} close={props.close} /> : null
}

/** The first run's step: once, on a computer that has no language yet. */
export function VoiceStep() {
  const here = useVoice()
  const answered = usePageFlag(VOICE_FLAG)
  const [open, setOpen] = useState(true)
  const first = answered.known && !answered.on && here?.view.languages.length === 0
  const [began, setBegan] = useState(false)
  if (first && !began) setBegan(true)
  if (!began) return null
  const close = (): void => {
    answered.set(true)
    setOpen(false)
  }
  return <VoiceDialog open={open} close={close} />
}
