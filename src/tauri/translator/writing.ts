import { useMemo } from 'react'
import { useSettings } from '../../common/hooks/useSettings'
import { detectLang, intoLangCode } from '../../common/lang'
import { translate } from '../../common/translate'
import { commands } from '../bindings'
import { useWindowEvent } from '../hooks/useWindowEvent'

interface Input {
    write(text: string): Promise<unknown>
    finish(): Promise<unknown>
}

/** Types into another app's input: one piece at a time, together with whatever came in meanwhile. */
export class InputWriter {
    private waiting = ''
    private isEnding = false
    private isBusy = false

    constructor(private readonly input: Input) {}

    push(text: string) {
        this.waiting += text
        void this.pump()
    }

    /** Lets go of the input once everything is in it. */
    end() {
        this.isEnding = true
        void this.pump()
    }

    private async pump() {
        if (this.isBusy) return
        this.isBusy = true
        while (this.waiting || this.isEnding) {
            const text = this.waiting
            this.waiting = ''
            if (!text) this.isEnding = false
            await (text ? this.input.write(text) : this.input.finish()).catch(console.error)
        }
        this.isBusy = false
    }
}

/** The writing hotkey: what was typed into an input is replaced by its translation, as it comes in. */
export function useWritingMode() {
    const { writingTargetLanguage } = useSettings().settings
    const writer = useMemo(() => new InputWriter({ write: commands.writeToInput, finish: commands.finishWriting }), [])
    useWindowEvent<string>('writing-text', async (text) => {
        if (!writingTargetLanguage || !text) {
            console.warn('[writing] nothing to write', { hasLanguage: Boolean(writingTargetLanguage) })
            writer.end()
            return
        }
        // Below the input; `finish_writing` takes it away again.
        commands.showWritingIndicator(writingTargetLanguage).catch(console.error)
        const now = Date.now().toString()
        try {
            await translate({
                writing: true,
                action: { idx: 0, name: 'writing', mode: 'translate', updatedAt: now, createdAt: now },
                signal: new AbortController().signal,
                text,
                detectFrom: await detectLang(text),
                detectTo: intoLangCode(writingTargetLanguage),
                onMessage: async ({ content }) => {
                    if (content) writer.push(content)
                },
                onFinish: () => undefined,
                onError: (error) => console.error('[writing]', error),
            })
        } catch (error) {
            console.error('[writing]', error)
        }
        writer.end()
    })
}
