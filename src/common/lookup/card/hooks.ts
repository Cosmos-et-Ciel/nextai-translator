import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSettings } from '../../hooks/useSettings'
import type { LookupSession, LookupState } from '../session'
import { compareVersions } from '../versions'
import { isScrolledToBottom } from './fit'

/** How wide an element is, as long as it is there; unlimited before that. */
export function useWidth(ref: RefObject<HTMLElement>): number {
    const [width, setWidth] = useState(Infinity)
    useLayoutEffect(() => {
        const element = ref.current
        if (!element || typeof ResizeObserver === 'undefined') return
        const measure = () => setWidth(element.clientWidth)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [ref])
    return width
}

/** Esc closes what is open, and then does nothing more. */
export function useEscape(isOpen: boolean, onEscape: () => void) {
    const latest = useRef(onEscape)
    latest.current = onEscape
    useEffect(() => {
        if (!isOpen) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopImmediatePropagation()
            latest.current()
        }
        // Capture: before what a window does with Esc.
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
    }, [isOpen])
}

/** Esc and a press anywhere else close what is open. */
export function useDismiss(ref: RefObject<HTMLElement>, isOpen: boolean, onDismiss: () => void) {
    const latest = useRef(onDismiss)
    latest.current = onDismiss
    useEscape(isOpen, onDismiss)
    useEffect(() => {
        if (!isOpen) return
        const onDown = (event: MouseEvent) => {
            if (!ref.current?.contains(event.target as Node)) latest.current()
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
    }, [ref, isOpen])
}

async function writeClipboard(text: string) {
    try {
        await navigator.clipboard.writeText(text)
    } catch {
        const area = document.createElement('textarea')
        area.value = text
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.append(area)
        area.select()
        document.execCommand('copy')
        area.remove()
    }
}

/** Copies a text, and says so for a moment: long enough to see the check mark. */
export function useClipboard() {
    const [hasCopied, setHasCopied] = useState(false)
    const timer = useRef<number>()
    useEffect(() => () => window.clearTimeout(timer.current), [])
    const write = useCallback(async (text: string) => {
        await writeClipboard(text)
        setHasCopied(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setHasCopied(false), 1600)
    }, [])
    return { hasCopied, write }
}

/** Copies the answer, and closes the popup afterwards if asked to or set to. */
export function useCopy(session: LookupSession, onClose?: () => void) {
    const { inlineAutoCloseAfterCopy } = useSettings().settings
    const { hasCopied, write } = useClipboard()
    const copy = useCallback(
        async (closeAfter = false) => {
            const { text } = session.getState()
            if (!text) return
            session.markUsed()
            await write(text)
            if (onClose && (closeAfter || inlineAutoCloseAfterCopy)) window.setTimeout(onClose, closeAfter ? 160 : 420)
        },
        [session, onClose, inlineAutoCloseAfterCopy, write]
    )
    return { hasCopied, copy }
}

/**
 * The scroll position of the answer. It stays at the start while text comes
 * in - people read from there - and follows the end only for a reader who
 * has scrolled down to it.
 */
export function useReading({ view, text, isLoading, thinking }: LookupState, refreshTick = 0) {
    const answerRef = useRef<HTMLDivElement>(null)
    const isFollowing = useRef(false)
    const [hasMore, setHasMore] = useState(false)
    const measure = useCallback(() => {
        const element = answerRef.current
        if (element) setHasMore(!isScrolledToBottom(element, 6))
    }, [])
    useLayoutEffect(() => {
        isFollowing.current = false
        if (answerRef.current) answerRef.current.scrollTop = 0
    }, [view, refreshTick])
    useLayoutEffect(() => {
        const element = answerRef.current
        if (element && isLoading && isFollowing.current) element.scrollTop = element.scrollHeight
        measure()
    }, [text, isLoading, thinking, measure])
    useEffect(() => {
        const element = answerRef.current
        if (!element || typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [measure])
    const onScroll = useCallback(() => {
        const element = answerRef.current
        if (element) isFollowing.current = element.scrollTop > 0 && isScrolledToBottom(element)
        measure()
    }, [measure])
    return { answerRef, hasMore, onScroll }
}

/** Below this the versions are too different for marks to help: the new one just fades in. */
const MARKABLE = 0.35

/** What a check changed, to mark it when it happens and while the versions are compared. */
export function useChanges({ refinement, text }: LookupState, isComparing: boolean) {
    const [isNews, setIsNews] = useState(false)
    const { status, draft } = refinement ?? {}
    const previous = useRef({ status, draft })
    useLayoutEffect(() => {
        const { status: before, draft: draftBefore } = previous.current
        previous.current = { status, draft }
        const isNews = status === 'applied' && draft === draftBefore && before !== undefined && before !== 'applied'
        setIsNews(isNews)
        if (!isNews) return
        const timer = window.setTimeout(() => setIsNews(false), 2600)
        return () => window.clearTimeout(timer)
    }, [status, draft])
    const isShown = status === 'applied' && refinement?.showing === 'refined'
    const comparison = useMemo(
        () => (isShown && refinement?.refined ? compareVersions(refinement.draft, refinement.refined) : undefined),
        [isShown, refinement?.draft, refinement?.refined]
    )
    const isMarkable = comparison !== undefined && comparison.similarity >= MARKABLE
    return {
        changes: isMarkable && (isNews || isComparing) ? comparison.segments : undefined,
        keepMarks: isComparing,
        // Another text altogether: replace it as a whole.
        versionKey: comparison && !isMarkable ? text : 'text',
    }
}
