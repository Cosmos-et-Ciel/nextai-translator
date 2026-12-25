import { describe, expect, it } from 'vitest'
import { isMatch } from '../search'
import { filterOptions } from '../Select'

describe('isMatch', () => {
    const texts = ['划词', '光球', '全屏程序里不显示', '包括无边框全屏的游戏、视频和幻灯片。', undefined]

    it('looks in the titles and in the row', () => {
        expect(isMatch('光球', texts)).toBe(true)
        expect(isMatch('游戏', texts)).toBe(true)
        expect(isMatch('代理', texts)).toBe(false)
    })

    it('wants every word, wherever it is', () => {
        expect(isMatch('光球 全屏', texts)).toBe(true)
        expect(isMatch('光球 代理', texts)).toBe(false)
    })

    it('does not mind spaces and capitals', () => {
        expect(isMatch('apikey', ['API Key'])).toBe(true)
        expect(isMatch('API key', ['apikey'])).toBe(true)
    })
})

describe('filterOptions', () => {
    const options = [
        { value: 'DeepSeek', label: 'DeepSeek', keywords: '深度求索' },
        { value: 'ja', label: '日语', keywords: 'ja Japanese' },
    ]

    it('finds by label, value and other names', () => {
        expect(filterOptions(options, 'deep s')).toEqual([options[0]])
        expect(filterOptions(options, '深度')).toEqual([options[0]])
        expect(filterOptions(options, 'japan')).toEqual([options[1]])
        expect(filterOptions(options, ' ')).toEqual(options)
        expect(filterOptions(options, 'xyz')).toEqual([])
    })
})
