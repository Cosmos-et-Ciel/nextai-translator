import { useRef, useSyncExternalStore } from 'react'
import { useWidth } from '../../common/lookup/card/hooks'
import { Icon, type IconName } from '../../common/lookup/card/icons'
import { Rail } from '../../common/lookup/card/Rail'
import type { CardStyles } from '../../common/lookup/card/styles'
import { commands } from '../bindings'
import { Menu } from './Menu'
import { type ModeItem, splitModes } from './modes'
import type { TranslatorStyles } from './styles'
import type { LookupTrail } from './trail'

export type SideView = 'history' | 'vocabulary'

/** The menu button beside the modes, and the rail's own padding. */
const BESIDE_THE_MODES = 38

interface ToolbarProps {
    trail: LookupTrail
    modes: ModeItem[]
    mode: string
    onMode: (mode: string) => void
    view?: SideView
    onView: (view: SideView | undefined) => void
    pinned: boolean
    onTogglePin?: () => void
    /** Not while there is nothing to show in it. */
    onPopup?: () => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** What to do with the text on the left, and the window's own tools on the right. */
export function Toolbar(props: ToolbarProps) {
    const { trail, modes, mode, onMode, view, onView, pinned, onTogglePin, onPopup, cards, styles } = props
    const ref = useRef<HTMLDivElement>(null)
    const [shown, rest] = splitModes(modes, mode, useWidth(ref) - BESIDE_THE_MODES)
    const { canGoBack, canGoForward } = useSyncExternalStore(trail.subscribe, trail.getEnds)
    const hint = (value: string) => {
        const at = modes.findIndex((it) => it.value === value)
        return at < 9 ? `Alt+${at + 1}` : undefined
    }

    const tool = (icon: IconName, title: string, onClick: () => void, isOn = false, disabled = false) => (
        <button
            type='button'
            className={`${cards.tool} ${isOn ? cards.toolOn : ''}`}
            onClick={onClick}
            disabled={disabled}
            title={title}
            aria-label={title.replace(/（.*/, '')}
            aria-pressed={isOn || undefined}
        >
            <Icon name={icon} filled={icon === 'pin' && isOn} className={icon === 'pin' && !isOn ? cards.pin : ''} />
        </button>
    )
    const toggleView = (name: SideView) => onView(view === name ? undefined : name)

    return (
        <div className={styles.toolbar}>
            <div ref={ref} className={styles.modeBar}>
                <Rail
                    items={shown.map(({ value, label, icon }) => ({
                        value,
                        title: hint(value),
                        label: (
                            <>
                                <Icon name={icon} size={12.5} />
                                {label}
                            </>
                        ),
                    }))}
                    value={view ? '' : mode}
                    onChange={onMode}
                    label='动作'
                    className={styles.modeRail}
                    styles={cards}
                />
                <Menu
                    icon='more'
                    label='更多动作'
                    groups={[
                        rest.map(({ value, label, icon }) => ({
                            label,
                            icon,
                            title: hint(value),
                            onClick: () => onMode(value),
                        })),
                        [{ label: '管理动作…', onClick: () => void commands.showActionManagerWindow() }],
                    ]}
                    cards={cards}
                    styles={styles}
                />
            </div>
            <div className={styles.tools}>
                <div className={`${styles.trail} ${canGoBack || canGoForward ? '' : styles.trailIdle}`}>
                    {tool('back', '上一条（Alt+←）', () => trail.go(-1), false, !canGoBack)}
                    {tool('forward', '下一条（Alt+→）', () => trail.go(1), false, !canGoForward)}
                </div>
                {tool('history', '历史记录', () => toggleView('history'), view === 'history')}
                {tool('book', '生词本', () => toggleView('vocabulary'), view === 'vocabulary')}
                <div className={styles.divider} />
                {onTogglePin && tool('pin', pinned ? '取消置顶' : '窗口置顶', onTogglePin, pinned)}
                {tool('popup', '收成浮窗', () => onPopup?.(), false, !onPopup)}
                {tool('settings', '设置（Ctrl+,）', () => void commands.showSettingsWindowCommand())}
            </div>
        </div>
    )
}
