import { useRef, useState } from 'react'
import { useDismiss } from '../../common/lookup/card/hooks'
import { Icon, type IconName } from '../../common/lookup/card/icons'
import type { CardStyles } from '../../common/lookup/card/styles'
import type { TranslatorStyles } from './styles'

export interface MenuItem {
    label: string
    icon?: IconName
    title?: string
    onClick: () => void
}

interface MenuProps {
    icon: IconName
    label: string
    /** Lines part the groups. */
    groups: MenuItem[][]
    align?: 'start' | 'end'
    disabled?: boolean
    cards: CardStyles
    styles: TranslatorStyles
}

/** A tool that opens a short menu below itself. */
export function Menu({ icon, label, groups, align = 'start', disabled, cards, styles }: MenuProps) {
    const [isOpen, setIsOpen] = useState(false)
    const ref = useRef<HTMLDivElement>(null)
    useDismiss(ref, isOpen, () => setIsOpen(false))
    return (
        <div ref={ref} className={styles.menuHost}>
            <button
                type='button'
                className={`${cards.tool} ${isOpen ? cards.toolOn : ''}`}
                onClick={() => setIsOpen(!isOpen)}
                disabled={disabled}
                title={label}
                aria-label={label}
                aria-haspopup='menu'
                aria-expanded={isOpen}
            >
                <Icon name={icon} />
            </button>
            {isOpen && (
                <div className={`${styles.menu} ${align === 'end' ? styles.menuEnd : styles.menuStart}`} role='menu'>
                    {groups
                        .filter((items) => items.length > 0)
                        .map((items, i) => (
                            <div key={i}>
                                {i > 0 && <div className={styles.menuLine} />}
                                {items.map(({ label, icon, title, onClick }) => (
                                    <button
                                        key={label}
                                        type='button'
                                        role='menuitem'
                                        className={styles.menuItem}
                                        title={title}
                                        onClick={() => {
                                            setIsOpen(false)
                                            onClick()
                                        }}
                                    >
                                        {icon && <Icon name={icon} size={13} />}
                                        {label}
                                    </button>
                                ))}
                            </div>
                        ))}
                </div>
            )}
        </div>
    )
}
