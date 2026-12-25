/* eslint-disable camelcase */
import { type ComponentType, lazy, Suspense } from 'react'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'

// Each window loads only its own code: the popup and the orb do not pay for
// the full translator and the settings.
const windows: Record<string, () => Promise<ComponentType>> = {
    translator: async () => (await import('./windows/TranslatorWindow')).TranslatorWindow,
    action_manager: async () => (await import('./windows/ActionManagerWindow')).ActionManagerWindow,
    settings: async () => (await import('./windows/SettingsWindow')).SettingsWindow,
    thumb: async () => (await import('./windows/ThumbWindow')).ThumbWindow,
    updater: async () => (await import('./windows/UpdaterWindow')).UpdaterWindow,
    screenshot: async () => (await import('./windows/ScreenshotWindow')).ScreenshotWindow,
    history: async () => (await import('./windows/HistoryWindow')).HistoryWindow,
    inline_lookup: async () => (await import('./windows/InlineLookupWindow')).InlineLookupWindow,
    quick_translator: async () => (await import('./windows/QuickTranslatorWindow')).QuickTranslatorWindow,
    writing_indicator: async () => (await import('./windows/WritingIndicatorWindow')).WritingIndicatorWindow,
}

const Window = lazy(async () => ({ default: await windows[WebviewWindow.getCurrent().label]() }))

export function App() {
    return (
        <Suspense fallback={null}>
            <Window />
        </Suspense>
    )
}
