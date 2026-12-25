import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useSettings } from '../../common/hooks/useSettings'
import type { ISettings } from '../../common/types'
import { saveSettings } from './save'
import { type Save, SaveQueue, type SaveStatus } from './saveQueue'

/** The settings as the page shows them. There is no save button: a change is there at once, and saved right after. */
export interface SettingsEditor {
    values: ISettings
    update: (patch: Partial<ISettings>) => void
    /** Saves something else in its turn; without anything, tries again what failed. */
    save: (save?: Save) => void
    status: SaveStatus
}

const EditorContext = createContext<SettingsEditor | undefined>(undefined)
export const SettingsEditorProvider = EditorContext.Provider

export function useSettingsEditor(): SettingsEditor {
    const editor = useContext(EditorContext)
    if (!editor) throw new Error('Outside of the settings')
    return editor
}

// One for the page: closing the window waits for it.
let showStatus: (status: SaveStatus) => void = () => undefined
const queue = new SaveQueue((status) => showStatus(status))

/** Text that is still being typed; see `useTextDraft`. */
const drafts = new Set<() => void>()

export function onFlush(commit: () => void) {
    drafts.add(commit)
    return () => void drafts.delete(commit)
}

/** Takes over what is being typed, and waits until everything is saved. */
export async function flushSettings() {
    for (const commit of [...drafts]) commit()
    await queue.settled()
}

/** What is left to save once `patch` is: what has changed again since then has a turn of its own. */
export function withoutSaved(edits: Partial<ISettings>, patch: Partial<ISettings>): Partial<ISettings> {
    return Object.fromEntries(
        Object.entries(edits).filter(([name, value]) => !(name in patch) || value !== patch[name as keyof ISettings])
    )
}

export function useEditor(): SettingsEditor {
    const { settings, setSettings: showSaved } = useSettings()
    const [edits, setEdits] = useState<Partial<ISettings>>({})
    const [status, setStatus] = useState<SaveStatus>('idle')
    useEffect(() => {
        showStatus = setStatus
        return () => {
            showStatus = () => undefined
        }
    }, [])

    const update = useCallback(
        (patch: Partial<ISettings>) => {
            setEdits((current) => ({ ...current, ...patch }))
            queue.add(async () => {
                showSaved(await saveSettings(patch))
                setEdits((current) => withoutSaved(current, patch))
            })
        },
        [showSaved]
    )

    const values = useMemo(() => ({ ...settings, ...edits }), [settings, edits])
    return useMemo(() => ({ values, update, save: queue.add, status }), [values, update, status])
}
