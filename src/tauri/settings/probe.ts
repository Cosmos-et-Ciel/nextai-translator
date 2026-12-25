import { classifyInlineError } from '../../common/lookup/errors'
import { lookupDeps } from '../../common/lookup/deps'
import { builtinAction } from '../../common/lookup/session'
import { flushSettings } from './editor'

export type ProbeResult = { ok: true; ms: number; text: string } | { ok: false; title: string; detail: string }

/** Translates a short sentence the way the popup does, to see whether the service answers. */
export async function probeService(signal: AbortSignal): Promise<ProbeResult> {
    await flushSettings()
    const settings = await lookupDeps.getSettings()
    const action = builtinAction('translate')
    const canSkipThinking = await lookupDeps.canSkipThinking(action, settings).catch(() => false)
    const startedAt = performance.now()
    let text = ''
    let firstAt = 0
    let status: number | undefined
    const failed = (message: string): ProbeResult => ({
        ok: false,
        title: classifyInlineError(message, { status, online: navigator.onLine }).title,
        detail: message,
    })
    try {
        return await new Promise<ProbeResult>((resolve, reject) => {
            lookupDeps
                .translate({
                    mode: 'translate',
                    action,
                    text: 'Good morning, everyone.',
                    detectFrom: 'en',
                    detectTo: 'zh-Hans',
                    thinking: canSkipThinking ? false : undefined,
                    signal,
                    onMessage: async ({ content, isFullText }) => {
                        if (content && !firstAt) firstAt = performance.now()
                        text = isFullText ? content : text + content
                    },
                    onError: (error) => resolve(failed(String(error))),
                    onStatusCode: (code) => {
                        status = code
                    },
                    onFinish: () =>
                        resolve(
                            text.trim()
                                ? { ok: true, ms: (firstAt || performance.now()) - startedAt, text: text.trim() }
                                : failed('服务有回应，但没有给出内容。')
                        ),
                })
                .catch(reject)
        })
    } catch (error) {
        return failed(error instanceof Error ? error.message : String(error))
    }
}
