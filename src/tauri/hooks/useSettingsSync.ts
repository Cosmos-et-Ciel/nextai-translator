import { useSWRConfig } from 'swr'
import { invalidateTauriSettingsCache } from '../../common/polyfills/tauri'
import { useWindowEvent } from './useWindowEvent'

/** The settings were saved, here or in another window: what shows or uses them follows at once. */
export function useSettingsSync(onChange?: () => void) {
    const { mutate } = useSWRConfig()
    useWindowEvent('config-updated-event', () => {
        invalidateTauriSettingsCache()
        void mutate('settings')
        void mutate('themeType')
        onChange?.()
    })
}
