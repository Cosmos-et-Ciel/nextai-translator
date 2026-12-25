import {
    type ButtonHTMLAttributes,
    createContext,
    type CSSProperties,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
} from 'react'
import { Icon, type IconName } from '../../common/lookup/card/icons'
import { Rail } from '../../common/lookup/card/Rail'
import { useCardStyles } from '../../common/lookup/card/styles'
import { onFlush } from './editor'
import { SearchTitle, useIsFound, useIsSearching } from './search'
import { type SectionId, SECTIONS } from './sections'
import { useSettingsStyles } from './styles'

/** The id of the label beside a control. */
const LabelContext = createContext<string | undefined>(undefined)
export const useLabelId = () => useContext(LabelContext)

interface PageProps {
    section: SectionId
    /** Instead of the section's own title. */
    title?: string
    onBack?: () => void
    /** At the end of the title. */
    tool?: ReactNode
    children: ReactNode
}

export function Page({ section, title, onBack, tool, children }: PageProps) {
    const styles = useSettingsStyles()
    const name = SECTIONS.find((it) => it.id === section)?.title ?? ''
    return (
        <section className={styles.page} aria-label={title ?? name}>
            <header className={styles.pageHead}>
                {onBack && (
                    <button type='button' className={styles.back} onClick={onBack} title='返回' aria-label='返回'>
                        <Icon name='back' size={16} />
                    </button>
                )}
                <h1 className={styles.pageTitle}>{title ?? name}</h1>
                {tool}
            </header>
            <SearchTitle title={name}>{children}</SearchTitle>
        </section>
    )
}

export function Group({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
    const styles = useSettingsStyles()
    return (
        <section className={styles.group} aria-label={title}>
            {title && (
                <div className={styles.groupTitle}>
                    {title}
                    {hint && <span className={styles.groupHint}>{hint}</span>}
                </div>
            )}
            <div className={styles.card}>
                <SearchTitle title={title ?? ''}>{children}</SearchTitle>
            </div>
        </section>
    )
}

export interface RowProps {
    label: string
    hint?: ReactNode
    /** Other words to find it by. */
    keywords?: string
    /** What is wrong with the value. */
    alert?: string
    /** A detail of the row above. */
    isInner?: boolean
    /** The control goes below the text and takes the whole width. */
    isStacked?: boolean
    isDisabled?: boolean
    children?: ReactNode
}

export function Row({ label, hint, keywords, alert, isInner, isStacked, isDisabled, children }: RowProps) {
    const styles = useSettingsStyles()
    const labelId = useId()
    if (!useIsFound(label, typeof hint === 'string' ? hint : undefined, keywords)) return null
    const classes = [
        styles.row,
        isInner ? styles.rowInner : '',
        isStacked ? styles.rowStacked : '',
        isDisabled ? styles.rowDisabled : '',
    ]
    return (
        <LabelContext.Provider value={labelId}>
            <div className={classes.join(' ')} data-row='' aria-disabled={isDisabled}>
                <div className={styles.rowText}>
                    <span id={labelId} className={styles.rowLabel}>
                        {label}
                    </span>
                    {hint && <div className={styles.rowHint}>{hint}</div>}
                    {alert && (
                        <div className={styles.rowAlert} role='alert'>
                            {alert}
                        </div>
                    )}
                </div>
                {isStacked ? children : <div className={styles.rowControl}>{children}</div>}
            </div>
        </LabelContext.Provider>
    )
}

/** Rows that are rarely needed: folded away, but always there for a search. */
export function MoreRows({ label, children }: { label: string; children: ReactNode }) {
    const styles = useSettingsStyles()
    const isSearching = useIsSearching()
    const [isOpen, setIsOpen] = useState(false)
    if (isSearching) return <>{children}</>
    return (
        <>
            {isOpen && children}
            <button
                type='button'
                className={`${styles.disclosure} ${isOpen ? styles.disclosureOpen : ''}`}
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
            >
                <Icon name='chevron' size={12} />
                {isOpen ? '收起' : label}
            </button>
        </>
    )
}

interface SwitchProps {
    value: boolean
    onChange: (value: boolean) => void
    disabled?: boolean
}

export function Switch({ value, onChange, disabled }: SwitchProps) {
    const styles = useSettingsStyles()
    return (
        <button
            type='button'
            role='switch'
            aria-checked={value}
            aria-labelledby={useLabelId()}
            className={`${styles.switch} ${value ? styles.switchOn : ''}`}
            onClick={() => onChange(!value)}
            disabled={disabled}
        />
    )
}

interface ChoiceProps<T extends string> {
    value: T
    options: { value: T; label: string }[]
    onChange: (value: T) => void
    label: string
}

export function Choice<T extends string>({ value, options, onChange, label }: ChoiceProps<T>) {
    return (
        <Rail
            items={options}
            value={value}
            onChange={(value) => onChange(value as T)}
            label={label}
            styles={useCardStyles()}
        />
    )
}

/**
 * Text while it is being typed. It is taken over after a pause, with Enter,
 * when the field is left, and before the window closes.
 */
export function useTextDraft(value: string, onCommit: (value: string) => void) {
    const [draft, setDraft] = useState<string>()
    const latest = useRef({ draft, onCommit })
    latest.current = { draft, onCommit }
    const commit = useCallback(() => {
        const { draft, onCommit } = latest.current
        if (draft === undefined) return
        latest.current.draft = undefined
        setDraft(undefined)
        onCommit(draft)
    }, [])
    useEffect(() => {
        if (draft === undefined) return
        const timer = window.setTimeout(commit, 700)
        return () => window.clearTimeout(timer)
    }, [draft, commit])
    useEffect(() => {
        const forget = onFlush(commit)
        return () => {
            commit()
            forget()
        }
    }, [commit])
    return { text: draft ?? value, setText: setDraft, commit }
}

interface TextFieldProps {
    value: string
    onChange: (value: string) => void
    placeholder?: string
    isSecret?: boolean
    isBad?: boolean
    isFull?: boolean
    disabled?: boolean
    label?: string
    type?: 'text' | 'url' | 'number'
    className?: string
}

export function TextField(props: TextFieldProps) {
    const { value, onChange, placeholder, isSecret, isBad, isFull, disabled, label, type = 'text', className } = props
    const styles = useSettingsStyles()
    const labelId = useLabelId()
    const [isShown, setIsShown] = useState(false)
    const { text, setText, commit } = useTextDraft(value, (draft) => {
        const next = draft.trim()
        if (next !== value) onChange(next)
    })
    const input = (
        <input
            className={[
                styles.field,
                isBad ? styles.fieldBad : '',
                isFull ? styles.fieldFull : '',
                className ?? '',
            ].join(' ')}
            type={isSecret && !isShown ? 'password' : type}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) commit()
            }}
            placeholder={placeholder ?? (isSecret ? '未填写' : undefined)}
            aria-label={label}
            aria-labelledby={label ? undefined : labelId}
            aria-invalid={isBad || undefined}
            autoComplete='off'
            spellCheck={false}
            disabled={disabled}
        />
    )
    if (!isSecret) return input
    const title = isShown ? '隐藏' : '显示'
    return (
        <span className={styles.fieldHost}>
            {input}
            {text && (
                <button
                    type='button'
                    className={styles.fieldTool}
                    onClick={() => setIsShown(!isShown)}
                    title={title}
                    aria-label={title}
                    tabIndex={-1}
                >
                    <Icon name={isShown ? 'eyeOff' : 'eye'} size={14} />
                </button>
            )}
        </span>
    )
}

interface TextAreaProps {
    value: string
    onChange: (value: string) => void
    placeholder?: string
    /** Gets the element, to insert something where its caret is. */
    onFocus?: (element: HTMLTextAreaElement) => void
}

export function TextArea({ value, onChange, placeholder, onFocus }: TextAreaProps) {
    const styles = useSettingsStyles()
    const labelId = useLabelId()
    const { text, setText, commit } = useTextDraft(value, (draft) => {
        if (draft !== value) onChange(draft)
    })
    return (
        <textarea
            className={styles.area}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onFocus={(event) => onFocus?.(event.currentTarget)}
            onBlur={commit}
            placeholder={placeholder}
            aria-labelledby={labelId}
            spellCheck={false}
        />
    )
}

interface StepperProps {
    value: number
    onChange: (value: number) => void
    min: number
    max: number
    step?: number
    unit?: string
}

export function Stepper({ value, onChange, min, max, step = 1, unit }: StepperProps) {
    const styles = useSettingsStyles()
    const go = (by: number) => onChange(Math.min(max, Math.max(min, value + by)))
    return (
        <div
            className={styles.stepper}
            role='spinbutton'
            aria-labelledby={useLabelId()}
            aria-valuenow={value}
            aria-valuemin={min}
            aria-valuemax={max}
        >
            <button
                type='button'
                className={styles.step}
                onClick={() => go(-step)}
                disabled={value <= min}
                aria-label='减少'
            >
                −
            </button>
            <span className={styles.stepValue}>{unit ? `${value} ${unit}` : value}</span>
            <button
                type='button'
                className={styles.step}
                onClick={() => go(step)}
                disabled={value >= max}
                aria-label='增加'
            >
                +
            </button>
        </div>
    )
}

interface SliderProps {
    value: number
    onChange: (value: number) => void
    min: number
    max: number
    step?: number
    /** What the value is called at the end of the slider. */
    format: (value: number) => string
}

export function Slider({ value, onChange, min, max, step = 1, format }: SliderProps) {
    const styles = useSettingsStyles()
    const labelId = useLabelId()
    const [draft, setDraft] = useState<number>()
    const shown = draft ?? value
    const settle = () => {
        if (draft !== undefined && draft !== value) onChange(draft)
        setDraft(undefined)
    }
    return (
        <>
            <input
                type='range'
                className={styles.slider}
                style={{ '--at': `${((shown - min) / (max - min)) * 100}%` } as CSSProperties}
                min={min}
                max={max}
                step={step}
                value={shown}
                onChange={(event) => setDraft(Number(event.target.value))}
                // Saved when it is let go of, not at every step on the way.
                onPointerUp={settle}
                onKeyUp={settle}
                onBlur={settle}
                aria-labelledby={labelId}
                aria-valuetext={format(shown)}
            />
            <span className={styles.stepValue}>{format(shown)}</span>
        </>
    )
}

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
    children?: ReactNode
    look?: 'plain' | 'strong' | 'danger' | 'bare'
    icon?: IconName
    isBusy?: boolean
}

export function Button({ look = 'plain', icon, isBusy, className = '', children, ...props }: ButtonProps) {
    const styles = useSettingsStyles()
    const looks = {
        plain: '',
        strong: styles.buttonStrong,
        danger: styles.buttonDanger,
        bare: styles.buttonBare,
    }
    return (
        <button type='button' className={`${styles.button} ${looks[look]} ${className}`} {...props}>
            {isBusy ? (
                <Icon name='loading' size={13} className={styles.spin} />
            ) : (
                icon && <Icon name={icon} size={13} />
            )}
            {children}
        </button>
    )
}

interface TagsProps {
    values: string[]
    onChange: (values: string[]) => void
    placeholder: string
}

/** A short list, typed in one after the other. */
export function Tags({ values, onChange, placeholder }: TagsProps) {
    const styles = useSettingsStyles()
    const labelId = useLabelId()
    const [text, setText] = useState('')
    const add = () => {
        const added = text
            .split(/[\s,，;；]+/)
            .filter(Boolean)
            .filter((it) => !values.some((value) => value.toLowerCase() === it.toLowerCase()))
        setText('')
        if (added.length > 0) onChange([...values, ...added])
    }
    return (
        <div className={styles.tags}>
            {values.map((value) => (
                <span key={value} className={styles.tag}>
                    {value}
                    <button
                        type='button'
                        className={styles.tagRemove}
                        onClick={() => onChange(values.filter((it) => it !== value))}
                        title='移除'
                        aria-label={`移除 ${value}`}
                    >
                        <Icon name='close' size={11} />
                    </button>
                </span>
            ))}
            <input
                className={`${styles.field} ${styles.tagInput}`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) add()
                    if (event.key === 'Backspace' && !text) onChange(values.slice(0, -1))
                }}
                onBlur={add}
                placeholder={placeholder}
                aria-labelledby={labelId}
                spellCheck={false}
            />
        </div>
    )
}

export function Caps({ keys }: { keys: string[] }) {
    const styles = useSettingsStyles()
    return (
        <span className={styles.caps}>
            {keys.map((key) => (
                <kbd key={key} className={styles.cap}>
                    {key}
                </kbd>
            ))}
        </span>
    )
}
