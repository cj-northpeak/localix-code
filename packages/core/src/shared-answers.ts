/** localixd's answers to what this page says for every device of it: the starred models, an app's
 *  picture, the app a
 *  session is asked from, the window's tools. */
import type { Answers } from './answers.ts'
import { onAppFailed, onPicture } from './apps.ts'
import { onFavourites, onFavouritesFailed, onStarFailed } from './favourites.ts'
import { onServeFailed } from './serve-tools.ts'

const nothing = () => undefined

export const SHARED_ANSWERS: Pick<Answers, 'favourites' | 'star' | 'app' | 'picture' | 'serve'> = {
  favourites: {
    ok: (tx, _tag, result) => onFavourites(tx, result),
    fail: (tx, _tag, error) => onFavouritesFailed(tx, error),
  },
  star: {
    ok: (tx, _tag, result) => onFavourites(tx, result),
    fail: (tx, _tag, error) => onStarFailed(tx, error),
  },
  app: { ok: nothing, fail: (tx, _tag, error) => onAppFailed(tx, error) },
  picture: {
    ok: (tx, tag, result) => onPicture(tx, tag.app, result),
    fail: (tx, _tag, error) => onAppFailed(tx, error),
  },
  serve: { ok: nothing, fail: (tx, _tag, error) => onServeFailed(tx, error) },
}
