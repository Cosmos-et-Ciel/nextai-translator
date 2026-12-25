import type { LookupSession, LookupState } from '../session'
import { Rail } from './Rail'
import { statusOf } from './status'
import type { CardStyles } from './styles'

/** Whether there is anything to say about how the answer came about. */
export function canExplain({ thinking, refinement }: LookupState): boolean {
    return Boolean(thinking?.text.trim() || (refinement?.refined && refinement.status !== 'confirmed'))
}

/** The two versions of a checked answer, and what the model thought. */
export function Explanation({
    state,
    session,
    styles,
}: {
    state: LookupState
    session: LookupSession
    styles: CardStyles
}) {
    const { thinking, refinement } = state
    const hasVersions = Boolean(refinement?.refined) && refinement?.status !== 'confirmed'
    return (
        <>
            <div className={styles.panelHead}>
                {hasVersions && refinement && (
                    <Rail
                        items={[
                            { value: 'refined', label: '精修版' },
                            { value: 'draft', label: '初稿' },
                        ]}
                        value={refinement.showing}
                        onChange={(version) => session.showVersion(version as 'draft' | 'refined')}
                        label='版本'
                        styles={styles}
                    />
                )}
                <span>{statusOf(state)?.hint}</span>
            </div>
            {thinking?.text.trim() && (
                <div className={styles.panel}>
                    <div className={styles.panelText}>{thinking.text.trim()}</div>
                </div>
            )}
        </>
    )
}
