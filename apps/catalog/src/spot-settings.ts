/** The states Localix Wing's section of Settings is drawn in, and the first steps it leads through. */

/** What is set for it, or, by `steps`, the first ones the person is led through, as Wing stands. */
export interface SettingsFrame {
  readonly label: string
  readonly steps?: boolean
  readonly there: Stands
  /** How it stands once the steps are up. */
  readonly later?: Stands
}

interface Stands {
  readonly runs: boolean
  readonly reads: boolean
  readonly sees: boolean
}

export const SETTINGS: Readonly<Record<string, SettingsFrame>> = {
  'steps-first': {
    label: 'Opened for the first time',
    steps: true,
    there: { runs: true, reads: false, sees: false },
  },
  'steps-reads': {
    label: 'Opened for the first time, and allowed to read',
    steps: true,
    there: { runs: true, reads: false, sees: false },
    later: { runs: true, reads: true, sees: false },
  },
  'settings-off': {
    label: 'Settings, Localix Wing',
    there: { runs: false, reads: false, sees: false },
  },
  'settings-asks': {
    label: 'Settings, Localix Wing, on and not allowed yet',
    there: { runs: true, reads: false, sees: false },
  },
  'settings-on': {
    label: 'Settings, Localix Wing, on',
    there: { runs: true, reads: true, sees: true },
  },
}
