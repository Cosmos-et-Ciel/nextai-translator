import { isRegistered, register, unregister, type ShortcutEvent } from '@tauri-apps/plugin-global-shortcut'
import { getSettings } from '@/common/utils'
import { sendNotification } from '@tauri-apps/plugin-notification'
import { commands, events } from './bindings'
import { ISettings } from '@/common/types'

const modifierKeys = [
    'OPTION',
    'ALT',
    'CONTROL',
    'CTRL',
    'COMMAND',
    'CMD',
    'SUPER',
    'SHIFT',
    'COMMANDORCONTROL',
    'COMMANDORCTRL',
    'CMDORCTRL',
    'CMDORCONTROL',
]

// On Windows the plugin fires once on key-down and again on key-up. Acting on
// both ran every hotkey twice: the second run copied from our own popup, read
// nothing and replaced the popup with the full window.
const onPressed =
    (action: () => unknown) =>
    (event: ShortcutEvent): void => {
        if (event.state !== 'Pressed') return
        void Promise.resolve(action()).catch(console.error)
    }

const isModifierKey = (key: string): boolean => {
    return modifierKeys.includes(key.toUpperCase())
}

export function isMissingNormalKey(hotkey: string): boolean {
    const tokens = hotkey.split('+').map((token) => token.trim().toUpperCase())
    return tokens.every((token) => isModifierKey(token))
}

export async function bindHotkey(oldHotKey?: string) {
    if (oldHotKey && !isMissingNormalKey(oldHotKey) && (await isRegistered(oldHotKey))) {
        await unregister(oldHotKey)
    }
    const settings = await getSettings()
    if (!settings.hotkey) return
    if (isMissingNormalKey(settings.hotkey)) {
        sendNotification({
            title: 'Cannot bind hotkey',
            body: `Hotkey must contain at least one normal key: ${settings.hotkey}`,
        })
        return
    }
    if (await isRegistered(settings.hotkey)) {
        await unregister(settings.hotkey)
    }
    await register(
        settings.hotkey,
        onPressed(() => commands.showTranslatorWindowWithSelectedTextCommand())
    ).then(() => {
        console.log('register hotkey success')
    })
}

export async function bindDisplayWindowHotkey(oldHotKey?: string) {
    if (oldHotKey && !isMissingNormalKey(oldHotKey) && (await isRegistered(oldHotKey))) {
        await unregister(oldHotKey)
    }
    const settings = await getSettings()
    if (!settings.displayWindowHotkey) return
    if (isMissingNormalKey(settings.displayWindowHotkey)) {
        sendNotification({
            title: 'Cannot bind hotkey',
            body: `Hotkey must contain at least one normal key: ${settings.displayWindowHotkey}`,
        })
        return
    }
    if (await isRegistered(settings.displayWindowHotkey)) {
        await unregister(settings.displayWindowHotkey)
    }
    await register(
        settings.displayWindowHotkey,
        onPressed(() => commands.showTranslatorWindowCommand())
    ).then(() => {
        console.log('register display window hotkey success')
    })
}

export async function bindOCRHotkey(oldOCRHotKey?: string) {
    if (oldOCRHotKey && !isMissingNormalKey(oldOCRHotKey) && (await isRegistered(oldOCRHotKey))) {
        await unregister(oldOCRHotKey)
    }
    const settings = await getSettings()
    if (!settings.ocrHotkey) return
    if (isMissingNormalKey(settings.ocrHotkey)) {
        sendNotification({
            title: 'Cannot bind hotkey',
            body: `Hotkey must contain at least one normal key: ${settings.ocrHotkey}`,
        })
        return
    }
    if (await isRegistered(settings.ocrHotkey)) {
        await unregister(settings.ocrHotkey)
    }
    await register(
        settings.ocrHotkey,
        onPressed(() => commands.startOcr())
    ).then(() => {
        console.log('OCR hotkey registered')
    })
}

export async function bindQuickTranslatorHotkey(oldHotKey?: string) {
    if (oldHotKey && !isMissingNormalKey(oldHotKey) && (await isRegistered(oldHotKey))) {
        await unregister(oldHotKey)
    }
    const settings = await getSettings()
    if (!settings.quickTranslatorHotkey) return
    if (isMissingNormalKey(settings.quickTranslatorHotkey)) {
        sendNotification({
            title: 'Cannot bind hotkey',
            body: `Hotkey must contain at least one normal key: ${settings.quickTranslatorHotkey}`,
        })
        return
    }
    if (await isRegistered(settings.quickTranslatorHotkey)) {
        await unregister(settings.quickTranslatorHotkey)
    }
    await register(
        settings.quickTranslatorHotkey,
        onPressed(() => commands.showQuickTranslatorWindowCommand())
    ).then(() => {
        console.log('quick translator hotkey registered')
    })
}

export async function bindWritingHotkey(oldWritingHotKey?: string) {
    if (oldWritingHotKey && !isMissingNormalKey(oldWritingHotKey) && (await isRegistered(oldWritingHotKey))) {
        await unregister(oldWritingHotKey)
    }
    const settings = await getSettings()
    if (!settings.writingHotkey) return
    if (isMissingNormalKey(settings.writingHotkey)) {
        sendNotification({
            title: 'Cannot bind hotkey',
            body: `Hotkey must contain at least one normal key: ${settings.writingHotkey}`,
        })
        return
    }
    if (await isRegistered(settings.writingHotkey)) {
        await unregister(settings.writingHotkey)
    }
    await register(
        settings.writingHotkey,
        onPressed(() => commands.writingCommand())
    ).then(() => {
        console.log('writing hotkey registered')
    })
}

export function onSettingsSave(oldSettings: ISettings) {
    events.configUpdatedEvent.emit()
    bindHotkey(oldSettings.hotkey)
    bindDisplayWindowHotkey(oldSettings.displayWindowHotkey)
    bindOCRHotkey(oldSettings.ocrHotkey)
    bindQuickTranslatorHotkey(oldSettings.quickTranslatorHotkey)
    bindWritingHotkey(oldSettings.writingHotkey)
}
