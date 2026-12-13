import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import { createUseStyles } from 'react-jss'
import { useTheme } from '@/common/hooks/useTheme'
import { IThemedStyleProps } from '@/common/types'
import { commands } from '../bindings'
import { accentVariables, DEFAULT_ACCENT_PALETTE, samePalette } from '@/common/systemAccent'
import { DEFAULT_MOTION_SPEED, motionSpeedOf } from '@/common/motionSpeed'

// The orb, drawn the way Windows 11 draws its own controls: a small neutral
// disc carrying the translate mark in the system's own type (Segoe UI
// Variable and Microsoft YaHei UI): an A low on the left in neutral ink, a 文
// high on the right in the Windows accent colour, and two arcing arrows
// between them, one each way. On hover it fills with that accent like a
// WinUI accent button. It
// sits centred in a larger transparent window so its shadow and motion never
// meet the window's edge. Rust drives every state:
// - `thumb-shown` { fromX, fromY, speed }: enter, sliding out from the
//   cursor; every enter / leave / open duration is divided by `speed`
// - `thumb-hover` boolean: the cursor is over the disc (the window only
//   takes clicks then, so CSS :hover would stick when it stops)
// - `thumb-hide`: fade away; Rust hides the window after ORB_FADE
// - `thumb-open`: clicked, bloom into the popup; Rust hides it after ORB_BLOOM

const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'
const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
/** Fluent's decelerate curve, at its "normal" 167ms, for state changes. */
const FLUENT_EASE = 'cubic-bezier(0, 0, 0, 1)'
const FLUENT_NORMAL = '167ms'
const DISC = 32

/** A duration at the user's motion speed (`--nt-speed`, set on the stage). */
const paced = (ms: number) => `calc(${ms}ms / var(--nt-speed, ${DEFAULT_MOTION_SPEED}))`

type Phase = 'enter' | 'leave' | 'open'

interface ShownPayload {
    fromX?: number
    fromY?: number
    speed?: number
}

const useStyles = createUseStyles({
    '@keyframes discIn': {
        '0%': {
            opacity: 0,
            transform: 'translate(var(--from-x), var(--from-y)) scale(0.35)',
        },
        '45%': {
            opacity: 1,
        },
        '100%': {
            opacity: 1,
            transform: 'translate(0, 0) scale(1)',
        },
    },
    '@keyframes glyphIn': {
        '0%': {
            opacity: 0,
            transform: 'scale(0.6)',
        },
        '100%': {
            opacity: 1,
            transform: 'scale(1)',
        },
    },
    '@keyframes ringPing': {
        '0%': {
            opacity: 0.45,
            transform: 'scale(1)',
        },
        '100%': {
            opacity: 0,
            transform: 'scale(1.7)',
        },
    },
    '@keyframes discOut': {
        '0%': {
            opacity: 1,
            transform: 'scale(1)',
        },
        '100%': {
            opacity: 0,
            transform: 'scale(0.72)',
        },
    },
    '@keyframes discBloom': {
        '0%': {
            opacity: 1,
            transform: 'scale(1)',
        },
        '30%': {
            opacity: 1,
            transform: 'scale(1.16)',
        },
        '100%': {
            opacity: 0,
            transform: 'scale(1.7)',
        },
    },
    '@keyframes glyphAway': {
        '0%': {
            opacity: 1,
            transform: 'scale(1)',
        },
        '100%': {
            opacity: 0,
            transform: 'scale(0.6)',
        },
    },
    'stage': {
        width: '100vw',
        height: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        overflow: 'hidden',
        userSelect: 'none',
    },
    // Carries the enter / leave / open motion, so the disc's own hover and
    // press transforms never fight an animation on the same element.
    'motion': {
        'position': 'relative',
        'width': `${DISC}px`,
        'height': `${DISC}px`,
        'animation': `$discIn ${paced(380)} ${SPRING} both`,
        '@media (prefers-reduced-motion: reduce)': {
            animationDuration: '1ms',
        },
    },
    'leave': {
        animation: `$discOut ${paced(140)} ${EASE_IN} forwards`,
    },
    'open': {
        animation: `$discBloom ${paced(260)} ${EASE_OUT} forwards`,
    },
    'ring': {
        'position': 'absolute',
        'inset': 0,
        'borderRadius': '50%',
        'boxShadow': '0 0 0 1.5px var(--nt-accent)',
        'opacity': 0,
        'pointerEvents': 'none',
        'animation': `$ringPing ${paced(720)} ${EASE_OUT} ${paced(200)} both`,
        '@media (prefers-reduced-motion: reduce)': {
            display: 'none',
        },
    },
    'disc': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'position': 'relative',
            'width': '100%',
            'height': '100%',
            'borderRadius': '50%',
            'display': 'flex',
            'alignItems': 'center',
            'justifyContent': 'center',
            'cursor': 'pointer',
            // Windows 11's flyout surface and hairline stroke; neutral
            // shadows, the largest ending 13px below the disc.
            'background': isDark ? '#2c2c2c' : '#fcfcfc',
            'boxShadow': isDark
                ? '0 0 0 1px rgba(255, 255, 255, 0.0837), inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 2px 4px rgba(0, 0, 0, 0.3), 0 4px 10px -1px rgba(0, 0, 0, 0.4)'
                : '0 0 0 1px rgba(0, 0, 0, 0.0578), 0 2px 4px rgba(0, 0, 0, 0.08), 0 4px 10px -1px rgba(0, 0, 0, 0.12)',
            'transition': `transform 240ms ${SPRING}, box-shadow ${FLUENT_NORMAL} ${FLUENT_EASE}`,
            // The accent fill fades in over the surface.
            '&::before': {
                content: '""',
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background: 'var(--nt-accent)',
                opacity: 0,
                transition: `opacity ${FLUENT_NORMAL} ${FLUENT_EASE}`,
            },
            '&:active': {
                transform: 'scale(0.94)',
                transitionDuration: '90ms',
            },
            // Pressed, like WinUI's AccentFillColorTertiary.
            '&:active::before': {
                opacity: 0.86,
            },
        }
    },
    'discHot': (props: IThemedStyleProps) => ({
        'transform': 'scale(1.04)',
        'boxShadow':
            props.themeType === 'dark'
                ? '0 0 0 1px rgba(255, 255, 255, 0.1), 0 2px 4px rgba(0, 0, 0, 0.34), 0 6px 12px -2px rgba(0, 0, 0, 0.46)'
                : '0 0 0 1px rgba(0, 0, 0, 0.08), 0 2px 4px rgba(0, 0, 0, 0.1), 0 6px 12px -2px rgba(0, 0, 0, 0.18)',
        '&::before': {
            opacity: 1,
        },
    }),
    // The mark fills the disc: one 32px box over it, both letters placed by
    // their ink (measured from the fonts), the whole centred.
    'glyph': {
        'position': 'absolute',
        'inset': 0,
        'zIndex': 1,
        'display': 'block',
        'overflow': 'visible',
        'pointerEvents': 'none',
        'textRendering': 'geometricPrecision',
        'animation': `$glyphIn ${paced(320)} ${EASE_OUT} ${paced(90)} both`,
        '@media (prefers-reduced-motion: reduce)': {
            animation: 'none',
        },
        '& text': {
            transition: `fill ${FLUENT_NORMAL} ${FLUENT_EASE}`,
        },
        '& path': {
            transition: `stroke ${FLUENT_NORMAL} ${FLUENT_EASE}`,
        },
    },
    // The arrows: a quarter circle each way round the centre, lighter than
    // the letters so the letters lead.
    'arrows': {
        fill: 'none',
        stroke: 'var(--orb-arrow)',
        strokeWidth: 1.25,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
    },
    'latin': {
        fill: 'var(--orb-ink)',
        fontFamily: '"Segoe UI Variable Display", "Segoe UI", sans-serif',
        fontWeight: 600,
        // The Display cut at any size, the one the ink was measured from.
        fontVariationSettings: '"opsz" 36',
    },
    'han': {
        fill: 'var(--nt-accent)',
        fontFamily: '"Microsoft YaHei UI", "Microsoft YaHei", sans-serif',
        fontWeight: 700,
    },
    'glyphAway': {
        animation: `$glyphAway ${paced(160)} ${EASE_IN} forwards`,
    },
    'glyphHot': {
        '& text': {
            fill: 'var(--nt-on-accent)',
        },
        '& path': {
            stroke: 'var(--nt-on-accent)',
            strokeOpacity: 0.8,
        },
    },
})

export function ThumbWindow() {
    const { theme, themeType } = useTheme()
    const styles = useStyles({ theme, themeType })
    const [tick, setTick] = useState(0)
    const [phase, setPhase] = useState<Phase>('enter')
    const [hover, setHover] = useState(false)
    const [from, setFrom] = useState({ x: 1, y: 1 })
    const [accent, setAccent] = useState(DEFAULT_ACCENT_PALETTE)
    const [speed, setSpeed] = useState(DEFAULT_MOTION_SPEED)

    // Read on every show, so a new accent colour applies without a restart.
    const refreshAccent = useCallback(() => {
        commands
            .getSystemAccent()
            .then((next) => setAccent((current) => (samePalette(current, next) ? current : next)))
            .catch(() => undefined)
    }, [])
    useEffect(refreshAccent, [refreshAccent])

    useEffect(() => {
        document.documentElement.style.background = 'transparent'
        document.body.style.background = 'transparent'
        document.body.style.margin = '0'
        document.body.style.minHeight = '0'
        document.body.style.overflow = 'hidden'
    }, [])

    useEffect(() => {
        let disposed = false
        const stops: UnlistenFn[] = []
        ;(async () => {
            const all = await Promise.all([
                listen('thumb-shown', (event: Event<ShownPayload | null>) => {
                    // fromX/fromY point from the orb back to the cursor: it
                    // slides out of the selection's end.
                    setFrom({ x: event.payload?.fromX ?? 1, y: event.payload?.fromY ?? 1 })
                    setSpeed(motionSpeedOf(event.payload?.speed))
                    setHover(false)
                    setPhase('enter')
                    setTick((n) => n + 1)
                    refreshAccent()
                }),
                listen('thumb-hover', (event: Event<boolean>) => {
                    setHover(Boolean(event.payload))
                }),
                listen('thumb-hide', () => {
                    setPhase('leave')
                }),
                listen('thumb-open', () => {
                    setPhase('open')
                }),
            ])
            if (disposed) {
                all.forEach((stop) => stop())
                return
            }
            stops.push(...all)
        })()
        return () => {
            disposed = true
            stops.forEach((stop) => stop())
        }
    }, [refreshAccent])

    // Opening keeps the filled look the click started from.
    const hot = hover || phase === 'open'
    const motionClass = [styles.motion, phase === 'leave' ? styles.leave : '', phase === 'open' ? styles.open : '']
        .filter(Boolean)
        .join(' ')
    const motionStyle = {
        '--from-x': `${from.x * 7}px`,
        '--from-y': `${from.y * 7}px`,
    } as CSSProperties
    const isDark = themeType === 'dark'
    const stageStyle = {
        ...accentVariables(accent, isDark),
        // The A's ink: WinUI's primary text colour, a little softer.
        '--orb-ink': isDark ? 'rgba(255, 255, 255, 0.82)' : '#4d4d4d',
        '--orb-arrow': isDark ? 'rgba(255, 255, 255, 0.5)' : '#8a8a8a',
        '--nt-speed': speed,
    } as CSSProperties

    return (
        <div className={styles.stage} style={stageStyle}>
            <div key={tick} className={motionClass} style={motionStyle}>
                {phase === 'enter' && <span className={styles.ring} />}
                <div className={`${styles.disc} ${hot ? styles.discHot : ''}`} role='button' aria-label='翻译所选文字'>
                    <svg
                        className={`${styles.glyph} ${hot ? styles.glyphHot : ''} ${
                            phase !== 'enter' ? styles.glyphAway : ''
                        }`}
                        width={DISC}
                        height={DISC}
                        viewBox={`0 0 ${DISC} ${DISC}`}
                        aria-hidden='true'
                    >
                        {/* Ink boxes: A 5.4-14.5 x 16.6-26.4, 文 16.2-26.6 x 5.0-15.4 */}
                        <text className={styles.latin} x='5.29' y='26.4' fontSize='14'>
                            A
                        </text>
                        <text className={styles.han} x='16.03' y='13.96' fontSize='10.75'>
                            文
                        </text>
                        {/* Radius 8.6 round the centre: 184° to 254° towards 文, 4° to 74° towards A */}
                        <path
                            className={styles.arrows}
                            d='M7.42 15.4A8.6 8.6 0 0 1 13.63 7.73M12.46 9.84L13.63 7.73L11.53 6.57M24.58 16.6A8.6 8.6 0 0 1 18.37 24.27M19.54 22.16L18.37 24.27L20.47 25.43'
                        />
                    </svg>
                </div>
            </div>
        </div>
    )
}
