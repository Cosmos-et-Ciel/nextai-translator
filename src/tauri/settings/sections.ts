import type { IconName } from '../../common/lookup/card/icons'
import { commands } from '../bindings'

export const SECTIONS = [
    { id: 'model', title: '模型', icon: 'model' },
    { id: 'selection', title: '划词', icon: 'caret' },
    { id: 'translation', title: '翻译', icon: 'translate' },
    { id: 'actions', title: '动作', icon: 'bolt' },
    { id: 'hotkeys', title: '快捷键', icon: 'keyboard' },
    { id: 'speech', title: '朗读', icon: 'speaker' },
    { id: 'appearance', title: '外观与窗口', icon: 'palette' },
    { id: 'network', title: '网络与同步', icon: 'globe' },
    { id: 'about', title: '关于', icon: 'info' },
] as const satisfies readonly { id: string; title: string; icon: IconName }[]

export type SectionId = (typeof SECTIONS)[number]['id']

/** Where the page that opens the settings leaves the section for them: they may not be there yet. */
const WANTED = 'settings:section'

/** A window takes a moment to load, not longer. */
const RECENT_MS = 10000

/** Opens the settings, at a section if there is one to go to. */
export async function openSettings(section?: SectionId) {
    // Another window only hears of a value that is new.
    if (section) localStorage.setItem(WANTED, `${section} ${Date.now()}`)
    await commands.showSettingsWindowCommand()
}

/** The section that was asked for just now. */
export function wantedSection(): SectionId | undefined {
    const [id, at] = (localStorage.getItem(WANTED) ?? '').split(' ')
    if (!(Date.now() - Number(at) < RECENT_MS)) return
    return SECTIONS.find((it) => it.id === id)?.id
}

export function onSectionWanted(go: (section: SectionId) => void) {
    const onStorage = ({ key }: StorageEvent) => {
        const section = key === WANTED ? wantedSection() : undefined
        if (section) go(section)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
}
