import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isDesktopApp, setSettings } from '../../utils'
import { fitPopupHeight, GROW_STEP } from './fit'

/** The popup's width, as in `windows.rs`. */
export const MIN_WIDTH = 340
export const MAX_WIDTH = 760
export const DEFAULT_WIDTH = 420
const MIN_HEIGHT = 96
/** The window is made smaller only once the content has stopped moving. */
const SHRINK_DELAY_MS = 120

export interface WindowFrame {
    /** Counts the shows; 0 until the first one. */
    enterTick: number
    /** Closing or hidden: the window is left alone. */
    isDormant: boolean
    /** The window's logical height as Rust showed it. */
    height?: number
    /** How tall it may get there. */
    maxHeight: number
    /** It grows upwards from the selection. */
    isAbove: boolean
    isStreaming: boolean
}

export interface WindowFit {
    /** The card sits on the window's bottom edge, which stays put. */
    isAbove: boolean
    /** Makes room for `extra` pixels that are about to unfold, in one step; 0 once they have. */
    reserve(extra: number): void
}

/**
 * Keeps the transparent window as tall as the card. The width is the user's;
 * Rust keeps the edge next to the selection where it is, and the popup on
 * screen once the user has moved it.
 */
export function useWindowFit(frameRef: RefObject<HTMLElement>, frame: WindowFrame): WindowFit {
    const { enterTick, isStreaming } = frame
    const isDesktop = isDesktopApp()
    const [isAbove, setIsAbove] = useState(frame.isAbove)
    const latest = useRef(frame)
    latest.current = frame
    const side = useRef(isAbove)
    side.current = isAbove
    /** The window's height as last asked for, and the least it is about to need. */
    const fitted = useRef(0)
    const reserved = useRef(0)
    const fit = useRef<() => void>(() => undefined)

    // Every show starts from the size and side Rust chose for it.
    useLayoutEffect(() => {
        const { height, isAbove } = latest.current
        fitted.current = height ?? window.innerHeight
        reserved.current = 0
        setIsAbove(isAbove)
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
                setIsAbove(await commands.fitInlineLookup(height))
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
                // Above the selection the text moves up with every new line:
                // the window goes with it, line by line.
                step: isStreaming && !side.current ? GROW_STEP : 1,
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

    const reserve = useCallback(
        (extra: number) => {
            reserved.current = extra > 0 ? (frameRef.current?.offsetHeight ?? 0) + extra : 0
            fit.current()
        },
        [frameRef]
    )

    return { isAbove, reserve }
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
