import { beforeEach, describe, expect, it, vi } from 'vitest'

const keys = new Map<string, (event: { state: string }) => void>()
const settings: Record<string, string | undefined> = {}
const notify = vi.fn()
const startOcr = vi.fn(async () => undefined)

vi.mock('@tauri-apps/plugin-global-shortcut', () => ({
    isRegistered: async (key: string) => keys.has(key),
    register: async (key: string, handler: (event: { state: string }) => void) => {
        if (key === 'Ctrl+T') throw new Error('taken')
        keys.set(key, handler)
    },
    unregister: async (key: string) => {
        keys.delete(key)
    },
}))
vi.mock('@tauri-apps/plugin-notification', () => ({ sendNotification: (it: unknown) => notify(it) }))
vi.mock('@/common/utils', () => ({ getSettings: async () => settings }))
vi.mock('../bindings', () => ({ commands: { startOcr: () => startOcr() } }))

import { bindHotkeys, isMissingNormalKey } from '../hotkeys'

describe('bindHotkeys', () => {
    beforeEach(async () => {
        for (const name of Object.keys(settings)) delete settings[name]
        await bindHotkeys()
        vi.clearAllMocks()
    })

    it('follows the settings, and touches only what they change', async () => {
        settings.hotkey = 'Ctrl+D'
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        const kept = keys.get('Ctrl+D')
        settings.ocrHotkey = 'Ctrl+F'
        await bindHotkeys()
        expect([...keys.keys()]).toEqual(['Ctrl+D', 'Ctrl+F'])
        expect(keys.get('Ctrl+D')).toBe(kept)
        settings.hotkey = ''
        settings.ocrHotkey = undefined
        await bindHotkeys()
        expect(keys.size).toBe(0)
    })

    it('acts when a key goes down, not again when it comes up', async () => {
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        keys.get('Ctrl+E')?.({ state: 'Pressed' })
        keys.get('Ctrl+E')?.({ state: 'Released' })
        expect(startOcr).toHaveBeenCalledOnce()
    })

    it('says so when a hotkey cannot be bound, and binds the others', async () => {
        settings.hotkey = 'Ctrl+T'
        settings.displayWindowHotkey = 'Ctrl+Shift'
        settings.ocrHotkey = 'Ctrl+E'
        await bindHotkeys()
        expect(notify).toHaveBeenCalledTimes(2)
        expect([...keys.keys()]).toEqual(['Ctrl+E'])
    })
})

describe('isMissingNormalKey', () => {
    it('wants more than modifiers', () => {
        expect(isMissingNormalKey('Ctrl+Shift')).toBe(true)
        expect(isMissingNormalKey('CommandOrControl + K')).toBe(false)
    })
})
