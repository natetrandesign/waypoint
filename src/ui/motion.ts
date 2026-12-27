// How the app moves. One set of times and curves, shared with styles.css, which holds the same values as tokens.

/** A press or a small swap, a panel, and the map or a whole screen. In milliseconds. */
export const QUICK = 160
export const STANDARD = 320
export const SLOW = 560
/** For things that arrive, and for things that move from one place on screen to another. Neither goes past its mark. */
export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
export const EASE_MOVE = 'cubic-bezier(0.4, 0, 0.2, 1)'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Keeps the picture that is on a canvas where it is, over whatever is drawn there next, and lets it go.
 * It is how one map gives way to another without a cut.
 */
export function letGo(canvas: HTMLCanvasElement | HTMLImageElement, parent: HTMLElement, to: Keyframe = {}): void {
  if (reducedMotion()) return
  const box = canvas.getBoundingClientRect()
  if (!box.width || !box.height) return
  const still = document.createElement('canvas')
  still.width = Math.round(box.width * 1.5)
  still.height = Math.round(box.height * 1.5)
  const ctx = still.getContext('2d')
  if (!ctx) throw new Error('This browser could not create a 2D canvas')
  ctx.drawImage(canvas, 0, 0, still.width, still.height)
  still.className = 'still'
  still.ariaHidden = 'true'
  Object.assign(still.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, borderRadius: getComputedStyle(canvas.parentElement ?? canvas).borderRadius })
  parent.append(still)
  const remove = () => still.remove()
  still.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, ...to }], { duration: SLOW, easing: EASE_MOVE, fill: 'forwards' }).finished.then(remove, remove)
}

/** Plays a dialog's way out, then closes it. */
export async function closeDialog(dialog: HTMLDialogElement | null): Promise<void> {
  if (!dialog) return
  dialog.classList.add('is-leaving')
  await Promise.allSettled(dialog.getAnimations().map((a) => a.finished))
  dialog.close()
}
