import type { Modifier } from '@dnd-kit/core'

/** Stops only move up and down in the list. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 })
