import { emit } from '@tauri-apps/api/event'
import { isRegistered, register, unregister, type ShortcutEvent } from '@tauri-apps/plugin-global-shortcut'
import { sendNotification } from '@tauri-apps/plugin-notification'
import { getSettings, normalizeHotkey } from '@/common/utils'
import { commands } from './bindings'

/** What each hotkey in the settings does. */
const ACTIONS = {
    hotkey: () => commands.showTranslatorWindowWithSelectedTextCommand(),
    displayWindowHotkey: () => commands.showTranslatorWindowCommand(),
    ocrHotkey: () => commands.startOcr(),
    quickTranslatorHotkey: () => commands.showQuickTranslatorWindowCommand(),
    writingHotkey: () => commands.writingCommand(),
}
type HotkeyName = keyof typeof ACTIONS

const MODIFIERS = ['OPTION', 'ALT', 'CONTROL', 'CTRL', 'COMMAND', 'CMD', 'SUPER', 'SHIFT']
MODIFIERS.push('COMMANDORCONTROL', 'COMMANDORCTRL', 'CMDORCTRL', 'CMDORCONTROL')

export function isMissingNormalKey(hotkey: string): boolean {
    return hotkey.split('+').every((token) => MODIFIERS.includes(token.trim().toUpperCase()))
}

// On Windows the plugin fires once on key-down and again on key-up. Acting on
// both ran every hotkey twice: the second run copied from our own popup, read
// nothing and replaced the popup with the full window.
const onPressed =
    (action: () => unknown) =>
    (event: ShortcutEvent): void => {
        if (event.state !== 'Pressed') return
        void Promise.resolve(action()).catch(console.error)
    }

const bound = new Map<HotkeyName, string>()
let isPaused = false

async function bind() {
    const settings = await getSettings()
    for (const name of Object.keys(ACTIONS) as HotkeyName[]) {
        const wanted = isPaused ? '' : normalizeHotkey(settings[name])
        const current = bound.get(name) ?? ''
        if (wanted === current) continue
        bound.delete(name)
        try {
            if (current && (await isRegistered(current))) await unregister(current)
            if (!wanted) continue
            if (isMissingNormalKey(wanted)) {
                sendNotification({ title: '快捷键没有生效', body: `除了修饰键，还需要一个普通按键：${wanted}` })
                continue
            }
            // From before the page was reloaded.
            if (await isRegistered(wanted)) await unregister(wanted)
            await register(wanted, onPressed(ACTIONS[name]))
            bound.set(name, wanted)
        } catch (error) {
            console.error('Failed to bind a hotkey', name, error)
            // The settings say so beside the hotkey, if they are open.
            void emit('hotkey-failed', { name, hotkey: wanted })
            sendNotification({ title: '快捷键没有生效', body: `可能已被其他软件占用：${wanted}` })
        }
    }
}

let binding: Promise<void> = Promise.resolve()

/**
 * Binds the hotkeys the way the settings say, and lets go of those they no
 * longer name. Only for the translator window: a hotkey calls back into the
 * page that registered it, and this page lives as long as the app does.
 */
export function bindHotkeys(): Promise<void> {
    // One after the other: two at a time would each take the other's hotkey for one of another program.
    binding = binding.then(bind).catch(console.error)
    return binding
}

/** Longer than anybody holds a key; the settings may be closed in the middle of it. */
const LONGEST_PAUSE = 30_000
let resume: number | undefined

/** None of them runs while the settings record a new one. */
export function pauseHotkeys(isOn: boolean): Promise<void> {
    window.clearTimeout(resume)
    if (isOn) resume = window.setTimeout(() => void pauseHotkeys(false), LONGEST_PAUSE)
    isPaused = isOn
    return bindHotkeys()
}
