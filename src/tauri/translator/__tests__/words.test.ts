import { describe, expect, it } from 'vitest'
import type { VocabularyItem } from '../../../common/internal-services/db'
import { orderWords } from '../words'

const item = (word: string, reviewCount: number, createdAt: number, description = ''): VocabularyItem => ({
    word,
    reviewCount,
    description,
    createdAt: String(createdAt),
    updatedAt: String(createdAt),
})
const all = [item('ant', 3, 100, '蚂蚁'), item('bee', 1, 300, '蜜蜂'), item('cat', 3, 200, '猫'), item('dog', 2, 50)]
const words = (list: VocabularyItem[]) => list.map((it) => it.word)

describe('orderWords', () => {
    it('puts the newest first, or those looked up most', () => {
        expect(words(orderWords(all, 'recent'))).toEqual(['bee', 'cat', 'ant', 'dog'])
        expect(words(orderWords(all, 'frequent'))).toEqual(['cat', 'ant', 'dog', 'bee'])
    })

    it('shuffles anew with every seed, and only then', () => {
        const orders = Array.from({ length: 12 }, (_, seed) => words(orderWords(all, 'random', seed)).join())
        expect(new Set(orders).size).toBeGreaterThan(3)
        expect(words(orderWords(all, 'random', 7)).join()).toBe(orders[7])
    })

    it('finds a word by its letters or its meaning', () => {
        expect(words(orderWords(all, 'recent', 0, ' A '))).toEqual(['cat', 'ant'])
        expect(words(orderWords(all, 'recent', 0, '蜜'))).toEqual(['bee'])
    })
})
