import { useMemoWindow } from '../../common/hooks/useMemoWindow'
import { Window } from '../components/Window'
import { SettingsView } from '../settings/SettingsView'

export function SettingsWindow() {
    // The window is built hidden and centred; show it once the settings have rendered (#1997).
    useMemoWindow({ size: false, position: false, show: true })

    return (
        <Window>
            <SettingsView />
        </Window>
    )
}
