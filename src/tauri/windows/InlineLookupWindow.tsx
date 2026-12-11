import { useCallback, useEffect, useRef, useState } from 'react'
import { emitTo, listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { InlineLookup, type InlinePlacement } from '../../common/components/InlineLookup'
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
import { acceptSnapshot, sameSource } from './inlineSnapshot'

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
    renderFormat?: string
    isWordMode?: boolean
}

interface ShownPayload {
    showSeq?: number
    placement?: InlinePlacement | null
}

const EXIT_MS = 125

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
    const [renderFormat, setRenderFormat] = useState<string | undefined>()
    const [isWordMode, setIsWordMode] = useState(false)
    const [pinned, setPinned] = useState(false)
    // Stays true from the start of a close until the next show: while hidden
    // the card rests fully transparent, so a re-show never flashes old content.
    const [exiting, setExiting] = useState(false)
    const [enterTick, setEnterTick] = useState(0)
    const [placement, setPlacement] = useState<InlinePlacement | null>(null)

    const updatingPin = useRef(false)
    const pinnedRef = useRef(false)
    // The source text the popup is displaying.
    const sourceRef = useRef('')
    // A mode picked in the popup that the translator has not applied yet.
    const pendingModeRef = useRef<string | null>(null)
    const pendingModeTimerRef = useRef<number | undefined>()
    // Set by `change-text` until the translator's snapshots catch up with it.
    const pendingSourceRef = useRef<string | null>(null)
    const closeTokenRef = useRef(0)
    const closingRef = useRef(false)
    const showSeqRef = useRef(0)

    useEffect(() => {
        pinnedRef.current = pinned
    }, [pinned])

    const showSkeleton = useCallback(() => {
        setTranslatedText('')
        setErrorMessage('')
        setIsLoading(true)
    }, [])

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

    // Rust shows the popup: cancel any close in flight and replay the entrance.
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('inline-lookup-shown', (event: Event<ShownPayload | null>) => {
                const payload = event.payload ?? {}
                closeTokenRef.current += 1
                closingRef.current = false
                showSeqRef.current = payload.showSeq ?? 0
                setPlacement(payload.placement ?? null)
                setExiting(false)
                setEnterTick((n) => n + 1)
                void emitTo('translator', 'inline-lookup-ready', {}).catch(() => undefined)
            })
        })()
        return () => {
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
                    showSkeleton()
                }
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [showSkeleton])

    // Streaming snapshots from the translator. A snapshot is shown only when
    // it belongs to the source and mode on screen; while the translator still
    // holds the previous result it keeps the skeleton up.
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('translated-text-chunk', (event: Event<ChunkPayload>) => {
                const payload = event.payload
                if (!payload) return
                const verdict = acceptSnapshot(payload, {
                    pendingSource: pendingSourceRef.current,
                    pendingMode: pendingModeRef.current,
                })
                if (verdict === 'ignore') return
                if (payload.originalText !== undefined) pendingSourceRef.current = null
                if (payload.actionMode !== undefined) pendingModeRef.current = null
                if (payload.originalText) {
                    sourceRef.current = payload.originalText
                    setOriginalText(payload.originalText)
                }
                if (payload.sourceLang) setSourceLang(payload.sourceLang)
                if (payload.targetLang) setTargetLang(payload.targetLang)
                if (payload.actionMode) setActionMode(payload.actionMode)
                if (payload.provider !== undefined) setProvider(payload.provider)
                if (verdict === 'pending') {
                    showSkeleton()
                    return
                }
                setTranslatedText(payload.text ?? '')
                setErrorMessage(payload.error ?? '')
                setRenderFormat(payload.renderFormat)
                setIsWordMode(Boolean(payload.isWordMode))
                if (payload.isLoading !== undefined) {
                    setIsLoading(payload.isLoading)
                } else if (payload.done) {
                    setIsLoading(false)
                }
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [showSkeleton])

    const handleClose = useCallback(async () => {
        if (closingRef.current) return
        closingRef.current = true
        const token = ++closeTokenRef.current
        const showSeq = showSeqRef.current
        setExiting(true)
        await new Promise((r) => setTimeout(r, EXIT_MS))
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
            await getCurrentWebviewWindow().setAlwaysOnTop(nextPinned)
            setPinned(nextPinned)
        } finally {
            updatingPin.current = false
        }
    }, [])

    const handleExpand = useCallback(async () => {
        // The hidden full translator already owns the exact source text, mode, and translation.
        await commands.showTranslatorWindowCommand()
        await handleClose()
    }, [handleClose])

    const handleSwitchMode = useCallback(
        (mode: string) => {
            pendingModeRef.current = mode
            // Never wait forever on a translator that did not take the mode.
            window.clearTimeout(pendingModeTimerRef.current)
            pendingModeTimerRef.current = window.setTimeout(() => {
                pendingModeRef.current = null
            }, 2000)
            setActionMode(mode)
            showSkeleton()
            void emitTo('translator', 'inline-lookup-switch-mode', { mode }).catch(console.error)
        },
        [showSkeleton]
    )

    const handleRetry = useCallback(() => {
        showSkeleton()
        void emitTo('translator', 'inline-lookup-retry', {}).catch(console.error)
    }, [showSkeleton])

    const handleOpenSettings = useCallback(() => {
        void emitTo('translator', 'inline-lookup-open-settings', {}).catch(console.error)
    }, [])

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
                            renderFormat={renderFormat}
                            isWordMode={isWordMode}
                            pinned={pinned}
                            exiting={exiting}
                            enterTick={enterTick}
                            placement={placement}
                            onSwitchMode={handleSwitchMode}
                            onRetry={handleRetry}
                            onOpenSettings={handleOpenSettings}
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
