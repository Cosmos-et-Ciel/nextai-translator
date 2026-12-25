import { useEffect, useState } from 'react'
import type { TTSDownloadProgressPayload } from '../components/TTSDownloadNotifier'
import { isTauri } from '../utils'

/**
 * How much of a voice is there, from 0 to 1. The app's own voices are
 * downloaded before their first use - hundreds of megabytes - and whoever
 * waits for one should know. Undefined when nothing is downloaded.
 */
export function useVoiceDownload(isWaiting: boolean): number | undefined {
    const [progress, setProgress] = useState<number>()
    useEffect(() => {
        if (!isWaiting || !isTauri()) return
        const listening = import('@tauri-apps/api/event').then(({ listen }) =>
            listen<TTSDownloadProgressPayload>('tts-download-progress', ({ payload }) => {
                const { phase, downloaded, total } = payload
                if (phase === 'downloading') setProgress(total > 0 ? Math.min(1, downloaded / total) : undefined)
                else setProgress(phase === 'extracting' ? 1 : undefined)
            })
        )
        return () => {
            setProgress(undefined)
            void listening.then((stop) => stop())
        }
    }, [isWaiting])
    return progress
}

export function describeDownload(progress: number): string {
    return progress < 1 ? `正在下载语音 ${Math.floor(progress * 100)}%，只有第一次需要` : '正在安装语音'
}
