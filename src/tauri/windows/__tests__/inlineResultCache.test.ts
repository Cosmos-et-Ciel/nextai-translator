import { describe, expect, it } from 'vitest'
import { InlineResultCache } from '../inlineResultCache'

const result = (text: string, targetLang = 'zh-Hans') => ({ text, targetLang, isWordMode: false })

describe('InlineResultCache', () => {
    it('returns the finished result of a source and mode', () => {
        const cache = new InlineResultCache()
        cache.put('hello', 'translate', result('你好'))
        cache.put('hello', 'polishing', result('Hello.', 'en'))
        expect(cache.get('hello', 'translate')?.text).toBe('你好')
        expect(cache.get('hello', 'polishing')?.text).toBe('Hello.')
        expect(cache.get('hello', 'summarize')).toBeUndefined()
        expect(cache.get('other', 'translate')).toBeUndefined()
    })

    it('matches a source regardless of surrounding whitespace and line endings', () => {
        const cache = new InlineResultCache()
        cache.put('  line one\r\nline two ', 'translate', result('x'))
        expect(cache.get('line one\nline two', 'translate')?.text).toBe('x')
    })

    it('never stores empty results', () => {
        const cache = new InlineResultCache()
        cache.put('hello', 'translate', result('   '))
        cache.put('   ', 'translate', result('x'))
        expect(cache.size).toBe(0)
    })

    it('evicts the least recently used entry', () => {
        const cache = new InlineResultCache(2)
        cache.put('a', 'translate', result('1'))
        cache.put('b', 'translate', result('2'))
        cache.get('a', 'translate')
        cache.put('c', 'translate', result('3'))
        expect(cache.get('a', 'translate')?.text).toBe('1')
        expect(cache.get('b', 'translate')).toBeUndefined()
        expect(cache.get('c', 'translate')?.text).toBe('3')
    })

    it('drops the target-dependent results of a source when the target changes', () => {
        const cache = new InlineResultCache()
        cache.put('hello', 'translate', result('你好'))
        cache.put('hello', 'summarize', result('问候'))
        cache.put('hello', 'polishing', result('Hello.', 'en'))
        cache.put('other', 'translate', result('其他'))
        cache.deleteTargetDependent('hello')
        expect(cache.get('hello', 'translate')).toBeUndefined()
        expect(cache.get('hello', 'summarize')).toBeUndefined()
        expect(cache.get('hello', 'polishing')?.text).toBe('Hello.')
        expect(cache.get('other', 'translate')?.text).toBe('其他')
    })
})
