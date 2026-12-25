import { describe, expect, it } from 'vitest'
import type { LookupState } from '../../session'
import { secondsBetween, statusOf } from '../status'

const state = (values: Partial<LookupState>): LookupState => ({
    source: 'text',
    mode: 'translate',
    provider: 'OpenAI',
    text: '译文',
    isWordMode: false,
    isLoading: false,
    isStopped: false,
    isCut: false,
    isCollected: false,
    ...values,
})
const thinking = { startedAt: 1000, endedAt: 4250, text: '' }

describe('statusOf', () => {
    it('has nothing to say about a plain answer', () => {
        expect(statusOf(state({}))).toBeUndefined()
    })

    it('runs the clock while the model thinks before it answers', () => {
        const running = { startedAt: 1000, text: '' }
        expect(statusOf(state({ text: '', isLoading: true, thinking: running }))).toMatchObject({
            label: '思考中',
            isActive: true,
            time: running,
        })
        const answered = statusOf(state({ isLoading: true, thinking }))
        expect(answered).toMatchObject({ label: '思考', time: thinking })
        expect(answered?.isActive).toBeFalsy()
    })

    it('tells what became of the check', () => {
        const label = (status: 'running' | 'confirmed' | 'applied' | 'offered' | 'failed', showing = 'refined') =>
            statusOf(
                state({
                    refinement: { status, draft: '初', refined: '精', showing: showing as 'draft' | 'refined' },
                    thinking,
                })
            )?.label
        expect(label('running')).toBe('精修中')
        expect(label('confirmed')).toBe('已核对')
        expect(label('applied')).toBe('已精修')
        expect(label('applied', 'draft')).toBe('初稿')
        expect(label('offered')).toBe('查看精修版')
        expect(label('failed')).toBe('未精修')
    })

    it('waits for the reader only when it offers another version', () => {
        const refinement = { status: 'offered', draft: '初', refined: '精', showing: 'draft' } as const
        expect(statusOf(state({ refinement }))?.isOffer).toBe(true)
    })

    it('says that an answer was stopped', () => {
        expect(statusOf(state({ isStopped: true }))?.hint).toBe('只有停止前的部分')
        expect(statusOf(state({ isStopped: true, text: '' }))?.hint).toBe('没有内容')
    })
})

describe('secondsBetween', () => {
    it('counts in tenths, up to now while it runs', () => {
        expect(secondsBetween(thinking)).toBe('3.3')
        expect(secondsBetween({ startedAt: 1000 }, 1420)).toBe('0.4')
        expect(secondsBetween({ startedAt: 1000 }, 900)).toBe('0.0')
    })
})
