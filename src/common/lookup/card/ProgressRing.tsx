const RADIUS = 9
const LENGTH = 2 * Math.PI * RADIUS

/** As large as the icons, filled up to `value` (0 to 1). */
export function ProgressRing({ value, size = 14 }: { value: number; size?: number }) {
    return (
        <svg width={size} height={size} viewBox='0 0 24 24' fill='none' strokeWidth={2.6} aria-hidden='true'>
            <circle cx='12' cy='12' r={RADIUS} stroke='currentColor' opacity={0.22} />
            <circle
                cx='12'
                cy='12'
                r={RADIUS}
                stroke='var(--nt-accent)'
                strokeLinecap='round'
                strokeDasharray={LENGTH}
                strokeDashoffset={LENGTH * (1 - value)}
                transform='rotate(-90 12 12)'
                style={{ transition: 'stroke-dashoffset 200ms linear' }}
            />
        </svg>
    )
}
