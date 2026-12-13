import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import { createUseStyles } from 'react-jss'
import { useTheme } from '@/common/hooks/useTheme'
import { IThemedStyleProps } from '@/common/types'
import { commands, type SystemAccent } from '../bindings'

// The orb, drawn the way Windows 11 draws its own controls: a small neutral
// disc carrying the system's "Characters" glyph (A字, from Segoe Fluent
// Icons) in the Windows accent colour, which fills with that accent on hover
// like a WinUI accent button. It sits centred in a larger transparent window
// so its shadow and motion never meet the window's edge. Rust drives every
// state:
// - `thumb-shown` { fromX, fromY }: enter, sliding out from the cursor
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
/** "Characters" in Segoe Fluent Icons (Segoe MDL2 Assets has it too). */
const GLYPH = '\uE8C1'
/** Windows 11's default blue, until the system's own accent arrives. */
const DEFAULT_ACCENT: SystemAccent = { light: '#0067c0', dark: '#4cc2ff' }

type Phase = 'enter' | 'leave' | 'open'

interface ShownPayload {
    fromX?: number
    fromY?: number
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
        'animation': `$discIn 380ms ${SPRING} both`,
        '@media (prefers-reduced-motion: reduce)': {
            animationDuration: '1ms',
        },
    },
    'leave': {
        animation: `$discOut 140ms ${EASE_IN} forwards`,
    },
    'open': {
        animation: `$discBloom 260ms ${EASE_OUT} forwards`,
    },
    'ring': {
        'position': 'absolute',
        'inset': 0,
        'borderRadius': '50%',
        'boxShadow': '0 0 0 1.5px var(--accent)',
        'opacity': 0,
        'pointerEvents': 'none',
        'animation': `$ringPing 720ms ${EASE_OUT} 200ms both`,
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
                background: 'var(--accent)',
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
    'glyph': {
        'position': 'relative',
        'zIndex': 1,
        'display': 'block',
        'width': '16px',
        'height': '16px',
        'fontFamily': '"Segoe Fluent Icons", "Segoe MDL2 Assets"',
        'fontSize': '16px',
        'fontStyle': 'normal',
        'fontWeight': 'normal',
        'lineHeight': '16px',
        'textAlign': 'center',
        'color': 'var(--accent)',
        'WebkitFontSmoothing': 'antialiased',
        'pointerEvents': 'none',
        'transition': `color ${FLUENT_NORMAL} ${FLUENT_EASE}`,
        'animation': `$glyphIn 320ms ${EASE_OUT} 90ms both`,
        '@media (prefers-reduced-motion: reduce)': {
            animation: 'none',
        },
    },
    'glyphAway': {
        animation: `$glyphAway 160ms ${EASE_IN} forwards`,
    },
    'glyphHot': {
        color: 'var(--on-accent)',
    },
})

export function ThumbWindow() {
    const { theme, themeType } = useTheme()
    const styles = useStyles({ theme, themeType })
    const [tick, setTick] = useState(0)
    const [phase, setPhase] = useState<Phase>('enter')
    const [hover, setHover] = useState(false)
    const [from, setFrom] = useState({ x: 1, y: 1 })
    const [accent, setAccent] = useState(DEFAULT_ACCENT)

    // Read on every show, so a new accent colour applies without a restart.
    const refreshAccent = useCallback(() => {
        commands
            .getSystemAccent()
            .then((next) =>
                setAccent((current) => (current.light === next.light && current.dark === next.dark ? current : next))
            )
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
    // WinUI's TextOnAccentFillColorPrimary: white on the dark accent shade,
    // black on the light one.
    const stageStyle = {
        '--accent': isDark ? accent.dark : accent.light,
        '--on-accent': isDark ? '#000000' : '#ffffff',
    } as CSSProperties

    return (
        <div className={styles.stage} style={stageStyle}>
            <div key={tick} className={motionClass} style={motionStyle}>
                {phase === 'enter' && <span className={styles.ring} />}
                <div className={`${styles.disc} ${hot ? styles.discHot : ''}`} role='button' aria-label='翻译所选文字'>
                    <span
                        className={`${styles.glyph} ${hot ? styles.glyphHot : ''} ${
                            phase !== 'enter' ? styles.glyphAway : ''
                        }`}
                        aria-hidden='true'
                    >
                        {GLYPH}
                    </span>
                </div>
            </div>
        </div>
    )
}
