import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Action } from '../../../common/internal-services/db'
import { Icon } from '../../../common/lookup/card/icons'
import { actionService } from '../../../common/services/action'
import { modeItems } from '../../translator/modes'
import { ActionEditor, NEW_ACTION } from '../ActionEditor'
import { Button, Page } from '../controls'
import { useSettingsEditor } from '../editor'
import { useNav } from '../nav'
import { moved, shiftOf, zoomOf } from '../geometry'
import { providerForm } from '../providers'
import { useIsFound, useIsSearching } from '../search'
import { useSettingsStyles } from '../styles'

export function ActionsPage() {
    const styles = useSettingsStyles()
    const { actionId, openAction } = useNav()
    const { save } = useSettingsEditor()
    const isSearching = useIsSearching()
    const actions = useLiveQuery(() => actionService.list(), [])
    const action = actions?.find((it) => it.id === actionId)
    if (action && !isSearching) return <ActionEditor key={action.id} action={action} />
    const add = () =>
        save(async () => {
            const { id } = await actionService.create({ name: NEW_ACTION })
            openAction(id)
        })
    return (
        <Page
            section='actions'
            tool={
                <Button icon='plus' onClick={add}>
                    新建动作
                </Button>
            }
        >
            <div className={styles.group}>
                <div className={styles.card}>{actions && <ActionList actions={actions} />}</div>
                {!isSearching && (
                    <p className={styles.footnote}>
                        前四个内置动作在浮窗里也能直接切换。自己新建的动作出现在主窗口里；设为默认后，划词时也用它。
                    </p>
                )}
            </div>
        </Page>
    )
}

/** As high as the styles make a row. */
const ROW_HEIGHT = 54
const SETTLE_MS = 180

interface Drag {
    from: number
    to: number
    /** How far the row is from where it was. */
    offset: number
    /** Let go of: it slides to its place. */
    isSettling?: boolean
}

function ActionList({ actions }: { actions: Action[] }) {
    const styles = useSettingsStyles()
    const { save } = useSettingsEditor()
    const [drag, setDrag] = useState<Drag>()
    const start = useRef<{ y: number; zoom: number }>()
    // The new order shows before the database has it.
    const [order, setOrder] = useState<Action[]>()
    useEffect(() => setOrder(undefined), [actions])
    const shown = order ?? actions

    const move = (from: number, to: number) => {
        if (from === to) return
        const next = moved(shown, from, to)
        setOrder(next)
        save(() => actionService.bulkPut(next.map((action, idx) => ({ ...action, idx }))))
    }

    const latest = useRef(move)
    latest.current = move
    useEffect(() => {
        if (!drag?.isSettling) return
        const timer = window.setTimeout(() => {
            setDrag(undefined)
            latest.current(drag.from, drag.to)
        }, SETTLE_MS)
        return () => window.clearTimeout(timer)
    }, [drag])

    const grip = (index: number) => ({
        onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
            if (event.button !== 0 || drag) return
            event.currentTarget.setPointerCapture(event.pointerId)
            start.current = { y: event.clientY, zoom: zoomOf(event.currentTarget) }
            setDrag({ from: index, to: index, offset: 0 })
        },
        onPointerMove: (event: React.PointerEvent) => {
            if (!drag || drag.isSettling || !start.current) return
            const last = shown.length - 1
            const wanted = (event.clientY - start.current.y) / start.current.zoom
            const offset = Math.min((last - index) * ROW_HEIGHT, Math.max(-index * ROW_HEIGHT, wanted))
            setDrag({ from: index, to: index + Math.round(offset / ROW_HEIGHT), offset })
        },
        onPointerUp: () => {
            if (!drag || drag.isSettling) return
            setDrag({ ...drag, offset: (drag.to - drag.from) * ROW_HEIGHT, isSettling: true })
        },
        onPointerCancel: () => setDrag(undefined),
        onKeyDown: (event: React.KeyboardEvent) => {
            const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
            if (!step || !shown[index + step]) return
            event.preventDefault()
            move(index, index + step)
        },
    })

    return (
        <div className={drag ? styles.actionsMoving : ''}>
            {shown.map((action, index) => {
                const isHeld = drag?.from === index
                const y = !drag ? 0 : isHeld ? drag.offset : shiftOf(index, drag.from, drag.to) * ROW_HEIGHT
                return (
                    <ActionRow
                        key={action.id}
                        action={action}
                        grip={grip(index)}
                        className={
                            isHeld ? `${styles.actionHeld} ${drag.isSettling ? '' : styles.actionFollowing}` : ''
                        }
                        y={y}
                    />
                )
            })}
        </div>
    )
}

interface ActionRowProps {
    action: Action
    grip: React.HTMLAttributes<HTMLButtonElement>
    className: string
    y: number
}

function ActionRow({ action, grip, className, y }: ActionRowProps) {
    const styles = useSettingsStyles()
    const { openAction, lastActionId } = useNav()
    const { values } = useSettingsEditor()
    const isSearching = useIsSearching()
    const button = useRef<HTMLButtonElement>(null)
    const [{ value, label, icon }] = modeItems([action])
    const isDefault = value === (values.defaultTranslateMode === 'nop' ? 'translate' : values.defaultTranslateMode)
    const model = action.provider && [providerForm(action.provider).name, action.apiModel].filter(Boolean).join(' · ')

    // The one that was just edited is where the keyboard goes on.
    useLayoutEffect(() => {
        if (lastActionId === action.id) button.current?.focus({ preventScroll: true })
        // Only when the list comes back.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    if (!useIsFound(label, action.name, model, '动作 模式 提示词')) return null
    return (
        <div
            className={`${styles.action} ${className}`}
            style={y ? { transform: `translateY(${y}px)` } : undefined}
            data-row=''
        >
            {!isSearching && (
                <button
                    type='button'
                    className={styles.grip}
                    title='拖动来排序，也可以按 ↑ ↓'
                    aria-label={`移动 ${label}`}
                    {...grip}
                >
                    <Icon name='grip' size={15} weight={2.6} />
                </button>
            )}
            <button ref={button} type='button' className={styles.actionMain} onClick={() => openAction(action.id)}>
                <span className={styles.actionIcon}>
                    <Icon name={icon} size={15} />
                </span>
                <span className={styles.actionName}>{label}</span>
                {isDefault && <span className={styles.badge}>默认</span>}
                {model && <span className={styles.badge}>{model}</span>}
                <Icon name='forward' size={14} />
            </button>
        </div>
    )
}
