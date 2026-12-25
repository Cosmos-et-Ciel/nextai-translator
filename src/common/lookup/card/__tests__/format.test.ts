import { describe, expect, it } from 'vitest'
import { compareVersions } from '../../versions'
import { cutAtChanges, glance, parseResultParagraphs } from '../format'

describe('glance', () => {
    it('says what a word means', () => {
        const entry =
            'settle\n[英语]· / ˈsetl /\n[v.] 解决\n[v.] 定居\n[v.] 平静下来\n[n.] 长椅\n例句：\n1. Settle it.(解决它。)'
        expect(glance(entry)).toBe('v. 解决　v. 定居　v. 平静下来')
    })

    it('falls back to whatever else the entry says', () => {
        expect(glance('settle\n/ ˈsetl /\nv. 解决；定居\n例句：\n1. Settle it.')).toBe('v. 解决；定居')
        expect(glance('settle')).toBe('')
    })
})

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
        expect(parseResultParagraphs('* not a list\n1. not an example', false)).toEqual([
            [
                { kind: 'text', text: '* not a list' },
                { kind: 'text', text: '1. not an example' },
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
                { kind: 'example', mark: '1', text: 'It was pure serendipity.', translation: '纯属巧合。' },
                { kind: 'label', text: '词源' },
                { kind: 'text', text: '源自 Serendip。' },
            ],
        ])
    })

    it('reads an entry whose format was taken literally', () => {
        const answer = '<serendipity>\n[英语]· / <ˌserənˈdɪpəti> /\n[<n.>] <机缘巧合>'
        expect(parseResultParagraphs(answer, true)).toEqual([
            [
                { kind: 'headword', text: 'serendipity' },
                { kind: 'phonetic', tag: '英语', text: '/ ˌserənˈdɪpəti /' },
                { kind: 'sense', pos: 'n.', text: '机缘巧合' },
            ],
        ])
        expect(parseResultParagraphs('<b>', false)).toEqual([[{ kind: 'text', text: '<b>' }]])
    })

    it('recognises an untagged phonetic line and English labels', () => {
        const answer = 'run\n/ rʌn /\n[v.] 跑 / to move fast\nExamples:\n1. I run daily.'
        const [paragraph] = parseResultParagraphs(answer, true)
        expect(paragraph[1]).toEqual({ kind: 'phonetic', text: '/ rʌn /' })
        expect(paragraph[2]).toEqual({ kind: 'sense', pos: 'v.', text: '跑 / to move fast' })
        expect(paragraph[3]).toEqual({ kind: 'label', text: '例句' })
        expect(paragraph[4]).toEqual({ kind: 'example', mark: '1', text: 'I run daily.' })
    })

    it('tells the translation of an example from brackets inside it', () => {
        const example = (line: string) => parseResultParagraphs(`aunt\n${line}`, true)[0][1]
        expect(example('2、She (my aunt) left.（她（我姑姑）走了。）')).toEqual({
            kind: 'example',
            mark: '2',
            text: 'She (my aunt) left.',
            translation: '她（我姑姑）走了。',
        })
        // Half of it has come in: it already sits on its own line.
        expect(example('1. She left.（她走')).toMatchObject({ text: 'She left.', translation: '她走' })
        expect(example('1. (She) left.')).toEqual({ kind: 'example', mark: '1', text: '(She) left.' })
    })

    it('returns nothing for blank text', () => {
        expect(parseResultParagraphs('  \n \n', true)).toEqual([])
    })
})

describe('cutAtChanges', () => {
    it('keeps the lines and paragraphs of the new version', () => {
        const refined = '第一行改过\n第二行\n\n新段落'
        const paragraphs = cutAtChanges(compareVersions('第一行\n第二行\n\n旧段落', refined).segments)
        expect(paragraphs.map((lines) => lines.map((line) => line.text))).toEqual([
            ['第一行改过', '第二行'],
            ['新段落'],
        ])
        expect(paragraphs[0][0]).toMatchObject({
            runs: [
                { text: '第一行', changed: false },
                { text: '改过', changed: true },
            ],
        })
        expect(paragraphs[1][0]).toMatchObject({
            runs: [
                { text: '新', changed: true },
                { text: '段落', changed: false },
            ],
        })
    })
})
