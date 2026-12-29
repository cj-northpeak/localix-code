/** Whether a dialog or a sheet is up over `place`: one open (not `inert`) that does not hold it. */
export const dialogOver = (place: Element): boolean =>
  typeof document !== 'undefined' &&
  [...document.querySelectorAll('[aria-modal="true"]:not([inert])')].some(
    (layer) => !layer.contains(place),
  )
