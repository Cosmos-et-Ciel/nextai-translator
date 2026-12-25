import { describe, expect, it } from 'vitest'
import { compareVersions, judgeRefinement } from '../versions'

const changed = (first: string, second: string) =>
    compareVersions(first, second)
        .segments.filter((it) => it.changed)
        .map((it) => it.text)

describe('compareVersions', () => {
    it('finds the corrected words', () => {
        // The whole word, not just its new character.
        expect(changed('最好的界面几乎是隐形的。', '最好的界面几乎是无形的。')).toEqual(['无形'])
        expect(changed('Ship it when it is ready.', 'Ship it once it is ready.')).toEqual(['once'])
    })

    it('does not leave the last character of a word behind', () => {
        expect(changed('思路就会中断；他走了。', '思路就会被打断；他走了。')).toEqual(['被打断'])
        expect(changed('漂亮的花园和湖', '美丽的庭园和湖')).toEqual(['美丽的庭园'])
    })

    it('keeps the second version whole', () => {
        const second = '第一行，改过。\n\n第二行 with English, 没改。'
        const { segments } = compareVersions('第一行。\n\n第二行 with English, 没改。', second)
        expect(segments.map((it) => it.text).join('')).toBe(second)
        expect(segments.filter((it) => it.changed).map((it) => it.text)).toEqual(['，改过'])
    })

    it('joins changed words across the space between them', () => {
        expect(changed('We ship on Friday.', 'We will release on Friday.')).toEqual(['will release'])
    })

    it('marks nothing when words were only dropped', () => {
        expect(changed('We will really ship on Friday.', 'We will ship on Friday.')).toEqual([])
    })

    it('measures how much two versions share', () => {
        expect(compareVersions('abc def', 'abc def').similarity).toBe(1)
        expect(compareVersions('abc def', 'ghi jkl').similarity).toBe(0)
        expect(compareVersions('', '').similarity).toBe(1)
        const similarity = compareVersions('今天天气很好，我们去公园。', '今天天气不错，我们去公园。').similarity
        expect(similarity).toBeGreaterThan(0.75)
        expect(similarity).toBeLessThan(1)
    })

    it('agrees with a plain longest common subsequence on random texts', () => {
        let seed = 7
        const random = (n: number) => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff
            return seed % n
        }
        for (let round = 0; round < 200; round++) {
            const text = () => Array.from({ length: random(14) }, () => '天地人和'[random(4)]).join('')
            const a = text()
            const b = text()
            const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
            for (let i = 1; i <= a.length; i++) {
                for (let j = 1; j <= b.length; j++) {
                    table[i][j] =
                        a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1])
                }
            }
            const { segments, similarity } = compareVersions(a, b)
            expect(segments.map((it) => it.text).join('')).toBe(b)
            const total = a.length + b.length
            expect(similarity).toBeCloseTo(total === 0 ? 1 : (2 * table[a.length][b.length]) / total)
        }
    })

    it('gives up on long texts with nothing in common, quickly', () => {
        const started = Date.now()
        const { similarity } = compareVersions('天'.repeat(6000), '地'.repeat(6000))
        expect(similarity).toBe(0)
        expect(Date.now() - started).toBeLessThan(1500)
    })
})

describe('judgeRefinement', () => {
    it('confirms the same text, whatever the spaces', () => {
        expect(judgeRefinement('准备好了再发布。', ' 准备好了再发布。\n')).toBe('confirmed')
        expect(judgeRefinement('准备好了再发布。', '')).toBe('confirmed')
    })

    it('applies corrections', () => {
        const draft =
            '最好的界面几乎是看不见的：它们预见你的需求，不挡你的路，让你觉得工具只是你思想的延伸，而不是一件要学的东西。'
        expect(judgeRefinement(draft, draft.replace('预见你的需求', '预判你需要什么'))).toBe('applied')
        // A short term is read at a glance, even when all of it changed.
        expect(judgeRefinement('速率限制', '限流')).toBe('applied')
    })

    it('only offers a different text', () => {
        const draft =
            '最好的界面几乎是看不见的：它们预见你的需求，不挡你的路，让你觉得工具只是你思想的延伸，而不是一件要学的东西。'
        const other =
            '优秀的设计往往让人察觉不到它存在。用户想做什么，它已经提前准备妥当；真正用起来，仿佛工具与头脑融为一体，毫无隔阂。'
        expect(judgeRefinement(draft, other)).toBe('offered')
    })

    it('never puts a comment on the draft in its place', () => {
        expect(judgeRefinement('限流', 'The draft is accurate and needs no correction.')).toBe('offered')
    })
})
