import { describe, expect, it, vi } from 'vitest'
import { BLANK, type LookupState } from '../../../common/lookup/session'
import { LookupTrail } from '../trail'

function setup() {
    let state: LookupState = { ...BLANK, view: 0, source: '', mode: 'translate', choices: {} }
    let listener: () => void = () => undefined
    const set = (next: Partial<LookupState>) => {
        state = { ...state, ...next }
        listener()
    }
    const trail = new LookupTrail({
        getState: () => state,
        subscribe: (it) => {
            listener = it
            return () => undefined
        },
        restore: (next) => set(next),
    })
    return { trail, set, source: () => state.source, text: () => state.text }
}

describe('LookupTrail', () => {
    it('leads back to a lookup as it was last, and forward again', () => {
        const { trail, set, source, text } = setup()
        set({ view: 1, source: 'one', text: '' })
        set({ text: '一' })
        expect(trail.getEnds()).toEqual({ canGoBack: false, canGoForward: false })
        set({ view: 2, source: 'two', text: '二' })
        expect(trail.getEnds()).toEqual({ canGoBack: true, canGoForward: false })
        trail.go(-1)
        expect([source(), text()]).toEqual(['one', '一'])
        expect(trail.getEnds()).toEqual({ canGoBack: false, canGoForward: true })
        trail.go(-1)
        expect(source()).toBe('one')
        trail.go(1)
        expect([source(), text()]).toEqual(['two', '二'])
    })

    it('takes a lookup that comes back from the popup for the one it is', () => {
        const { trail, set, text } = setup()
        set({ view: 1, source: 'one', text: '一', targetLang: 'zh-Hans' })
        set({ view: 2, source: 'one', text: '壹', targetLang: 'zh-Hans' })
        expect(trail.getEnds()).toEqual({ canGoBack: false, canGoForward: false })
        set({ view: 3, source: 'one', text: 'uno', targetLang: 'es' })
        trail.go(-1)
        expect(text()).toBe('壹')
    })

    it('forgets the way forward once another lookup starts', () => {
        const { trail, set } = setup()
        set({ view: 1, source: 'one' })
        set({ view: 2, source: 'two' })
        trail.go(-1)
        set({ view: 3, source: 'three' })
        expect(trail.getEnds()).toEqual({ canGoBack: true, canGoForward: false })
        trail.go(1)
        trail.go(-1)
        expect(trail.getEnds().canGoForward).toBe(true)
    })

    it('leads back from an emptied window to what was there', () => {
        const { trail, set, source } = setup()
        set({ view: 1, source: 'one' })
        set({ source: '' })
        expect(trail.getEnds()).toEqual({ canGoBack: true, canGoForward: false })
        trail.go(1)
        expect(source()).toBe('')
        trail.go(-1)
        expect(source()).toBe('one')
    })

    it('keeps quiet while nothing changes for its buttons', () => {
        const { trail, set } = setup()
        const listener = vi.fn()
        trail.subscribe(listener)
        set({ view: 1, source: 'one' })
        for (let i = 0; i < 5; i++) set({ text: 'x'.repeat(i) })
        expect(listener).not.toHaveBeenCalled()
        set({ view: 2, source: 'two' })
        expect(listener).toHaveBeenCalledOnce()
    })
})
