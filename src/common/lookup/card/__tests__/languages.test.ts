import { describe, expect, it } from 'vitest'
import { findLanguages, langName, shortLangName } from '../languages'

describe('the names of languages', () => {
    it('are Chinese, and short on a button', () => {
        expect(langName('zh-Hans')).toBe('简体中文')
        expect(langName('pt')).toBe('葡萄牙语')
        expect(shortLangName('pt')).toBe('葡语')
        expect(shortLangName('hu')).toBe('匈牙利语')
    })

    it('exist for every language', () => {
        for (const { code, name } of [...findLanguages('', true), ...findLanguages('', false)]) {
            expect(name, code).toMatch(/\p{Script=Han}/u)
        }
    })
})

describe('findLanguages', () => {
    const codes = (query: string, isSource = false) => findLanguages(query, isSource).map(({ code }) => code)

    it("takes a Chinese, an English and the language's own name, and the code", () => {
        expect(codes('葡萄牙')).toEqual(['pt'])
        expect(codes('Portuguese')).toEqual(['pt'])
        expect(codes('portuguê')).toEqual(['pt'])
        expect(codes(' PT ')).toContain('pt')
        expect(codes('克林贡')).toEqual([])
    })
})
