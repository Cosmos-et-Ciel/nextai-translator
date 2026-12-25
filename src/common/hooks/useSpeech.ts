import { useCallback, useEffect, useRef, useState } from 'react'
import type { LangCode } from '../lang'
import { defaultTTSProvider, doSpeak } from '../tts'
import type { TTSProvider } from '../tts/types'

export interface SpeechOptions {
    text?: string
    lang: LangCode
    provider?: TTSProvider
    voice?: string
    rate?: number
    volume?: number
    onWordBoundary?: (wordIndex: number) => void
    onPlaybackEnd?: () => void
}

/** Reads a text aloud; `toggle` starts it, or stops it while it plays. */
export function useSpeech({
    provider = defaultTTSProvider,
    text,
    lang,
    voice,
    rate,
    volume,
    onWordBoundary,
    onPlaybackEnd,
}: SpeechOptions) {
    const [isLoading, setIsLoading] = useState(false)
    const [isSpeaking, setIsSpeaking] = useState(false)
    const stopRef = useRef<() => void>()

    useEffect(() => () => stopRef.current?.(), [])

    const speak = useCallback(() => {
        if (!text) return
        setIsLoading(true)
        setIsSpeaking(true)
        const controller = new AbortController()
        const end = () => {
            setIsLoading(false)
            setIsSpeaking(false)
            onPlaybackEnd?.()
        }
        stopRef.current = () => {
            controller.abort()
            end()
        }
        doSpeak({
            provider,
            lang,
            text,
            voice,
            volume,
            rate,
            onFinish: () => {
                setIsSpeaking(false)
                onPlaybackEnd?.()
            },
            onStartSpeaking: () => setIsLoading(false),
            signal: controller.signal,
            onWordBoundary,
        }).catch((error) => {
            console.error('TTS error:', error)
            end()
        })
    }, [lang, onPlaybackEnd, onWordBoundary, provider, rate, text, voice, volume])

    const toggle = useCallback(() => {
        if (isSpeaking || isLoading) stopRef.current?.()
        else speak()
    }, [isLoading, isSpeaking, speak])

    return { isLoading, isSpeaking, toggle }
}
