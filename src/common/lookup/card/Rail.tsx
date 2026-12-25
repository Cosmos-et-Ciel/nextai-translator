import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import type { CardStyles } from './styles'

export interface RailItem {
    value: string
    label: ReactNode
    title?: string
}

interface RailProps {
    items: RailItem[]
    /** Another value than the items have: none is on. */
    value: string
    onChange: (value: string) => void
    label: string
    className?: string
    styles: CardStyles
}

/** A segmented switch: a pill slides to the item that is on. */
export function Rail({ items, value, onChange, label, className = '', styles }: RailProps) {
    const buttons = useRef<Record<string, HTMLButtonElement | null>>({})
    const [thumb, setThumb] = useState<{ left: number; width: number; isMoving: boolean }>()
    // Other items around it put the one that is on somewhere else.
    const layout = items.map((item) => item.value).join('\n')
    const measured = useRef(layout)
    useLayoutEffect(() => {
        const button = buttons.current[value]
        if (!button) {
            setThumb(undefined)
            return
        }
        const { offsetLeft: left, offsetWidth: width } = button
        const isSameLayout = measured.current === layout
        measured.current = layout
        // It is there from the start, and slides from then on.
        setThumb((current) => ({ left, width, isMoving: current !== undefined && isSameLayout }))
    }, [value, layout])
    return (
        <div className={`${styles.rail} ${className}`} role='radiogroup' aria-label={label} data-no-drag=''>
            {thumb && (
                <div
                    className={`${styles.railThumb} ${thumb.isMoving ? styles.railThumbMoving : ''}`}
                    style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
                />
            )}
            {items.map((item) => (
                <button
                    key={item.value}
                    ref={(element) => {
                        buttons.current[item.value] = element
                    }}
                    type='button'
                    role='radio'
                    aria-checked={item.value === value}
                    className={`${styles.railItem} ${item.value === value ? styles.railItemOn : ''}`}
                    onClick={() => onChange(item.value)}
                    title={item.title}
                >
                    {item.label}
                </button>
            ))}
        </div>
    )
}
