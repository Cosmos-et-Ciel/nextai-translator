import type { LookupState } from '../session'
import type { IconName } from './icons'

/** What the dock says about how the answer came about. */
export interface LookupStatus {
    icon: IconName
    label: string
    /** The tooltip, in a sentence. */
    hint: string
    /** The model is at work: the clock runs. */
    isActive?: boolean
    /** Shown next to the label, as seconds. */
    time?: { startedAt: number; endedAt?: number }
    /** Nothing happens until the reader agrees. */
    isOffer?: boolean
}

export function statusOf({ isLoading, isStopped, text, thinking, refinement }: LookupState): LookupStatus | undefined {
    const seconds = thinking?.endedAt === undefined ? '' : `，用时 ${secondsBetween(thinking)} 秒`
    switch (refinement?.status) {
        case 'running':
            return {
                icon: 'spark',
                label: '精修中',
                hint: '快译已经可用，模型正在思考后核对',
                isActive: true,
                time: thinking,
            }
        case 'confirmed':
            return { icon: 'check', label: '已核对', hint: `模型思考后核对过，没有要改的${seconds}` }
        case 'applied':
            return refinement.showing === 'draft'
                ? { icon: 'spark', label: '初稿', hint: '显示的是精修前的快译' }
                : { icon: 'spark', label: '已精修', hint: `模型思考后改过这段文字${seconds}` }
        case 'offered':
            return {
                icon: 'spark',
                label: '查看精修版',
                hint: `模型思考后换了一种写法${seconds}`,
                isOffer: true,
            }
        case 'failed':
            return { icon: 'alert', label: '未精修', hint: '核对没有完成，显示的是快译' }
    }
    if (isStopped) return { icon: 'stop', label: '已停止', hint: text ? '只有停止前的部分' : '没有内容' }
    if (!thinking) return undefined
    const isActive = isLoading && thinking.endedAt === undefined
    return {
        icon: 'spark',
        label: isActive ? '思考中' : '思考',
        hint: isActive ? '模型正在思考' : '模型思考后作答',
        isActive,
        time: thinking,
    }
}

export function secondsBetween({ startedAt, endedAt }: { startedAt: number; endedAt?: number }, now = Date.now()) {
    return (Math.max(0, (endedAt ?? now) - startedAt) / 1000).toFixed(1)
}
