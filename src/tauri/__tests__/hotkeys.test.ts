import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const keys = new Map<string, (event: { state: string }) => void>()
const settings: Record<string, string | undefined> = {}
const notify = vi.fn()
const emit = vi.fn()
const startOcr = vi.fn(async () => undefined)

vi.mock('@tauri-apps/api/event', () => ({ emit: (...args: unknown[]) => emit(...args) }))
vi.mock('@tauri-apps/plugin-global-shortcut', () => ({
    isRegistered: async (key: string) => keys.has(key),
    register: async (key: string, handler: (event: { state: string }) => void) => {
        if (key === 'ctrl+t') throw new Error('taken')
        keys.set(key, handler)
    },
    unregister: async (key: string) => {
        keys.delete(key)
    },
}))
vi.mock('@tauri-apps/plugin-notification', () => ({ sendNotification: (it: unknown) => notify(it) }))
vi.mock('@/common/utils', () => ({
    getSettings: async () => ({ ...settings }),
    normalizeHotkey: (key: string | undefined) => key?.toLowerCase() ?? '',
}))
vi.mock('../bindings', () => ({ commands: { startOcr: () => startOcr() } }))

import { bindHotkeys, isMissingNormalKey, pauseHotkeys } from '../hotkeys'

beforeEach(async () => {
    for (const name of Object.keys(settings)) delete settings[name]
    await bindHotkeys()
    vi.clearAllMocks()
})

describe('bindHotkeys', () => {
    it('follows the settings, and touches only what they change', async () => {
        settings.hotkey = 'Ctrl+D'
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        const kept = keys.get('ctrl+d')
        settings.ocrHotkey = 'Ctrl+F'
        await bindHotkeys()
        expect([...keys.keys()]).toEqual(['ctrl+d', 'ctrl+f'])
        expect(keys.get('ctrl+d')).toBe(kept)
        settings.hotkey = ''
        settings.ocrHotkey = undefined
        await bindHotkeys()
        expect(keys.size).toBe(0)
    })

    it('acts when a key goes down, not again when it comes up', async () => {
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        keys.get('ctrl+e')?.({ state: 'Pressed' })
        keys.get('ctrl+e')?.({ state: 'Released' })
        expect(startOcr).toHaveBeenCalledOnce()
    })

    it('says so when a hotkey cannot be bound, and binds the others', async () => {
        const report = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        settings.hotkey = 'Ctrl+T'
        settings.displayWindowHotkey = 'Ctrl+Shift'
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        report.mockRestore()
        expect(notify).toHaveBeenCalledTimes(2)
        expect(emit).toHaveBeenCalledWith('hotkey-failed', { name: 'hotkey', hotkey: 'ctrl+t' })
        expect([...keys.keys()]).toEqual(['ctrl+e'])
    })

    it('does one thing at a time: the last settings win', async () => {
        settings.ocrHotkey = 'Ctrl+E'
        const first = bindHotkeys()
        settings.ocrHotkey = 'Ctrl+F'
        await Promise.all([first, bindHotkeys(), bindHotkeys()])
        expect([...keys.keys()]).toEqual(['ctrl+f'])
        expect(notify).not.toHaveBeenCalled()
    })
})

describe('pauseHotkeys', () => {
    beforeEach(() => {
        vi.useFakeTimers()
    })
    afterEach(async () => {
        await pauseHotkeys(false)
        vi.useRealTimers()
    })

    it('lets go of all of them, and takes them back', async () => {
        settings.hotkey = 'Ctrl+D'
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        await pauseHotkeys(true)
        expect(keys.size).toBe(0)
        // Saving the new one does not end the recording.
        settings.ocrHotkey = 'Ctrl+F'
        await bindHotkeys()
        expect(keys.size).toBe(0)
        await pauseHotkeys(false)
        expect([...keys.keys()]).toEqual(['ctrl+d', 'ctrl+f'])
    })

    it('does not wait for settings that were closed in the middle of it', async () => {
        settings.hotkey = 'Ctrl+D'
        await bindHotkeys()
        await pauseHotkeys(true)
        await vi.advanceTimersByTimeAsync(31_000)
        await bindHotkeys()
        expect([...keys.keys()]).toEqual(['ctrl+d'])
    })
})

describe('isMissingNormalKey', () => {
    it('wants more than modifiers', () => {
        expect(isMissingNormalKey('Ctrl+Shift')).toBe(true)
        expect(isMissingNormalKey('CommandOrControl + K')).toBe(false)
    })
})
