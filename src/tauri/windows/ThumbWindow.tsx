import { useEffect, useState, type CSSProperties } from 'react'
import { listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import { createUseStyles } from 'react-jss'
import { useTheme } from '@/common/hooks/useTheme'
import { IThemedStyleProps } from '@/common/types'

// The orb: a small disc with a translate mark (a Latin "A" behind a CJK
// "文"), centred in a larger transparent window so its shadow and motion
// never meet the window's edge. Rust drives every state:
// - `thumb-shown` { fromX, fromY }: enter, sliding out from the cursor
// - `thumb-hover` boolean: the cursor is over the disc (the window only
//   takes clicks then, so CSS :hover would stick when it stops)
// - `thumb-hide`: fade away; Rust hides the window after ORB_FADE
// - `thumb-open`: clicked, bloom into the popup; Rust hides it after ORB_BLOOM

const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'
const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
const DISC = 32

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
            transform: 'scale(0.55) rotate(-14deg)',
        },
        '100%': {
            opacity: 1,
            transform: 'scale(1) rotate(0deg)',
        },
    },
    '@keyframes ringPing': {
        '0%': {
            opacity: 0.6,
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
        'boxShadow': '0 0 0 1.5px rgba(99, 102, 241, 0.55)',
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
            'background': isDark
                ? 'linear-gradient(180deg, #2C2E3B 0%, #1F2029 100%)'
                : 'linear-gradient(180deg, #FFFFFF 0%, #F5F6FA 100%)',
            // Hairline ring, contact shadow, soft ambient shadow: the
            // largest reaches 14px below the disc, well inside the window.
            'boxShadow': isDark
                ? '0 0 0 0.5px rgba(255, 255, 255, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.07), 0 1px 2px rgba(0, 0, 0, 0.38), 0 4px 12px -2px rgba(0, 0, 0, 0.5)'
                : '0 0 0 0.5px rgba(15, 23, 42, 0.12), 0 1px 2px rgba(15, 23, 42, 0.08), 0 4px 12px -2px rgba(15, 23, 42, 0.16)',
            'transition': `transform 240ms ${SPRING}, box-shadow 220ms ease`,
            // The hover fill cross-fades in (gradients do not interpolate).
            '&::before': {
                content: '""',
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background: 'linear-gradient(145deg, #7479F7 0%, #5B4FE9 52%, #7C4DEB 100%)',
                opacity: 0,
                transition: 'opacity 200ms ease',
            },
            '&:active': {
                transform: 'scale(0.92)',
                transitionDuration: '90ms',
            },
        }
    },
    'discHot': (props: IThemedStyleProps) => ({
        'transform': 'translateY(-1px) scale(1.08)',
        'boxShadow':
            props.themeType === 'dark'
                ? '0 0 0 0.5px rgba(165, 180, 252, 0.45), 0 2px 4px rgba(0, 0, 0, 0.35), 0 6px 14px -3px rgba(99, 102, 241, 0.55)'
                : '0 0 0 0.5px rgba(79, 70, 229, 0.45), 0 2px 4px rgba(79, 70, 229, 0.18), 0 6px 14px -3px rgba(79, 70, 229, 0.42)',
        '&::before': {
            opacity: 1,
        },
    }),
    'glyph': {
        'position': 'relative',
        'zIndex': 1,
        'display': 'block',
        'pointerEvents': 'none',
        'animation': `$glyphIn 320ms ${EASE_OUT} 90ms both`,
        '@media (prefers-reduced-motion: reduce)': {
            animation: 'none',
        },
    },
    'glyphAway': {
        animation: `$glyphAway 160ms ${EASE_IN} forwards`,
    },
    'latin': (props: IThemedStyleProps) => ({
        stroke: props.themeType === 'dark' ? '#8F96AA' : '#7D869B',
        transition: 'stroke 200ms ease',
    }),
    'han': (props: IThemedStyleProps) => ({
        stroke: props.themeType === 'dark' ? '#A5B4FC' : '#4F46E5',
        transition: 'stroke 200ms ease',
    }),
    'latinHot': {
        stroke: 'rgba(255, 255, 255, 0.72) !important',
    },
    'hanHot': {
        stroke: '#FFFFFF !important',
    },
})

export function ThumbWindow() {
    const { theme, themeType } = useTheme()
    const styles = useStyles({ theme, themeType })
    const [tick, setTick] = useState(0)
    const [phase, setPhase] = useState<Phase>('enter')
    const [hover, setHover] = useState(false)
    const [from, setFrom] = useState({ x: 1, y: 1 })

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
    }, [])

    // Opening keeps the filled look the click started from.
    const hot = hover || phase === 'open'
    const motionClass = [styles.motion, phase === 'leave' ? styles.leave : '', phase === 'open' ? styles.open : '']
        .filter(Boolean)
        .join(' ')
    const motionStyle = {
        '--from-x': `${from.x * 7}px`,
        '--from-y': `${from.y * 7}px`,
    } as CSSProperties

    return (
        <div className={styles.stage}>
            <div key={tick} className={motionClass} style={motionStyle}>
                {phase === 'enter' && <span className={styles.ring} />}
                <div className={`${styles.disc} ${hot ? styles.discHot : ''}`} role='button' aria-label='翻译所选文字'>
                    <svg
                        className={`${styles.glyph} ${phase !== 'enter' ? styles.glyphAway : ''}`}
                        width='20'
                        height='20'
                        viewBox='0 0 20 20'
                        fill='none'
                        strokeWidth='1.7'
                        strokeLinecap='round'
                        strokeLinejoin='round'
                    >
                        {/* "A": the source language */}
                        <path
                            className={`${styles.latin} ${hot ? styles.latinHot : ''}`}
                            d='M2 12.6L5.6 3.2L9.2 12.6M3.3 9.5H7.9'
                        />
                        {/* "文": the translation */}
                        <path
                            className={`${styles.han} ${hot ? styles.hanHot : ''}`}
                            d='M14.1 6.4V7.9M10.4 8.9H17.9M16.4 9.1C15.5 12.9 13.5 15.5 10.4 17M12 9.1C13.1 12.8 15.1 15.4 18.2 16.9'
                        />
                    </svg>
                </div>
            </div>
        </div>
    )
}
