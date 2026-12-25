import { afterEach, describe, expect, it, vi } from 'vitest'
import { SaveQueue, type SaveStatus } from '../saveQueue'

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('SaveQueue', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('saves one thing after the other, and is done when the last one is', async () => {
        const log: (string | SaveStatus)[] = []
        const queue = new SaveQueue((status) => log.push(status))
        queue.add(async () => {
            await pause(5)
            log.push('first')
        })
        queue.add(async () => log.push('second'))
        await queue.settled()
        expect(log).toEqual(['saving', 'saving', 'first', 'second', 'saved'])
    })

    it('tries what failed again before the next change, so that the later one wins', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const statuses: SaveStatus[] = []
        const queue = new SaveQueue((status) => statuses.push(status))
        let isLocked = true
        const file: Record<string, number> = {}
        const save = (patch: Record<string, number>) => async () => {
            if (isLocked) throw new Error('locked')
            Object.assign(file, patch)
        }
        queue.add(save({ size: 1, kept: 1 }))
        await queue.settled()
        expect(statuses).toEqual(['saving', 'failed'])
        isLocked = false
        queue.add(save({ size: 2 }))
        await queue.settled()
        expect(file).toEqual({ size: 2, kept: 1 })
        expect(statuses.slice(2)).toEqual(['saving', 'saved'])
    })

    it('tries again by itself when it is asked to', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const statuses: SaveStatus[] = []
        const queue = new SaveQueue((status) => statuses.push(status))
        const save = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(undefined)
        queue.add(save)
        await queue.settled()
        queue.add()
        await queue.settled()
        expect(save).toHaveBeenCalledTimes(2)
        expect(statuses).toEqual(['saving', 'failed', 'saving', 'saved'])
        queue.add()
        await queue.settled()
        expect(save).toHaveBeenCalledTimes(2)
    })
})
