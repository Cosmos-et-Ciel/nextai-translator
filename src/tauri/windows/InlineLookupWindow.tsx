import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { ErrorBoundary } from 'react-error-boundary'
import { setupAnalysis } from '../../common/analysis'
import { ErrorFallback } from '../../common/components/ErrorFallback'
import { LookupCard } from '../../common/lookup/card/LookupCard'
import { dissolveDuration } from '../../common/lookup/card/motion'
import type { InlinePlacement } from '../../common/lookup/card/placement'
import { lookupDeps } from '../../common/lookup/deps'
import { LookupSession, type LookupState } from '../../common/lookup/session'
import { DEFAULT_MOTION_SPEED } from '../../common/motionSpeed'
import { commands } from '../bindings'
import { useSettingsSync } from '../hooks/useSettingsSync'
import { useSystemAccent } from '../hooks/useSystemAccent'
import { useWindowEvent } from '../hooks/useWindowEvent'
import { openSettings } from '../settings/sections'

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
    /** The full window's lookup (a `LookupState` as JSON), instead of a text. */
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
    const accent = useSystemAccent(enterTick)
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
        if (payload.handoff) session.takeOver(JSON.parse(payload.handoff) as LookupState)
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
    useSettingsSync()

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
        const state = session.getState()
        await commands.expandInlineLookup(JSON.stringify(state))
        await close()
        // The full window asks for the answer itself.
        if (state.isLoading) session.stop()
    }

    const handleOpenSettings = async () => {
        await openSettings('model')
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
