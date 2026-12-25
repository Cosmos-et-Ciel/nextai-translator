import { describe, expect, it } from 'vitest'
import { canBeWrittenIn, needsDetection, targetLangFor } from '../direction'

const chinese = { defaultTargetLanguage: 'zh-Hans', writingTargetLanguage: 'en' }
const english = { defaultTargetLanguage: 'en', writingTargetLanguage: 'zh-Hans' }

describe('canBeWrittenIn', () => {
    it.each([
        ['The best interfaces are almost invisible.', 'zh-Hans', false],
        ['We use 微服务 for this part of the system.', 'zh-Hans', true],
        ['設定はいつでも変更できます', 'en', false],
        ['Überraschung', 'en', true],
        ['Привіт', 'en', false],
        ['12345', 'en', false],
        // Not in the table: only a detector can tell.
        ['The best interfaces', 'sr' as never, true],
    ] as const)('%s in %s: %s', (text, lang, expected) => {
        expect(canBeWrittenIn(text, lang)).toBe(expected)
    })
})

describe('needsDetection', () => {
    it('never waits when the script rules the target language out', () => {
        expect(needsDetection('Ship it when it is ready.', 'translate', undefined, chinese)).toBe(false)
        expect(needsDetection('serendipity', 'translate', undefined, chinese)).toBe(false)
        expect(needsDetection('Привіт, як справи?', 'translate', undefined, chinese)).toBe(false)
    })

    it('never waits when the script settles the language', () => {
        expect(needsDetection('我们下周发布', 'translate', undefined, chinese)).toBe(false)
        expect(needsDetection('我们下周发布', 'polishing', undefined, chinese)).toBe(false)
    })

    it('waits when the answer could turn the direction around', () => {
        expect(needsDetection('Ship it when it is ready.', 'translate', undefined, english)).toBe(true)
        expect(needsDetection('A mostly English line with one 字 in it', 'translate', undefined, chinese)).toBe(true)
    })

    it('does not wait for a target the user picked', () => {
        expect(needsDetection('Ship it when it is ready.', 'translate', 'en', english)).toBe(false)
    })

    it('waits when the prompt names the language', () => {
        expect(needsDetection('Ship it when it is ready.', 'polishing', undefined, chinese)).toBe(true)
        // The dictionary prompt outside Chinese is "a French-German dictionary".
        expect(needsDetection('bonjour', 'translate', 'de', chinese)).toBe(true)
        expect(needsDetection('bonjour', 'translate', 'zh-Hant', chinese)).toBe(false)
    })

    it('does not wait for a summary or an explanation', () => {
        expect(needsDetection('Ship it when it is ready.', 'summarize', undefined, chinese)).toBe(false)
        expect(needsDetection('Ship it when it is ready.', 'analyze', undefined, english)).toBe(false)
    })
})

describe('targetLangFor', () => {
    it('turns around for text in the default target language', () => {
        expect(targetLangFor('translate', 'en', undefined, chinese)).toBe('zh-Hans')
        expect(targetLangFor('translate', 'zh-Hans', undefined, chinese)).toBe('en')
    })

    it('keeps what the user picked', () => {
        expect(targetLangFor('translate', 'en', 'ja', chinese)).toBe('ja')
        expect(targetLangFor('translate', 'en', 'en', chinese)).toBe('en')
    })

    it('polishes a text in its own language', () => {
        expect(targetLangFor('polishing', 'fr', 'ja', chinese)).toBe('fr')
    })

    it('explains and summarizes in the default language, whatever the text is in', () => {
        expect(targetLangFor('summarize', 'zh-Hans', undefined, chinese)).toBe('zh-Hans')
        expect(targetLangFor('analyze', 'en', undefined, chinese)).toBe('zh-Hans')
    })
})
