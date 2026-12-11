import { describe, expect, it } from 'vitest'
import { acceptSnapshot, sameSource } from '../inlineSnapshot'

const idle = { pendingSource: null, pendingMode: null }

describe('acceptSnapshot', () => {
    it('shows a result that belongs to the displayed source and mode', () => {
        expect(
            acceptSnapshot(
                { originalText: 'hello', actionMode: 'translate', runText: 'hello', runMode: 'translate' },
                idle
            )
        ).toBe('show')
    })

    it('keeps the skeleton while the translator still holds the previous result', () => {
        // New source arrived, language detection still running: the old
        // translation must not flash under the new source.
        expect(
            acceptSnapshot(
                { originalText: 'new text', actionMode: 'translate', runText: 'old text', runMode: 'translate' },
                idle
            )
        ).toBe('pending')
    })

    it('ignores snapshots sent before the translator saw the new selection', () => {
        expect(
            acceptSnapshot(
                { originalText: 'old text', actionMode: 'translate', runText: 'old text', runMode: 'translate' },
                { pendingSource: 'new text', pendingMode: null }
            )
        ).toBe('ignore')
    })

    it('accepts the first snapshot for the pending selection', () => {
        expect(
            acceptSnapshot(
                { originalText: 'new text\r\n', actionMode: 'translate', runText: 'old', runMode: 'translate' },
                { pendingSource: 'new text', pendingMode: null }
            )
        ).toBe('pending')
    })

    it('ignores snapshots that predate a mode switch made in the popup', () => {
        expect(
            acceptSnapshot(
                { originalText: 'a', actionMode: 'translate', runText: 'a', runMode: 'translate' },
                { pendingSource: null, pendingMode: 'summarize' }
            )
        ).toBe('ignore')
    })

    it('keeps the skeleton while the new mode has not started generating', () => {
        expect(
            acceptSnapshot({ originalText: 'a', actionMode: 'summarize', runText: 'a', runMode: 'translate' }, idle)
        ).toBe('pending')
    })

    it('treats snapshots without run metadata as current', () => {
        expect(acceptSnapshot({ originalText: 'a', actionMode: 'translate' }, idle)).toBe('show')
    })
})

describe('sameSource', () => {
    it('ignores surrounding whitespace and line-ending style', () => {
        expect(sameSource('  line one\r\nline two \n', 'line one\nline two')).toBe(true)
        expect(sameSource('a', 'b')).toBe(false)
    })
})
