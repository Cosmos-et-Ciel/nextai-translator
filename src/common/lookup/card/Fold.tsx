import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { EASE_OUT } from '../../design/tokens'
import { prefersReducedMotion } from './motion'

const OPEN_MS = 280
const CLOSE_MS = 200

export interface FoldProps {
    isOpen: boolean
    /** Takes its full height at once and only fades: for a window that grows upwards. */
    isInstant?: boolean
    /** Told how much height is about to unfold, and 0 when it has. */
    onReserve?: (extra: number) => void
    className: string
    innerClassName: string
    children: ReactNode
}

/**
 * A panel that unfolds from nothing and folds back away: its height grows
 * from 0 to its content while it fades in, and reverses on close before it
 * unmounts.
 */
export function Fold({ isOpen, isInstant = false, onReserve, className, innerClassName, children }: FoldProps) {
    const ref = useRef<HTMLDivElement>(null)
    const [isMounted, setIsMounted] = useState(isOpen)
    const latest = useRef({ isInstant, onReserve })
    latest.current = { isInstant, onReserve }
    if (isOpen && !isMounted) setIsMounted(true)
    useLayoutEffect(() => {
        const element = ref.current
        if (!element) return
        const { isInstant, onReserve } = latest.current
        if (!element.animate || prefersReducedMotion() || (isInstant && !isOpen)) {
            if (!isOpen) setIsMounted(false)
            return
        }
        if (isOpen) {
            const height = element.scrollHeight
            const animation = element.animate(
                isInstant
                    ? { opacity: [0, 1] }
                    : { height: ['0px', `${height}px`], opacity: [0, 1], transform: ['translateY(4px)', 'none'] },
                { duration: OPEN_MS, easing: EASE_OUT }
            )
            if (!isInstant) onReserve?.(height)
            animation.onfinish = () => onReserve?.(0)
            return () => {
                animation.cancel()
                onReserve?.(0)
            }
        }
        const animation = element.animate(
            { height: [`${element.offsetHeight}px`, '0px'], opacity: [1, 0], transform: ['none', 'translateY(4px)'] },
            { duration: CLOSE_MS, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }
        )
        animation.onfinish = () => setIsMounted(false)
        return () => animation.cancel()
    }, [isOpen])
    if (!isMounted) return null
    return (
        <div ref={ref} data-reveal='' className={className}>
            <div className={innerClassName}>{children}</div>
        </div>
    )
}
