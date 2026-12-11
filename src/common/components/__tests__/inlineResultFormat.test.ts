import { describe, expect, it } from 'vitest'
import { parseResultParagraphs } from '../inlineResultFormat'

describe('parseResultParagraphs', () => {
    it('keeps single line breaks and splits paragraphs on blank lines', () => {
        const result = parseResultParagraphs('第一行\n第二行\r\n\r\n新段落', false)
        expect(result).toEqual([
            [
                { kind: 'text', text: '第一行' },
                { kind: 'text', text: '第二行' },
            ],
            [{ kind: 'text', text: '新段落' }],
        ])
    })

    it('does not treat markdown-like characters specially in plain text', () => {
        expect(parseResultParagraphs('* not a list\n# not a heading', false)).toEqual([
            [
                { kind: 'text', text: '* not a list' },
                { kind: 'text', text: '# not a heading' },
            ],
        ])
    })

    it('structures a dictionary answer', () => {
        const answer = [
            'serendipity',
            '[英语]· / ˌserənˈdɪpəti /',
            '[n.] 意外发现珍奇事物的本领；机缘巧合',
            '例句：',
            '1. It was pure serendipity.(纯属巧合。)',
            '词源：',
            '源自 Serendip。',
        ].join('\n')
        expect(parseResultParagraphs(answer, true)).toEqual([
            [
                { kind: 'headword', text: 'serendipity' },
                { kind: 'phonetic', tag: '英语', text: '/ ˌserənˈdɪpəti /' },
                { kind: 'sense', pos: 'n.', text: '意外发现珍奇事物的本领；机缘巧合' },
                { kind: 'label', text: '例句' },
                { kind: 'text', text: '1. It was pure serendipity.(纯属巧合。)' },
                { kind: 'label', text: '词源' },
                { kind: 'text', text: '源自 Serendip。' },
            ],
        ])
    })

    it('recognises an untagged phonetic line and English labels', () => {
        const answer = 'run\n/ rʌn /\n[v.] 跑 / to move fast\nExamples:\n1. I run daily.'
        const [paragraph] = parseResultParagraphs(answer, true)
        expect(paragraph[1]).toEqual({ kind: 'phonetic', text: '/ rʌn /' })
        expect(paragraph[2]).toEqual({ kind: 'sense', pos: 'v.', text: '跑 / to move fast' })
        expect(paragraph[3]).toEqual({ kind: 'label', text: 'Examples' })
    })

    it('returns nothing for blank text', () => {
        expect(parseResultParagraphs('  \n \n', true)).toEqual([])
    })
})
