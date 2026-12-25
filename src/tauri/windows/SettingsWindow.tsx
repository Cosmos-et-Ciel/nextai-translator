import { InnerSettings } from '../../common/components/Settings'
import { useMemoWindow } from '../../common/hooks/useMemoWindow'
import { events } from '../bindings'
import { Window } from '../components/Window'

export function SettingsWindow() {
    // The window is built hidden and centred; show it once the settings have rendered (#1997).
    useMemoWindow({ size: false, position: false, show: true })

    return (
        <Window windowsTitlebarDisableDarkMode>
            <InnerSettings showFooter onSave={() => void events.configUpdatedEvent.emit()} />
        </Window>
    )
}
