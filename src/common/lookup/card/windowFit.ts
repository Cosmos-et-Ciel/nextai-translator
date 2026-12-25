import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { isDesktopApp, setSettings } from '../../utils'
import { fitPopupHeight } from './fit'

/** The popup's width, as in `windows.rs`. */
export const MIN_WIDTH = 340
export const MAX_WIDTH = 760
export const DEFAULT_WIDTH = 420
const MIN_HEIGHT = 96
/** The popup is made smaller only once the content has stopped moving. */
const SHRINK_DELAY_MS = 120

export interface WindowFrame {
    /** Counts the shows; 0 until the first one. */
    enterTick: number
    /** Closing or hidden: it is left alone. */
    isDormant: boolean
    /** The popup's logical height as Rust showed it. */
    height?: number
    /** How tall it may get there: the height of its window. */
    maxHeight: number
    isStreaming: boolean
}

/**
 * Keeps the part of the popup's window that is on show as tall as the card.
 * The window itself has room for the tallest one from the start, so the card
 * never moves with it. Returns a function that makes room for as many pixels
 * as are about to unfold, in one step; to be called with 0 once they have.
 */
export function useWindowFit(frameRef: RefObject<HTMLElement>, frame: WindowFrame) {
    const { enterTick, isStreaming } = frame
    const isDesktop = isDesktopApp()
    const latest = useRef(frame)
    latest.current = frame
    /** The height last asked for, and the least the card is about to need. */
    const fitted = useRef(0)
    const reserved = useRef(0)
    const fit = useRef<() => void>(() => undefined)

    // Every show starts from the height Rust chose for it.
    useLayoutEffect(() => {
        fitted.current = latest.current.height ?? window.innerHeight
        reserved.current = 0
        fit.current()
    }, [enterTick])

    useEffect(() => {
        const element = frameRef.current
        if (!isDesktop || !element) return
        let request = 0
        let shrinkTimer: number | undefined
        const apply = async (height: number) => {
            fitted.current = height
            try {
                const { commands } = await import('@/tauri/bindings')
                if (latest.current.isDormant) return
                await commands.fitInlineLookup(height)
            } catch (error) {
                console.error('Failed to fit the popup', error)
            }
        }
        const target = () => {
            const { isStreaming, maxHeight } = latest.current
            return fitPopupHeight(Math.max(element.offsetHeight, reserved.current), fitted.current, {
                isStreaming: isStreaming || reserved.current > 0,
                min: MIN_HEIGHT,
                max: maxHeight,
            })
        }
        const run = () => {
            window.clearTimeout(shrinkTimer)
            if (latest.current.isDormant) return
            const height = target()
            if (height > fitted.current) void apply(height)
            else if (height < fitted.current) {
                shrinkTimer = window.setTimeout(() => {
                    const settled = target()
                    if (!latest.current.isDormant && settled !== fitted.current) void apply(settled)
                }, SHRINK_DELAY_MS)
            }
        }
        fit.current = () => {
            cancelAnimationFrame(request)
            request = requestAnimationFrame(run)
        }
        const observer = new ResizeObserver(() => fit.current())
        observer.observe(element)
        return () => {
            fit.current = () => undefined
            cancelAnimationFrame(request)
            window.clearTimeout(shrinkTimer)
            observer.disconnect()
        }
    }, [frameRef, isDesktop])

    useEffect(() => fit.current(), [isStreaming])

    return useCallback(
        (extra: number) => {
            reserved.current = extra > 0 ? (frameRef.current?.offsetHeight ?? 0) + extra : 0
            fit.current()
        },
        [frameRef]
    )
}

/** Remembers the width the user drags the popup to, across restarts. */
export function useSavedWidth(savedWidth: number | undefined, isDormant: boolean) {
    const isDesktop = isDesktopApp()
    const saved = useRef(savedWidth ?? DEFAULT_WIDTH)
    const dormant = useRef(isDormant)
    dormant.current = isDormant
    useEffect(() => {
        if (!isDesktop) return
        let timer: number | undefined
        const save = async () => {
            const width = Math.round(window.innerWidth)
            if (dormant.current || width < MIN_WIDTH - 1 || width > MAX_WIDTH + 1) return
            if (Math.abs(saved.current - width) < 2) return
            saved.current = width
            try {
                await setSettings({ inlineLookupWidth: width })
                const { events } = await import('@/tauri/bindings')
                await events.configUpdatedEvent.emit()
            } catch (error) {
                console.error('Failed to save the popup width', error)
            }
        }
        const onResize = () => {
            window.clearTimeout(timer)
            timer = window.setTimeout(save, 800)
        }
        window.addEventListener('resize', onResize)
        return () => {
            window.clearTimeout(timer)
            window.removeEventListener('resize', onResize)
        }
    }, [isDesktop])
}
