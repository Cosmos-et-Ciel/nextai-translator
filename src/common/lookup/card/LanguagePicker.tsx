import { useRef, useState } from 'react'
import type { LangCode } from '../../lang'
import { Fold, type FoldProps } from './Fold'
import { useWidth } from './hooks'
import { Icon } from './icons'
import { findLanguages, langName, QUICK_TARGETS, shortLangName } from './languages'
import type { CardStyles } from './styles'

/** What a language takes in the row, and the button behind them. */
const LANGUAGE_WIDTH = 36
const MORE_WIDTH = 28

interface LanguagePickerProps {
    /** The language in effect. */
    value?: LangCode
    /** Offers to leave it to the text and the settings (`onPick` without a language). */
    automatic?: { hint: string; isOn: boolean }
    /** The language of the text rather than of the answer. */
    isSource?: boolean
    onPick: (lang: LangCode | undefined) => void
    label: string
    styles: CardStyles
    /** How the full list unfolds in a window that follows its content. */
    fold?: Pick<FoldProps, 'isInstant' | 'onReserve'>
}

/** The usual languages in one row, and all of them behind it. */
export function LanguagePicker({
    value,
    automatic,
    isSource = false,
    onPick,
    label,
    styles,
    fold,
}: LanguagePickerProps) {
    const [isOpen, setIsOpen] = useState(false)
    const [query, setQuery] = useState('')
    const rowRef = useRef<HTMLDivElement>(null)
    const room = Math.floor((useWidth(rowRef) - MORE_WIDTH) / LANGUAGE_WIDTH) - (automatic ? 1 : 0)
    const usual = QUICK_TARGETS.slice(0, Math.max(3, room))
    if (value && !usual.includes(value)) usual.splice(-1, 1, value)
    const found = findLanguages(query, isSource)
    const lookOf = (lang: LangCode) => {
        if (lang !== value) return ''
        return automatic?.isOn ? styles.languageInUse : styles.languageOn
    }
    return (
        <>
            <div ref={rowRef} className={styles.languages} role='radiogroup' aria-label={label}>
                {automatic && (
                    <button
                        type='button'
                        role='radio'
                        aria-checked={automatic.isOn}
                        className={`${styles.language} ${automatic.isOn ? styles.languageOn : ''}`}
                        onClick={() => onPick(undefined)}
                        title={automatic.hint}
                    >
                        自动
                    </button>
                )}
                {usual.map((lang) => (
                    <button
                        key={lang}
                        type='button'
                        role='radio'
                        aria-checked={lang === value && !automatic?.isOn}
                        className={`${styles.language} ${lookOf(lang)}`}
                        onClick={() => onPick(lang)}
                        title={langName(lang)}
                    >
                        {shortLangName(lang)}
                    </button>
                ))}
                <button
                    type='button'
                    className={`${styles.language} ${styles.languageMore}`}
                    onClick={() => setIsOpen(!isOpen)}
                    title={isOpen ? '收起' : '更多语言'}
                    aria-label='更多语言'
                    aria-expanded={isOpen}
                >
                    <Icon
                        name='chevron'
                        size={11}
                        weight={2.6}
                        className={isOpen ? styles.chevronUp : styles.chevron}
                    />
                </button>
            </div>
            <Fold isOpen={isOpen} {...fold} className={styles.fold} innerClassName={styles.allLanguages}>
                <input
                    // Opened on purpose: typing narrows the list at once.
                    autoFocus
                    className={styles.search}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' && found.length > 0) onPick(found[0].code)
                    }}
                    placeholder='找一种语言，回车选第一个'
                    aria-label='找一种语言'
                    spellCheck={false}
                />
                <div className={styles.languageList}>
                    {found.map(({ code, name }) => (
                        <button
                            key={code}
                            type='button'
                            className={`${styles.languageItem} ${lookOf(code)}`}
                            onClick={() => onPick(code)}
                        >
                            {name}
                        </button>
                    ))}
                    {found.length === 0 && <span className={styles.languageNone}>没有这种语言</span>}
                </div>
            </Fold>
        </>
    )
}
