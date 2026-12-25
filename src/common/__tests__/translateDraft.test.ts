import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IMessageRequest } from '../engines/interfaces'
import type { Action } from '../internal-services/db'
import type { ISettings } from '../types'
import { isThinkingOn, translate } from '../translate'

const sent: IMessageRequest[] = []

vi.mock('../engines', () => ({
    getEngine: () => ({ sendMessage: async (req: IMessageRequest) => void sent.push(req) }),
}))
vi.mock('../utils', () => ({
    getSettings: async () => ({ provider: 'Claude', claudeThinking: true }),
    isDesktopApp: () => false,
}))

const action: Action = { idx: 0, name: 'Translate', mode: 'translate', createdAt: '', updatedAt: '' }

const ask = async (extra: { thinking?: boolean; draft?: string } = {}) => {
    await translate({
        action,
        text: 'Ship it when it is ready.',
        detectFrom: 'en',
        detectTo: 'zh-Hans',
        signal: new AbortController().signal,
        onMessage: async () => undefined,
        onError: () => undefined,
        onFinish: () => undefined,
        ...extra,
    })
    return sent[sent.length - 1]
}

describe('translate', () => {
    beforeEach(() => {
        sent.length = 0
    })

    it('has a draft checked with the original request in front of it', async () => {
        const plain = await ask()
        const check = await ask({ draft: '准备好了\n  再发布。' })
        expect(check.rolePrompt).toBe(plain.rolePrompt)
        expect(check.commandPrompt.startsWith(plain.commandPrompt)).toBe(true)
        // Word for word, indentation included.
        expect(check.commandPrompt).toContain('<draft>\n准备好了\n  再发布。\n</draft>')
        expect(check.commandPrompt).toMatch(/keep every other word exactly as it is/)
    })

    it('passes the thinking override on', async () => {
        expect(await ask()).toMatchObject({ thinkingBudget: 10000 })
        const quick = await ask({ thinking: false })
        expect(quick.thinking).toBe(false)
        expect(quick.thinkingBudget).toBeUndefined()
    })
})

describe('isThinkingOn', () => {
    const settings = (values: Partial<ISettings>) => values as ISettings

    it('goes by the setting of the provider in use', () => {
        expect(isThinkingOn(action, settings({ provider: 'DeepSeek', thinkingEnabled: true }))).toBe(true)
        expect(isThinkingOn(action, settings({ provider: 'DeepSeek', claudeThinking: true }))).toBe(false)
        expect(isThinkingOn(action, settings({ provider: 'Claude', claudeThinking: true }))).toBe(true)
        expect(
            isThinkingOn(
                { ...action, provider: 'Claude', thinking: false },
                settings({ provider: 'DeepSeek', thinkingEnabled: true, claudeThinking: true })
            )
        ).toBe(false)
    })
})
