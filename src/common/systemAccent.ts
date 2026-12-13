/**
 * The Windows accent palette (WinRT `UISettings`), each shade as `#rrggbb`:
 * the accent itself and three lighter and three darker shades.
 */
export interface AccentPalette {
    light3: string
    light2: string
    light1: string
    base: string
    dark1: string
    dark2: string
    dark3: string
}

/** Windows 11's default blue, until the system's own palette arrives. */
export const DEFAULT_ACCENT_PALETTE: AccentPalette = {
    light3: '#99ebff',
    light2: '#4cc2ff',
    light1: '#0091f8',
    base: '#0078d4',
    dark1: '#0067c0',
    dark2: '#003e92',
    dark3: '#001a68',
}

function rgbTriple(hex: string) {
    const value = parseInt(hex.replace('#', ''), 16)
    return Number.isNaN(value) ? '0, 103, 192' : `${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}`
}

/**
 * The accent as CSS custom properties, picked the way WinUI picks them:
 * - `--nt-accent`: AccentFillColorDefault, Dark 1 on light surfaces and
 *   Light 2 on dark ones; `--nt-accent-rgb` is the same as `r, g, b` for
 *   `rgba(var(--nt-accent-rgb), alpha)`
 * - `--nt-accent-text`: AccentTextFillColorPrimary (Dark 2 / Light 3)
 * - `--nt-accent-alt`, `--nt-accent-alt2`: neighbouring shades for gradients
 * - `--nt-on-accent`: TextOnAccentFillColorPrimary, text on an accent fill
 */
export function accentVariables(palette: AccentPalette, isDark: boolean): Record<string, string> {
    const accent = isDark ? palette.light2 : palette.dark1
    return {
        '--nt-accent': accent,
        '--nt-accent-rgb': rgbTriple(accent),
        '--nt-accent-text': isDark ? palette.light3 : palette.dark2,
        '--nt-accent-alt': isDark ? palette.light3 : palette.light1,
        '--nt-accent-alt2': isDark ? palette.light1 : palette.light2,
        '--nt-on-accent': isDark ? '#000000' : '#ffffff',
    }
}

/** Whether two palettes are the same, to keep React state stable. */
export function samePalette(a: AccentPalette, b: AccentPalette) {
    return (Object.keys(a) as (keyof AccentPalette)[]).every((key) => a[key] === b[key])
}
