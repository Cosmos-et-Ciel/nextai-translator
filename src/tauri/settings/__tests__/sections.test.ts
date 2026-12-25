import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const show = vi.fn(async () => undefined)
vi.mock('../../bindings', () => ({ commands: { showSettingsWindowCommand: () => show() } }))

// Node's own `localStorage`, which has no file here, hides that of jsdom.
const stored = new Map<string, string>()
vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
})

import { onSectionWanted, openSettings, wantedSection } from '../sections'

/** What the other windows hear when one of them writes. */
const tellOthers = (key: string) => window.dispatchEvent(new StorageEvent('storage', { key }))

describe('openSettings', () => {
    beforeEach(() => {
        stored.clear()
        show.mockClear()
        vi.useFakeTimers()
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it('leaves the section for the window that is about to open', async () => {
        await openSettings('actions')
        expect(show).toHaveBeenCalledOnce()
        expect(wantedSection()).toBe('actions')
        // A page that is rendered twice asks twice.
        expect(wantedSection()).toBe('actions')
    })

    it("does not send tomorrow's visitor there", async () => {
        await openSettings('actions')
        vi.advanceTimersByTime(60_000)
        expect(wantedSection()).toBeUndefined()
    })

    it('leaves nothing without a section, and survives nonsense', async () => {
        await openSettings()
        expect(wantedSection()).toBeUndefined()
        localStorage.setItem('settings:section', `gone ${Date.now()}`)
        expect(wantedSection()).toBeUndefined()
        localStorage.setItem('settings:section', 'model')
        expect(wantedSection()).toBeUndefined()
    })

    it('leads a window that is open already', async () => {
        const go = vi.fn()
        const stop = onSectionWanted(go)
        await openSettings('model')
        tellOthers('something else')
        expect(go).not.toHaveBeenCalled()
        tellOthers('settings:section')
        expect(go).toHaveBeenCalledWith('model')
        stop()
        tellOthers('settings:section')
        expect(go).toHaveBeenCalledOnce()
    })
})
