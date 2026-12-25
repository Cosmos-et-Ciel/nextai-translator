import { describe, expect, it } from 'vitest'
import { fitPopupHeight, isScrolledToBottom, NEXT_LINE } from '../fit'

const limits = { min: 96, max: 560 }

describe('fitPopupHeight', () => {
    it('fits the content exactly once the answer is there', () => {
        const fit = (content: number) => fitPopupHeight(content, 236, { ...limits, isStreaming: false })
        expect(fit(180.2)).toBe(181)
        expect(fit(80)).toBe(96)
        expect(fit(900)).toBe(560)
    })

    it('never shrinks while streaming', () => {
        expect(fitPopupHeight(180, 236, { ...limits, isStreaming: true })).toBe(236)
    })

    it('grows in whole steps while streaming, before the next line needs it', () => {
        const grow = (content: number, current: number) =>
            fitPopupHeight(content, current, { ...limits, isStreaming: true, step: 24 })
        expect(grow(236 - NEXT_LINE, 236)).toBe(236)
        expect(grow(237 - NEXT_LINE, 236)).toBe(260)
        expect(grow(260 - NEXT_LINE, 236)).toBe(260)
        expect(grow(261 - NEXT_LINE, 236)).toBe(284)
        expect(grow(700, 540)).toBe(560)
    })
})

describe('isScrolledToBottom', () => {
    it('allows a little slack', () => {
        expect(isScrolledToBottom({ scrollTop: 100, scrollHeight: 400, clientHeight: 292 })).toBe(true)
        expect(isScrolledToBottom({ scrollTop: 50, scrollHeight: 400, clientHeight: 292 })).toBe(false)
    })
})
