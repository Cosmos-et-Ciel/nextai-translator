import { describe, expect, it } from 'vitest'
import { ResultCache, sameSource } from '../results'

const answer = (text: string) => ({ text, isWordMode: false })

describe('sameSource', () => {
    it('ignores outer spaces and the kind of line ends', () => {
        expect(sameSource(' a\r\nb ', 'a\nb')).toBe(true)
        expect(sameSource('a b', 'a  b')).toBe(false)
    })
})

describe('ResultCache', () => {
    it('keeps one answer per text, mode and target language', () => {
        const cache = new ResultCache()
        cache.put(ResultCache.key('hello', 'translate', 'zh-Hans'), answer('你好'))
        cache.put(ResultCache.key('hello', 'translate', 'ja'), answer('こんにちは'))
        expect(cache.get(ResultCache.key(' hello\n', 'translate', 'zh-Hans'))?.text).toBe('你好')
        expect(cache.get(ResultCache.key('hello', 'translate', 'ja'))?.text).toBe('こんにちは')
        expect(cache.get(ResultCache.key('hello', 'analyze', 'ja'))).toBeUndefined()
        expect(cache.get(ResultCache.key('hello', 'translate', 'ja', 'hell'))).toBeUndefined()
    })

    it('does not keep an empty answer', () => {
        const cache = new ResultCache()
        cache.put('key', answer('  \n'))
        expect(cache.size).toBe(0)
    })

    it('drops the answer that went unused the longest', () => {
        const cache = new ResultCache(2)
        cache.put('a', answer('1'))
        cache.put('b', answer('2'))
        cache.get('a')
        cache.put('c', answer('3'))
        expect(cache.get('a')?.text).toBe('1')
        expect(cache.get('b')).toBeUndefined()
        expect(cache.get('c')?.text).toBe('3')
    })
})
