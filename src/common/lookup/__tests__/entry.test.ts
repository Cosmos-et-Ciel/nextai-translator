import { describe, expect, it } from 'vitest'
import { tidyEntry } from '../entry'

describe('tidyEntry', () => {
    it('takes the angle brackets of the format off', () => {
        expect(tidyEntry('<dusk>\n[英语]· / <dʌsk> /\n[<n.>] <黄昏>')).toBe('dusk\n[英语]· / dʌsk /\n[n.] 黄昏')
    })

    it('never shows half a bracket while the entry comes in', () => {
        for (const part of ['<', '<du', '<dusk', '<dusk>', '<dusk> ', '<dusk>\n']) {
            expect(tidyEntry(part)).not.toMatch(/[<>]/)
        }
    })

    it('names the original form only where it is another', () => {
        expect(tidyEntry('serendipity (serendipity)\n[English]')).toBe('serendipity\n[English]')
        expect(tidyEntry('<Serendipity> (<serendipity>)')).toBe('Serendipity')
        expect(tidyEntry('ran (run)\n[English]')).toBe('ran (run)\n[English]')
        expect(tidyEntry('ran（run）')).toBe('ran（run）')
    })

    it('leaves an ordinary entry alone', () => {
        const entry = 'dusk\n[英语]· / dʌsk /\n词源：\nMiddle English dosk < Old English dox > modern dusk'
        expect(tidyEntry(entry)).toBe(entry)
    })
})
