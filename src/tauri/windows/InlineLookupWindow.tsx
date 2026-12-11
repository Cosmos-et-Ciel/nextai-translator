import { useCallback, useEffect, useRef, useState } from 'react'
import { emitTo, listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { InlineLookup } from '../../common/components/InlineLookup'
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
}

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
    const [pinned, setPinned] = useState(false)
    const [exiting, setExiting] = useState(false)
    const [enterTick, setEnterTick] = useState(0)

    const updatingPin = useRef(false)
    const pinnedRef = useRef(false)
    const lastTextRef = useRef('')
    const closingRef = useRef(false)

    useEffect(() => {
        pinnedRef.current = pinned
    }, [pinned])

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

    // Replay entrance animation cleanly whenever Rust shows the popup
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('inline-lookup-shown', () => {
                closingRef.current = false
                setExiting(false)
                setEnterTick((n) => n + 1)
                void emitTo('translator', 'inline-lookup-ready', {}).catch(() => undefined)
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [])

    // Listen for new text selection -> immediately reset into shimmering skeleton
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('change-text', (event: Event<string>) => {
                const selectedText = event.payload
                if (selectedText) {
                    closingRef.current = false
                    setExiting(false)
                    setOriginalText(selectedText)
                    if (selectedText !== lastTextRef.current) {
                        lastTextRef.current = selectedText
                        setTranslatedText('')
                        setErrorMessage('')
                        setIsLoading(true)
                    }
                }
            })
        })()
        return () => {
            unlisten?.()
        }
    }, [])

    // Listen for rich streaming updates from Translator
    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            unlisten = await listen('translated-text-chunk', (event: Event<ChunkPayload>) => {
                const payload = event.payload
                if (!payload) return
                setTranslatedText(payload.text ?? '')
                setErrorMessage(payload.error ?? '')
                if (payload.originalText !== undefined && payload.originalText !== '') {
                    setOriginalText(payload.originalText)
                    lastTextRef.current = payload.originalText
                }
                if (payload.sourceLang) setSourceLang(payload.sourceLang)
                if (payload.targetLang) setTargetLang(payload.targetLang)
                if (payload.actionMode) setActionMode(payload.actionMode)
                if (payload.provider !== undefined) setProvider(payload.provider)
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
    }, [])

    const handleClose = useCallback(async () => {
        if (closingRef.current) return
        closingRef.current = true
        setExiting(true)
        await new Promise((r) => setTimeout(r, 125))
        try {
            await commands.hideInlineLookupWindow()
        } finally {
            setPinned(false)
            setExiting(false)
            closingRef.current = false
        }
    }, [])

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

    const handleSwitchMode = useCallback((mode: string) => {
        setActionMode(mode)
        setTranslatedText('')
        setErrorMessage('')
        setIsLoading(true)
        void emitTo('translator', 'inline-lookup-switch-mode', { mode }).catch(console.error)
    }, [])

    const handleRetry = useCallback(() => {
        setTranslatedText('')
        setErrorMessage('')
        setIsLoading(true)
        void emitTo('translator', 'inline-lookup-retry', {}).catch(console.error)
    }, [])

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
                            pinned={pinned}
                            exiting={exiting}
                            enterTick={enterTick}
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
