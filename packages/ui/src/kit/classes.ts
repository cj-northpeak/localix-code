/**
 * The kit's recipes: the one place a row, a press, a ring or a button gets its values. Components
 * compose these instead of writing their own radii, tints or durations, so every screen reads as
 * one product. A recipe that a component needs and that is not here is added here, once.
 *
 * The pages' shared kit (the phone's, the web's), first made for Localix Remote's web client.
 */

/** The keyboard's ring on a row or a button that draws its own look. */
export const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** A row in a list or menu: the tint when pointed at, and when it is the chosen one. */
export const ROW = {
  base: 'rounded-md transition-colors duration-(--duration-fast) ease-(--ease-soft) motion-reduce:transition-none',
  hover: 'pointer-fine:hover:bg-[var(--lx-veil-2)]',
  /** A row holding the keyboard focus (or one of its controls) lights as a pointed one does. */
  within: 'focus-within:bg-[var(--lx-veil-2)]',
  /** Put on the chosen row (with `data-chosen`, `aria-current` or `aria-selected` as fits). */
  chosen: 'bg-[var(--lx-veil-3)] text-foreground',
} as const

/** What a press does to a control: it shrinks, `transform` only, never under reduced motion. */
export const PRESS = {
  icon: 'transition-[transform,background-color,color] duration-(--duration-fast) ease-(--ease-soft) active:scale-[0.92] motion-reduce:transform-none',
  row: 'transition-[transform,background-color,color] duration-(--duration-fast) ease-(--ease-soft) active:scale-[0.98] motion-reduce:transform-none',
} as const

/**
 * The icon-only button (a row's action, a panel header's, a toolbar's): quiet ink, the row tint
 * on hover, the chosen tint while pressed in or expanded, the press shrink, a focus ring. `look`
 * is everything but the size, which each user gives with classes of its own.
 */
export const ICON_BUTTON = {
  look: [
    'flex shrink-0 items-center justify-center rounded-md text-text-soft outline-none',
    // A bare <button> keeps the browser's grey face and outset border: the ui loads no preflight.
    'border-0 bg-transparent p-0',
    'duration-(--duration-fast) ease-(--ease-soft) pointer-fine:hover:text-foreground',
    'focus-visible:ring-2 focus-visible:ring-ring active:bg-[var(--lx-veil-3)]',
    'aria-expanded:bg-[var(--lx-veil-2)] aria-expanded:text-foreground',
    'aria-pressed:bg-[var(--lx-veil-2)] aria-pressed:text-foreground',
    'disabled:pointer-events-none disabled:opacity-[var(--lx-disabled-opacity)]',
    ROW.hover,
    PRESS.icon,
  ].join(' '),
} as const
