import { createContext, useContext } from 'react'
import type { SectionId } from './sections'

interface SettingsNav {
    go: (section: SectionId) => void
    /** The action that is open for editing. */
    actionId?: number
    /** The one that was open before. */
    lastActionId?: number
    openAction: (id: number | undefined) => void
}

export const NavContext = createContext<SettingsNav>({ go: () => undefined, openAction: () => undefined })
export const useNav = () => useContext(NavContext)
