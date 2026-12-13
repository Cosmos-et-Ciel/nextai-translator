import { useCallback, useEffect, useRef, useState } from 'react'
import { emitTo, listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { dissolveDuration, InlineLookup, type InlinePlacement } from '../../common/components/InlineLookup'
import { DEFAULT_MOTION_SPEED, motionSpeedOf } from '../../common/motionSpeed'
import { setupAnalysis } from '../../common/analysis'
import { commands } from '../bindings'
import '../../common/i18n.js'
import { useTheme } from '../../common/hooks/useTheme'
import { Client as Styletron } from 'styletron-engine-atomic'
import { Provider as StyletronProvider } from 'styletron-react'
import { BaseProvider } from 'baseui-sd'
import { PREFIX } from '../../common/constants'
import { ErrorBoundary } from 'react-error-boundary'
import { ErrorFallback } from '../../common/components/ErrorFallback'
import { LangCode } from '../../common/lang'
import { classifyInlineError } from '../../common/components/inlineErrors'
import { acceptSnapshot, normalizeSource, sameSource } from './inlineSnapshot'
import { InlineResultCache } from './inlineResultCache'
import { DEFAULT_ACCENT_PALETTE, samePalette } from '../../common/systemAccent'

const engine = new Styletron({
    prefix: `${PREFIX}-styletron-`,
})

interface ChunkPayload {
    text: string
    originalText?: string
    sourceLang?: LangCode
    targetLang?: LangCode
    actionMode?: string
    actionName?: string
    provider?: string
    done: boolean
    isLoading?: boolean
    error?: string
    runText?: string
    runMode?: string
    runTarget?: string
    renderFormat?: string
    isWordMode?: boolean
    reasoning?: string
    thinkingStartedAt?: number
    thinkingEndedAt?: number
    errorStatus?: number
    /** The translator holds this long selection until the user confirms. */
    heldChars?: number
}

interface ShownPayload {
    showSeq?: number
    placement?: InlinePlacement | null
    /** Shown again while pinned and visible: refresh in place, no entrance. */
    inPlace?: boolean
    /** The control the text was selected in accepts input. */
    sourceEditable?: boolean
    /** The user's motion speed, read by Rust on every show. */
    motionSpeed?: number
}

/** The card dissolves (`dissolveDuration`) and the window waits this much longer before hiding. */
const EXIT_SLACK_MS = 10
const PENDING_TIMEOUT_MS = 2000

export function InlineLookupWindow() {
    const { theme } = useTheme()
    const [translatedText, setTranslatedText] = useState('')
    const [originalText, setOriginalText] = useState('')
    const [sourceLang, setSourceLang] = useState<LangCode | undefined>()
    const [targetLang, setTargetLang] = useState<LangCode | undefined>()
    const [actionMode, setActionMode] = useState('translate')
    const [provider, setProvider] = useState('')
    const [isLoading, setIsLoading] = useState(false)
    const [errorMessage, setErrorMessage] = useState('')
    const [errorStatus, setErrorStatus] = useState<number | undefined>()
    const [renderFormat, setRenderFormat] = useState<string | undefined>()
    const [isWordMode, setIsWordMode] = useState(false)
    const [reasoning, setReasoning] = useState('')
    const [thinkingStartedAt, setThinkingStartedAt] = useState<number | undefined>()
    const [thinkingEndedAt, setThinkingEndedAt] = useState<number | undefined>()
    const [pinned, setPinned] = useState(false)
    // Stays true from the start of a close until the next show: while hidden
    // the card rests fully transparent, so a re-show never flashes old content.
    const [exiting, setExiting] = useState(false)
    const [enterTick, setEnterTick] = useState(0)
    // The Windows accent, read again on every show so a change applies at once.
    const [accent, setAccent] = useState(DEFAULT_ACCENT_PALETTE)
    const [motionSpeed, setMotionSpeed] = useState(DEFAULT_MOTION_SPEED)
    const motionSpeedRef = useRef(motionSpeed)
    motionSpeedRef.current = motionSpeed
    useEffect(() => {
        commands
            .getSystemAccent()
            .then((next) => setAccent((current) => (samePalette(current, next) ? current : next)))
            .catch(() => undefined)
    }, [enterTick])
    const [refreshTick, setRefreshTick] = useState(0)
    const [placement, setPlacement] = useState<InlinePlacement | null>(null)
    const [sourceEditable, setSourceEditable] = useState(false)
    const [autoRetryLeft, setAutoRetryLeft] = useState<number | undefined>()
    const [longTextChars, setLongTextChars] = useState<number | undefined>()

    const updatingPin = useRef(false)
    const pinnedRef = useRef(false)
    const exitingRef = useRef(false)
    // The source text the popup is displaying.
    const sourceRef = useRef('')
    const actionModeRef = useRef('translate')
    const targetLangRef = useRef<LangCode | undefined>()
    // A mode or target picked in the popup that the translator has not applied yet.
    const pendingModeRef = useRef<string | null>(null)
    const pendingModeTimerRef = useRef<number | undefined>()
    const pendingTargetRef = useRef<string | null>(null)
    const pendingTargetTimerRef = useRef<number | undefined>()
    // Set by `change-text` until the translator's snapshots catch up with it.
    const pendingSourceRef = useRef<string | null>(null)
    const closeTokenRef = useRef(0)
    const closingRef = useRef(false)
    const showSeqRef = useRef(0)
    const cacheRef = useRef(new InlineResultCache())
    // A cached result on screen while the translator catches up with it.
    const heldRef = useRef<{ source: string; mode: string } | null>(null)
    // The user stopped the current run: its partial result is not cached.
    const stopRequestedRef = useRef(false)
    // Rate-limit auto retry: one per source and mode.
    const autoRetriedRef = useRef(new Set<string>())
    const autoRetryDeadlineRef = useRef<number | undefined>()
    const isLoadingRef = useRef(false)

    useEffect(() => {
        pinnedRef.current = pinned
    }, [pinned])
    useEffect(() => {
        isLoadingRef.current = isLoading
    }, [isLoading])
    useEffect(() => {
        exitingRef.current = exiting
    }, [exiting])
    useEffect(() => {
        actionModeRef.current = actionMode
    }, [actionMode])
    useEffect(() => {
        targetLangRef.current = targetLang
    }, [targetLang])

    const cancelAutoRetry = useCallback(() => {
        autoRetryDeadlineRef.current = undefined
        setAutoRetryLeft(undefined)
    }, [])

    const clearThinking = useCallback(() => {
        setReasoning('')
        setThinkingStartedAt(undefined)
        setThinkingEndedAt(undefined)
    }, [])

    const showSkeleton = useCallback(() => {
        setLongTextChars(undefined)
        setTranslatedText('')
        setErrorMessage('')
        setErrorStatus(undefined)
        clearThinking()
        setIsLoading(true)
    }, [clearThinking])

    useEffect(() => {
        setupAnalysis()
        document.documentElement.style.background = 'transparent'
        document.body.style.background = 'transparent'
        document.body.style.margin = '0'
        document.body.style.minHeight = '0'
        document.body.style.overflow = 'hidden'

        // Ask hidden Translator window for the latest snapshot so first-time
        // window creation never drops an already in-flight streaming response.
        void emitTo('translator', 'inline-lookup-ready', {}).catch(() => undefined)
    }, [])

    // Rust shows the popup: cancel any close in flight and replay the
    // entrance - or, pinned and already on screen, refresh in place.
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        let disposed = false
        const onShown = (payload: ShownPayload) => {
            // The same show can arrive twice: as the event and from the
            // catch-up below.
            if (payload.showSeq !== undefined && payload.showSeq === showSeqRef.current) return
            const inPlace = Boolean(payload.inPlace) && !exitingRef.current && !closingRef.current
            closeTokenRef.current += 1
            closingRef.current = false
            showSeqRef.current = payload.showSeq ?? 0
            if (payload.sourceEditable !== undefined) setSourceEditable(payload.sourceEditable)
            if (payload.motionSpeed !== undefined) setMotionSpeed(motionSpeedOf(payload.motionSpeed))
            if (inPlace) {
                setRefreshTick((n) => n + 1)
            } else {
                setPlacement(payload.placement ?? null)
                setExiting(false)
                setEnterTick((n) => n + 1)
            }
            void emitTo('translator', 'inline-lookup-ready', {}).catch(() => undefined)
        }
        ;(async () => {
            const stop = await listen('inline-lookup-shown', (event: Event<ShownPayload | null>) => {
                onShown(event.payload ?? {})
            })
            if (disposed) {
                stop()
                return
            }
            unlisten = stop
            // The window was created by the show that is on screen now; its
            // event went out before this page could listen.
            const last = await commands.getInlineLookupShown().catch(() => '')
            if (last && !disposed) onShown(JSON.parse(last) as ShownPayload)
        })()
        return () => {
            disposed = true
            unlisten?.()
        }
    }, [])

    // A new selection: switch to the skeleton at once. The card itself stays
    // dormant until Rust shows the window.
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('change-text', (event: Event<string>) => {
                const selectedText = event.payload
                if (!selectedText) return
                pendingSourceRef.current = selectedText
                setOriginalText(selectedText)
                if (!sameSource(selectedText, sourceRef.current)) {
                    sourceRef.current = selectedText
                    heldRef.current = null
                    stopRequestedRef.current = false
                    autoRetriedRef.current.clear()
                    cancelAutoRetry()
                    showSkeleton()
                }
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [showSkeleton, cancelAutoRetry])

    // Streaming snapshots from the translator. A snapshot is shown only when
    // it belongs to the source, mode and target on screen; while the
    // translator still holds the previous result it keeps the skeleton up.
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('translated-text-chunk', (event: Event<ChunkPayload>) => {
                const payload = event.payload
                if (!payload) return
                const verdict = acceptSnapshot(payload, {
                    pendingSource: pendingSourceRef.current,
                    pendingMode: pendingModeRef.current,
                    pendingTarget: pendingTargetRef.current,
                })
                if (verdict === 'ignore') return
                if (payload.originalText !== undefined) pendingSourceRef.current = null
                if (payload.actionMode !== undefined) pendingModeRef.current = null
                if (payload.targetLang !== undefined) pendingTargetRef.current = null
                if (payload.originalText) {
                    sourceRef.current = payload.originalText
                    setOriginalText(payload.originalText)
                }
                if (payload.sourceLang) setSourceLang(payload.sourceLang)
                if (payload.actionMode) setActionMode(payload.actionMode)
                if (payload.provider !== undefined) setProvider(payload.provider)

                // A cached result is on screen: keep it while the translator
                // has not produced anything newer for it.
                if (heldRef.current) {
                    const waiting =
                        verdict === 'pending' || (Boolean(payload.isLoading) && !payload.text && !payload.error)
                    if (waiting) return
                    heldRef.current = null
                }

                if (payload.targetLang) setTargetLang(payload.targetLang)
                // A long selection: the translator waits for a confirmation.
                if (payload.heldChars && payload.originalText && sameSource(payload.originalText, sourceRef.current)) {
                    setTranslatedText('')
                    setErrorMessage('')
                    setErrorStatus(undefined)
                    clearThinking()
                    setIsLoading(false)
                    setLongTextChars(payload.heldChars)
                    return
                }
                setLongTextChars(undefined)
                if (verdict === 'pending') {
                    showSkeleton()
                    return
                }
                setTranslatedText(payload.text ?? '')
                setErrorMessage(payload.error ?? '')
                setErrorStatus(payload.errorStatus)
                setRenderFormat(payload.renderFormat)
                setIsWordMode(Boolean(payload.isWordMode))
                setReasoning(payload.reasoning ?? '')
                setThinkingStartedAt(payload.thinkingStartedAt)
                setThinkingEndedAt(payload.thinkingEndedAt)
                const loading =
                    payload.isLoading !== undefined ? payload.isLoading : !payload.done && isLoadingRef.current
                if (payload.isLoading !== undefined) {
                    setIsLoading(payload.isLoading)
                } else if (payload.done) {
                    setIsLoading(false)
                }

                const source = payload.runText ?? payload.originalText ?? sourceRef.current
                const mode = payload.runMode ?? payload.actionMode ?? actionModeRef.current
                if (!loading && payload.done) {
                    if (!payload.error && payload.text && !stopRequestedRef.current) {
                        cacheRef.current.put(source, mode, {
                            text: payload.text,
                            sourceLang: payload.sourceLang,
                            targetLang: payload.targetLang,
                            renderFormat: payload.renderFormat,
                            isWordMode: Boolean(payload.isWordMode),
                            provider: payload.provider,
                            reasoning: payload.reasoning,
                            // A restored result reports its thinking as 0..ms.
                            thinkingMs:
                                payload.thinkingStartedAt !== undefined && payload.thinkingEndedAt !== undefined
                                    ? payload.thinkingEndedAt - payload.thinkingStartedAt
                                    : undefined,
                        })
                    }
                    if (payload.error && !payload.text) {
                        const info = classifyInlineError(payload.error, {
                            status: payload.errorStatus,
                            online: navigator.onLine,
                        })
                        const key = `${normalizeSource(source)}\u0000${mode}`
                        if (info.kind === 'rate' && info.retryAfterSec && !autoRetriedRef.current.has(key)) {
                            autoRetriedRef.current.add(key)
                            autoRetryDeadlineRef.current = Date.now() + info.retryAfterSec * 1000
                            setAutoRetryLeft(info.retryAfterSec)
                        }
                    }
                }
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [showSkeleton, clearThinking])

    const handleClose = useCallback(async () => {
        if (closingRef.current) return
        closingRef.current = true
        const token = ++closeTokenRef.current
        const showSeq = showSeqRef.current
        autoRetryDeadlineRef.current = undefined
        setAutoRetryLeft(undefined)
        setExiting(true)
        await new Promise((r) => setTimeout(r, dissolveDuration(motionSpeedRef.current) + EXIT_SLACK_MS))
        // Re-shown during the exit animation: stay open.
        if (token !== closeTokenRef.current) return
        try {
            await commands.dismissInlineLookupWindow(showSeq)
        } finally {
            if (token === closeTokenRef.current) {
                setPinned(false)
                closingRef.current = false
            }
        }
    }, [])

    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('inline-lookup-dismiss', () => {
                handleClose().catch(console.error)
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [handleClose])

    // Auto-hide smoothly when clicking outside (unless pinned)
    useEffect(() => {
        const appWindow = getCurrentWebviewWindow()
        let unlisten: UnlistenFn | undefined
        let blurTimer: number | undefined
        appWindow
            .onFocusChanged(({ payload: focused }: Event<boolean>) => {
                if (blurTimer) {
                    clearTimeout(blurTimer)
                    blurTimer = undefined
                }
                if (!focused && !pinnedRef.current) {
                    blurTimer = window.setTimeout(() => {
                        if (!pinnedRef.current) {
                            handleClose().catch(console.error)
                        }
                    }, 95)
                }
            })
            .then((cb) => {
                unlisten = cb
            })
        return () => {
            if (blurTimer) clearTimeout(blurTimer)
            unlisten?.()
        }
    }, [handleClose])

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                handleClose().catch(console.error)
            }
        }
        document.addEventListener('keydown', handler)
        return () => {
            document.removeEventListener('keydown', handler)
        }
    }, [handleClose])

    const handleTogglePin = useCallback(async () => {
        if (updatingPin.current) return
        updatingPin.current = true
        try {
            const nextPinned = !pinnedRef.current
            // The popup is always on top while shown; pinning only keeps it
            // open when it loses the focus.
            await commands.setInlineLookupPinned(nextPinned)
            setPinned(nextPinned)
        } finally {
            updatingPin.current = false
        }
    }, [])

    const handleExpand = useCallback(async () => {
        // The hidden full translator already owns the exact source text, mode,
        // and translation; Rust opens it where the popup is.
        await commands.expandInlineLookup()
        await handleClose()
    }, [handleClose])

    const handleSwitchMode = useCallback(
        (mode: string) => {
            if (mode === actionModeRef.current && !pendingModeRef.current) return
            cancelAutoRetry()
            stopRequestedRef.current = false
            pendingModeRef.current = mode
            // Never wait forever on a translator that did not take the mode.
            window.clearTimeout(pendingModeTimerRef.current)
            pendingModeTimerRef.current = window.setTimeout(() => {
                pendingModeRef.current = null
            }, PENDING_TIMEOUT_MS)
            setActionMode(mode)
            const source = sourceRef.current
            const cached = cacheRef.current.get(source, mode)
            if (cached) {
                heldRef.current = { source, mode }
                setTranslatedText(cached.text)
                setErrorMessage('')
                setErrorStatus(undefined)
                setIsLoading(false)
                setRenderFormat(cached.renderFormat)
                setIsWordMode(cached.isWordMode)
                if (cached.sourceLang) setSourceLang(cached.sourceLang as LangCode)
                if (cached.targetLang) setTargetLang(cached.targetLang as LangCode)
                setReasoning(cached.reasoning ?? '')
                if (cached.thinkingMs !== undefined) {
                    setThinkingStartedAt(0)
                    setThinkingEndedAt(cached.thinkingMs)
                } else {
                    setThinkingStartedAt(undefined)
                    setThinkingEndedAt(undefined)
                }
                void emitTo('translator', 'inline-lookup-switch-mode', {
                    mode,
                    cached: {
                        source,
                        text: cached.text,
                        targetLang: cached.targetLang,
                        isWordMode: cached.isWordMode,
                        reasoning: cached.reasoning,
                        thinkingMs: cached.thinkingMs,
                    },
                }).catch(console.error)
                return
            }
            heldRef.current = null
            showSkeleton()
            void emitTo('translator', 'inline-lookup-switch-mode', { mode }).catch(console.error)
        },
        [showSkeleton, cancelAutoRetry]
    )

    const handleSetTargetLang = useCallback(
        (lang: LangCode) => {
            if (lang === targetLangRef.current) return
            cancelAutoRetry()
            stopRequestedRef.current = false
            heldRef.current = null
            cacheRef.current.deleteTargetDependent(sourceRef.current)
            pendingTargetRef.current = lang
            window.clearTimeout(pendingTargetTimerRef.current)
            pendingTargetTimerRef.current = window.setTimeout(() => {
                pendingTargetRef.current = null
            }, PENDING_TIMEOUT_MS)
            setTargetLang(lang)
            showSkeleton()
            void emitTo('translator', 'inline-lookup-set-target-lang', { lang }).catch(console.error)
        },
        [showSkeleton, cancelAutoRetry]
    )

    const handleRetry = useCallback(() => {
        cancelAutoRetry()
        stopRequestedRef.current = false
        heldRef.current = null
        cacheRef.current.delete(sourceRef.current, actionModeRef.current)
        showSkeleton()
        void emitTo('translator', 'inline-lookup-retry', {}).catch(console.error)
    }, [showSkeleton, cancelAutoRetry])

    const handleConfirmLong = useCallback(() => {
        showSkeleton()
        void emitTo('translator', 'inline-lookup-confirm-long', {}).catch(console.error)
    }, [showSkeleton])

    const handleStop = useCallback(() => {
        stopRequestedRef.current = true
        setIsLoading(false)
        void emitTo('translator', 'inline-lookup-stop', {}).catch(console.error)
    }, [])

    // The one automatic retry after a rate limit, counted down on screen.
    useEffect(() => {
        if (autoRetryLeft === undefined) return
        const timer = window.setInterval(() => {
            const deadline = autoRetryDeadlineRef.current
            if (deadline === undefined) {
                window.clearInterval(timer)
                return
            }
            const left = Math.ceil((deadline - Date.now()) / 1000)
            if (left <= 0) {
                window.clearInterval(timer)
                autoRetryDeadlineRef.current = undefined
                setAutoRetryLeft(undefined)
                handleRetry()
                return
            }
            setAutoRetryLeft(left)
        }, 250)
        return () => window.clearInterval(timer)
    }, [autoRetryLeft === undefined, handleRetry]) // eslint-disable-line react-hooks/exhaustive-deps

    const handleOpenSettings = useCallback(() => {
        void emitTo('translator', 'inline-lookup-open-settings', {}).catch(console.error)
    }, [])

    const handleReplace = useCallback(
        async (text: string) => {
            if (!text) return
            // Send the command before the popup hides: a hidden page may be
            // suspended. Rust hides the popup itself before it pastes.
            const pending = commands.replaceSourceText(text)
            handleClose().catch(console.error)
            try {
                const result = await pending
                if (result.status === 'error') console.error('replace failed:', result.error)
            } catch (e) {
                console.error(e)
            }
        },
        [handleClose]
    )

    // A click in the transparent margin around the card is a click outside it.
    const handleOutsideClick = useCallback(() => {
        if (!pinnedRef.current) {
            handleClose().catch(console.error)
        }
    }, [handleClose])

    return (
        <ErrorBoundary FallbackComponent={ErrorFallback}>
            <StyletronProvider value={engine}>
                <BaseProvider theme={theme}>
                    <div style={{ background: 'transparent' }}>
                        <InlineLookup
                            translatedText={translatedText}
                            originalText={originalText}
                            sourceLang={sourceLang}
                            targetLang={targetLang}
                            actionMode={actionMode}
                            provider={provider}
                            isLoading={isLoading}
                            errorMessage={errorMessage}
                            errorStatus={errorStatus}
                            renderFormat={renderFormat}
                            isWordMode={isWordMode}
                            reasoning={reasoning}
                            thinkingStartedAt={thinkingStartedAt}
                            thinkingEndedAt={thinkingEndedAt}
                            pinned={pinned}
                            exiting={exiting}
                            enterTick={enterTick}
                            refreshTick={refreshTick}
                            placement={placement}
                            accent={accent}
                            motionSpeed={motionSpeed}
                            sourceEditable={sourceEditable}
                            autoRetryLeft={autoRetryLeft}
                            longTextChars={longTextChars}
                            onConfirmLong={handleConfirmLong}
                            onCancelAutoRetry={cancelAutoRetry}
                            onSwitchMode={handleSwitchMode}
                            onSetTargetLang={handleSetTargetLang}
                            onRetry={handleRetry}
                            onStop={handleStop}
                            onOpenSettings={handleOpenSettings}
                            onReplace={(text) => handleReplace(text).catch(console.error)}
                            onOutsideClick={handleOutsideClick}
                            onTogglePin={() => handleTogglePin().catch(console.error)}
                            onExpand={() => handleExpand().catch(console.error)}
                            onClose={() => handleClose().catch(console.error)}
                        />
                    </div>
                </BaseProvider>
            </StyletronProvider>
        </ErrorBoundary>
    )
}
