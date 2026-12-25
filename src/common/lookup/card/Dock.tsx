import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isWord } from '../direction'
import type { LookupSession, LookupState } from '../session'
import { Icon, type IconName } from './icons'
import { shortLangName } from './languages'
import { Rail } from './Rail'
import { SpeakButton } from './SpeakButton'
import { type LookupStatus, secondsBetween, statusOf } from './status'
import type { CardStyles } from './styles'

export const MODES: { mode: string; label: string; icon: IconName }[] = [
    { mode: 'translate', label: '翻译', icon: 'translate' },
    { mode: 'polishing', label: '润色', icon: 'polishing' },
    { mode: 'summarize', label: '总结', icon: 'summarize' },
    { mode: 'analyze', label: '解释', icon: 'analyze' },
]

/** What can unfold above the dock, one at a time. */
export type PanelName = 'source' | 'languages' | 'check'

/** Below this the dock names only the target language, and stands a little closer. */
const NARROW_WIDTH = 420
/** Below this the status is an icon and its seconds, without words. */
const TIGHT_WIDTH = 372
const RAIL_CLOSE_MS = 150

export interface DockProps {
    state: LookupState
    session: LookupSession
    styles: CardStyles
    panel?: PanelName
    onPanel: (panel: PanelName | undefined) => void
    hasCopied: boolean
    onCopy: () => void
    /** The selection can be replaced: it came from an editable control. */
    onReplace?: () => void
    pinned: boolean
    onTogglePin?: () => void
    onExpand?: () => void
    /** In a page: the dock is what `InnerContainer` drags the card by. */
    isPageHandle?: boolean
}

/** Everything there is to click, in one row: modes, source, language, status, actions. */
export function Dock(props: DockProps) {
    const { state, session, styles, panel, onPanel, hasCopied, onCopy, onReplace, pinned, onTogglePin, onExpand } =
        props
    const { source, sourceLang, targetLang, text, isLoading, heldChars, provider } = state
    const ref = useRef<HTMLDivElement>(null)
    const { isNarrow, isTight } = useRoom(ref)
    const [turns, setTurns] = useState(0)
    // A dictionary entry starts with the word itself and has its own speaker.
    const isEntry = state.isWordMode || (state.mode === 'translate' && isWord(source, sourceLang))
    const toggle = (name: PanelName) => onPanel(panel === name ? undefined : name)
    const tool = `${styles.tool} ${isNarrow ? styles.toolNarrow : ''}`

    const handleDoubleClick = (event: React.MouseEvent) => {
        if (!(event.target as HTMLElement).closest('button, [data-no-drag]')) onExpand?.()
    }

    return (
        <div
            ref={ref}
            className={styles.dock}
            data-reveal=''
            data-drag-anywhere=''
            data-tauri-drag-region={props.isPageHandle ? '' : undefined}
            onDoubleClick={handleDoubleClick}
        >
            <ModeSwitch state={state} session={session} styles={styles} onOpen={() => onPanel(undefined)} />
            {!isEntry && source.trim() && (
                <button
                    type='button'
                    className={`${tool} ${panel === 'source' ? styles.toolOn : ''}`}
                    onClick={() => toggle('source')}
                    title={panel === 'source' ? '收起原文' : '查看原文'}
                    aria-label='原文'
                    aria-expanded={panel === 'source'}
                >
                    <Icon name='source' />
                </button>
            )}
            {targetLang && (
                <LanguagePair
                    from={isNarrow || sourceLang === targetLang ? undefined : sourceLang}
                    to={targetLang}
                    isOpen={panel === 'languages'}
                    // Polishing stays in the language of the text.
                    onToggle={state.mode === 'polishing' ? undefined : () => toggle('languages')}
                    styles={styles}
                />
            )}
            <StatusChip
                state={state}
                session={session}
                styles={styles}
                isTight={isTight}
                isOpen={panel === 'check'}
                onToggle={() => toggle('check')}
            />
            <span className={styles.spacer} />
            <div className={styles.dockActions}>
                <button
                    type='button'
                    className={`${tool} ${hasCopied ? styles.toolDone : ''}`}
                    onClick={onCopy}
                    disabled={!text}
                    title={hasCopied ? '已复制' : '复制（Ctrl+C，加 Shift 复制后关闭）'}
                    aria-label='复制'
                >
                    <Icon name={hasCopied ? 'check' : 'copy'} weight={hasCopied ? 2.4 : undefined} />
                </button>
                {onReplace && (
                    <button
                        type='button'
                        className={tool}
                        onClick={onReplace}
                        disabled={!text || isLoading}
                        title='用结果替换原文（Ctrl+Shift+Enter）'
                        aria-label='替换原文'
                    >
                        <Icon name='replace' />
                    </button>
                )}
                {isLoading ? (
                    <button
                        type='button'
                        className={tool}
                        onClick={() => session.stop()}
                        title='停止'
                        aria-label='停止'
                    >
                        <Icon name='stop' />
                    </button>
                ) : (
                    <button
                        type='button'
                        className={tool}
                        onClick={() => {
                            setTurns((n) => n + 1)
                            session.retry()
                        }}
                        disabled={heldChars !== undefined}
                        title={provider ? `用 ${provider} 重新生成` : '重新生成'}
                        aria-label='重新生成'
                    >
                        <Icon key={turns} name='retry' className={turns > 0 ? styles.turning : undefined} />
                    </button>
                )}
                {!isEntry && (
                    <SpeakButton
                        key={`${source}\u0000${state.mode}\u0000${targetLang}`}
                        text={text}
                        lang={targetLang ?? sourceLang ?? 'en'}
                        label='朗读译文'
                        className={tool}
                        styles={styles}
                    />
                )}
                {onTogglePin && (
                    <button
                        type='button'
                        className={`${tool} ${pinned ? styles.toolOn : ''}`}
                        onClick={onTogglePin}
                        title={pinned ? '取消固定' : '固定（点别处不再关闭）'}
                        aria-label='固定'
                        aria-pressed={pinned}
                    >
                        <Icon name='pin' filled={pinned} className={pinned ? styles.pinDown : styles.pin} />
                    </button>
                )}
                {onExpand && (
                    <button
                        type='button'
                        className={tool}
                        onClick={onExpand}
                        title='展开完整界面（Ctrl+Enter）'
                        aria-label='展开完整界面'
                    >
                        <Icon name='expand' weight={2.1} />
                    </button>
                )}
            </div>
        </div>
    )
}

function useRoom(ref: RefObject<HTMLElement>) {
    const [width, setWidth] = useState(Infinity)
    useLayoutEffect(() => {
        const element = ref.current
        if (!element || typeof ResizeObserver === 'undefined') return
        const measure = () => setWidth(element.clientWidth)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [ref])
    return { isNarrow: width < NARROW_WIDTH, isTight: width < TIGHT_WIDTH }
}

type PartProps = Pick<DockProps, 'state' | 'session' | 'styles'>

/** The current mode's icon, which unfolds into all four. */
function ModeSwitch({ state, session, styles, onOpen }: PartProps & { onOpen: () => void }) {
    const [rail, setRail] = useState<'closed' | 'open' | 'closing'>('closed')
    const ref = useRef<HTMLDivElement>(null)
    const timer = useRef<number>()
    const current = MODES.find((it) => it.mode === state.mode)

    const close = useCallback((delay = 0) => {
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => {
            setRail((state) => (state === 'open' ? 'closing' : state))
            timer.current = window.setTimeout(() => setRail('closed'), RAIL_CLOSE_MS)
        }, delay)
    }, [])
    const open = () => {
        window.clearTimeout(timer.current)
        onOpen()
        setRail('open')
    }
    const choose = (mode: string) => {
        session.setMode(mode)
        // The pill slides there before the rail folds away.
        close(mode === state.mode ? 0 : 320)
    }
    useEffect(() => () => window.clearTimeout(timer.current), [])
    useEffect(() => {
        if (rail !== 'open') return
        const onDown = (event: MouseEvent) => {
            if (!ref.current?.contains(event.target as Node)) close()
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopImmediatePropagation()
            close()
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKeyDown, true)
        }
    }, [rail, close])

    return (
        <div ref={ref} className={styles.modes}>
            <button
                type='button'
                className={`${styles.tool} ${styles.toolMode}`}
                onClick={rail === 'open' ? () => close() : open}
                title={`${current?.label ?? '自定义动作'}，点击切换（Alt+1~4）`}
                aria-label='切换模式'
                aria-expanded={rail === 'open'}
            >
                <Icon name={current?.icon ?? 'spark'} />
            </button>
            {rail !== 'closed' && (
                <Rail
                    items={MODES.map(({ mode, label, icon }, i) => ({
                        value: mode,
                        title: `Alt+${i + 1}`,
                        label: (
                            <>
                                <Icon name={icon} size={12.5} />
                                {label}
                            </>
                        ),
                    }))}
                    value={state.mode}
                    onChange={choose}
                    label='模式'
                    className={`${styles.modeRail} ${rail === 'closing' ? styles.modeRailClosing : ''}`}
                    styles={styles}
                />
            )}
        </div>
    )
}

interface LanguagePairProps {
    from?: Parameters<typeof shortLangName>[0]
    to: Parameters<typeof shortLangName>[0]
    isOpen: boolean
    onToggle?: () => void
    styles: CardStyles
}

function LanguagePair({ from, to, isOpen, onToggle, styles }: LanguagePairProps) {
    return (
        <button
            type='button'
            className={`${styles.chip} ${isOpen ? styles.chipOn : ''}`}
            onClick={onToggle}
            disabled={!onToggle}
            title={onToggle ? '换一种目标语言' : '润色不改变语言'}
            aria-expanded={onToggle ? isOpen : undefined}
        >
            {from && (
                <>
                    <span>{shortLangName(from)}</span>
                    <Icon name='arrow' size={10} weight={2} />
                </>
            )}
            <span className={isOpen ? undefined : styles.target}>{shortLangName(to)}</span>
            {onToggle && (
                <Icon
                    name='chevron'
                    size={9}
                    weight={3}
                    className={`${styles.chevron} ${isOpen ? styles.chevronUp : ''}`}
                />
            )}
        </button>
    )
}

interface StatusChipProps extends PartProps {
    isTight: boolean
    isOpen: boolean
    onToggle: () => void
}

/** How the answer came about: thought out, checked, corrected. Opens the reasoning. */
function StatusChip({ state, session, styles, isTight, isOpen, onToggle }: StatusChipProps) {
    const status = statusOf(state)
    if (!status) return null
    const hasPanel = canExplain(state)
    const onClick = status.isOffer ? () => session.showVersion('refined') : hasPanel ? onToggle : undefined
    const verb = status.isOffer ? '点击查看' : isOpen ? '点击收起' : '点击看思考过程'
    const look = isOpen ? styles.chipOn : status.isActive || status.isOffer ? styles.chipActive : ''
    return (
        <button
            // A new state of affairs fades in instead of switching.
            key={status.label}
            type='button'
            className={`${styles.chip} ${styles.chipFresh} ${look}`}
            onClick={onClick}
            disabled={!onClick}
            title={onClick ? `${status.hint}。${verb}` : status.hint}
            aria-expanded={hasPanel && !status.isOffer ? isOpen : undefined}
        >
            <Icon name={status.icon} size={status.icon === 'check' ? 11 : 10} weight={2.6} />
            {!isTight && <span>{status.label}</span>}
            {status.time && <Seconds time={status.time} />}
        </button>
    )
}

/** Whether the check panel has anything to say. */
export function canExplain({ thinking, refinement }: LookupState): boolean {
    return Boolean(thinking?.text.trim() || (refinement?.refined && refinement.status !== 'confirmed'))
}

function Seconds({ time }: { time: NonNullable<LookupStatus['time']> }): ReactNode {
    const isRunning = time.endedAt === undefined
    const [, refresh] = useState(0)
    useEffect(() => {
        if (!isRunning) return
        const timer = window.setInterval(() => refresh((n) => n + 1), 100)
        return () => window.clearInterval(timer)
    }, [isRunning])
    return <span>{secondsBetween(time)}s</span>
}
