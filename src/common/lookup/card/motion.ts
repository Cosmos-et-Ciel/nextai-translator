import { type RefObject, useLayoutEffect, useRef } from 'react'
import { EASE_IN, EASE_OUT } from '../../design/tokens'
import { motionSpeedOf } from '../../motionSpeed'
import type { Origin } from './placement'

/**
 * How the card comes and goes. It unfolds from the orb: a circle growing
 * from that point, the card scaling up from it, its rows easing in one after
 * another. Closing dissolves it from the same point, travelling the same
 * way: a soft-edged hole opens there and sweeps out to the farthest corner,
 * and each row drifts a few pixels on, blurs and fades as the edge reaches
 * it. All durations are divided by the user's motion speed.
 */
const REVEAL_MS = 460
/** As large as the disc it replaces. */
const REVEAL_START_RADIUS = 16
const ROW_DELAY_MS = 40
const ROW_STEP_MS = 40
const ROW_MS = 300

const DISSOLVE_MS = 440
/** Fluent's "easy ease": the hole opens gently, crosses, and settles. */
const DISSOLVE_CURVE = [0.33, 0, 0.67, 1] as const
/** How soft the hole's edge is, in CSS pixels. */
const DISSOLVE_FEATHER = 56
/** How far a row drifts away from the origin as it goes. */
const DISSOLVE_DRIFT = 4
const DISSOLVE_FALLBACK_ORIGIN: Origin = { x: 18, y: 18, fromBottom: false }
/** The hole's radius, registered so the mask's gradient can animate. */
const DISSOLVE_RADIUS = '--nt-dissolve-radius'

/** How long the popup's window has to stay for the card to dissolve. */
export function dissolveDuration(speed: number): number {
    return DISSOLVE_MS / motionSpeedOf(speed)
}

export function prefersReducedMotion() {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

let isRadiusRegistered: boolean | undefined

/** Registers DISSOLVE_RADIUS once; false where the CSS Properties and Values API is missing. */
function canDissolve() {
    if (isRadiusRegistered === undefined) {
        try {
            CSS.registerProperty({ name: DISSOLVE_RADIUS, syntax: '<length>', inherits: false, initialValue: '0px' })
            isRadiusRegistered = true
        } catch (error) {
            // Registered already (a hot reload) is fine; no API is not.
            isRadiusRegistered = error instanceof DOMException && error.name === 'InvalidModificationError'
        }
    }
    return isRadiusRegistered
}

/** When (0 to 1) the timing curve `cubic-bezier(x1, y1, x2, y2)` reaches `progress`. */
function bezierTimeFor([x1, y1, x2, y2]: readonly [number, number, number, number], progress: number) {
    const at = (p1: number, p2: number, t: number) => 3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t * t * (1 - t) + t ** 3
    let low = 0
    let high = 1
    for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2
        if (at(y1, y2, mid) < progress) low = mid
        else high = mid
    }
    return at(x1, x2, (low + high) / 2)
}

type Box = { left: number; top: number; right: number; bottom: number }

/** The distances from (x, y) to the nearest and the farthest point of `box`. */
function boxDistances(box: Box, x: number, y: number) {
    const near = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom))
    const far = Math.hypot(Math.max(x - box.left, box.right - x), Math.max(y - box.top, box.bottom - y))
    return { near, far }
}

function rowsOf(card: HTMLElement) {
    return Array.from(card.querySelectorAll<HTMLElement>(':scope > [data-reveal]'))
}

function reveal(card: HTMLElement, origin: Origin, speed: number): Animation[] {
    const { offsetWidth: width, offsetHeight: height } = card
    const box = { left: 0, top: 0, right: width, bottom: height }
    // Past the farthest corner by the shadow and some room to grow.
    const radius = boxDistances(box, origin.x, origin.fromBottom ? height + origin.y : origin.y).far + 64
    const at = `${origin.x}px ${origin.fromBottom ? `calc(100% + ${origin.y}px)` : `${origin.y}px`}`
    card.style.transformOrigin = at
    return [
        card.animate(
            [
                { clipPath: `circle(${REVEAL_START_RADIUS}px at ${at})`, transform: 'scale(0.9)', opacity: 0 },
                { opacity: 1, offset: 0.24 },
                { clipPath: `circle(${radius}px at ${at})`, transform: 'scale(1)', opacity: 1 },
            ],
            { duration: REVEAL_MS / speed, easing: EASE_OUT }
        ),
        ...rowsOf(card).map((row, index) =>
            row.animate(
                [
                    { opacity: 0, transform: `translateY(${origin.fromBottom ? 4 : -4}px)` },
                    { opacity: 1, transform: 'translateY(0)' },
                ],
                {
                    duration: ROW_MS / speed,
                    delay: (ROW_DELAY_MS + index * ROW_STEP_MS) / speed,
                    easing: EASE_OUT,
                    fill: 'backwards',
                }
            )
        ),
    ]
}

/** The mask sits on the frame, so the card's shadow goes with it. */
function dissolve(frame: HTMLElement, card: HTMLElement, origin: Origin, speed: number): Animation[] {
    const duration = dissolveDuration(speed)
    const frameBox = frame.getBoundingClientRect()
    const inFrame = (element: HTMLElement): Box => {
        const box = element.getBoundingClientRect()
        return {
            left: box.left - frameBox.left,
            top: box.top - frameBox.top,
            right: box.right - frameBox.left,
            bottom: box.bottom - frameBox.top,
        }
    }
    const cardBox = inFrame(card)
    const x = cardBox.left + origin.x
    const y = origin.fromBottom ? cardBox.bottom + origin.y : cardBox.top + origin.y
    const end = boxDistances({ left: 0, top: 0, right: frameBox.width, bottom: frameBox.height }, x, y).far
    // The hole's radius runs from -FEATHER (nothing hidden yet) to the
    // farthest corner (everything gone); this is when it reaches `radius`.
    const timeAt = (radius: number) => {
        const progress = (radius + DISSOLVE_FEATHER) / (end + DISSOLVE_FEATHER)
        return duration * bezierTimeFor(DISSOLVE_CURVE, Math.min(1, Math.max(0, progress)))
    }
    const mask = `radial-gradient(circle at ${x}px ${y}px, transparent var(${DISSOLVE_RADIUS}), #000 calc(var(${DISSOLVE_RADIUS}) + ${DISSOLVE_FEATHER}px))`
    frame.style.setProperty('mask-image', mask)
    frame.style.setProperty('-webkit-mask-image', mask)
    return [
        frame.animate(
            { [DISSOLVE_RADIUS]: [`${-DISSOLVE_FEATHER}px`, `${end}px`] },
            { duration, easing: `cubic-bezier(${DISSOLVE_CURVE.join(', ')})`, fill: 'forwards' }
        ),
        // Its class hides the card for good once the hole has passed.
        card.animate({ opacity: [1, 1] }, { duration }),
        ...rowsOf(card).map((row) => {
            const box = inFrame(row)
            const { near, far } = boxDistances(box, x, y)
            // From when the soft edge touches the row to when the hole is halfway across it.
            const start = timeAt(near - DISSOLVE_FEATHER)
            const finish = timeAt((near + far) / 2)
            const dx = (box.left + box.right) / 2 - x
            const dy = (box.top + box.bottom) / 2 - y
            const length = Math.hypot(dx, dy) || 1
            const drift = `translate(${(dx / length) * DISSOLVE_DRIFT}px, ${(dy / length) * DISSOLVE_DRIFT}px)`
            return row.animate(
                [
                    { opacity: 1, transform: 'translate(0, 0)', filter: 'blur(0)' },
                    { opacity: 0, transform: drift, filter: 'blur(2px)' },
                ],
                { duration: Math.max(140 / speed, finish - start), delay: start, easing: EASE_IN, fill: 'both' }
            )
        }),
    ]
}

interface CardMotion {
    /** Counts the shows; 0 until the first one. */
    enterTick: number
    /** From the start of a close until the next show. */
    exiting: boolean
    origin?: Origin
    speed: number
}

/** Plays the entrance and the exit; without them the card falls back on its CSS animations. */
export function useCardMotion(
    frameRef: RefObject<HTMLElement>,
    cardRef: RefObject<HTMLElement>,
    { enterTick, exiting, origin, speed }: CardMotion
): { isRevealing: boolean; isDissolving: boolean } {
    const isStill = prefersReducedMotion()
    const latest = useRef({ enterTick, origin, speed })
    latest.current = { enterTick, origin, speed: motionSpeedOf(speed) }

    useLayoutEffect(() => {
        const card = cardRef.current
        const { origin, speed } = latest.current
        if (!card || !origin || enterTick === 0 || prefersReducedMotion() || !card.animate) return
        const animations = reveal(card, origin, speed)
        return () => animations.forEach((animation) => animation.cancel())
    }, [cardRef, enterTick])

    useLayoutEffect(() => {
        const card = cardRef.current
        const frame = frameRef.current
        const { enterTick, origin = DISSOLVE_FALLBACK_ORIGIN, speed } = latest.current
        if (!exiting || !card || !frame || enterTick === 0 || !card.animate) return
        if (prefersReducedMotion() || !canDissolve()) return
        const animations = dissolve(frame, card, origin, speed)
        return () => {
            animations.forEach((animation) => animation.cancel())
            frame.style.removeProperty('mask-image')
            frame.style.removeProperty('-webkit-mask-image')
        }
    }, [cardRef, frameRef, exiting])

    return { isRevealing: Boolean(origin) && !isStill, isDissolving: exiting && !isStill && canDissolve() }
}
