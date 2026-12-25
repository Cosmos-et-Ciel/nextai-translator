import { type ReactNode, useEffect, useState } from 'react'
import type { LookupSession, LookupState } from '../session'
import { canExplain } from './Explanation'
import { Icon } from './icons'
import { type LookupStatus, secondsBetween, statusOf } from './status'
import type { CardStyles } from './styles'

interface StatusChipProps {
    state: LookupState
    session: LookupSession
    styles: CardStyles
    /** Only the icon and its seconds. */
    isTight?: boolean
    isOpen: boolean
    onToggle: () => void
}

/** How the answer came about: thought out, checked, corrected. Opens the reasoning. */
export function StatusChip({ state, session, styles, isTight, isOpen, onToggle }: StatusChipProps) {
    const status = statusOf(state)
    if (!status) return null
    const hasPanel = canExplain(state)
    const onClick = status.isOffer ? () => session.showVersion('refined') : hasPanel ? onToggle : undefined
    const verb = status.isOffer ? '点击查看' : isOpen ? '点击收起' : '点击看思考过程'
    const look = isOpen ? styles.chipOn : status.isActive || status.isOffer ? styles.chipActive : ''
    return (
        <button
            // A new state of affairs fades in instead of switching.
            key={status.label}
            type='button'
            className={`${styles.chip} ${styles.chipFresh} ${look}`}
            onClick={onClick}
            disabled={!onClick}
            title={onClick ? `${status.hint}。${verb}` : status.hint}
            aria-expanded={hasPanel && !status.isOffer ? isOpen : undefined}
        >
            <Icon name={status.icon} size={status.icon === 'check' ? 11 : 10} weight={2.6} />
            {!isTight && <span>{status.label}</span>}
            {status.time && <Seconds time={status.time} />}
        </button>
    )
}

function Seconds({ time }: { time: NonNullable<LookupStatus['time']> }): ReactNode {
    const isRunning = time.endedAt === undefined
    const [, refresh] = useState(0)
    useEffect(() => {
        if (!isRunning) return
        const timer = window.setInterval(() => refresh((n) => n + 1), 100)
        return () => window.clearInterval(timer)
    }, [isRunning])
    return <span>{secondsBetween(time)}s</span>
}
