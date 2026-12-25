import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { useEffect } from 'react'
import { setupAnalysis } from '../../common/analysis'
import { useMemoWindow } from '../../common/hooks/useMemoWindow'
import { usePinned } from '../../common/hooks/usePinned'
import { useSettings } from '../../common/hooks/useSettings'
import { lookupDeps } from '../../common/lookup/deps'
import { LookupSession } from '../../common/lookup/session'
import { commands } from '../bindings'
import { Window } from '../components/Window'
import { useSettingsSync } from '../hooks/useSettingsSync'
import { useWindowEvent } from '../hooks/useWindowEvent'
import { bindHotkeys, pauseHotkeys } from '../hotkeys'
import { saveSettings } from '../settings/save'
import { TranslatorView } from '../translator/TranslatorView'
import { LookupTrail } from '../translator/trail'
import { useWritingMode } from '../translator/writing'

const session = new LookupSession({
    ...lookupDeps,
    isReaderBusy: () => window.getSelection()?.isCollapsed === false,
})
const trail = new LookupTrail(session)

/** The full window. It is hidden rather than closed, and does what only one page can do for the app. */
export function TranslatorWindow() {
    // Rust alone decides whether this window shows: setup shows it unless the
    // launch is an autostart (`--silently`), and the tray, hotkeys and popup
    // show it on demand. Showing it from here too, keyed on
    // `settings.runAtStartup`, could open it at sign-in: a config read that
    // comes back empty while the session starts reads as runAtStartup off.
    useMemoWindow({ size: true, position: false, show: false })
    useAutoHide()
    useWritingMode()
    useEffect(() => {
        void setupAnalysis()
        void bindHotkeys()
    }, [])
    useSettingsSync(() => void bindHotkeys())
    useWindowEvent<boolean>('hotkeys-paused', (isOn) => void pauseHotkeys(isOn))
    useWindowEvent('toggle-orb', () => {
        saveSettings(({ alwaysShowIcons }) => ({ alwaysShowIcons: !alwaysShowIcons })).catch(console.error)
    })

    return (
        <Window isTranslatorWindow>
            <TranslatorView session={session} trail={trail} />
        </Window>
    )
}

/** Hides the window when it loses the focus, if it is set to and not pinned. */
function useAutoHide() {
    const { pinned } = usePinned()
    const { autoHideWindowWhenOutOfFocus } = useSettings().settings
    const isOn = Boolean(autoHideWindowWhenOutOfFocus) && !pinned
    useEffect(() => {
        let timer: number | undefined
        const listening = WebviewWindow.getCurrent().onFocusChanged(({ payload: isFocused }) => {
            window.clearTimeout(timer)
            if (isFocused) return
            commands.rememberActiveWindowCommand().catch(console.error)
            if (isOn) timer = window.setTimeout(() => void commands.autoHideTranslatorWindow(), 50)
        })
        return () => {
            window.clearTimeout(timer)
            void listening.then((stop) => stop())
        }
    }, [isOn])
}
