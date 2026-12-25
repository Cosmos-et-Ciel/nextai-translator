import type { ReactNode } from 'react'

/** Line icons on a 24px grid, drawn in the text colour. */
const PATHS = {
    translate: (
        <>
            <path d='m5 8 6 6' />
            <path d='m4 14 6-6 2-3' />
            <path d='M2 5h12' />
            <path d='M7 2h1' />
            <path d='m22 22-5-10-5 10' />
            <path d='M14 18h6' />
        </>
    ),
    polishing: (
        <>
            <path d='M12 20h9' />
            <path d='M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z' />
        </>
    ),
    summarize: (
        <>
            <path d='M4 6h16' />
            <path d='M4 12h11' />
            <path d='M4 18h13' />
        </>
    ),
    analyze: (
        <>
            <path d='M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5' />
            <path d='M9 18h6' />
            <path d='M10 22h4' />
        </>
    ),
    source: (
        <>
            <path d='M17 5H3' />
            <path d='M21 12H8' />
            <path d='M21 19H8' />
            <path d='M3 12v7' />
        </>
    ),
    arrow: (
        <>
            <path d='M5 12h14' />
            <path d='m13 6 6 6-6 6' />
        </>
    ),
    chevron: <path d='m6 9 6 6 6-6' />,
    close: (
        <>
            <path d='M18 6 6 18' />
            <path d='m6 6 12 12' />
        </>
    ),
    copy: (
        <>
            <rect x='9' y='9' width='13' height='13' rx='2' />
            <path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' />
        </>
    ),
    check: <path d='M20 6 9 17l-5-5' />,
    replace: (
        <>
            <path d='m17 1 4 4-4 4' />
            <path d='M3 11V9a4 4 0 0 1 4-4h14' />
            <path d='m7 23-4-4 4-4' />
            <path d='M21 13v2a4 4 0 0 1-4 4H3' />
        </>
    ),
    stop: <rect x='6' y='6' width='12' height='12' rx='2.5' fill='currentColor' stroke='none' />,
    retry: (
        <>
            <path d='M21 12a9 9 0 1 1-2.64-6.36' />
            <path d='M21 3v6h-6' />
        </>
    ),
    loading: <path d='M21 12a9 9 0 1 1-6.2-8.56' />,
    pin: (
        <>
            <path d='M12 17v5' fill='none' />
            <path d='M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' />
        </>
    ),
    expand: (
        <>
            <path d='M7 17 17 7' />
            <path d='M8 7h9v9' />
        </>
    ),
    star: <path d='m12 2.8 2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.34l-5.7 2.99 1.09-6.34L2.78 9.5l6.37-.93z' />,
    spark: (
        <path d='m12 2.5 2.3 6.6 6.7 2.4-6.7 2.4-2.3 6.6-2.3-6.6L3 11.5l6.7-2.4z' fill='currentColor' stroke='none' />
    ),
    alert: (
        <>
            <path d='M12 7v6' />
            <path d='M12 16.9v.1' />
        </>
    ),
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

interface IconProps {
    name: IconName
    size?: number
    weight?: number
    filled?: boolean
    className?: string
}

export function Icon({ name, size = 14, weight = 1.9, filled = false, className }: IconProps) {
    return (
        <svg
            className={className}
            width={size}
            height={size}
            viewBox='0 0 24 24'
            fill={filled ? 'currentColor' : 'none'}
            stroke='currentColor'
            strokeWidth={weight}
            strokeLinecap='round'
            strokeLinejoin='round'
            aria-hidden='true'
        >
            {PATHS[name]}
        </svg>
    )
}
