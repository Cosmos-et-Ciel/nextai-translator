import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    fetch: vi.fn(),
    getSettings: vi.fn(),
}))

vi.mock('../universal-fetch', () => ({
    getUniversalFetch: () => mocks.fetch,
}))

vi.mock('../utils', () => ({
    getSettings: mocks.getSettings,
}))

import { clearDetectLangCache, detectLang, localDetectLang, quickDetectLang } from '../lang'

const jsonResponse = (body: unknown, ok = true) => ({
    ok,
    json: async () => body,
    text: async () => JSON.stringify(body),
})

describe('detectLang', () => {
    beforeEach(() => {
        clearDetectLangCache()
        mocks.fetch.mockReset()
        mocks.getSettings.mockReset()
        mocks.getSettings.mockResolvedValue({ languageDetectionEngine: 'baidu' })
    })

    it('uses the remote engine when it answers', async () => {
        mocks.fetch.mockResolvedValue(jsonResponse({ error: 0, lan: 'zh' }))
        expect(await detectLang('要求')).toBe('zh-Hans')
    })

    // Regression for #1906: a failed remote detection used to be reported as
    // English, which combined with a Chinese default target language turned
    // Chinese input into a Chinese -> Chinese "translation".
    it('falls back to local detection when the remote engine returns no language', async () => {
        mocks.fetch.mockResolvedValue(jsonResponse({ error: 997, msg: 'anti-bot' }))
        expect(await detectLang('要求')).toBe('zh-Hans')
    })

    it('falls back to local detection when the remote engine returns an unknown code', async () => {
        mocks.fetch.mockResolvedValue(jsonResponse({ error: 0, lan: 'wyw' }))
        expect(await detectLang('要求')).toBe('zh-Hans')
    })

    it('falls back to local detection on a non-ok response', async () => {
        mocks.fetch.mockResolvedValue(jsonResponse(null, false))
        expect(await detectLang('要求')).toBe('zh-Hans')
    })

    it('falls back to local detection when the remote request throws', async () => {
        mocks.fetch.mockRejectedValue(new Error('network down'))
        expect(await detectLang('要求')).toBe('zh-Hans')
        expect(await detectLang('hello world')).toBe('en')
    })

    it('asks Bing for a token once, and for another one after it is turned down', async () => {
        mocks.getSettings.mockResolvedValue({ languageDetectionEngine: 'bing' })
        let isTurnedDown = false
        mocks.fetch.mockImplementation(async (url: string) =>
            url.includes('/translate/auth') ? jsonResponse('token') : jsonResponse([{ language: 'fr' }], !isTurnedDown)
        )
        const tokens = () => mocks.fetch.mock.calls.filter(([url]) => url.includes('/translate/auth')).length

        expect(await detectLang('bonjour')).toBe('fr')
        expect(await detectLang('merci')).toBe('fr')
        expect(tokens()).toBe(1)
        isTurnedDown = true
        await detectLang('salut')
        expect(tokens()).toBe(1)
        isTurnedDown = false
        expect(await detectLang('bonsoir')).toBe('fr')
        expect(tokens()).toBe(2)
    })

    it('honours the local engine without touching the network', async () => {
        mocks.getSettings.mockResolvedValue({ languageDetectionEngine: 'local' })
        expect(await detectLang('要求')).toBe('zh-Hans')
        expect(mocks.fetch).not.toHaveBeenCalled()
    })
})

describe('localDetectLang', () => {
    it('detects simplified and traditional Chinese', async () => {
        expect(await localDetectLang('要求')).toBe('zh-Hans')
        expect(await localDetectLang('翻譯經常中譯中')).toBe('zh-Hant')
    })
})

describe('quickDetectLang', () => {
    it('settles scripts that belong to one language', () => {
        expect(quickDetectLang('要求')).toBe('zh-Hans')
        expect(quickDetectLang('翻譯經常中譯中')).toBe('zh-Hant')
        expect(quickDetectLang('ありがとうございます')).toBe('ja')
        expect(quickDetectLang('東京へ行きます')).toBe('ja')
        expect(quickDetectLang('안녕하세요')).toBe('ko')
        expect(quickDetectLang('สวัสดีครับ')).toBe('th')
        expect(quickDetectLang('Καλημέρα')).toBe('el')
        expect(quickDetectLang('שלום עולם')).toBe('he')
        expect(quickDetectLang('Вы говорите по-русски?')).toBe('ru')
    })

    it('lets Chinese with a few English words stay Chinese', () => {
        expect(quickDetectLang('使用 React 管理状态')).toBe('zh-Hans')
    })

    it('leaves ambiguous texts to the detector', () => {
        expect(quickDetectLang('hello world')).toBeUndefined()
        expect(quickDetectLang('bonjour tout le monde')).toBeUndefined()
        expect(quickDetectLang('The word 猫 means cat in Chinese')).toBeUndefined()
        // Could be Ukrainian, Bulgarian, Serbian...
        expect(quickDetectLang('Привіт, як справи?')).toBeUndefined()
        expect(quickDetectLang('Добър ден')).toBeUndefined()
        expect(quickDetectLang('مرحبا')).toBeUndefined()
        expect(quickDetectLang('')).toBeUndefined()
    })
})

describe('detectLang speed', () => {
    beforeEach(() => {
        clearDetectLangCache()
        mocks.fetch.mockReset()
        mocks.getSettings.mockReset()
        mocks.getSettings.mockResolvedValue({ languageDetectionEngine: 'baidu' })
    })

    it('decides a CJK text locally without a request', async () => {
        expect(await detectLang('这是一段中文')).toBe('zh-Hans')
        expect(mocks.fetch).not.toHaveBeenCalled()
    })

    it('asks the remote engine once per text', async () => {
        mocks.fetch.mockResolvedValue(jsonResponse({ error: 0, lan: 'en' }))
        expect(await detectLang('hello there')).toBe('en')
        expect(await detectLang('hello there')).toBe('en')
        expect(mocks.fetch).toHaveBeenCalledTimes(1)
    })

    it('answers locally when the remote engine is slow, and remembers its late answer', async () => {
        let answer: (value: unknown) => void = () => undefined
        mocks.fetch.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve
            })
        )
        const started = Date.now()
        expect(await detectLang('bonjour')).toBe('en')
        expect(Date.now() - started).toBeLessThan(2000)
        answer(jsonResponse({ error: 0, lan: 'fra' }))
        await new Promise((r) => setTimeout(r, 0))
        expect(await detectLang('bonjour')).toBe('fr')
        expect(mocks.fetch).toHaveBeenCalledTimes(1)
    })
})
