/** Turns between talking by the keyboard and by voice, everywhere in Localix Code. */
import { preferences, setPreference } from '../lib/preferences.ts'

export const turnTalk = (): void =>
  setPreference('talksBy', preferences().talksBy === 'voice' ? 'keyboard' : 'voice')
