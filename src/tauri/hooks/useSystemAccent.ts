import { useEffect, useState } from 'react'
import { DEFAULT_ACCENT_PALETTE, samePalette } from '../../common/systemAccent'
import { commands } from '../bindings'

/** The Windows accent palette, read again with every new `refreshKey`: a change applies without a restart. */
export function useSystemAccent(refreshKey?: unknown) {
    const [accent, setAccent] = useState(DEFAULT_ACCENT_PALETTE)
    useEffect(() => {
        commands
            .getSystemAccent()
            .then((next) => setAccent((current) => (samePalette(current, next) ? current : next)))
            .catch(() => undefined)
    }, [refreshKey])
    return accent
}
