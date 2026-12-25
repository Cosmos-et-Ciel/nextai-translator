import { getCurrentWindow } from '@tauri-apps/api/window'
import { type HTMLAttributes, useEffect, useLayoutEffect, useState } from 'react'
import { designTokens } from '../../common/design/tokens'
import { useCurrentThemeType } from '../../common/hooks/useCurrentThemeType'
import { useThemeType } from '../../common/hooks/useThemeType'
import { useCardStyles } from '../../common/lookup/card/styles'
import { useSystemAccent } from '../hooks/useSystemAccent'
import { useWindowEvent } from '../hooks/useWindowEvent'

/**
 * The outermost element inside a window with a title bar. The tokens go to
 * the document, so that what BaseUI renders at the end of the page (menus,
 * dialogs) has them, too.
 */
export function Surface({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
    const styles = useCardStyles()
    const isDark = useCurrentThemeType() === 'dark'
    const { themeType } = useThemeType()
    const [focusTick, setFocusTick] = useState(0)
    useWindowEvent('tauri://focus', () => setFocusTick((n) => n + 1))
    const accent = useSystemAccent(focusTick)

    useLayoutEffect(() => {
        const { style } = document.documentElement
        for (const [name, value] of Object.entries(designTokens(isDark, accent))) style.setProperty(name, value)
        style.colorScheme = isDark ? 'dark' : 'light'
    }, [isDark, accent])

    // The title bar, which Windows draws.
    useEffect(() => {
        const theme = themeType === 'dark' || themeType === 'light' ? themeType : null
        getCurrentWindow()
            .setTheme(theme)
            .catch(() => undefined)
    }, [themeType])

    return <div className={`${styles.surface} ${className}`} {...props} />
}
