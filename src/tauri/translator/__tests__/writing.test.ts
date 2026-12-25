import { describe, expect, it, vi } from 'vitest'

vi.mock('../../bindings', () => ({ commands: {} }))

import { InputWriter } from '../writing'

function setup() {
    const log: string[] = []
    const waiting: (() => void)[] = []
    const slow = (line: string) => {
        log.push(line)
        return new Promise<void>((resolve) => waiting.push(resolve))
    }
    const writer = new InputWriter({ write: slow, finish: () => slow('finish') })
    /** The app took what was typed last. */
    const done = async () => {
        waiting.shift()?.()
        await new Promise((resolve) => setTimeout(resolve))
    }
    return { log, writer, done }
}

describe('InputWriter', () => {
    it('types one piece at a time, and what came in meanwhile as one', async () => {
        const { log, writer, done } = setup()
        writer.push('a')
        writer.push('b')
        writer.push('c')
        expect(log).toEqual(['a'])
        await done()
        expect(log).toEqual(['a', 'bc'])
    })

    it('lets go of the input after the last piece, and can start over', async () => {
        const { log, writer, done } = setup()
        writer.push('a')
        writer.push('b')
        writer.end()
        await done()
        await done()
        expect(log).toEqual(['a', 'b', 'finish'])
        await done()
        writer.push('c')
        expect(log).toEqual(['a', 'b', 'finish', 'c'])
    })

    it('goes on after a piece the app refused', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const finish = vi.fn(async () => undefined)
        const writer = new InputWriter({ write: () => Promise.reject(new Error('no input')), finish })
        writer.push('a')
        writer.end()
        await new Promise((resolve) => setTimeout(resolve))
        expect(finish).toHaveBeenCalledOnce()
        error.mockRestore()
    })
})
