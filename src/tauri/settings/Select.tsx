import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDismiss } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import { useLabelId } from './controls'
import { zoomOf } from './geometry'
import { normalize } from './search'
import { useSettingsStyles } from './styles'

export interface Option<T extends string = string> {
    value: T
    label: string
    icon?: ReactNode
    note?: string
    /** Other words to find it by. */
    keywords?: string
}

interface SelectProps<T extends string> {
    value: T | undefined
    options: Option<T>[]
    onChange: (value: T) => void
    /** What the button says when `value` is none of the options. */
    fallback?: string
    /** A field to search the options in; by default when there are many. */
    isSearchable?: boolean
    searchPlaceholder?: string
    /** Offers what was typed as a value of its own. */
    custom?: (query: string) => Option<T> | undefined
    onOpen?: () => void
    /** Stands in for the options, or goes below them. */
    message?: ReactNode
    note?: ReactNode
    isBusy?: boolean
    /** As wide as its value instead of as wide as the others. */
    isAuto?: boolean
    disabled?: boolean
    label?: string
}

const GAP = 5
const MARGIN = 10
const MAX_HEIGHT = 340
const MIN_WIDTH = 168

interface Place {
    left: number
    width: number
    maxHeight: number
    top?: number
    bottom?: number
}

/** Below the button, or above it where there is more room; always inside the window. */
export function placeOptions(
    button: { left: number; top: number; right: number; bottom: number },
    view: { width: number; height: number }
): Place {
    const width = Math.min(Math.max(button.right - button.left, MIN_WIDTH), view.width - 2 * MARGIN)
    const left = Math.min(Math.max(button.right - width, MARGIN), view.width - MARGIN - width)
    const below = view.height - button.bottom - GAP - MARGIN
    const above = button.top - GAP - MARGIN
    return below >= Math.min(MAX_HEIGHT, 240) || below >= above
        ? { left, width, top: button.bottom + GAP, maxHeight: Math.min(MAX_HEIGHT, below) }
        : { left, width, bottom: view.height - button.top + GAP, maxHeight: Math.min(MAX_HEIGHT, above) }
}

export function filterOptions<T extends string>(options: Option<T>[], query: string): Option<T>[] {
    const wanted = normalize(query)
    if (!wanted) return options
    return options.filter(({ value, label, keywords = '' }) =>
        [label, value, keywords].some((text) => normalize(text).includes(wanted))
    )
}

export function Select<T extends string>(props: SelectProps<T>) {
    const { value, options, onChange, fallback, custom, onOpen, message, note, isBusy, isAuto, disabled, label } = props
    const { isSearchable = options.length > 12 || custom !== undefined, searchPlaceholder = '搜索' } = props
    const styles = useSettingsStyles()
    const labelId = useLabelId()
    const listId = useId()
    const host = useRef<HTMLDivElement>(null)
    const list = useRef<HTMLDivElement>(null)
    const button = useRef<HTMLButtonElement>(null)
    const [place, setPlace] = useState<Place>()
    const isOpen = place !== undefined
    const [query, setQuery] = useState('')
    const [active, setActive] = useState(0)

    const shown = useMemo(() => {
        const found = filterOptions(options, query)
        const own = query.trim() ? custom?.(query.trim()) : undefined
        return own ? [...found, own] : found
        // `custom` is a new function every time and says the same thing.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [options, query])

    const close = (isRefocusing = true) => {
        setPlace(undefined)
        setQuery('')
        if (isRefocusing) button.current?.focus({ preventScroll: true })
    }
    useDismiss(host, isOpen, () => close(false))

    const open = () => {
        if (!button.current) return
        const zoom = zoomOf(button.current)
        const { left, top, right, bottom } = button.current.getBoundingClientRect()
        setPlace(
            placeOptions(
                { left: left / zoom, top: top / zoom, right: right / zoom, bottom: bottom / zoom },
                { width: window.innerWidth / zoom, height: window.innerHeight / zoom }
            )
        )
        setActive(
            Math.max(
                0,
                options.findIndex((it) => it.value === value)
            )
        )
        onOpen?.()
    }

    // It is placed once: what moves the button away closes it.
    useEffect(() => {
        if (!isOpen) return
        const onScroll = (event: Event) => {
            if (!host.current?.contains(event.target as Node)) close(false)
        }
        const onResize = () => close(false)
        document.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onResize)
        return () => {
            document.removeEventListener('scroll', onScroll, true)
            window.removeEventListener('resize', onResize)
        }
    }, [isOpen])

    // Options that come in later put the current one somewhere else.
    useEffect(() => {
        if (!isOpen || query) return
        const at = options.findIndex((it) => it.value === value)
        if (at >= 0) setActive(at)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [options])

    useLayoutEffect(() => {
        if (!isOpen) return
        const element = list.current?.querySelector<HTMLElement>(`[data-at="${active}"]`)
        element?.scrollIntoView({ block: 'nearest' })
    }, [isOpen, active, shown])

    const pick = (option: Option<T> | undefined) => {
        if (!option) return
        close()
        if (option.value !== value) onChange(option.value)
    }

    const onKeyDown = (event: React.KeyboardEvent) => {
        if (event.nativeEvent.isComposing) return
        if (!isOpen) {
            if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
                event.preventDefault()
                open()
            }
            return
        }
        const last = shown.length - 1
        const moves: Record<string, number> = {
            ArrowDown: active >= last ? 0 : active + 1,
            ArrowUp: active <= 0 ? last : active - 1,
            PageDown: Math.min(last, active + 8),
            PageUp: Math.max(0, active - 8),
        }
        if (event.key in moves) {
            event.preventDefault()
            setActive(moves[event.key])
        } else if (event.key === 'Enter') {
            event.preventDefault()
            pick(shown[active])
        } else if (event.key === 'Tab') {
            close()
        }
    }

    const current = options.find((it) => it.value === value)
    const text = current?.label ?? fallback ?? value
    return (
        <div ref={host} className={styles.selectHost} onKeyDown={onKeyDown}>
            <button
                ref={button}
                type='button'
                role='combobox'
                className={`${styles.select} ${isAuto ? styles.selectAuto : ''} ${isOpen ? styles.selectOpen : ''}`}
                onClick={() => (isOpen ? close() : open())}
                disabled={disabled}
                aria-haspopup='listbox'
                aria-expanded={isOpen}
                aria-controls={isOpen ? listId : undefined}
                aria-label={label}
                aria-labelledby={label ? undefined : labelId}
                title={text}
            >
                {current?.icon && <span className={styles.glyph}>{current.icon}</span>}
                <span className={`${styles.selectValue} ${text ? '' : styles.selectEmpty}`}>{text || '请选择'}</span>
                <Icon name='chevron' size={12} />
            </button>
            {place && (
                <div
                    className={`${styles.options} ${place.bottom === undefined ? '' : styles.optionsAbove}`}
                    style={place}
                >
                    {isSearchable && (
                        <div className={styles.optionsSearch}>
                            <Icon name='search' size={13} />
                            <input
                                autoFocus
                                value={query}
                                onChange={(event) => {
                                    setQuery(event.target.value)
                                    setActive(0)
                                }}
                                placeholder={searchPlaceholder}
                                aria-label={searchPlaceholder}
                                aria-controls={listId}
                                aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
                                spellCheck={false}
                            />
                        </div>
                    )}
                    <div ref={list} id={listId} className={styles.optionList} role='listbox'>
                        {shown.map((option, at) => (
                            <div
                                key={option.value}
                                id={`${listId}-${at}`}
                                data-at={at}
                                role='option'
                                aria-selected={option.value === value}
                                className={[
                                    styles.option,
                                    at === active ? styles.optionActive : '',
                                    option.value === value ? styles.optionOn : '',
                                ].join(' ')}
                                onMouseMove={() => setActive(at)}
                                // The focus stays where it is.
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => pick(option)}
                            >
                                {option.icon && <span className={styles.glyph}>{option.icon}</span>}
                                <span className={styles.optionLabel}>{option.label}</span>
                                {option.note && <span className={styles.optionNote}>{option.note}</span>}
                                {option.value === value && <Icon name='check' size={13} weight={2.4} />}
                            </div>
                        ))}
                        {isBusy && (
                            <div className={styles.optionsEmpty}>
                                <Icon name='loading' size={13} className={styles.spin} />
                                正在获取…
                            </div>
                        )}
                        {!isBusy && message && <div className={styles.optionsEmpty}>{message}</div>}
                        {!isBusy && !message && shown.length === 0 && (
                            <div className={styles.optionsEmpty}>没有符合的</div>
                        )}
                    </div>
                    {note && <div className={styles.optionsNote}>{note}</div>}
                </div>
            )}
        </div>
    )
}
