import { useEffect, useState } from 'react'
import { LookupCard, type LookupCardProps } from '@/common/lookup/card/LookupCard'
import { lookupDeps } from '@/common/lookup/deps'
import { LookupSession } from '@/common/lookup/session'

type InlineLookupContainerProps = Pick<LookupCardProps, 'pinned' | 'onTogglePin' | 'onExpand' | 'onClose'> & {
    text: string
}

/** The popup inside a page: `InnerContainer` places it, so the card has no window to look after. */
export function InlineLookupContainer({ text, pinned = false, ...controls }: InlineLookupContainerProps) {
    const [session] = useState(() => new LookupSession(lookupDeps))
    useEffect(() => {
        session.open(text, { keepChoices: pinned })
        // eslint-disable-next-line react-hooks/exhaustive-deps -- pinning alone is not a new lookup
    }, [session, text])
    useEffect(() => () => session.close(), [session])
    return (
        <LookupCard
            session={session}
            pinned={pinned}
            maxHeight={Math.round(Math.min(640, window.innerHeight * 0.75))}
            {...controls}
        />
    )
}
