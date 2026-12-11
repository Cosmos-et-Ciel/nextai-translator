import { useEffect, useState } from 'react'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { createUseStyles } from 'react-jss'
import { useTheme } from '@/common/hooks/useTheme'
import { IThemedStyleProps } from '@/common/types'

const useStyles = createUseStyles({
    '@keyframes orbEnter': {
        '0%': {
            opacity: 0,
            transform: 'scale(0.45) translateY(3px)',
        },
        '65%': {
            opacity: 1,
            transform: 'scale(1.08) translateY(-0.5px)',
        },
        '100%': {
            opacity: 1,
            transform: 'scale(1) translateY(0)',
        },
    },
    '@keyframes orbExit': {
        '0%': {
            opacity: 1,
            transform: 'scale(1)',
        },
        '100%': {
            opacity: 0,
            transform: 'scale(0.6)',
        },
    },
    '@keyframes haloPulse': {
        '0%, 100%': {
            opacity: 0.45,
            transform: 'scale(1)',
        },
        '50%': {
            opacity: 0.85,
            transform: 'scale(1.06)',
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
    'orb': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'position': 'relative',
            'width': '28px',
            'height': '28px',
            'borderRadius': '50%',
            'display': 'flex',
            'alignItems': 'center',
            'justifyContent': 'center',
            'cursor': 'pointer',
            'background': isDark
                ? 'linear-gradient(145deg, rgba(32, 34, 44, 0.96) 0%, rgba(20, 21, 28, 0.96) 100%)'
                : 'linear-gradient(145deg, rgba(255, 255, 255, 0.98) 0%, rgba(244, 246, 255, 0.96) 100%)',
            'border': isDark ? '1px solid rgba(129, 140, 248, 0.34)' : '1px solid rgba(99, 102, 241, 0.24)',
            'boxShadow': isDark
                ? '0 4px 12px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
                : '0 4px 12px rgba(79, 70, 229, 0.18), 0 1px 3px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 1)',
            'animation': '$orbEnter 260ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
            'transition':
                'transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 180ms ease, border-color 180ms ease',
            '&:hover': {
                transform: 'scale(1.12)',
                borderColor: isDark ? 'rgba(165, 180, 252, 0.65)' : 'rgba(99, 102, 241, 0.5)',
                boxShadow: isDark
                    ? '0 6px 16px rgba(99, 102, 241, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.2)'
                    : '0 6px 16px rgba(99, 102, 241, 0.28), 0 2px 6px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 1)',
            },
            '&:active': {
                transform: 'scale(0.88)',
            },
        }
    },
    'orbLeaving': {
        animation: '$orbExit 130ms cubic-bezier(0.4, 0, 1, 1) forwards !important',
        pointerEvents: 'none',
    },
    'halo': (props: IThemedStyleProps) => ({
        position: 'absolute',
        inset: '-2px',
        borderRadius: '50%',
        pointerEvents: 'none',
        background:
            props.themeType === 'dark'
                ? 'radial-gradient(circle, rgba(99,102,241,0.22) 0%, transparent 72%)'
                : 'radial-gradient(circle, rgba(99,102,241,0.14) 0%, transparent 72%)',
        animation: '$haloPulse 2.4s ease-in-out infinite',
    }),
    'glyph': {
        position: 'relative',
        zIndex: 1,
        display: 'block',
        pointerEvents: 'none',
    },
})

export function ThumbWindow() {
    const { theme, themeType } = useTheme()
    const styles = useStyles({ theme, themeType })
    const [tick, setTick] = useState(0)
    // Rust asks for the exit animation, then hides the window once it ends.
    const [leaving, setLeaving] = useState(false)

    useEffect(() => {
        document.documentElement.style.background = 'transparent'
        document.body.style.background = 'transparent'
        document.body.style.margin = '0'
        document.body.style.minHeight = '0'
        document.body.style.overflow = 'hidden'
    }, [])

    useEffect(() => {
        let unlisten: UnlistenFn | undefined
        ;(async () => {
            const unlistenShown = await listen('thumb-shown', () => {
                setLeaving(false)
                setTick((n) => n + 1)
            })
            const unlistenHide = await listen('thumb-hide', () => {
                setLeaving(true)
            })
            unlisten = () => {
                unlistenShown()
                unlistenHide()
            }
        })()
        return () => {
            unlisten?.()
        }
    }, [])

    const isDark = themeType === 'dark'

    return (
        <div className={styles.stage}>
            <div key={tick} className={`${styles.orb} ${leaving ? styles.orbLeaving : ''}`} title='NextAI 划词翻译'>
                <div className={styles.halo} />
                <svg className={styles.glyph} width='15' height='15' viewBox='0 0 24 24' fill='none'>
                    <defs>
                        <linearGradient id='orbGrad' x1='3' y1='3' x2='21' y2='21' gradientUnits='userSpaceOnUse'>
                            <stop offset='0%' stopColor={isDark ? '#A5B4FC' : '#4F46E5'} />
                            <stop offset='55%' stopColor={isDark ? '#C084FC' : '#7C3AED'} />
                            <stop offset='100%' stopColor={isDark ? '#67E8F9' : '#0EA5E9'} />
                        </linearGradient>
                    </defs>
                    <path
                        d='M12 2.5L14.3 9.1L21 11.5L14.3 13.9L12 20.5L9.7 13.9L3 11.5L9.7 9.1L12 2.5Z'
                        fill='url(#orbGrad)'
                    />
                    <circle cx='18.5' cy='5.5' r='1.6' fill={isDark ? '#67E8F9' : '#06B6D4'} opacity='0.9' />
                </svg>
            </div>
        </div>
    )
}
