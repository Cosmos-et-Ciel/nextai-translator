import { describe, expect, it } from 'vitest'
import { CUSTOM_MODEL_ID } from '../../../common/constants'
import { engineIcons } from '../../../common/engines'
import { settingKeys } from '../../../common/settings-schema'
import type { ISettings } from '../../../common/types'
import { miniMaxChinaAPIURL } from '../../../common/utils'
import {
    connectionOf,
    currentModel,
    followUps,
    hasKey,
    isConfigured,
    keySource,
    PROVIDERS,
    providerForm,
} from '../providers'

const settings = (values: Partial<ISettings>) => values as ISettings

describe('PROVIDERS', () => {
    it('only asks for settings that exist', () => {
        for (const { fields, more = [], model } of PROVIDERS) {
            const names = [...fields, ...more].map((it) => it.name)
            if (model) names.push(model.name)
            if (model?.customName) names.push(model.customName)
            for (const name of names) expect(settingKeys).toContain(name)
        }
    })

    it('has every service once, but the one that needs a browser', () => {
        const known = Object.keys(engineIcons).filter((it) => it !== 'ChatGPT')
        expect(PROVIDERS.map((it) => it.id).sort()).toEqual(known.sort())
    })

    it('knows where to get each key', () => {
        for (const { fields, source, id } of PROVIDERS) {
            const needsKey = fields.some((it) => it.isSecret && !it.isOptional)
            expect([id, Boolean(source)]).toEqual([id, needsKey])
            if (source) expect(source[1]).toMatch(/^https:\/\//)
        }
    })
})

describe('isConfigured', () => {
    it('wants what the service cannot do without', () => {
        expect(isConfigured(providerForm('DeepSeek'), settings({}))).toBe(false)
        expect(isConfigured(providerForm('DeepSeek'), settings({ deepSeekAPIKey: 'x' }))).toBe(true)
        expect(isConfigured(providerForm('LiteLLM'), settings({ liteLLMAPIURL: 'http://localhost:4000' }))).toBe(true)
        expect(isConfigured(providerForm('Ollama'), settings({}))).toBe(true)
    })

    it('tells a key from an address', () => {
        expect(hasKey(providerForm('Azure'), settings({ azureAPIURL: 'https://x' }))).toBe(false)
        expect(hasKey(providerForm('Azure'), settings({ azureAPIKeys: 'x' }))).toBe(true)
    })
})

describe('connectionOf', () => {
    it('has the key and all that says where to', () => {
        const values = settings({ apiKeys: 'k', apiURL: 'https://one', apiURLPath: '/v1/chat/completions' })
        expect(connectionOf(providerForm('OpenAI'), values)).toEqual({
            apiKey: 'k',
            address: 'https://one /v1/chat/completions',
        })
        expect(connectionOf(providerForm('Ollama'), settings({ ollamaAPIURL: 'http://h' })).apiKey).toBeUndefined()
    })
})

describe('currentModel', () => {
    it('finds a name that an older version kept apart', () => {
        const form = providerForm('OpenAI')
        expect(currentModel(form, settings({ apiModel: 'gpt-6-luna' }))).toBe('gpt-6-luna')
        expect(currentModel(form, settings({ apiModel: CUSTOM_MODEL_ID, customModelName: 'mine' }))).toBe('mine')
        expect(currentModel(form, settings({ apiModel: CUSTOM_MODEL_ID }))).toBe('')
        expect(currentModel(providerForm('Kimi'), settings({}))).toBe('')
    })
})

describe('followUps', () => {
    const responses = settings({ apiURLPath: '/v1/responses' })

    it('does not leave the path of one model or address to the next', () => {
        const form = providerForm('OpenAI')
        expect(followUps(form, 'apiModel', responses)).toEqual({ apiURLPath: '/v1/chat/completions' })
        expect(followUps(form, 'apiURL', responses)).toEqual({ apiURLPath: '/v1/chat/completions' })
    })

    it('leaves everything else alone', () => {
        const form = providerForm('OpenAI')
        expect(followUps(form, 'apiKeys', responses)).toEqual({})
        expect(followUps(form, 'apiModel', settings({ apiURLPath: '/my/path' }))).toEqual({})
        expect(followUps(providerForm('Groq'), 'groqAPIModel', responses)).toEqual({})
    })
})

describe('keySource', () => {
    it('leads to the MiniMax that issues keys for the chosen host', () => {
        const form = providerForm('MiniMax')
        expect(keySource(form, settings({}))?.[1]).toContain('minimax.io')
        expect(keySource(form, settings({ miniMaxAPIURL: miniMaxChinaAPIURL }))?.[1]).toContain('minimaxi.com')
    })
})
