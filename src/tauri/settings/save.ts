import { invalidateTauriSettingsCache } from '../../common/polyfills/tauri'
import type { ISettings } from '../../common/types'
import { getSettings, setSettings } from '../../common/utils'
import { withWebDAVLock } from '../../common/webdav-schedule'
import { events } from '../bindings'

/**
 * Writes only what changed - a sync may have brought in other values since
 * they were read - and tells all windows and Rust.
 */
export async function saveSettings(
    change: Partial<ISettings> | ((settings: ISettings) => Partial<ISettings>)
): Promise<ISettings> {
    const saved = await withWebDAVLock(async () => {
        invalidateTauriSettingsCache()
        await setSettings(typeof change === 'function' ? change(await getSettings()) : change)
        return await getSettings()
    })
    await events.configUpdatedEvent.emit()
    return saved
}
