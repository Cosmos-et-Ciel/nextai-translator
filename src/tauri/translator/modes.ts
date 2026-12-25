import { builtinActionModes } from '../../common/constants'
import type { Action } from '../../common/internal-services/db'
import { MODES } from '../../common/lookup/card/Dock'
import type { IconName } from '../../common/lookup/card/icons'

export interface ModeItem {
    /** A built-in action's mode, or a custom action's id. */
    value: string
    label: string
    icon: IconName
}

const BUILTIN = [...MODES, { mode: 'explain-code', label: '代码', icon: 'code' as const }]

/** The actions as the mode switch shows them, in the user's order. */
export function modeItems(actions: Action[]): ModeItem[] {
    if (actions.length === 0) return BUILTIN.map(({ mode, ...item }) => ({ value: mode, ...item }))
    return actions.map(({ id, mode, name }) => {
        const known = BUILTIN.find((it) => it.mode === mode)
        const isRenamed = builtinActionModes.every((it) => it.mode !== mode || it.name !== name)
        return {
            value: mode ?? String(id),
            label: known && !isRenamed ? known.label : name,
            icon: known?.icon ?? 'spark',
        }
    })
}

/** The name of a past lookup's action, which may be gone by now. */
export function modeLabel(mode: string | undefined, name = ''): string {
    return BUILTIN.find((it) => it.mode === mode)?.label ?? name
}

/** About as wide as the switch draws it: an icon, the label, and the space around them. */
function widthOf({ label }: ModeItem) {
    let width = 38
    for (const char of label) width += /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(char) ? 12 : 7
    return width
}

/** The modes that fit into `room` pixels, and the others. The current one is always among the first. */
export function splitModes(items: ModeItem[], current: string, room: number): [ModeItem[], ModeItem[]] {
    const active = items.find((it) => it.value === current)
    let left = room - (active ? widthOf(active) : 0)
    const shown = new Set(active && [active])
    for (const item of items) {
        if (item === active) continue
        left -= widthOf(item)
        if (left < 0) break
        shown.add(item)
    }
    return [items.filter((it) => shown.has(it)), items.filter((it) => !shown.has(it))]
}
