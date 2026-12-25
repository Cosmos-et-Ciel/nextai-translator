import { describe, expect, it } from 'vitest'
import type { Action } from '../../../common/internal-services/db'
import { modeItems, splitModes } from '../modes'

const action = (values: Partial<Action>): Action => ({ idx: 0, name: '', createdAt: '', updatedAt: '', ...values })

describe('modeItems', () => {
    it('names the built-in actions, unless the user did', () => {
        const items = modeItems([
            action({ id: 1, mode: 'translate', name: 'Translate' }),
            action({ id: 2, mode: 'polishing', name: '改写' }),
            action({ id: 9, name: '写邮件' }),
        ])
        expect(items).toEqual([
            { value: 'translate', label: '翻译', icon: 'translate' },
            { value: 'polishing', label: '改写', icon: 'polishing' },
            { value: '9', label: '写邮件', icon: 'spark' },
        ])
    })

    it('has the built-in ones before the actions are read', () => {
        expect(modeItems([]).map((it) => it.value)).toContain('explain-code')
    })
})

describe('splitModes', () => {
    const items = modeItems([])
    const values = (list: { value: string }[]) => list.map((it) => it.value)

    it('shows them all where there is room', () => {
        expect(splitModes(items, 'translate', Infinity)[1]).toEqual([])
    })

    it('keeps the current one in sight, in its place', () => {
        const [shown, rest] = splitModes(items, 'explain-code', 190)
        expect(values(shown)).toEqual(['translate', 'polishing', 'explain-code'])
        expect(values(rest)).toEqual(['summarize', 'analyze'])
    })
})
