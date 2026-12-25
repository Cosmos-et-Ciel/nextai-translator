/**
 * Stands in for `@aptabase/tauri` everywhere in the desktop app (an alias in
 * `vite.config.tauri.ts`): the original sends whatever the setting says.
 */
import { invoke } from '@tauri-apps/api/core'
import { getSettings } from '../common/utils'

type Props = Record<string, string | number>

/** Never rejects: an unhandled rejection is itself an event. */
export async function trackEvent(name: string, props?: Props): Promise<void> {
    try {
        const { disableCollectingStatistics } = await getSettings()
        if (!disableCollectingStatistics) await invoke('plugin:aptabase|track_event', { name, props })
    } catch {
        // Nobody misses it.
    }
}
