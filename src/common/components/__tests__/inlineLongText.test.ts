import { describe, expect, it } from 'vitest'
import { INLINE_LONG_TEXT_CHARS, countChars, formatCharCount, isLongText } from '../inlineLongText'

describe('inline long text', () => {
    it('counts code points, not UTF-16 units', () => {
        expect(countChars('abc')).toBe(3)
        expect(countChars('你好')).toBe(2)
        expect(countChars('😀😀')).toBe(2)
    })

    it('asks only above the limit, ignoring surrounding whitespace', () => {
        expect(isLongText('a'.repeat(INLINE_LONG_TEXT_CHARS))).toBe(false)
        expect(isLongText('a'.repeat(INLINE_LONG_TEXT_CHARS + 1))).toBe(true)
        expect(isLongText(`  ${'a'.repeat(INLINE_LONG_TEXT_CHARS)}\n\n  `)).toBe(false)
        // 5000 emoji are 10000 UTF-16 units but only 5000 characters.
        expect(isLongText('😀'.repeat(5000))).toBe(false)
        expect(isLongText('abcdef', 5)).toBe(true)
    })

    it('formats counts with thousands separators', () => {
        expect(formatCharCount(12345)).toBe('12,345')
        expect(formatCharCount(800)).toBe('800')
    })
})
