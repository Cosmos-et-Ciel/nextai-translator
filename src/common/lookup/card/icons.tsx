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
    code: (
        <>
            <path d='m16 18 6-6-6-6' />
            <path d='m8 6-6 6 6 6' />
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
    back: <path d='m15 18-6-6 6-6' />,
    forward: <path d='m9 18 6-6-6-6' />,
    more: (
        <>
            <circle cx='5' cy='12' r='1' />
            <circle cx='12' cy='12' r='1' />
            <circle cx='19' cy='12' r='1' />
        </>
    ),
    swap: (
        <>
            <path d='m21 16-4 4-4-4' />
            <path d='M17 20V4' />
            <path d='m3 8 4-4 4 4' />
            <path d='M7 4v16' />
        </>
    ),
    enter: (
        <>
            <path d='M20 4v7a4 4 0 0 1-4 4H4' />
            <path d='m9 10-5 5 5 5' />
        </>
    ),
    search: (
        <>
            <circle cx='11' cy='11' r='7.5' />
            <path d='m21 21-4.6-4.6' />
        </>
    ),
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
    popup: (
        <>
            <path d='M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4' />
            <rect x='12' y='13' width='10' height='7' rx='2' />
        </>
    ),
    insert: (
        <>
            <path d='M12 20h-1a2 2 0 0 1-2-2 2 2 0 0 1-2 2H6' />
            <path d='M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7' />
            <path d='M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1' />
            <path d='M6 4h1a2 2 0 0 1 2 2 2 2 0 0 1 2-2h1' />
            <path d='M9 6v12' />
        </>
    ),
    scan: (
        <>
            <path d='M3 7V5a2 2 0 0 1 2-2h2' />
            <path d='M17 3h2a2 2 0 0 1 2 2v2' />
            <path d='M21 17v2a2 2 0 0 1-2 2h-2' />
            <path d='M7 21H5a2 2 0 0 1-2-2v-2' />
            <path d='M7 8.5h8' />
            <path d='M7 12h10' />
            <path d='M7 15.5h6' />
        </>
    ),
    history: (
        <>
            <path d='M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' />
            <path d='M3 3v5h5' />
            <path d='M12 7v5l4 2' />
        </>
    ),
    book: (
        <>
            <path d='M12 7v14' />
            <path d='M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z' />
        </>
    ),
    settings: (
        <>
            <path d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' />
            <circle cx='12' cy='12' r='3' />
        </>
    ),
    trash: (
        <>
            <path d='M3 6h18' />
            <path d='M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' />
            <path d='M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' />
        </>
    ),
    export: (
        <>
            <path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' />
            <path d='m7 10 5 5 5-5' />
            <path d='M12 15V3' />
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
    model: (
        <path d='M9.94 15.5a2 2 0 0 0-1.44-1.44l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0l1.58 6.13a2 2 0 0 0 1.44 1.44l6.13 1.58a.5.5 0 0 1 0 .96l-6.13 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0z' />
    ),
    bolt: (
        <path d='M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z' />
    ),
    caret: (
        <>
            <path d='M17 22h-1a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4h1' />
            <path d='M7 22h1a4 4 0 0 0 4-4v-1' />
            <path d='M7 2h1a4 4 0 0 1 4 4v1' />
        </>
    ),
    palette: (
        <>
            <path d='M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z' />
            <path d='M8.5 7.5h.01M13.5 6.5h.01M17.5 10.5h.01M6.5 12.5h.01' />
        </>
    ),
    keyboard: (
        <>
            <rect x='2' y='5' width='20' height='14' rx='2.5' />
            <path d='M6 9.5h.01M10 9.5h.01M14 9.5h.01M18 9.5h.01M8 14.5h8' />
        </>
    ),
    speaker: (
        <>
            <path d='M11 4.7a.7.7 0 0 0-1.2-.5L6.41 7.59A1.4 1.4 0 0 1 5.42 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.42a1.4 1.4 0 0 1 .99.41l3.39 3.39a.7.7 0 0 0 1.2-.5z' />
            <path d='M16 9a5 5 0 0 1 0 6' />
            <path d='M19.36 18.36a9 9 0 0 0 0-12.72' />
        </>
    ),
    globe: (
        <>
            <circle cx='12' cy='12' r='10' />
            <path d='M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' />
            <path d='M2 12h20' />
        </>
    ),
    info: (
        <>
            <circle cx='12' cy='12' r='10' />
            <path d='M12 16v-4' />
            <path d='M12 8h.01' />
        </>
    ),
    plus: (
        <>
            <path d='M5 12h14' />
            <path d='M12 5v14' />
        </>
    ),
    eye: (
        <>
            <path d='M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0' />
            <circle cx='12' cy='12' r='3' />
        </>
    ),
    eyeOff: (
        <>
            <path d='M10.73 5.08a10.74 10.74 0 0 1 11.21 6.57 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.45 2.49' />
            <path d='M14.08 14.16a3 3 0 0 1-4.24-4.24' />
            <path d='M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14' />
            <path d='m2 2 20 20' />
        </>
    ),
    grip: <path d='M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01' />,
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
