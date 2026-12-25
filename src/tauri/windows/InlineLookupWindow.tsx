import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { type Event, listen } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { ErrorBoundary } from 'react-error-boundary'
import { setupAnalysis } from '../../common/analysis'
import { ErrorFallback } from '../../common/components/ErrorFallback'
import { LookupCard } from '../../common/lookup/card/LookupCard'
import { dissolveDuration } from '../../common/lookup/card/motion'
import type { InlinePlacement } from '../../common/lookup/card/placement'
import { lookupDeps } from '../../common/lookup/deps'
import { type LookupHandoff, LookupSession } from '../../common/lookup/session'
import { DEFAULT_MOTION_SPEED } from '../../common/motionSpeed'
import { DEFAULT_ACCENT_PALETTE, samePalette } from '../../common/systemAccent'
import { commands } from '../bindings'

/** One show of the popup (`inline-lookup-shown`), as Rust tells it. */
interface ShownPayload {
    showSeq: number
    /** Absent when the popup keeps its place: pinned, or back from the full window. */
    placement: InlinePlacement | null
    /** The window's logical height now, and how tall it may get. */
    height: number
    maxHeight: number
    /** Pinned and already on screen: it takes the new text where it is. */
    inPlace: boolean
    /** The control the text was selected in accepts input. */
    sourceEditable: boolean
    motionSpeed: number
    text: string | null
    /** The full window's lookup (a `LookupHandoff` as JSON), instead of a text. */
    handoff: string | null
}

/** The card dissolves (`dissolveDuration`) and the window waits this much longer before hiding. */
const EXIT_SLACK_MS = 10
/** A focus that only passes through another window does not close the popup. */
const BLUR_DELAY_MS = 95

const session = new LookupSession({
    ...lookupDeps,
    isReaderBusy: () => window.getSelection()?.isCollapsed === false,
})

function useWindowEvent<T>(event: string, handler: (payload: T) => void) {
    const latest = useRef(handler)
    latest.current = handler
    useEffect(() => {
        const listening = listen(event, ({ payload }: Event<T>) => latest.current(payload))
        return () => {
            void listening.then((stop) => stop())
        }
    }, [event])
}

export function InlineLookupWindow() {
    return (
        <ErrorBoundary FallbackComponent={ErrorFallback}>
            <Suspense fallback={null}>
                <Popup />
            </Suspense>
        </ErrorBoundary>
    )
}

function Popup() {
    const [show, setShow] = useState<ShownPayload>()
    const [enterTick, setEnterTick] = useState(0)
    const [refreshTick, setRefreshTick] = useState(0)
    // From the start of a close until the next show: the card rests fully
    // transparent while hidden, so showing it never flashes the old content.
    const [exiting, setExiting] = useState(false)
    const [pinned, setPinned] = useState(false)
    const [accent, setAccent] = useState(DEFAULT_ACCENT_PALETTE)
    const motionSpeed = show?.motionSpeed ?? DEFAULT_MOTION_SPEED

    const latest = useRef({ showSeq: 0, motionSpeed, pinned })
    latest.current = { showSeq: show?.showSeq ?? 0, motionSpeed, pinned }
    const isClosing = useRef(false)
    const lastSeq = useRef(0)

    useEffect(() => {
        setupAnalysis()
        for (const { style } of [document.documentElement, document.body]) {
            style.background = 'transparent'
            style.margin = '0'
            style.minHeight = '0'
            style.overflow = 'hidden'
        }
    }, [])

    // The Windows accent, read again on every show so a change applies at once.
    useEffect(() => {
        commands
            .getSystemAccent()
            .then((next) => setAccent((current) => (samePalette(current, next) ? current : next)))
            .catch(() => undefined)
    }, [enterTick])

    const onShown = useCallback((payload: ShownPayload) => {
        // The same show can arrive twice: as the event and from the catch-up below.
        if (payload.showSeq === lastSeq.current) return
        const inPlace = payload.inPlace && !isClosing.current
        lastSeq.current = payload.showSeq
        // A close in flight belongs to the show before.
        isClosing.current = false
        setExiting(false)
        if (inPlace) {
            setShow((current) => ({ ...(current ?? payload), ...pickInPlace(payload) }))
            setRefreshTick((n) => n + 1)
        } else {
            setShow(payload)
            setEnterTick((n) => n + 1)
        }
        if (payload.handoff) session.takeOver(JSON.parse(payload.handoff) as LookupHandoff)
        else if (payload.text) session.open(payload.text, { keepChoices: inPlace })
    }, [])
    useWindowEvent('inline-lookup-shown', onShown)
    // The show that created this window went out before the page could listen.
    useEffect(() => {
        commands
            .getInlineLookupShown()
            .then((last) => last && onShown(JSON.parse(last) as ShownPayload))
            .catch(() => undefined)
    }, [onShown])

    const close = useCallback(async () => {
        if (isClosing.current) return
        isClosing.current = true
        const { showSeq, motionSpeed } = latest.current
        setExiting(true)
        await new Promise((resolve) => setTimeout(resolve, dissolveDuration(motionSpeed) + EXIT_SLACK_MS))
        // Shown again while it was dissolving: it stays.
        if (lastSeq.current !== showSeq) return
        session.close()
        try {
            await commands.dismissInlineLookupWindow(showSeq)
        } finally {
            if (lastSeq.current === showSeq) {
                setPinned(false)
                isClosing.current = false
            }
        }
    }, [])
    useWindowEvent('inline-lookup-dismiss', () => void close())

    // A click outside takes the focus away; pinned, the popup does not mind.
    useEffect(() => {
        let timer: number | undefined
        const listening = getCurrentWebviewWindow().onFocusChanged(({ payload: focused }) => {
            window.clearTimeout(timer)
            if (focused || latest.current.pinned) return
            timer = window.setTimeout(() => {
                if (!latest.current.pinned) void close()
            }, BLUR_DELAY_MS)
        })
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') void close()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
            window.clearTimeout(timer)
            document.removeEventListener('keydown', onKeyDown)
            void listening.then((stop) => stop())
        }
    }, [close])

    const handleTogglePin = () => {
        // The popup is always on top while shown; pinning only keeps it open
        // when it loses the focus.
        const next = !pinned
        setPinned(next)
        commands.setInlineLookupPinned(next).catch(console.error)
    }

    const handleExpand = async () => {
        const handoff = session.handOver()
        await commands.expandInlineLookup(JSON.stringify(handoff))
        await close()
        // The full window asks for the answer itself.
        if (handoff.run) session.stop()
    }

    const handleOpenSettings = async () => {
        await commands.showSettingsWindowCommand()
        await close()
    }

    const handleReplace = async (text: string) => {
        session.markUsed()
        // Send the command before the popup hides: a hidden page may be
        // suspended. Rust hides the popup itself before it pastes.
        const pasted = commands.replaceSourceText(text)
        void close()
        await pasted
    }

    return (
        <LookupCard
            session={session}
            pinned={pinned}
            enterTick={enterTick}
            refreshTick={refreshTick}
            exiting={exiting}
            placement={show?.placement}
            height={show?.height}
            maxHeight={show?.maxHeight}
            accent={accent}
            motionSpeed={motionSpeed}
            sourceEditable={show?.sourceEditable}
            onOpenSettings={() => void handleOpenSettings().catch(console.error)}
            onReplace={(text) => void handleReplace(text).catch(console.error)}
            onOutsideClick={() => {
                if (!pinned) void close()
            }}
            onTogglePin={handleTogglePin}
            onExpand={() => void handleExpand().catch(console.error)}
            onClose={() => void close()}
        />
    )
}

/** What a new text changes about a popup that stays where it is. */
function pickInPlace({ showSeq, sourceEditable, motionSpeed }: ShownPayload) {
    return { showSeq, sourceEditable, motionSpeed }
}
