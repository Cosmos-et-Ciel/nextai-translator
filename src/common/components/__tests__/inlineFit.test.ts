import { describe, expect, it } from 'vitest'
import { fitPopupHeight, isScrolledToBottom } from '../inlineFit'

describe('fitPopupHeight', () => {
    it('fits the content exactly once the result is complete', () => {
        expect(fitPopupHeight(180.2, 236, false, 124, 560)).toBe(181)
        expect(fitPopupHeight(80, 236, false, 124, 560)).toBe(124)
        expect(fitPopupHeight(900, 236, false, 124, 560)).toBe(560)
    })

    it('never shrinks while streaming', () => {
        expect(fitPopupHeight(180, 236, true, 124, 560)).toBe(236)
    })

    it('grows in whole steps while streaming', () => {
        expect(fitPopupHeight(237, 236, true, 124, 560)).toBe(260)
        expect(fitPopupHeight(260, 236, true, 124, 560)).toBe(260)
        expect(fitPopupHeight(261, 236, true, 124, 560)).toBe(284)
        expect(fitPopupHeight(700, 540, true, 124, 560)).toBe(560)
    })
})

describe('isScrolledToBottom', () => {
    it('allows a little slack', () => {
        expect(isScrolledToBottom({ scrollTop: 100, scrollHeight: 400, clientHeight: 292 })).toBe(true)
        expect(isScrolledToBottom({ scrollTop: 50, scrollHeight: 400, clientHeight: 292 })).toBe(false)
    })
})
