/**
 * Hotkeys as the settings keep them: `ctrl+shift+q`, in the names that both
 * the global shortcut plugin and `writing.rs` understand.
 */

const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'] as const
type Modifier = (typeof MODIFIERS)[number]

/** Names from older versions and other systems. */
const ALIASES: Record<string, Modifier> = {
    control: 'ctrl',
    commandorcontrol: 'ctrl',
    commandorctrl: 'ctrl',
    cmdorctrl: 'ctrl',
    cmdorcontrol: 'ctrl',
    option: 'alt',
    meta: 'super',
    command: 'super',
    cmd: 'super',
}

const NAMES: Record<string, string> = {
    ctrl: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    super: 'Win',
    space: '空格',
    enter: 'Enter',
    tab: 'Tab',
    escape: 'Esc',
    backspace: 'Backspace',
    delete: 'Delete',
    insert: 'Insert',
    home: 'Home',
    end: 'End',
    pageup: 'PgUp',
    pagedown: 'PgDn',
    arrowup: '↑',
    arrowdown: '↓',
    arrowleft: '←',
    arrowright: '→',
    printscreen: 'PrtSc',
    backquote: '`',
    minus: '-',
    equal: '=',
    bracketleft: '[',
    bracketright: ']',
    backslash: '\\',
    semicolon: ';',
    quote: "'",
    comma: ',',
    period: '.',
    slash: '/',
}

const isModifier = (token: string): token is Modifier => (MODIFIERS as readonly string[]).includes(token)

function tokens(hotkey: string | undefined): string[] {
    const trimmed = hotkey?.trim().toLowerCase() ?? ''
    // Very old versions joined them with dashes.
    const parts = trimmed.includes('+') ? trimmed.split('+') : trimmed.split('-')
    return parts
        .map((it) => it.trim())
        .filter(Boolean)
        .map((it) => ALIASES[it] ?? it)
}

/** The keys as they are printed on the keyboard, for people. */
export function hotkeyCaps(hotkey: string | undefined): string[] {
    const all = tokens(hotkey)
    const ordered = [...MODIFIERS.filter((it) => all.includes(it)), ...all.filter((it) => !isModifier(it))]
    return ordered.map(
        (it) =>
            NAMES[it] ??
            it
                .replace(/^(key|digit)/, '')
                .replace(/^numpad/, '小键盘 ')
                .toUpperCase()
    )
}

/** Whether both are the same keys, however they are written. */
export function isSameHotkey(a: string | undefined, b: string | undefined): boolean {
    const [left, right] = [hotkeyCaps(a), hotkeyCaps(b)]
    return left.length > 0 && left.join('+') === right.join('+')
}

export interface KeyPress {
    code: string
    ctrlKey: boolean
    altKey: boolean
    shiftKey: boolean
    metaKey: boolean
}

export type Recorded =
    /** Only modifiers so far. */
    | { keys: string }
    | { hotkey: string }
    /** Would take the key away from every other program. */
    | { problem: string }

/** What a key press adds up to while a hotkey is recorded. */
export function readKeyPress({ code, ctrlKey, altKey, shiftKey, metaKey }: KeyPress): Recorded {
    const modifiers = [ctrlKey && 'ctrl', altKey && 'alt', shiftKey && 'shift', metaKey && 'super'].filter(Boolean)
    if (/^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/.test(code)) return { keys: modifiers.join('+') }
    const key = code.replace(/^(Key|Digit)/, '').toLowerCase()
    const isFunctionKey = /^f\d+$/.test(key)
    const isAlone = modifiers.length === 0 || (modifiers.length === 1 && shiftKey)
    if (!key || (isAlone && !isFunctionKey)) return { problem: '要带上 Ctrl、Alt 或 Win，否则平时打字也会触发。' }
    return { hotkey: [...modifiers, key].join('+') }
}
