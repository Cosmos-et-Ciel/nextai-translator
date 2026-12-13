import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createUseStyles } from 'react-jss'
import { Markdown } from './Markdown'
import { SpeakerIcon } from './SpeakerIcon'
import { IThemedStyleProps } from '../types'
import { useTheme } from '../hooks/useTheme'
import { useSettings } from '../hooks/useSettings'
import { DEFAULT_MOTION_SPEED, motionSpeedOf } from '../motionSpeed'
import { useTranslation } from 'react-i18next'
import { isDesktopApp, setSettings as persistSettings } from '../utils'
import { getLangConfig, LangCode } from '../lang'
import { parseResultParagraphs, type ResultLine } from './inlineResultFormat'
import { classifyInlineError } from './inlineErrors'
import { fitPopupHeight, isScrolledToBottom } from './inlineFit'
import { formatCharCount } from './inlineLongText'
import { accentVariables, DEFAULT_ACCENT_PALETTE, type AccentPalette } from '../systemAccent'

export interface MinimalModeItem {
    mode: string
    label: string
}

const MINIMAL_MODES: MinimalModeItem[] = [
    { mode: 'translate', label: '翻译' },
    { mode: 'polishing', label: '润色' },
    { mode: 'summarize', label: '总结' },
    { mode: 'analyze', label: '解释' },
]

/** Target languages offered by the language badge. */
const QUICK_TARGET_LANGS: LangCode[] = ['zh-Hans', 'zh-Hant', 'en', 'ja', 'ko', 'fr', 'de', 'es', 'ru']

function shortLangLabel(code?: LangCode): string {
    if (!code) return ''
    const map: Record<string, string> = {
        'zh-Hans': '简中',
        'zh-Hant': '繁中',
        'en': 'EN',
        'ja': '日语',
        'ko': '韩语',
        'fr': '法语',
        'de': '德语',
        'es': '西语',
        'ru': '俄语',
        'pt': '葡语',
        'it': '意语',
        'ar': '阿语',
    }
    return map[code] ?? code.toUpperCase()
}

const useStyles = createUseStyles({
    '@keyframes cardEnter': {
        '0%': {
            opacity: 0,
            transform: 'translateY(8px) scale(0.955)',
        },
        '100%': {
            opacity: 1,
            transform: 'translateY(0) scale(1)',
        },
    },
    '@keyframes cardExit': {
        '0%': {
            opacity: 1,
            transform: 'translateY(0) scale(1)',
        },
        '100%': {
            opacity: 0,
            transform: 'translateY(4px) scale(0.968)',
        },
    },
    '@keyframes auroraSlide': {
        '0%': { backgroundPosition: '0% 50%' },
        '100%': { backgroundPosition: '200% 50%' },
    },
    '@keyframes shimmerSweep': {
        '0%': { backgroundPosition: '-160% 0' },
        '100%': { backgroundPosition: '160% 0' },
    },
    '@keyframes caretGlow': {
        '0%, 100%': { opacity: 1 },
        '50%': { opacity: 0.15 },
    },
    '@keyframes textFadeIn': {
        '0%': { opacity: 0, transform: 'translateY(3px)' },
        '100%': { opacity: 1, transform: 'translateY(0)' },
    },
    '@keyframes spinOnce': {
        '0%': { transform: 'rotate(0deg)' },
        '100%': { transform: 'rotate(360deg)' },
    },
    '@keyframes auroraOnce': {
        '0%': { backgroundPosition: '0% 50%', opacity: 0 },
        '18%': { opacity: 1 },
        '80%': { opacity: 1 },
        '100%': { backgroundPosition: '200% 50%', opacity: 0 },
    },
    '@keyframes menuIn': {
        '0%': { opacity: 0, transform: 'translateY(-4px) scale(0.97)' },
        '100%': { opacity: 1, transform: 'translateY(0) scale(1)' },
    },
    '@keyframes menuUp': {
        '0%': { opacity: 0, transform: 'translateY(4px) scale(0.97)' },
        '100%': { opacity: 1, transform: 'translateY(0) scale(1)' },
    },
    // The mode switcher unfolds from its icon to the right, and folds back.
    '@keyframes railOpen': {
        '0%': { clipPath: 'inset(0 calc(100% - 26px) 0 0 round 9px)', opacity: 0.4 },
        '100%': { clipPath: 'inset(0 0 0 0 round 9px)', opacity: 1 },
    },
    '@keyframes railClose': {
        '0%': { clipPath: 'inset(0 0 0 0 round 9px)', opacity: 1 },
        '100%': { clipPath: 'inset(0 calc(100% - 26px) 0 0 round 9px)', opacity: 0 },
    },
    '@keyframes popCheck': {
        '0%': { opacity: 0, transform: 'scale(0.6)' },
        '65%': { opacity: 1, transform: 'scale(1.15)' },
        '100%': { opacity: 1, transform: 'scale(1)' },
    },
    'viewport': {
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        background: 'transparent',
    },
    'frame': {
        boxSizing: 'border-box',
        padding: '12px',
        width: '100%',
        flexShrink: 0,
        background: 'transparent',
    },
    'card': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'boxSizing': 'border-box',
            'position': 'relative',
            'display': 'flex',
            'flexDirection': 'column',
            'width': '100%',
            'minWidth': '272px',
            'maxWidth': '556px',
            'borderRadius': '16px',
            'overflow': 'hidden',
            'background': isDark
                ? 'linear-gradient(180deg, rgba(26, 27, 34, 0.97) 0%, rgba(19, 20, 26, 0.97) 100%)'
                : 'linear-gradient(180deg, rgba(255, 255, 255, 0.975) 0%, rgba(249, 250, 253, 0.97) 100%)',
            'border': isDark ? '1px solid rgba(255, 255, 255, 0.10)' : '1px solid rgba(15, 23, 42, 0.085)',
            'boxShadow': isDark
                ? '0 18px 42px -8px rgba(0, 0, 0, 0.65), 0 4px 14px -2px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
                : '0 16px 36px -8px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
            'animation': '$cardEnter 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
            'transformOrigin': 'top left',
            // Segoe UI Variable Text (Windows 11) for Latin text, YaHei UI for
            // CJK: clearer mixed-script lines than one font for both.
            'fontFamily':
                '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif',
            'WebkitFontSmoothing': 'antialiased',
            'MozOsxFontSmoothing': 'grayscale',
            // A quiet ring for keyboard focus only, never the browser's black
            // outline after a click.
            '& button': {
                outline: 'none',
            },
            '& button:focus-visible': {
                outline: `2px solid rgba(var(--nt-accent-rgb), ${isDark ? 0.6 : 0.5})`,
                outlineOffset: '1px',
            },
        }
    },
    // The reveal from the orb runs as a Web Animation instead.
    'cardRevealing': {
        animation: 'none !important',
    },
    'cardExiting': {
        animation: '$cardExit 130ms cubic-bezier(0.4, 0, 1, 1) forwards !important',
    },
    // The exit runs as a Web Animation; once it ends the card stays hidden.
    'cardDissolving': {
        animation: 'none !important',
        opacity: 0,
    },
    'auroraBar': {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '2px',
        background:
            'linear-gradient(90deg, rgba(var(--nt-accent-rgb), 0), var(--nt-accent), var(--nt-accent-alt), var(--nt-accent-alt2), rgba(var(--nt-accent-rgb), 0))',
        backgroundSize: '200% 100%',
        animation: '$auroraSlide 1.5s linear infinite',
        transition: 'opacity 320ms ease',
        pointerEvents: 'none',
        zIndex: 5,
    },
    'auroraSweep': {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '2px',
        background:
            'linear-gradient(90deg, rgba(var(--nt-accent-rgb), 0), var(--nt-accent), var(--nt-accent-alt), var(--nt-accent-alt2), rgba(var(--nt-accent-rgb), 0))',
        backgroundSize: '200% 100%',
        animation: '$auroraOnce 900ms cubic-bezier(0.4, 0, 0.2, 1) forwards',
        pointerEvents: 'none',
        zIndex: 6,
    },
    // The close button (a setting, and always while pinned) floats in the
    // card's top-right corner; the result's first line wraps around it
    // (`cornerSpacer`). Over scrolled text its backing hides what is under.
    'cornerActions': (props: IThemedStyleProps) => ({
        position: 'absolute',
        top: '7px',
        right: '7px',
        zIndex: 6,
        display: 'flex',
        alignItems: 'center',
        gap: '1px',
        padding: '1px',
        borderRadius: '9px',
        background: props.themeType === 'dark' ? 'rgba(26, 27, 34, 0.94)' : 'rgba(255, 255, 255, 0.94)',
    }),
    'cornerSpacer': {
        float: 'right',
        width: '22px',
        height: '18px',
        marginLeft: '6px',
    },
    'modeTrack': (props: IThemedStyleProps) => ({
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2.5px',
        borderRadius: '10px',
        background: props.themeType === 'dark' ? 'rgba(255, 255, 255, 0.055)' : 'rgba(15, 23, 42, 0.045)',
        border: `1px solid ${props.themeType === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)'}`,
        cursor: 'default',
    }),
    'modeIndicator': (props: IThemedStyleProps) => ({
        position: 'absolute',
        top: '2.5px',
        bottom: '2.5px',
        left: 0,
        borderRadius: '7.5px',
        background: props.themeType === 'dark' ? 'rgba(255, 255, 255, 0.13)' : '#ffffff',
        boxShadow:
            props.themeType === 'dark'
                ? '0 1px 4px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.12)'
                : '0 1px 3px rgba(15, 23, 42, 0.10), 0 1px 1px rgba(15, 23, 42, 0.05)',
        transition:
            'transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1), width 280ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 180ms ease',
        pointerEvents: 'none',
        zIndex: 0,
    }),
    'modeTab': (props: IThemedStyleProps) => ({
        'position': 'relative',
        'zIndex': 1,
        'border': 'none',
        'background': 'transparent',
        'padding': '3.5px 7.5px',
        'borderRadius': '7.5px',
        'fontSize': '11.5px',
        'fontWeight': 500,
        'lineHeight': 1.2,
        'cursor': 'pointer',
        'color': props.themeType === 'dark' ? 'rgba(226, 232, 240, 0.62)' : 'rgba(51, 65, 85, 0.68)',
        'transition': 'color 180ms ease, transform 120ms ease',
        'whiteSpace': 'nowrap',
        '&:hover': {
            color: props.themeType === 'dark' ? '#f8fafc' : '#0f172a',
        },
        '&:active': {
            transform: 'scale(0.95)',
        },
    }),
    'modeTabActive': (props: IThemedStyleProps) => ({
        color: `${props.themeType === 'dark' ? '#ffffff' : 'var(--nt-accent-text)'} !important`,
        fontWeight: 600,
    }),
    'modeWrap': {
        position: 'relative',
        display: 'inline-flex',
        flexShrink: 0,
    },
    // The four modes, unfolded over the row from the mode icon.
    'modeRail': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'position': 'absolute',
            'left': 0,
            'top': '50%',
            'transform': 'translateY(-50%)',
            'zIndex': 25,
            'whiteSpace': 'nowrap',
            'background': `${isDark ? 'rgb(34, 35, 44)' : 'rgb(243, 244, 247)'} !important`,
            'boxShadow': isDark
                ? '0 6px 18px -6px rgba(0, 0, 0, 0.7), 0 1px 3px rgba(0, 0, 0, 0.35)'
                : '0 6px 18px -6px rgba(15, 23, 42, 0.22), 0 1px 3px rgba(15, 23, 42, 0.06)',
            'animation': '$railOpen 260ms cubic-bezier(0.16, 1, 0.3, 1)',
            '& svg': {
                flexShrink: 0,
            },
        }
    },
    'modeRailClosing': {
        animation: '$railClose 150ms cubic-bezier(0.4, 0, 1, 1) forwards !important',
        pointerEvents: 'none',
    },
    'modeTabInner': {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
    },
    'iconBtn': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'display': 'inline-flex',
            'alignItems': 'center',
            'justifyContent': 'center',
            'width': '24px',
            'height': '24px',
            'borderRadius': '8px',
            'border': 'none',
            'background': 'transparent',
            'color': isDark ? 'rgba(203, 213, 225, 0.58)' : 'rgba(71, 85, 105, 0.6)',
            'cursor': 'pointer',
            'transition': 'background 160ms ease, color 160ms ease, transform 160ms cubic-bezier(0.34, 1.56, 0.64, 1)',
            '&:hover': {
                background: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.06)',
                color: isDark ? '#f8fafc' : '#0f172a',
                transform: 'scale(1.06)',
            },
            '&:active': {
                transform: 'scale(0.9)',
            },
        }
    },
    'iconBtnActive': (props: IThemedStyleProps) => ({
        background: `rgba(var(--nt-accent-rgb), ${props.themeType === 'dark' ? 0.18 : 0.1}) !important`,
        color: 'var(--nt-accent) !important',
    }),
    'pinIcon': {
        transition: 'transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        transform: 'rotate(38deg)',
    },
    'pinIconPinned': {
        transform: 'rotate(0deg)',
    },
    'metaSpacer': {
        flex: 1,
        alignSelf: 'stretch',
    },
    // Panels for the full source and the reasoning unfold above the dock
    // (`Fold`); the padding sits inside the folding box.
    'foldInner': {
        padding: '0 12px 6px',
    },
    'metaPanel': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            padding: '6px 10px',
            maxHeight: '96px',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            borderRadius: '8px',
            background: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(15, 23, 42, 0.028)',
            color: isDark ? 'rgba(203, 213, 225, 0.68)' : 'rgba(71, 85, 105, 0.78)',
            fontSize: '12px',
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            userSelect: 'text',
        }
    },
    'metaPanelText': {
        flex: 1,
        minWidth: 0,
    },
    'thinkPanel': (props: IThemedStyleProps) => ({
        borderLeft: `2px solid rgba(var(--nt-accent-rgb), ${props.themeType === 'dark' ? 0.35 : 0.28})`,
        borderRadius: '0 8px 8px 0',
    }),
    'thinkChip': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'display': 'inline-flex',
            'alignItems': 'center',
            'gap': '4px',
            'flexShrink': 0,
            'padding': '1px 6px 1px 5px',
            'border': 'none',
            'borderRadius': '6px',
            'background': 'transparent',
            'fontFamily': 'inherit',
            'fontSize': '11px',
            'fontWeight': 500,
            'fontVariantNumeric': 'tabular-nums',
            'lineHeight': 1.5,
            'color': isDark ? 'rgba(148, 163, 184, 0.75)' : 'rgba(100, 116, 139, 0.8)',
            'cursor': 'pointer',
            'whiteSpace': 'nowrap',
            'transition': 'background 150ms ease, color 150ms ease',
            '&:hover': {
                background: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)',
                color: isDark ? '#e2e8f0' : '#1e293b',
            },
        }
    },
    'thinkChipActive': {
        color: 'rgba(var(--nt-accent-rgb), 0.9) !important',
    },
    // The language pair: plain text like the thinking chip - source, a
    // hairline arrow, the target a shade stronger - with a soft wash on
    // hover and an accent one while its menu is open.
    'langBadge': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            flexShrink: 0,
            height: '22px',
            padding: '0 6px',
            borderRadius: '7px',
            fontSize: '11px',
            fontWeight: 500,
            letterSpacing: '0.01em',
            lineHeight: 1,
            color: isDark ? 'rgba(148, 163, 184, 0.78)' : 'rgba(100, 116, 139, 0.82)',
            whiteSpace: 'nowrap',
        }
    },
    'langArrow': {
        opacity: 0.55,
        margin: '0 1px',
    },
    'langTo': (props: IThemedStyleProps) => ({
        fontWeight: 600,
        color: props.themeType === 'dark' ? 'rgba(226, 232, 240, 0.9)' : 'rgba(30, 41, 59, 0.86)',
        transition: 'color 150ms ease',
    }),
    'langBadgeBtn': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'border': 'none',
            'background': 'transparent',
            'cursor': 'pointer',
            'fontFamily': 'inherit',
            'transition': 'background 160ms ease, color 160ms ease',
            '&:hover': {
                background: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.05)',
                color: isDark ? '#e2e8f0' : '#334155',
            },
        }
    },
    'langCaret': {
        marginLeft: '1px',
        opacity: 0.6,
        transition: 'transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 160ms ease',
    },
    'langBadgeOpen': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        const accent = 'var(--nt-accent)'
        return {
            'background': `rgba(var(--nt-accent-rgb), ${isDark ? 0.16 : 0.09}) !important`,
            'color': `${accent} !important`,
            '& [data-lang-to]': {
                color: accent,
            },
            '& [data-lang-caret]': {
                transform: 'rotate(180deg)',
                opacity: 1,
            },
        }
    },
    'langMenu': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            position: 'absolute',
            left: '8px',
            bottom: '100%',
            zIndex: 30,
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(42px, auto))',
            gap: '2px',
            padding: '4px',
            marginBottom: '2px',
            borderRadius: '12px',
            background: isDark ? 'rgba(32, 33, 42, 0.985)' : 'rgba(255, 255, 255, 0.985)',
            border: isDark ? '1px solid rgba(255, 255, 255, 0.07)' : '1px solid rgba(15, 23, 42, 0.06)',
            boxShadow: isDark
                ? '0 14px 32px -10px rgba(0, 0, 0, 0.75), 0 2px 8px -2px rgba(0, 0, 0, 0.4)'
                : '0 14px 32px -10px rgba(15, 23, 42, 0.2), 0 2px 8px -2px rgba(15, 23, 42, 0.06)',
            transformOrigin: 'bottom center',
            animation: '$menuUp 160ms cubic-bezier(0.16, 1, 0.3, 1)',
            cursor: 'default',
        }
    },
    'langOption': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'border': 'none',
            'background': 'transparent',
            'padding': '5px 8px',
            'borderRadius': '8px',
            'fontSize': '12px',
            'fontFamily': 'inherit',
            'textAlign': 'center',
            'color': isDark ? 'rgba(226, 232, 240, 0.82)' : 'rgba(30, 41, 59, 0.82)',
            'cursor': 'pointer',
            'whiteSpace': 'nowrap',
            'transition': 'background 140ms ease, color 140ms ease',
            '&:hover': {
                background: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.055)',
                color: isDark ? '#f8fafc' : '#0f172a',
            },
        }
    },
    'langOptionActive': (props: IThemedStyleProps) => ({
        fontWeight: 600,
        color: 'var(--nt-accent) !important',
        background: `rgba(var(--nt-accent-rgb), ${props.themeType === 'dark' ? 0.15 : 0.09}) !important`,
    }),
    'resultArea': (props: IThemedStyleProps) => ({
        'padding': '14px 16px 10px',
        'minHeight': '48px',
        // Text scrolled under the header or down to the meta line fades out
        // there instead of being cut mid-line. Both fades lie in the padding,
        // so text that fits is untouched.
        'maskImage': 'linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 10px), transparent 100%)',
        'WebkitMaskImage':
            'linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 10px), transparent 100%)',
        'maxHeight': '292px',
        'overflowY': 'auto',
        'overscrollBehavior': 'contain',
        'color': props.themeType === 'dark' ? 'rgba(241, 245, 249, 0.94)' : 'rgba(15, 23, 42, 0.92)',
        'fontSize': '14.5px',
        'lineHeight': '1.72',
        'letterSpacing': '-0.006em',
        '& p': {
            margin: '0 0 0.55em 0',
        },
        '& p:last-child': {
            marginBottom: 0,
        },
        '& ul, & ol': {
            margin: '0.35em 0',
            paddingLeft: '1.25em',
        },
        '& li': {
            margin: '0.2em 0',
        },
        // Beside the corner buttons' spacer, boxes with a background keep
        // clear of it instead of running underneath.
        '& blockquote, & pre, & table': {
            display: 'flow-root',
        },
        '& blockquote': {
            margin: '0.5em 0',
            padding: '4px 10px',
            borderLeft: `2.5px solid rgba(var(--nt-accent-rgb), ${props.themeType === 'dark' ? 0.55 : 0.45})`,
            background: props.themeType === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.025)',
            borderRadius: '0 6px 6px 0',
        },
        '& strong': {
            fontWeight: 600,
            color: props.themeType === 'dark' ? '#f8fafc' : '#0f172a',
        },
        '& h1, & h2, & h3, & h4, & h5, & h6': {
            fontSize: '1.04em',
            fontWeight: 600,
            lineHeight: 1.45,
            margin: '0.7em 0 0.3em',
        },
        '& h1:first-child, & h2:first-child, & h3:first-child, & h4:first-child': {
            marginTop: 0,
        },
        '& code': {
            fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
            fontSize: '0.86em',
            padding: '1px 5px',
            borderRadius: '5px',
            background: props.themeType === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.055)',
        },
        '& pre': {
            margin: '0.5em 0',
            padding: '8px 11px',
            borderRadius: '9px',
            overflowX: 'auto',
            lineHeight: 1.55,
            background: props.themeType === 'dark' ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.04)',
        },
        '& pre code': {
            padding: 0,
            background: 'transparent',
        },
        '& table': {
            display: 'block',
            maxWidth: '100%',
            overflowX: 'auto',
            borderCollapse: 'collapse',
            margin: '0.5em 0',
            fontSize: '0.92em',
        },
        '& th, & td': {
            padding: '4px 9px',
            border: `1px solid ${props.themeType === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'}`,
            textAlign: 'left',
        },
        '& img': {
            maxWidth: '100%',
        },
        '& *': {
            '-ms-user-select': 'text',
            '-webkit-user-select': 'text',
            'user-select': 'text',
        },
    }),
    'resultFade': {
        animation: '$textFadeIn 220ms cubic-bezier(0.16, 1, 0.3, 1)',
    },
    'plainParagraph': {
        'margin': '0 0 0.62em',
        '&:last-child': {
            marginBottom: 0,
        },
    },
    'plainLine': {
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
    },
    'wordHeadword': (props: IThemedStyleProps) => ({
        fontSize: '1.2em',
        fontWeight: 650,
        lineHeight: 1.35,
        letterSpacing: '-0.012em',
        marginBottom: '1px',
        color: props.themeType === 'dark' ? '#f8fafc' : '#0f172a',
        overflowWrap: 'anywhere',
    }),
    'wordPhonetic': (props: IThemedStyleProps) => ({
        display: 'flex',
        alignItems: 'baseline',
        gap: '6px',
        marginBottom: '4px',
        fontSize: '0.88em',
        color: props.themeType === 'dark' ? 'rgba(203, 213, 225, 0.66)' : 'rgba(71, 85, 105, 0.72)',
    }),
    'wordPhoneticTag': {
        fontSize: '11px',
        letterSpacing: '0.02em',
        opacity: 0.85,
    },
    'wordSense': {
        display: 'flex',
        alignItems: 'baseline',
        gap: '7px',
        margin: '2px 0',
    },
    'posTag': (props: IThemedStyleProps) => ({
        flexShrink: 0,
        padding: '0 6px',
        borderRadius: '5px',
        fontSize: '11px',
        fontWeight: 600,
        lineHeight: '18px',
        fontStyle: 'italic',
        color: 'rgba(var(--nt-accent-rgb), 0.92)',
        background: `rgba(var(--nt-accent-rgb), ${props.themeType === 'dark' ? 0.13 : 0.08})`,
    }),
    'wordLabel': (props: IThemedStyleProps) => ({
        marginTop: '8px',
        fontSize: '11.5px',
        fontWeight: 600,
        letterSpacing: '0.03em',
        color: props.themeType === 'dark' ? 'rgba(203, 213, 225, 0.55)' : 'rgba(71, 85, 105, 0.6)',
    }),
    'skeletonBox': {
        display: 'flex',
        flexDirection: 'column',
        gap: '9px',
        padding: '2px 0 4px',
    },
    'skeletonBar': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            height: '11px',
            borderRadius: '6px',
            background: isDark
                ? 'linear-gradient(90deg, rgba(255,255,255,0.05) 25%, rgba(255,255,255,0.13) 50%, rgba(255,255,255,0.05) 75%)'
                : 'linear-gradient(90deg, rgba(15,23,42,0.05) 25%, rgba(var(--nt-accent-rgb), 0.1) 50%, rgba(15,23,42,0.05) 75%)',
            backgroundSize: '240% 100%',
            animation: '$shimmerSweep 1.35s ease-in-out infinite',
        }
    },
    'caret': {
        display: 'inline-block',
        width: '2.5px',
        height: '1.05em',
        marginLeft: '4px',
        verticalAlign: '-0.16em',
        borderRadius: '2px',
        background: 'linear-gradient(180deg, var(--nt-accent) 0%, var(--nt-accent-alt) 100%)',
        boxShadow: '0 0 8px rgba(var(--nt-accent-rgb), 0.55)',
        animation: '$caretGlow 720ms ease-in-out infinite',
    },
    'errorBox': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '10px 12px',
            borderRadius: '11px',
            background: isDark ? 'rgba(239, 68, 68, 0.11)' : 'rgba(254, 242, 242, 0.92)',
            border: `1px solid ${isDark ? 'rgba(248, 113, 113, 0.24)' : 'rgba(239, 68, 68, 0.18)'}`,
            color: isDark ? '#fca5a5' : '#b91c1c',
            fontSize: '12.5px',
            lineHeight: 1.55,
            wordBreak: 'break-word',
        }
    },
    'noticeBox': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '10px 12px',
            borderRadius: '11px',
            background: `rgba(var(--nt-accent-rgb), ${isDark ? 0.1 : 0.06})`,
            border: `1px solid rgba(var(--nt-accent-rgb), ${isDark ? 0.24 : 0.16})`,
            color: isDark ? 'color-mix(in srgb, var(--nt-accent-text) 28%, #ffffff)' : 'var(--nt-accent-text)',
            fontSize: '12.5px',
            lineHeight: 1.55,
            animation: '$textFadeIn 200ms cubic-bezier(0.16, 1, 0.3, 1)',
        }
    },
    'noticeBtn': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'border': `1px solid rgba(var(--nt-accent-rgb), ${isDark ? 0.32 : 0.22})`,
            'background': isDark ? 'rgba(var(--nt-accent-rgb), 0.14)' : '#ffffff',
            'color': isDark ? 'color-mix(in srgb, var(--nt-accent-text) 28%, #ffffff)' : 'var(--nt-accent-text)',
            'fontFamily': 'inherit',
            'fontSize': '11.5px',
            'fontWeight': 500,
            'padding': '4px 10px',
            'borderRadius': '7px',
            'cursor': 'pointer',
            'transition': 'transform 140ms ease, background 150ms ease',
            '&:hover': {
                background: `rgba(var(--nt-accent-rgb), ${isDark ? 0.24 : 0.08})`,
            },
            '&:active': {
                transform: 'scale(0.95)',
            },
        }
    },
    'noticePrimary': {
        // A WinUI accent button.
        background: 'var(--nt-accent) !important',
        borderColor: 'var(--nt-accent) !important',
        color: 'var(--nt-on-accent) !important',
    },
    'errorTitle': {
        fontSize: '13px',
        fontWeight: 600,
    },
    'errorHint': {
        marginTop: '-6px',
        opacity: 0.85,
        fontVariantNumeric: 'tabular-nums',
    },
    'errorActions': {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
    },
    'errorPrimary': (props: IThemedStyleProps) => ({
        background: `${props.themeType === 'dark' ? 'rgba(239, 68, 68, 0.3)' : '#dc2626'} !important`,
        borderColor: `${props.themeType === 'dark' ? 'rgba(248, 113, 113, 0.45)' : '#dc2626'} !important`,
        color: '#ffffff !important',
    }),
    'errorDetailsToggle': {
        'marginLeft': 'auto',
        'border': 'none',
        'background': 'transparent',
        'color': 'inherit',
        'opacity': 0.7,
        'fontFamily': 'inherit',
        'fontSize': '11.5px',
        'cursor': 'pointer',
        'padding': '2px 4px',
        '&:hover': {
            opacity: 1,
        },
    },
    'errorDetails': (props: IThemedStyleProps) => ({
        maxHeight: '96px',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        padding: '6px 8px',
        borderRadius: '7px',
        background: props.themeType === 'dark' ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.7)',
        fontFamily: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
        fontSize: '11px',
        lineHeight: 1.5,
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        userSelect: 'text',
    }),
    'errorBtn': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'border': `1px solid ${isDark ? 'rgba(248,113,113,0.32)' : 'rgba(220,38,38,0.22)'}`,
            'background': isDark ? 'rgba(239, 68, 68, 0.16)' : '#ffffff',
            'color': isDark ? '#fecaca' : '#b91c1c',
            'fontSize': '11.5px',
            'fontWeight': 500,
            'padding': '4px 10px',
            'borderRadius': '7px',
            'cursor': 'pointer',
            'transition': 'transform 140ms ease, background 150ms ease',
            '&:hover': {
                background: isDark ? 'rgba(239, 68, 68, 0.26)' : '#fef2f2',
            },
            '&:active': {
                transform: 'scale(0.95)',
            },
        }
    },
    // One row under the result: modes, the source, the language pair, the
    // thinking time and the actions. All of it but the buttons moves the window.
    'dock': {
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        minHeight: '26px',
        padding: '0 6px 7px 8px',
        userSelect: 'none',
    },
    'dockActions': {
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
    },
    'utilBtn': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'display': 'inline-flex',
            'alignItems': 'center',
            'justifyContent': 'center',
            'gap': '4px',
            'flexShrink': 0,
            'width': '24px',
            'height': '26px',
            'padding': 0,
            'borderRadius': '8px',
            'border': 'none',
            'background': 'transparent',
            'color': isDark ? 'rgba(203, 213, 225, 0.72)' : 'rgba(71, 85, 105, 0.78)',
            'fontSize': '11.5px',
            'fontWeight': 500,
            'cursor': 'pointer',
            'transition': 'background 160ms ease, color 160ms ease, transform 140ms ease',
            '&:hover': {
                background: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)',
                color: isDark ? '#f8fafc' : '#0f172a',
            },
            '&:active': {
                transform: 'scale(0.93)',
            },
        }
    },
    // The mode icon reads as a switch: a faint well, in the accent colour.
    'modeBtn': (props: IThemedStyleProps) => {
        const isDark = props.themeType === 'dark'
        return {
            'width': '26px !important',
            'background': `${isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.045)'} !important`,
            'color': 'var(--nt-accent) !important',
            '&:hover': {
                background: `${isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(15, 23, 42, 0.08)'} !important`,
            },
        }
    },
    'copiedState': (props: IThemedStyleProps) => ({
        background:
            props.themeType === 'dark' ? 'rgba(16, 185, 129, 0.18) !important' : 'rgba(16, 185, 129, 0.12) !important',
        color: `${props.themeType === 'dark' ? '#6ee7b7' : '#059669'} !important`,
        animation: '$popCheck 240ms cubic-bezier(0.34, 1.56, 0.64, 1)',
    }),
    'spinning': {
        animation: '$spinOnce 520ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
    'resizeHandle': {
        position: 'absolute',
        zIndex: 20,
    },
    // Width only: the height always follows the content.
    'resizeE': { top: 10, right: 0, bottom: 10, width: 5, cursor: 'e-resize' },
    'resizeW': { top: 10, left: 0, bottom: 10, width: 5, cursor: 'w-resize' },
})

interface PlainResultClasses {
    plainParagraph: string
    plainLine: string
    wordHeadword: string
    wordPhonetic: string
    wordPhoneticTag: string
    wordSense: string
    posTag: string
    wordLabel: string
}

function ResultLineView({ line, caret, classes }: { line: ResultLine; caret: ReactNode; classes: PlainResultClasses }) {
    switch (line.kind) {
        case 'headword':
            return (
                <div className={classes.wordHeadword}>
                    {line.text}
                    {caret}
                </div>
            )
        case 'phonetic':
            return (
                <div className={classes.wordPhonetic}>
                    {line.tag && <span className={classes.wordPhoneticTag}>{line.tag}</span>}
                    <span>{line.text}</span>
                    {caret}
                </div>
            )
        case 'sense':
            return (
                <div className={classes.wordSense}>
                    <span className={classes.posTag}>{line.pos}</span>
                    <span>
                        {line.text}
                        {caret}
                    </span>
                </div>
            )
        case 'label':
            return (
                <div className={classes.wordLabel}>
                    {line.text}
                    {caret}
                </div>
            )
        default:
            return (
                <div className={classes.plainLine}>
                    {line.text}
                    {caret}
                </div>
            )
    }
}

/**
 * A plain-text result: every line break kept, blank lines as paragraph
 * spacing, and dictionary entries given a light structure. The streaming
 * caret follows the last character.
 */
function PlainResult({
    paragraphs,
    caretClassName,
    classes,
}: {
    paragraphs: ResultLine[][]
    caretClassName?: string
    classes: PlainResultClasses
}) {
    if (paragraphs.length === 0) {
        return caretClassName ? <span className={caretClassName} /> : null
    }
    const lastParagraph = paragraphs.length - 1
    return (
        <>
            {paragraphs.map((paragraph, pi) => (
                <div key={pi} className={classes.plainParagraph}>
                    {paragraph.map((line, li) => (
                        <ResultLineView
                            key={li}
                            line={line}
                            classes={classes}
                            caret={
                                caretClassName && pi === lastParagraph && li === paragraph.length - 1 ? (
                                    <span className={caretClassName} />
                                ) : null
                            }
                        />
                    ))}
                </div>
            ))}
        </>
    )
}

/**
 * A panel that unfolds from nothing and folds back away: its height grows
 * from 0 to its content while it fades in and settles up 4px, and reverses
 * on close before it unmounts.
 */
function Fold({
    open,
    innerClassName,
    children,
}: {
    open: boolean
    innerClassName: string
    children: React.ReactNode
}) {
    const ref = useRef<HTMLDivElement>(null)
    const [mounted, setMounted] = useState(open)
    if (open && !mounted) setMounted(true)
    useLayoutEffect(() => {
        const el = ref.current
        if (!el) return
        if (typeof el.animate !== 'function' || prefersReducedMotion()) {
            if (!open) setMounted(false)
            return
        }
        if (open) {
            const animation = el.animate(
                [
                    { height: '0px', opacity: 0, transform: 'translateY(4px)' },
                    { height: `${el.scrollHeight}px`, opacity: 1, transform: 'translateY(0)' },
                ],
                { duration: FOLD_OPEN_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
            )
            return () => animation.cancel()
        }
        const animation = el.animate(
            [
                { height: `${el.offsetHeight}px`, opacity: 1, transform: 'translateY(0)' },
                { height: '0px', opacity: 0, transform: 'translateY(4px)' },
            ],
            { duration: FOLD_CLOSE_MS, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' }
        )
        animation.onfinish = () => setMounted(false)
        return () => animation.cancel()
    }, [open])
    if (!mounted) return null
    return (
        <div ref={ref} data-reveal='' style={{ overflow: 'hidden' }}>
            <div className={innerClassName}>{children}</div>
        </div>
    )
}

/** The icon of each popup mode: the switcher folds into the current one. */
function ModeIcon({ mode, size = 14 }: { mode: string; size?: number }) {
    const props = {
        'width': size,
        'height': size,
        'viewBox': '0 0 24 24',
        'fill': 'none',
        'stroke': 'currentColor',
        'strokeWidth': 1.9,
        'strokeLinecap': 'round' as const,
        'strokeLinejoin': 'round' as const,
        'aria-hidden': true,
    }
    switch (mode) {
        case 'polishing':
            return (
                <svg {...props}>
                    <path d='M12 20h9' />
                    <path d='M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z' />
                </svg>
            )
        case 'summarize':
            return (
                <svg {...props}>
                    <line x1='4' y1='6' x2='20' y2='6' />
                    <line x1='4' y1='12' x2='15' y2='12' />
                    <line x1='4' y1='18' x2='17' y2='18' />
                </svg>
            )
        case 'analyze':
            return (
                <svg {...props}>
                    <path d='M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5' />
                    <path d='M9 18h6' />
                    <path d='M10 22h4' />
                </svg>
            )
        default:
            return (
                <svg {...props}>
                    <path d='m5 8 6 6' />
                    <path d='m4 14 6-6 2-3' />
                    <path d='M2 5h12' />
                    <path d='M7 2h1' />
                    <path d='m22 22-5-10-5 10' />
                    <path d='M14 18h6' />
                </svg>
            )
    }
}

/**
 * The reasoning, folded into a chip on the meta line: "思考中 2.4s" while
 * the model thinks, "已思考 3.1s" after. It opens the reasoning panel under
 * that line only when clicked, so the popup never grows with the thoughts.
 */
function ThinkingChip({
    startedAt,
    endedAt,
    loading,
    open,
    onToggle,
    className,
    activeClassName,
    compact = false,
}: {
    startedAt: number
    endedAt?: number
    loading: boolean
    open: boolean
    onToggle?: () => void
    className: string
    activeClassName: string
    /** A narrow dock shows only the seconds; the tooltip says the rest. */
    compact?: boolean
}) {
    const active = endedAt === undefined && loading
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        if (!active) return
        const timer = window.setInterval(() => setNow(Date.now()), 100)
        return () => window.clearInterval(timer)
    }, [active])
    const seconds = Math.max(0, ((endedAt ?? now) - startedAt) / 1000).toFixed(1)
    return (
        <button
            type='button'
            className={`${className} ${active ? activeClassName : ''}`}
            onClick={onToggle}
            disabled={!onToggle}
            aria-expanded={onToggle ? open : undefined}
            title={`${active ? '思考中' : '已思考'} ${seconds}s${
                onToggle ? (open ? ' · 点击收起思考过程' : ' · 点击查看思考过程') : ''
            }`}
        >
            <svg width='10' height='10' viewBox='0 0 24 24' fill='currentColor' aria-hidden='true'>
                <path d='M12 2.5l2.3 6.6 6.7 2.4-6.7 2.4L12 20.5l-2.3-6.6L3 11.5l6.7-2.4z' />
            </svg>
            <span>{compact ? `${seconds}s` : active ? `思考中 ${seconds}s` : `已思考 ${seconds}s`}</span>
        </button>
    )
}

/**
 * Where Rust placed the popup relative to the selection, in physical pixels
 * (payload of `inline-lookup-shown`). The popup keeps that edge anchored as
 * its content grows, until the user moves it.
 */
export interface InlinePlacement {
    placement: 'below' | 'above'
    anchorX: number
    /** Placed above: the popup's bottom edge sits `gap` above this line. */
    anchorTop: number
    /** Placed below: the popup's top edge sits `gap` below this line. */
    anchorBottom: number
    gap: number
    workX: number
    workY: number
    workWidth: number
    workHeight: number
    scale: number
    /** Where the popup unfolds from (the orb): physical pixels from the window's left. */
    originX?: number
    /** ...and from its top when placed below, from its bottom when above; downwards positive. */
    originY?: number
}

/** The transparent margin around the card (the frame's padding), in CSS pixels. */
const FRAME_PADDING = 12
/** The orb's radius: the reveal starts as large as the disc it replaces. */
const REVEAL_START_RADIUS = 16
const REVEAL_DURATION = 460
const REVEAL_EASING = 'cubic-bezier(0.16, 1, 0.3, 1)'
/** The rows ease in one after another: 40ms, then 40ms apart, 300ms each. */
const REVEAL_ROW_DELAY = 40
const REVEAL_ROW_STEP = 40
const REVEAL_ROW_DURATION = 300
/**
 * Closing dissolves the card from the point it unfolded from, travelling the
 * same way: a soft-edged hole opens at the orb (the card's top-left corner
 * when it had no orb) and sweeps out to the farthest corner, and each row
 * drifts a few pixels onwards, blurs and fades as the edge reaches it. The
 * popup window waits this long before hiding (`InlineLookupWindow`'s
 * EXIT_MS).
 */
export const DISSOLVE_DURATION = 440

/** The dissolve's length at a motion speed (durations are divided by it). */
export function dissolveDuration(speed: number): number {
    return DISSOLVE_DURATION / motionSpeedOf(speed)
}
/** Fluent's "easy ease": the hole opens gently, crosses, and settles. */
const DISSOLVE_CURVE = [0.33, 0, 0.67, 1] as const
const DISSOLVE_EASING = `cubic-bezier(${DISSOLVE_CURVE.join(', ')})`
/** How soft the hole's edge is, in CSS pixels. */
const DISSOLVE_FEATHER = 56
/** How far a row drifts away from the origin as it goes, in CSS pixels. */
const DISSOLVE_DRIFT = 4
const DISSOLVE_FALLBACK_ORIGIN = { x: 18, y: 18, fromBottom: false }
/** The hole's radius, registered so the mask's gradient can animate. */
const DISSOLVE_RADIUS = '--nt-dissolve-radius'

let dissolveRadiusRegistered: boolean | undefined
/** Registers DISSOLVE_RADIUS once; false where the CSS Properties and Values API is missing. */
function canDissolve() {
    if (dissolveRadiusRegistered === undefined) {
        try {
            CSS.registerProperty({ name: DISSOLVE_RADIUS, syntax: '<length>', inherits: false, initialValue: '0px' })
            dissolveRadiusRegistered = true
        } catch (error) {
            // Registered already (a hot reload) is fine; no API is not.
            dissolveRadiusRegistered = error instanceof DOMException && error.name === 'InvalidModificationError'
        }
    }
    return dissolveRadiusRegistered
}

/** When (0 to 1) the timing curve `cubic-bezier(x1, y1, x2, y2)` reaches `progress`. */
function bezierTimeFor([x1, y1, x2, y2]: readonly [number, number, number, number], progress: number) {
    const at = (p1: number, p2: number, t: number) => 3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t * t * (1 - t) + t ** 3
    let low = 0
    let high = 1
    for (let i = 0; i < 24; i++) {
        const mid = (low + high) / 2
        if (at(y1, y2, mid) < progress) low = mid
        else high = mid
    }
    return at(x1, x2, (low + high) / 2)
}

type Box = { left: number; top: number; right: number; bottom: number }

/** The distances from (x, y) to the nearest and the farthest point of `box`. */
function boxDistances(box: Box, x: number, y: number) {
    const near = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom))
    const far = Math.hypot(Math.max(x - box.left, box.right - x), Math.max(y - box.top, box.bottom - y))
    return { near, far }
}

type RevealPoint = { x: number; y: number; fromBottom: boolean }

/** The reveal's keyframes for `card` unfolding from `origin`. */
function revealKeyframes(card: HTMLElement, origin: RevealPoint) {
    const width = card.offsetWidth
    const height = card.offsetHeight
    const y = origin.fromBottom ? height + origin.y : origin.y
    const corners = [
        [0, 0],
        [width, 0],
        [0, height],
        [width, height],
    ]
    // Past the farthest corner by the shadow and some room to grow.
    const radius = Math.max(...corners.map(([cx, cy]) => Math.hypot(cx - origin.x, cy - y))) + 64
    const at = `${origin.x}px ${origin.fromBottom ? `calc(100% + ${origin.y}px)` : `${origin.y}px`}`
    return {
        at,
        card: [
            { clipPath: `circle(${REVEAL_START_RADIUS}px at ${at})`, transform: 'scale(0.9)', opacity: 0 },
            { opacity: 1, offset: 0.24 },
            { clipPath: `circle(${radius}px at ${at})`, transform: 'scale(1)', opacity: 1 },
        ],
        row: [
            { opacity: 0, transform: `translateY(${origin.fromBottom ? 4 : -4}px)` },
            { opacity: 1, transform: 'translateY(0)' },
        ],
    }
}
/** Below this dock width the thinking chip shows only its seconds. */
const COMPACT_DOCK_WIDTH = 420
const FOLD_OPEN_MS = 280
const FOLD_CLOSE_MS = 200
const RAIL_CLOSE_MS = 150

/**
 * Where the card unfolds from, in its own CSS pixels: x from its left, y
 * from its top, or (`fromBottom`) downwards from its bottom edge.
 */
export function revealOrigin(placement: InlinePlacement | null): RevealPoint | null {
    if (!placement || placement.originX === undefined || placement.originY === undefined) return null
    const scale = placement.scale > 0 ? placement.scale : 1
    const x = placement.originX / scale - FRAME_PADDING
    const y = placement.originY / scale
    return placement.placement === 'above'
        ? { x, y: y + FRAME_PADDING, fromBottom: true }
        : { x, y: y - FRAME_PADDING, fromBottom: false }
}

function prefersReducedMotion() {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

const MIN_WIDTH = 340
const MAX_WIDTH = 580
const DEFAULT_WIDTH = 412
const MIN_HEIGHT = 124
const MAX_HEIGHT = 560
// Physical pixels of slack when checking whether the popup still sits where it was put.
const ANCHOR_SLACK = 3

/** What never moves the window: controls, and anything marked not to. */
const DRAG_EXCLUDED =
    'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menu"], [role="menuitem"], [data-no-drag]'

/** Whether (x, y) is on a glyph of some text (with a little slack), not beside it. */
function isOverText(x: number, y: number) {
    const range = document.caretRangeFromPoint?.(x, y)
    const node = range?.startContainer
    if (!range || !node || node.nodeType !== Node.TEXT_NODE) return false
    const length = (node as Text).length
    const glyph = document.createRange()
    for (const start of [range.startOffset - 1, range.startOffset]) {
        if (start < 0 || start + 1 > length) continue
        glyph.setStart(node, start)
        glyph.setEnd(node, start + 1)
        for (const box of Array.from(glyph.getClientRects())) {
            if (x >= box.left - 3 && x <= box.right + 3 && y >= box.top - 3 && y <= box.bottom + 3) return true
        }
    }
    return false
}

/** Whether (x, y) is on `element`'s own scrollbar. */
function isOnScrollbar(element: HTMLElement, x: number, y: number) {
    const box = element.getBoundingClientRect()
    return (
        (element.scrollHeight > element.clientHeight && x > box.left + element.clientLeft + element.clientWidth) ||
        (element.scrollWidth > element.clientWidth && y > box.top + element.clientTop + element.clientHeight)
    )
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value))
}

export interface InlineLookupProps {
    translatedText?: string
    originalText?: string
    sourceLang?: LangCode
    targetLang?: LangCode
    actionMode?: string
    provider?: string
    isLoading?: boolean
    errorMessage?: string
    /** HTTP status of the failed request, when there was one. */
    errorStatus?: number
    /** Streamed reasoning of a thinking model. */
    reasoning?: string
    /** Wall-clock start and end of the reasoning, in ms (a cached result may use 0 and the duration). */
    thinkingStartedAt?: number
    thinkingEndedAt?: number
    /** The action's `outputRenderingFormat`: only 'markdown' is rendered as Markdown. */
    renderFormat?: string
    /** The result is a dictionary entry for a single word. */
    isWordMode?: boolean
    pinned?: boolean
    exiting?: boolean
    enterTick?: number
    /** Bumped when a pinned popup takes a new selection in place. */
    refreshTick?: number
    placement?: InlinePlacement | null
    /** The Windows accent palette; the popup's accent follows it. */
    accent?: AccentPalette
    /** The user's motion speed: the unfold and the dissolve take 1/speed as long. */
    motionSpeed?: number
    /** The selection came from a control that accepts input: offer "替换". */
    sourceEditable?: boolean
    /** Seconds until the automatic retry after a rate limit. */
    autoRetryLeft?: number
    /** The selection is long and waits for the user before it is sent. */
    longTextChars?: number
    onConfirmLong?: () => void
    onCancelAutoRetry?: () => void
    onSwitchMode?: (mode: string) => void
    onSetTargetLang?: (lang: LangCode) => void
    onRetry?: () => void
    onStop?: () => void
    onOpenSettings?: () => void
    onReplace?: (text: string) => void
    onOutsideClick?: () => void
    onTogglePin?: () => void
    onExpand?: () => void
    onClose?: () => void
}

export function InlineLookup({
    translatedText = '',
    originalText = '',
    sourceLang,
    targetLang,
    actionMode = 'translate',
    provider = '',
    isLoading = false,
    errorMessage = '',
    errorStatus,
    reasoning = '',
    thinkingStartedAt,
    thinkingEndedAt,
    renderFormat,
    isWordMode = false,
    pinned = false,
    exiting = false,
    enterTick = 0,
    refreshTick = 0,
    placement = null,
    accent = DEFAULT_ACCENT_PALETTE,
    motionSpeed = DEFAULT_MOTION_SPEED,
    sourceEditable = false,
    autoRetryLeft,
    longTextChars,
    onConfirmLong,
    onCancelAutoRetry,
    onSwitchMode,
    onSetTargetLang,
    onRetry,
    onStop,
    onOpenSettings,
    onReplace,
    onOutsideClick,
    onTogglePin,
    onExpand,
    onClose,
}: InlineLookupProps) {
    const { i18n } = useTranslation()
    const { theme, themeType } = useTheme()
    const { settings } = useSettings()
    const styles = useStyles({ theme, themeType })
    const isDesktop = isDesktopApp()

    const frameRef = useRef<HTMLDivElement>(null)
    const cardRef = useRef<HTMLDivElement>(null)
    const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
    const [indicatorStyle, setIndicatorStyle] = useState<{ left: number; width: number; ready: boolean }>({
        left: 0,
        width: 0,
        ready: false,
    })
    const [sourceExpanded, setSourceExpanded] = useState(false)
    const [reasoningOpen, setReasoningOpen] = useState(false)
    const [copied, setCopied] = useState(false)
    const [retryingSpin, setRetryingSpin] = useState(false)
    const [langMenuOpen, setLangMenuOpen] = useState(false)
    const [errorDetailsOpen, setErrorDetailsOpen] = useState(false)
    const [railState, setRailState] = useState<'closed' | 'open' | 'closing'>('closed')
    const railTimerRef = useRef<number | undefined>()
    const dockRef = useRef<HTMLDivElement>(null)
    const langBadgeRef = useRef<HTMLButtonElement>(null)
    const langMenuRef = useRef<HTMLDivElement>(null)
    const [compactDock, setCompactDock] = useState(false)
    // A popup placed above the selection keeps its card against the window's
    // bottom edge, so a window taller than the card never opens a gap there.
    const [alignBottom, setAlignBottom] = useState(false)

    // Reset transient UI states on new selection popup
    useEffect(() => {
        setSourceExpanded(false)
        setReasoningOpen(false)
        setCopied(false)
        setLangMenuOpen(false)
    }, [enterTick, refreshTick, originalText, actionMode])

    useEffect(() => {
        setErrorDetailsOpen(false)
    }, [errorMessage])

    useEffect(() => {
        window.clearTimeout(railTimerRef.current)
        setRailState('closed')
    }, [enterTick, refreshTick, originalText])
    useEffect(() => () => window.clearTimeout(railTimerRef.current), [])

    useEffect(() => {
        const localization = i18n as unknown as {
            language: string
            changeLanguage: (language: string) => Promise<unknown>
        }
        if (settings.i18n && localization.language !== settings.i18n) {
            void localization.changeLanguage(settings.i18n)
        }
    }, [i18n, settings.i18n])

    const activeMode = useMemo(() => {
        const found = MINIMAL_MODES.find((m) => m.mode === actionMode)
        return found ? found.mode : 'translate'
    }, [actionMode])

    const activeModeItem = useMemo(
        () => MINIMAL_MODES.find((m) => m.mode === activeMode) ?? MINIMAL_MODES[0],
        [activeMode]
    )

    // Measure active tab to drive the spring-animated sliding pill indicator
    useLayoutEffect(() => {
        if (railState === 'closed') {
            setIndicatorStyle((prev) => (prev.ready ? { ...prev, ready: false } : prev))
            return
        }
        const btn = tabRefs.current[activeMode]
        if (!btn) return
        setIndicatorStyle({
            left: btn.offsetLeft,
            width: btn.offsetWidth,
            ready: true,
        })
    }, [activeMode, enterTick, railState])

    // The mode switcher: an icon that unfolds into the four modes. Picking
    // another mode lets the pill slide there before the rail folds away.
    const closeRail = useCallback((delay = 0) => {
        window.clearTimeout(railTimerRef.current)
        railTimerRef.current = window.setTimeout(() => {
            setRailState((state) => (state === 'open' ? 'closing' : state))
            railTimerRef.current = window.setTimeout(() => setRailState('closed'), RAIL_CLOSE_MS)
        }, delay)
    }, [])
    const toggleRail = useCallback(() => {
        if (railState === 'open') {
            closeRail()
            return
        }
        window.clearTimeout(railTimerRef.current)
        setLangMenuOpen(false)
        setRailState('open')
    }, [railState, closeRail])
    const chooseMode = useCallback(
        (mode: string) => {
            if (mode !== activeMode) onSwitchMode?.(mode)
            closeRail(mode === activeMode ? 0 : 320)
        },
        [activeMode, onSwitchMode, closeRail]
    )
    useEffect(() => {
        if (railState !== 'open') return
        const onDown = (e: MouseEvent) => {
            if (!(e.target as HTMLElement | null)?.closest('[data-mode-rail]')) closeRail()
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
    }, [railState, closeRail])

    // The language menu opens above its badge, kept inside the card.
    useLayoutEffect(() => {
        const menu = langMenuRef.current
        const badge = langBadgeRef.current
        const dock = dockRef.current
        if (!langMenuOpen || !menu || !badge || !dock) return
        const centre = badge.offsetLeft + badge.offsetWidth / 2
        const left = Math.max(6, Math.min(centre - menu.offsetWidth / 2, dock.clientWidth - menu.offsetWidth - 6))
        menu.style.left = `${left}px`
        menu.style.transformOrigin = `${centre - left}px 100%`
    }, [langMenuOpen])

    // Fit the transparent window to the card as its content changes. Width is
    // the user's; height follows the content. A popup placed below the
    // selection grows downwards (and flips above it when it no longer fits);
    // one placed above grows upwards, its bottom edge staying just above the
    // selection. Once the user moves the popup it is only kept on screen.
    // Bounds change in one native call, so no frame shows a half-applied move.
    const anchorRef = useRef<{ side: 'below' | 'above'; top: number; bottom: number; gap: number } | null>(null)
    // While dormant (closing, hidden, or never shown) Rust owns the bounds.
    const dormantRef = useRef(true)
    const scheduleFitRef = useRef<() => void>(() => undefined)
    // While a result streams in, the window only grows (see fitPopupHeight).
    const streamingRef = useRef(isLoading)
    const alignBottomRef = useRef(false)

    useEffect(() => {
        if (!isDesktop || !frameRef.current) return
        const el = frameRef.current
        let rafId = 0
        let running = false
        let queued = false
        let disposed = false

        const fitOnce = async () => {
            if (dormantRef.current) return
            const [{ getCurrentWebviewWindow }, { currentMonitor }, { commands }] = await Promise.all([
                import('@tauri-apps/api/webviewWindow'),
                import('@tauri-apps/api/window'),
                import('@/tauri/bindings'),
            ])
            const appWindow = getCurrentWebviewWindow()
            const [scale, size, pos, monitor] = await Promise.all([
                appWindow.scaleFactor(),
                appWindow.outerSize(),
                appWindow.outerPosition(),
                currentMonitor(),
            ])
            if (dormantRef.current) return
            const width = Math.round(clamp(Math.round(size.width / scale), MIN_WIDTH, MAX_WIDTH) * scale)
            const logicalHeight = fitPopupHeight(
                el.offsetHeight,
                size.height / scale,
                streamingRef.current,
                MIN_HEIGHT,
                MAX_HEIGHT
            )
            const height = Math.ceil(logicalHeight * scale)
            const work = monitor?.workArea
            let { x, y } = pos

            const anchor = anchorRef.current
            if (anchor) {
                const belowTop = anchor.bottom + anchor.gap
                const aboveBottom = anchor.top - anchor.gap
                const anchored =
                    anchor.side === 'below'
                        ? Math.abs(pos.y - belowTop) <= ANCHOR_SLACK
                        : Math.abs(pos.y + size.height - aboveBottom) <= ANCHOR_SLACK
                if (!anchored) {
                    anchorRef.current = null
                } else if (anchor.side === 'above') {
                    y = aboveBottom - height
                } else if (
                    work &&
                    belowTop + height > work.position.y + work.size.height &&
                    aboveBottom - height >= work.position.y
                ) {
                    anchor.side = 'above'
                    y = aboveBottom - height
                }
            }
            const nextAlignBottom = anchorRef.current?.side === 'above'
            if (nextAlignBottom !== alignBottomRef.current) {
                alignBottomRef.current = nextAlignBottom
                setAlignBottom(nextAlignBottom)
            }
            if (work) {
                const right = work.position.x + work.size.width
                const bottom = work.position.y + work.size.height
                if (x + width > right) x = Math.max(work.position.x, right - width)
                if (y + height > bottom) y = Math.max(work.position.y, bottom - height)
                if (y < work.position.y) y = work.position.y
            }
            if (x === pos.x && y === pos.y && Math.abs(width - size.width) < 2 && Math.abs(height - size.height) < 2) {
                return
            }
            await commands.setInlineLookupBounds(x, y, width, height)
        }

        const fit = async () => {
            if (running) {
                queued = true
                return
            }
            running = true
            try {
                do {
                    queued = false
                    await fitOnce()
                } while (queued && !disposed)
            } catch {
                // ignore transient resize errors
            } finally {
                running = false
            }
        }

        const schedule = () => {
            cancelAnimationFrame(rafId)
            rafId = requestAnimationFrame(() => {
                void fit()
            })
        }
        scheduleFitRef.current = schedule
        const observer = new ResizeObserver(schedule)
        observer.observe(el)
        return () => {
            disposed = true
            scheduleFitRef.current = () => undefined
            cancelAnimationFrame(rafId)
            observer.disconnect()
        }
    }, [isDesktop])

    useEffect(() => {
        dormantRef.current = exiting || enterTick === 0
    }, [exiting, enterTick])

    // Tighten the window once when a result completes.
    useEffect(() => {
        streamingRef.current = isLoading
        scheduleFitRef.current()
    }, [isLoading])

    // Remember the width the user drags the popup to, across restarts.
    const savedWidthRef = useRef<number | undefined>(settings.inlineLookupWidth)
    useEffect(() => {
        if (!isDesktop) return
        let timer: number | undefined
        const onResize = () => {
            window.clearTimeout(timer)
            timer = window.setTimeout(async () => {
                if (dormantRef.current) return
                const width = Math.round(window.innerWidth)
                if (width < MIN_WIDTH - 1 || width > MAX_WIDTH + 1) return
                const saved = savedWidthRef.current ?? DEFAULT_WIDTH
                if (Math.abs(saved - width) < 2) return
                savedWidthRef.current = width
                try {
                    await persistSettings({ inlineLookupWidth: width })
                    const { events } = await import('@/tauri/bindings')
                    await events.configUpdatedEvent.emit()
                } catch (e) {
                    console.error('Failed to save the popup width', e)
                }
            }, 800)
        }
        window.addEventListener('resize', onResize)
        return () => {
            window.clearTimeout(timer)
            window.removeEventListener('resize', onResize)
        }
    }, [isDesktop])

    // Every show brings a fresh placement; fit to it even if the content
    // height did not change (Rust sized the window for the skeleton).
    useEffect(() => {
        anchorRef.current = placement
            ? {
                  side: placement.placement,
                  top: placement.anchorTop,
                  bottom: placement.anchorBottom,
                  gap: placement.gap,
              }
            : null
        // Placed above, the card sits on the window's bottom edge from its
        // first frame, where the reveal expects it.
        const nextAlignBottom = placement?.placement === 'above'
        alignBottomRef.current = nextAlignBottom
        setAlignBottom(nextAlignBottom)
        scheduleFitRef.current()
    }, [placement, enterTick])

    // Every show unfolds the card from the orb (or the selection's edge): a
    // circle growing from that point, the card scaling up from it, and its
    // rows easing in one after another.
    const reveal = useMemo(() => (prefersReducedMotion() ? null : revealOrigin(placement)), [placement])
    const speed = motionSpeedOf(motionSpeed)
    const speedRef = useRef(speed)
    speedRef.current = speed
    useLayoutEffect(() => {
        const card = cardRef.current
        if (!card || enterTick === 0 || !reveal || typeof card.animate !== 'function') return
        const frames = revealKeyframes(card, reveal)
        const pace = speedRef.current
        card.style.transformOrigin = frames.at
        const animations = [card.animate(frames.card, { duration: REVEAL_DURATION / pace, easing: REVEAL_EASING })]
        card.querySelectorAll<HTMLElement>(':scope > [data-reveal]').forEach((row, index) => {
            animations.push(
                row.animate(frames.row, {
                    duration: REVEAL_ROW_DURATION / pace,
                    delay: (REVEAL_ROW_DELAY + index * REVEAL_ROW_STEP) / pace,
                    easing: REVEAL_EASING,
                    fill: 'backwards',
                })
            )
        })
        return () => animations.forEach((animation) => animation.cancel())
    }, [enterTick, reveal])

    // Closing dissolves the card from where it unfolded, the same way it
    // grew. The mask sits on the frame, so the card's shadow goes with it.
    const revealRef = useRef(reveal)
    revealRef.current = reveal
    const enterTickRef = useRef(enterTick)
    enterTickRef.current = enterTick
    const dissolve = exiting && !prefersReducedMotion() && canDissolve()
    useLayoutEffect(() => {
        const card = cardRef.current
        const frame = frameRef.current
        if (!exiting || !card || !frame || enterTickRef.current === 0 || typeof card.animate !== 'function') return
        if (prefersReducedMotion() || !canDissolve()) return
        const origin = revealRef.current ?? DISSOLVE_FALLBACK_ORIGIN
        const pace = speedRef.current
        const duration = dissolveDuration(pace)
        const frameBox = frame.getBoundingClientRect()
        const cardBox = card.getBoundingClientRect()
        const inFrame = (box: DOMRect): Box => ({
            left: box.left - frameBox.left,
            top: box.top - frameBox.top,
            right: box.right - frameBox.left,
            bottom: box.bottom - frameBox.top,
        })
        const card0 = inFrame(cardBox)
        const ox = card0.left + origin.x
        const oy = origin.fromBottom ? card0.bottom + origin.y : card0.top + origin.y
        const end = boxDistances({ left: 0, top: 0, right: frameBox.width, bottom: frameBox.height }, ox, oy).far
        // The hole's radius runs from -FEATHER (nothing hidden yet) to the
        // farthest corner (everything gone); this is when it reaches `radius`.
        const timeAt = (radius: number) =>
            duration *
            bezierTimeFor(
                DISSOLVE_CURVE,
                Math.min(1, Math.max(0, (radius + DISSOLVE_FEATHER) / (end + DISSOLVE_FEATHER)))
            )
        const mask = `radial-gradient(circle at ${ox}px ${oy}px, transparent var(${DISSOLVE_RADIUS}), #000 calc(var(${DISSOLVE_RADIUS}) + ${DISSOLVE_FEATHER}px))`
        frame.style.setProperty('mask-image', mask)
        frame.style.setProperty('-webkit-mask-image', mask)
        const animations = [
            frame.animate(
                { [DISSOLVE_RADIUS]: [`${-DISSOLVE_FEATHER}px`, `${end}px`] },
                { duration, easing: DISSOLVE_EASING, fill: 'forwards' }
            ),
            // `cardDissolving` hides the card for good once the hole has passed.
            card.animate({ opacity: [1, 1] }, { duration }),
        ]
        card.querySelectorAll<HTMLElement>(':scope > [data-reveal]').forEach((row) => {
            const box = inFrame(row.getBoundingClientRect())
            const { near, far } = boxDistances(box, ox, oy)
            // From when the soft edge touches the row to when the hole is halfway across it.
            const start = timeAt(near - DISSOLVE_FEATHER)
            const finish = timeAt((near + far) / 2)
            const dx = (box.left + box.right) / 2 - ox
            const dy = (box.top + box.bottom) / 2 - oy
            const length = Math.hypot(dx, dy) || 1
            animations.push(
                row.animate(
                    [
                        { opacity: 1, transform: 'translate(0, 0)', filter: 'blur(0)' },
                        {
                            opacity: 0,
                            transform: `translate(${(dx / length) * DISSOLVE_DRIFT}px, ${
                                (dy / length) * DISSOLVE_DRIFT
                            }px)`,
                            filter: 'blur(2px)',
                        },
                    ],
                    {
                        duration: Math.max(140 / pace, finish - start),
                        delay: start,
                        easing: 'cubic-bezier(0.4, 0, 1, 1)',
                        fill: 'both',
                    }
                )
            )
        })
        return () => {
            animations.forEach((animation) => animation.cancel())
            frame.style.removeProperty('mask-image')
            frame.style.removeProperty('-webkit-mask-image')
        }
    }, [exiting])

    const handleResize = useCallback(
        async (direction: 'North' | 'South' | 'East' | 'West' | 'SouthEast') => {
            if (!isDesktop) return
            try {
                const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow')
                await WebviewWindow.getCurrent().startResizeDragging(direction)
            } catch {
                // ignore
            }
        },
        [isDesktop]
    )

    const handleCopy = useCallback(
        async (closeAfter = false) => {
            if (!translatedText) return
            try {
                await navigator.clipboard.writeText(translatedText)
            } catch {
                const ta = document.createElement('textarea')
                ta.value = translatedText
                ta.style.position = 'fixed'
                ta.style.opacity = '0'
                document.body.appendChild(ta)
                ta.select()
                document.execCommand('copy')
                document.body.removeChild(ta)
            }
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1600)
            if (onClose && (closeAfter || settings.inlineAutoCloseAfterCopy)) {
                // Long enough to see the check mark.
                window.setTimeout(onClose, closeAfter ? 160 : 420)
            }
        },
        [translatedText, onClose, settings.inlineAutoCloseAfterCopy]
    )

    const canReplace = Boolean(sourceEditable && onReplace && translatedText && !isLoading)

    // Keyboard micro-shortcuts inside the floating card:
    // - Ctrl/Cmd+C (no text highlighted): copy full translation with animated checkmark
    // - Ctrl/Cmd+Shift+C: copy and close
    // - Ctrl/Cmd+Shift+Enter: replace the selected text with the result
    // - Alt+1..4: switch between 翻译 / 润色 / 总结 / 解释
    // - Ctrl/Cmd+Enter: expand into the full translator window
    // - Esc: fold the mode switcher or close the language menu first, then the popup
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && railState === 'open') {
                e.preventDefault()
                e.stopImmediatePropagation()
                closeRail()
                return
            }
            if (e.key === 'Escape' && langMenuOpen) {
                e.preventDefault()
                e.stopImmediatePropagation()
                setLangMenuOpen(false)
                return
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !e.altKey) {
                const selection = window.getSelection()?.toString()
                if (e.shiftKey && translatedText) {
                    e.preventDefault()
                    void handleCopy(true)
                } else if (!e.shiftKey && !selection && translatedText) {
                    e.preventDefault()
                    void handleCopy()
                }
                return
            }
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') {
                e.preventDefault()
                if (canReplace) onReplace?.(translatedText)
                return
            }
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && onExpand) {
                e.preventDefault()
                onExpand()
                return
            }
            if (e.altKey && !e.ctrlKey && !e.metaKey && onSwitchMode) {
                const idx = Number(e.key) - 1
                if (idx >= 0 && idx < MINIMAL_MODES.length) {
                    e.preventDefault()
                    onSwitchMode(MINIMAL_MODES[idx].mode)
                }
            }
        }
        // Capture: runs before the popup window's own Esc (close) handler on
        // the document, however often this effect re-registers.
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
    }, [translatedText, handleCopy, onExpand, onSwitchMode, langMenuOpen, canReplace, onReplace, railState, closeRail])

    // Follow the end of a streaming result, until the user scrolls up.
    const resultRef = useRef<HTMLDivElement>(null)
    const followRef = useRef(true)
    useEffect(() => {
        followRef.current = true
        if (resultRef.current) resultRef.current.scrollTop = 0
    }, [enterTick, refreshTick, originalText, activeMode])
    const handleResultScroll = useCallback(() => {
        const el = resultRef.current
        if (el) followRef.current = isScrolledToBottom(el)
    }, [])
    useLayoutEffect(() => {
        const el = resultRef.current
        if (!isLoading || !followRef.current || !el) return
        if (el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight
    }, [translatedText, reasoning, isLoading])

    // Any empty part of the card moves the window: its margins, the gaps
    // between rows, the space beside and between lines of text, and the
    // whole dock but its buttons. Text stays selectable, controls stay
    // controls. The move starts only after the pointer travels 3px, so a
    // click (or the dock's double click, which expands) is never swallowed.
    const handleDragMouseDown = useCallback(
        (e: React.MouseEvent) => {
            if (!isDesktop || e.button !== 0) return
            const target = e.target as HTMLElement
            if (target.closest(DRAG_EXCLUDED)) return
            if (!target.closest('[data-drag-anywhere]')) {
                if (isOnScrollbar(target, e.clientX, e.clientY) || isOverText(e.clientX, e.clientY)) return
            }
            // Not over text: no text selection starts here either.
            e.preventDefault()
            const startX = e.screenX
            const startY = e.screenY
            const cleanup = (ev?: MouseEvent) => {
                window.removeEventListener('mousemove', onMove)
                window.removeEventListener('mouseup', cleanup)
                // A plain click on empty space still clears a selection.
                if (ev?.type === 'mouseup') window.getSelection()?.removeAllRanges()
            }
            const onMove = (ev: MouseEvent) => {
                if ((ev.buttons & 1) === 0) {
                    cleanup()
                    return
                }
                if (Math.hypot(ev.screenX - startX, ev.screenY - startY) < 3) return
                window.removeEventListener('mousemove', onMove)
                window.removeEventListener('mouseup', cleanup)
                void import('@tauri-apps/api/webviewWindow')
                    .then(({ getCurrentWebviewWindow }) => getCurrentWebviewWindow().startDragging())
                    .catch(() => undefined)
            }
            window.addEventListener('mousemove', onMove)
            window.addEventListener('mouseup', cleanup)
        },
        [isDesktop]
    )
    const handleDragDoubleClick = useCallback(
        (e: React.MouseEvent) => {
            if ((e.target as HTMLElement).closest('button, [data-no-drag]')) return
            onExpand?.()
        },
        [onExpand]
    )

    // Clicks in the transparent margin around the card are clicks outside it.
    const handleViewportMouseDown = useCallback(
        (e: React.MouseEvent) => {
            if (e.button !== 0) return
            if (e.target === e.currentTarget || e.target === frameRef.current) {
                onOutsideClick?.()
            }
        },
        [onOutsideClick]
    )

    useEffect(() => {
        if (!langMenuOpen) return
        const onDown = (e: MouseEvent) => {
            const target = e.target as HTMLElement | null
            if (!target?.closest('[data-lang-menu]')) setLangMenuOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
    }, [langMenuOpen])

    const errorInfo = useMemo(
        () =>
            errorMessage
                ? classifyInlineError(errorMessage, {
                      status: errorStatus,
                      online: typeof navigator === 'undefined' ? true : navigator.onLine,
                  })
                : null,
        [errorMessage, errorStatus]
    )

    const handleRetryClick = useCallback(() => {
        setRetryingSpin(true)
        onRetry?.()
        window.setTimeout(() => setRetryingSpin(false), 540)
    }, [onRetry])

    const langFrom = shortLangLabel(sourceLang)
    const langTo = shortLangLabel(targetLang)
    const langPairText = langTo ? (langFrom ? `${langFrom} → ${langTo}` : langTo) : ''

    const resultDirection = useMemo(() => {
        const lang = activeMode === 'polishing' ? sourceLang : targetLang ?? sourceLang
        return lang ? getLangConfig(lang).direction : 'ltr'
    }, [activeMode, sourceLang, targetLang])

    const trimmedSource = originalText.trim()

    // Remounting a SpeakerIcon stops its playback: speech never outlives the
    // popup closing, a new selection, or a mode switch.
    const speakerKey = `${enterTick}|${trimmedSource}|${activeMode}|${exiting}`

    const resultParagraphs = useMemo(
        () => (renderFormat === 'markdown' ? [] : parseResultParagraphs(translatedText, isWordMode)),
        [renderFormat, translatedText, isWordMode]
    )

    const hasThinking = thinkingStartedAt !== undefined
    const showLangMenuButton = Boolean(onSetTargetLang) && activeMode !== 'polishing' && Boolean(targetLang)
    const showSkeleton = isLoading && !translatedText
    const showError = !isLoading && Boolean(errorMessage) && !translatedText
    // No close button by default on the desktop (a click outside closes the
    // popup); it shows when the setting asks for it, and always while pinned.
    // The browser extension keeps it.
    const showCorner = Boolean(onClose) && (!isDesktop || Boolean(settings.inlineShowCloseButton) || pinned)
    // A dictionary entry starts with the word itself.
    const showSourceInMeta = Boolean(trimmedSource) && !isWordMode

    // Below COMPACT_DOCK_WIDTH the thinking chip drops its words.
    useLayoutEffect(() => {
        const dock = dockRef.current
        if (!dock || typeof ResizeObserver === 'undefined') return
        const measure = () => setCompactDock(dock.clientWidth < COMPACT_DOCK_WIDTH)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(dock)
        return () => observer.disconnect()
    }, [enterTick])

    const renderLangPair = () => (
        <>
            {langFrom && !compactDock && (
                <>
                    <span>{langFrom}</span>
                    <svg
                        className={styles.langArrow}
                        width='10'
                        height='10'
                        viewBox='0 0 24 24'
                        fill='none'
                        stroke='currentColor'
                        strokeWidth='2'
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        aria-hidden='true'
                    >
                        <path d='M5 12h14' />
                        <path d='m13 6 6 6-6 6' />
                    </svg>
                </>
            )}
            <span className={styles.langTo} data-lang-to=''>
                {langTo}
            </span>
        </>
    )

    const renderLongText = (chars: number) => (
        <div className={styles.noticeBox}>
            <div className={styles.errorTitle}>这段文字较长（{formatCharCount(chars)} 字）</div>
            <div className={styles.errorHint}>处理会花较多时间和额度，确认后再发送。</div>
            <div className={styles.errorActions}>
                {onConfirmLong && (
                    <button
                        type='button'
                        className={`${styles.noticeBtn} ${styles.noticePrimary}`}
                        onClick={onConfirmLong}
                    >
                        仍然处理
                    </button>
                )}
                {onExpand && (
                    <button type='button' className={styles.noticeBtn} onClick={onExpand}>
                        在完整界面打开
                    </button>
                )}
            </div>
        </div>
    )

    const renderError = (info: NonNullable<typeof errorInfo>) => {
        const counting = autoRetryLeft !== undefined
        const hint = counting ? `${autoRetryLeft} 秒后自动重试` : info.hint
        return (
            <div className={styles.errorBox}>
                <div className={styles.errorTitle}>{info.title}</div>
                {hint && <div className={styles.errorHint}>{hint}</div>}
                <div className={styles.errorActions}>
                    {info.action === 'settings' && onOpenSettings && (
                        <button
                            type='button'
                            className={`${styles.errorBtn} ${styles.errorPrimary}`}
                            onClick={onOpenSettings}
                        >
                            打开设置
                        </button>
                    )}
                    {onRetry && (
                        <button
                            type='button'
                            className={`${styles.errorBtn} ${info.action === 'retry' ? styles.errorPrimary : ''}`}
                            onClick={handleRetryClick}
                        >
                            {counting ? '立即重试' : '重试'}
                        </button>
                    )}
                    {counting && onCancelAutoRetry && (
                        <button type='button' className={styles.errorBtn} onClick={onCancelAutoRetry}>
                            取消
                        </button>
                    )}
                    {info.action === 'retry' && info.kind === 'unknown' && onOpenSettings && (
                        <button type='button' className={styles.errorBtn} onClick={onOpenSettings}>
                            打开设置
                        </button>
                    )}
                    <button
                        type='button'
                        className={styles.errorDetailsToggle}
                        onClick={() => setErrorDetailsOpen((v) => !v)}
                        aria-expanded={errorDetailsOpen}
                    >
                        {errorDetailsOpen ? '收起详情' : '详情'}
                    </button>
                </div>
                {errorDetailsOpen && (
                    <div className={styles.errorDetails}>
                        {errorStatus ? `HTTP ${errorStatus}\n` : ''}
                        {errorMessage}
                    </div>
                )}
            </div>
        )
    }

    return (
        <div
            className={styles.viewport}
            style={{
                ...accentVariables(accent, themeType === 'dark'),
                justifyContent: alignBottom ? 'flex-end' : 'flex-start',
            }}
            onMouseDown={handleViewportMouseDown}
        >
            <div className={styles.frame} ref={frameRef}>
                <div
                    key={enterTick}
                    ref={cardRef}
                    onMouseDown={handleDragMouseDown}
                    className={`${styles.card} ${reveal ? styles.cardRevealing : ''} ${
                        dissolve ? styles.cardDissolving : exiting ? styles.cardExiting : ''
                    }`}
                >
                    {/* Streaming Aurora Ribbon */}
                    <div className={styles.auroraBar} style={{ opacity: isLoading ? 1 : 0 }} />
                    {/* One sweep when a pinned popup takes a new selection in place */}
                    {refreshTick > 0 && <div key={refreshTick} className={styles.auroraSweep} />}

                    {/* Frameless resize edges: width only */}
                    {isDesktop && (
                        <>
                            <div
                                data-no-drag=''
                                className={`${styles.resizeHandle} ${styles.resizeE}`}
                                onMouseDown={() => handleResize('East')}
                            />
                            <div
                                data-no-drag=''
                                className={`${styles.resizeHandle} ${styles.resizeW}`}
                                onMouseDown={() => handleResize('West')}
                            />
                        </>
                    )}

                    {/* Close, floating in the top-right corner (a setting, or pinned) */}
                    {showCorner && (
                        <div data-reveal='' className={styles.cornerActions}>
                            {onClose && (
                                <button
                                    type='button'
                                    className={styles.iconBtn}
                                    onClick={onClose}
                                    title='关闭 (Esc)'
                                    aria-label='Close'
                                >
                                    <svg
                                        width='14'
                                        height='14'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                        stroke='currentColor'
                                        strokeWidth='2'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    >
                                        <line x1='18' y1='6' x2='6' y2='18' />
                                        <line x1='6' y1='6' x2='18' y2='18' />
                                    </svg>
                                </button>
                            )}
                        </div>
                    )}

                    {/* Hero Result Canvas */}
                    <div
                        data-reveal=''
                        ref={resultRef}
                        className={styles.resultArea}
                        dir={resultDirection}
                        onScroll={handleResultScroll}
                        style={{ fontSize: settings.fontSize ? Math.min(18, Math.max(13, settings.fontSize)) : 14.5 }}
                    >
                        {showCorner && <span className={styles.cornerSpacer} aria-hidden='true' />}
                        {longTextChars !== undefined && !isLoading ? (
                            renderLongText(longTextChars)
                        ) : showSkeleton ? (
                            <div className={styles.skeletonBox}>
                                <div className={styles.skeletonBar} style={{ width: '92%' }} />
                                <div className={styles.skeletonBar} style={{ width: '76%', animationDelay: '120ms' }} />
                                <div className={styles.skeletonBar} style={{ width: '50%', animationDelay: '240ms' }} />
                            </div>
                        ) : showError && errorInfo ? (
                            renderError(errorInfo)
                        ) : isLoading && !translatedText ? null : (
                            <div key={refreshTick} className={styles.resultFade}>
                                {renderFormat === 'markdown' ? (
                                    <>
                                        {translatedText && <Markdown>{translatedText}</Markdown>}
                                        {isLoading && <span className={styles.caret} />}
                                    </>
                                ) : (
                                    <PlainResult
                                        paragraphs={resultParagraphs}
                                        caretClassName={isLoading ? styles.caret : undefined}
                                        classes={styles}
                                    />
                                )}
                                {!isLoading && errorMessage && translatedText && (
                                    <div className={styles.errorBox} style={{ marginTop: 10 }}>
                                        <div>{errorInfo?.title ?? errorMessage}</div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* The full source and the reasoning unfold above the dock */}
                    <Fold open={sourceExpanded && showSourceInMeta} innerClassName={styles.foldInner}>
                        <div className={styles.metaPanel}>
                            <div className={styles.metaPanelText}>{trimmedSource}</div>
                            {sourceLang && (
                                <span title='朗读原文' style={{ display: 'inline-flex', opacity: 0.72 }}>
                                    <SpeakerIcon
                                        key={speakerKey}
                                        size={13}
                                        lang={sourceLang}
                                        text={trimmedSource}
                                        provider={settings.tts?.provider}
                                        voice={settings.tts?.voices?.find((v) => v.lang === sourceLang)?.voice}
                                        rate={settings.tts?.rate}
                                        volume={settings.tts?.volume}
                                    />
                                </span>
                            )}
                        </div>
                    </Fold>
                    <Fold open={reasoningOpen && Boolean(reasoning.trim())} innerClassName={styles.foldInner}>
                        <div className={`${styles.metaPanel} ${styles.thinkPanel}`}>{reasoning.trim()}</div>
                    </Fold>

                    {/* Dock: modes · source · language pair · thinking · actions, in one row */}
                    <div
                        data-reveal=''
                        ref={dockRef}
                        className={styles.dock}
                        data-drag-anywhere=''
                        onDoubleClick={handleDragDoubleClick}
                    >
                        <div className={styles.modeWrap} data-mode-rail=''>
                            <button
                                type='button'
                                className={`${styles.utilBtn} ${styles.modeBtn}`}
                                onClick={toggleRail}
                                title={`${activeModeItem.label} · 切换模式 (Alt+1~4)`}
                                aria-label='Switch mode'
                                aria-haspopup='menu'
                                aria-expanded={railState === 'open'}
                            >
                                <ModeIcon mode={activeMode} />
                            </button>
                            {railState !== 'closed' && (
                                <div
                                    className={`${styles.modeTrack} ${styles.modeRail} ${
                                        railState === 'closing' ? styles.modeRailClosing : ''
                                    }`}
                                    role='menu'
                                    data-no-drag=''
                                >
                                    <div
                                        className={styles.modeIndicator}
                                        style={{
                                            transform: `translateX(${indicatorStyle.left}px)`,
                                            width: `${indicatorStyle.width}px`,
                                            opacity: indicatorStyle.ready ? 1 : 0,
                                        }}
                                    />
                                    {MINIMAL_MODES.map((item, index) => {
                                        const isActive = item.mode === activeMode
                                        return (
                                            <button
                                                key={item.mode}
                                                ref={(el) => {
                                                    tabRefs.current[item.mode] = el
                                                }}
                                                type='button'
                                                role='menuitemradio'
                                                aria-checked={isActive}
                                                className={`${styles.modeTab} ${isActive ? styles.modeTabActive : ''}`}
                                                onClick={() => chooseMode(item.mode)}
                                                title={`Alt+${index + 1}`}
                                            >
                                                <span className={styles.modeTabInner}>
                                                    <ModeIcon mode={item.mode} size={12} />
                                                    {item.label}
                                                </span>
                                            </button>
                                        )
                                    })}
                                </div>
                            )}
                        </div>

                        {showSourceInMeta && (
                            <button
                                type='button'
                                className={`${styles.utilBtn} ${sourceExpanded ? styles.iconBtnActive : ''}`}
                                onClick={() => setSourceExpanded((prev) => !prev)}
                                title={sourceExpanded ? '收起原文' : '查看原文'}
                                aria-label='Source text'
                                aria-expanded={sourceExpanded}
                            >
                                <svg
                                    width='13'
                                    height='13'
                                    viewBox='0 0 24 24'
                                    fill='none'
                                    stroke='currentColor'
                                    strokeWidth='2'
                                    strokeLinecap='round'
                                    strokeLinejoin='round'
                                >
                                    <path d='M17 5H3' />
                                    <path d='M21 12H8' />
                                    <path d='M21 19H8' />
                                    <path d='M3 12v7' />
                                </svg>
                            </button>
                        )}
                        {langPairText &&
                            (showLangMenuButton ? (
                                <button
                                    type='button'
                                    ref={langBadgeRef}
                                    data-lang-menu
                                    className={`${styles.langBadge} ${styles.langBadgeBtn} ${
                                        langMenuOpen ? styles.langBadgeOpen : ''
                                    }`}
                                    onClick={() => setLangMenuOpen((v) => !v)}
                                    title='切换目标语言'
                                    aria-label={`${langPairText}，切换目标语言`}
                                    aria-haspopup='menu'
                                    aria-expanded={langMenuOpen}
                                >
                                    {renderLangPair()}
                                    <svg
                                        className={styles.langCaret}
                                        data-lang-caret=''
                                        width='8'
                                        height='8'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                        stroke='currentColor'
                                        strokeWidth='3'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                        aria-hidden='true'
                                    >
                                        <polyline points='6 9 12 15 18 9' />
                                    </svg>
                                </button>
                            ) : (
                                <span className={styles.langBadge}>{renderLangPair()}</span>
                            ))}

                        {hasThinking && thinkingStartedAt !== undefined && (
                            <ThinkingChip
                                startedAt={thinkingStartedAt}
                                endedAt={thinkingEndedAt}
                                loading={isLoading}
                                open={reasoningOpen}
                                onToggle={reasoning.trim() ? () => setReasoningOpen((v) => !v) : undefined}
                                className={styles.thinkChip}
                                activeClassName={styles.thinkChipActive}
                                compact={compactDock}
                            />
                        )}

                        <span className={styles.metaSpacer} />

                        <div className={styles.dockActions}>
                            <button
                                type='button'
                                className={`${styles.utilBtn} ${copied ? styles.copiedState : ''}`}
                                onClick={() => void handleCopy()}
                                disabled={!translatedText}
                                style={{ opacity: translatedText ? 1 : 0.35 }}
                                title={copied ? '已复制' : '复制译文 (Ctrl+C，Ctrl+Shift+C 复制并关闭)'}
                                aria-label='Copy'
                            >
                                {copied ? (
                                    <svg
                                        width='13'
                                        height='13'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                        stroke='currentColor'
                                        strokeWidth='2.3'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    >
                                        <polyline points='20 6 9 17 4 12' />
                                    </svg>
                                ) : (
                                    <svg
                                        width='13'
                                        height='13'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                        stroke='currentColor'
                                        strokeWidth='1.9'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    >
                                        <rect x='9' y='9' width='13' height='13' rx='2' ry='2' />
                                        <path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' />
                                    </svg>
                                )}
                            </button>

                            {canReplace && (
                                <button
                                    type='button'
                                    className={styles.utilBtn}
                                    onClick={() => onReplace?.(translatedText)}
                                    title='用结果替换原文 (Ctrl+Shift+Enter)'
                                    aria-label='Replace'
                                >
                                    <svg
                                        width='13'
                                        height='13'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                        stroke='currentColor'
                                        strokeWidth='1.9'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    >
                                        <polyline points='17 1 21 5 17 9' />
                                        <path d='M3 11V9a4 4 0 0 1 4-4h14' />
                                        <polyline points='7 23 3 19 7 15' />
                                        <path d='M21 13v2a4 4 0 0 1-4 4H3' />
                                    </svg>
                                </button>
                            )}

                            {isLoading && onStop ? (
                                <button
                                    type='button'
                                    className={styles.utilBtn}
                                    onClick={onStop}
                                    title='停止生成'
                                    aria-label='Stop'
                                >
                                    <svg width='13' height='13' viewBox='0 0 24 24' fill='currentColor'>
                                        <rect x='6' y='6' width='12' height='12' rx='2.5' />
                                    </svg>
                                </button>
                            ) : (
                                onRetry && (
                                    <button
                                        type='button'
                                        className={styles.utilBtn}
                                        onClick={handleRetryClick}
                                        title={provider ? `用 ${provider} 重新生成` : '重新生成'}
                                        aria-label='Retry'
                                    >
                                        <svg
                                            className={retryingSpin ? styles.spinning : undefined}
                                            width='13'
                                            height='13'
                                            viewBox='0 0 24 24'
                                            fill='none'
                                            stroke='currentColor'
                                            strokeWidth='1.9'
                                            strokeLinecap='round'
                                            strokeLinejoin='round'
                                        >
                                            <path d='M21 12a9 9 0 1 1-2.64-6.36' />
                                            <polyline points='21 3 21 9 15 9' />
                                        </svg>
                                    </button>
                                )
                            )}

                            {translatedText && (targetLang || sourceLang) && (
                                <div className={styles.utilBtn} title='朗读译文' data-no-drag=''>
                                    <SpeakerIcon
                                        key={speakerKey}
                                        size={13}
                                        lang={(activeMode === 'polishing' ? sourceLang : targetLang) ?? 'en'}
                                        text={translatedText}
                                        provider={settings.tts?.provider}
                                        voice={
                                            settings.tts?.voices?.find(
                                                (v) => v.lang === (activeMode === 'polishing' ? sourceLang : targetLang)
                                            )?.voice
                                        }
                                        rate={settings.tts?.rate}
                                        volume={settings.tts?.volume}
                                    />
                                </div>
                            )}

                            {onTogglePin && (
                                <button
                                    type='button'
                                    className={`${styles.utilBtn} ${pinned ? styles.iconBtnActive : ''}`}
                                    onClick={onTogglePin}
                                    title={pinned ? '取消固定' : '固定窗口（点别处不再关闭）'}
                                    aria-label='Pin'
                                    aria-pressed={pinned}
                                >
                                    <svg
                                        className={`${styles.pinIcon} ${pinned ? styles.pinIconPinned : ''}`}
                                        width='13'
                                        height='13'
                                        viewBox='0 0 24 24'
                                        fill={pinned ? 'currentColor' : 'none'}
                                        stroke='currentColor'
                                        strokeWidth='1.9'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    >
                                        <path d='M12 17v5' />
                                        <path d='M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' />
                                    </svg>
                                </button>
                            )}

                            {onExpand && (
                                <button
                                    type='button'
                                    className={styles.utilBtn}
                                    onClick={onExpand}
                                    title='展开完整界面 (Ctrl+Enter)'
                                    aria-label='Expand full translator'
                                >
                                    <svg
                                        width='12'
                                        height='12'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                        stroke='currentColor'
                                        strokeWidth='2.1'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    >
                                        <line x1='7' y1='17' x2='17' y2='7' />
                                        <polyline points='8 7 17 7 17 16' />
                                    </svg>
                                </button>
                            )}
                        </div>
                        {langMenuOpen && showLangMenuButton && (
                            <div ref={langMenuRef} className={styles.langMenu} data-lang-menu role='menu'>
                                {QUICK_TARGET_LANGS.map((lang) => (
                                    <button
                                        key={lang}
                                        type='button'
                                        role='menuitem'
                                        className={`${styles.langOption} ${
                                            lang === targetLang ? styles.langOptionActive : ''
                                        }`}
                                        onClick={() => {
                                            setLangMenuOpen(false)
                                            onSetTargetLang?.(lang)
                                        }}
                                    >
                                        {shortLangLabel(lang)}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    )
}
