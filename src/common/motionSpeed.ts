/**
 * How fast the selection icon and the popup move: every duration of their
 * entrances and exits is divided by it, so 1 is the original timing.
 */
export const MOTION_SPEEDS = [0.8, 1, 1.2, 1.5, 2] as const

/** A fifth faster than the original timing. */
export const DEFAULT_MOTION_SPEED = 1.2

/** A stored speed, kept to a usable range; the default when unset. */
export function motionSpeedOf(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value)
        ? Math.min(3, Math.max(0.5, value))
        : DEFAULT_MOTION_SPEED
}
