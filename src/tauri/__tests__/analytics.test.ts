import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn(async () => undefined)
const settings: { disableCollectingStatistics?: boolean } = {}
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: []) => invoke(...args) }))
vi.mock('../../common/utils', () => ({ getSettings: async () => settings }))

import { trackEvent } from '../analytics'

describe('trackEvent', () => {
    beforeEach(() => {
        invoke.mockClear()
        delete settings.disableCollectingStatistics
    })

    it('sends nothing when the settings say no', async () => {
        settings.disableCollectingStatistics = true
        await trackEvent('screen_view', { name: 'Settings' })
        expect(invoke).not.toHaveBeenCalled()
    })

    it('sends when they allow it', async () => {
        settings.disableCollectingStatistics = false
        await trackEvent('screen_view', { name: 'Settings' })
        expect(invoke).toHaveBeenCalledWith('plugin:aptabase|track_event', {
            name: 'screen_view',
            props: { name: 'Settings' },
        })
    })

    it('never rejects: that would be reported, too, without end', async () => {
        settings.disableCollectingStatistics = false
        invoke.mockRejectedValueOnce(new Error('no'))
        await expect(trackEvent('js_error')).resolves.toBeUndefined()
    })
})
