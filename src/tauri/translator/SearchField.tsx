import { Icon } from '../../common/lookup/card/icons'
import type { CardStyles } from '../../common/lookup/card/styles'
import type { TranslatorStyles } from './styles'

interface SearchFieldProps {
    value: string
    onChange: (value: string) => void
    placeholder: string
    cards: CardStyles
    styles: TranslatorStyles
}

export function SearchField({ value, onChange, placeholder, cards, styles }: SearchFieldProps) {
    return (
        <div className={styles.searchHost}>
            <Icon name='search' size={14} />
            <input
                autoFocus
                className={cards.search}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
                spellCheck={false}
            />
        </div>
    )
}
