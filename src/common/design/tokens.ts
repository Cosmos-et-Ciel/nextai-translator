import type { CSSProperties } from 'react'
import { accentVariables, type AccentPalette } from '../systemAccent'

/**
 * The look every window shares, as CSS custom properties: styles name a
 * token, and `designTokens` gives it its value for the theme. The accent
 * tokens (`--nt-accent…`) follow Windows; see `accentVariables`.
 */

/** Segoe UI Variable for Latin and YaHei UI for CJK: clearer mixed lines than one face for both. */
export const FONT_STACK =
    '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif'
export const MONO_STACK = '"Cascadia Code", "JetBrains Mono", Consolas, monospace'

/** Things that arrive: quick, then settling. */
export const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)'
/** Things that leave. */
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
/** Small things that slide or pop, with a slight overshoot. */
export const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)'

const LIGHT = {
    // Surfaces, from the bottom up. All opaque: nothing shows through a card.
    '--nt-canvas': '#f4f5f8',
    '--nt-card': 'linear-gradient(180deg, #ffffff 0%, #fafbfd 100%)',
    '--nt-surface': '#ffffff',
    '--nt-raised': '#f1f2f5',
    '--nt-thumb': '#ffffff',
    // Fills on top of a surface: at rest, under the pointer, pressed.
    '--nt-fill': 'rgba(15, 23, 42, 0.045)',
    '--nt-fill-hover': 'rgba(15, 23, 42, 0.065)',
    '--nt-fill-press': 'rgba(15, 23, 42, 0.1)',
    '--nt-line': 'rgba(15, 23, 42, 0.09)',
    '--nt-line-strong': 'rgba(15, 23, 42, 0.18)',
    // Text, each step at least 4.5:1 on a card.
    '--nt-text-strong': '#0c1424',
    '--nt-text': '#1c2536',
    '--nt-text-2': '#475467',
    '--nt-text-3': '#626e82',
    '--nt-ok': '#04795a',
    '--nt-ok-fill': 'rgba(16, 185, 129, 0.13)',
    '--nt-danger': '#c42b1c',
    '--nt-danger-fill': 'rgba(196, 43, 28, 0.08)',
    '--nt-accent-wash': 'rgba(var(--nt-accent-rgb), 0.09)',
    '--nt-accent-wash-2': 'rgba(var(--nt-accent-rgb), 0.18)',
    '--nt-focus': 'rgba(var(--nt-accent-rgb), 0.55)',
    // Ends within the popup's 16px of transparent window: a wider one is cut off at its edge.
    '--nt-card-shadow':
        '0 5px 15px -2px rgba(15, 23, 42, 0.15), 0 1px 4px rgba(15, 23, 42, 0.08), inset 0 1px 0 #ffffff',
    '--nt-menu-shadow': '0 14px 32px -10px rgba(15, 23, 42, 0.24), 0 2px 8px -2px rgba(15, 23, 42, 0.08)',
    '--nt-thumb-shadow': '0 1px 3px rgba(15, 23, 42, 0.12), 0 1px 1px rgba(15, 23, 42, 0.05)',
}

export type DesignToken = keyof typeof LIGHT

const DARK: Record<DesignToken, string> = {
    '--nt-canvas': '#121318',
    '--nt-card': 'linear-gradient(180deg, #1d1e26 0%, #17181e 100%)',
    '--nt-surface': '#1f2029',
    '--nt-raised': '#282933',
    '--nt-thumb': '#41434f',
    '--nt-fill': 'rgba(255, 255, 255, 0.06)',
    '--nt-fill-hover': 'rgba(255, 255, 255, 0.09)',
    '--nt-fill-press': 'rgba(255, 255, 255, 0.14)',
    '--nt-line': 'rgba(255, 255, 255, 0.1)',
    '--nt-line-strong': 'rgba(255, 255, 255, 0.2)',
    '--nt-text-strong': '#f7f9fc',
    '--nt-text': '#e4e8ee',
    '--nt-text-2': '#b3bcc9',
    '--nt-text-3': '#929cab',
    '--nt-ok': '#6ee7b7',
    '--nt-ok-fill': 'rgba(16, 185, 129, 0.2)',
    '--nt-danger': '#ff99a4',
    '--nt-danger-fill': 'rgba(255, 153, 164, 0.12)',
    '--nt-accent-wash': 'rgba(var(--nt-accent-rgb), 0.15)',
    '--nt-accent-wash-2': 'rgba(var(--nt-accent-rgb), 0.28)',
    '--nt-focus': 'rgba(var(--nt-accent-rgb), 0.65)',
    '--nt-card-shadow':
        '0 5px 14px -2px rgba(0, 0, 0, 0.5), 0 1px 4px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.07)',
    '--nt-menu-shadow': '0 14px 32px -10px rgba(0, 0, 0, 0.75), 0 2px 8px -2px rgba(0, 0, 0, 0.42)',
    '--nt-thumb-shadow': '0 1px 4px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
}

/** Every token for one theme, for the `style` of a window's outermost element. */
export function designTokens(isDark: boolean, accent: AccentPalette): CSSProperties {
    return { ...(isDark ? DARK : LIGHT), ...accentVariables(accent, isDark) } as CSSProperties
}
