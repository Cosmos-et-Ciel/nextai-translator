import { type MouseEvent as ReactMouseEvent, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { designTokens } from '../../design/tokens'
import { useCurrentThemeType } from '../../hooks/useCurrentThemeType'
import { useSettings } from '../../hooks/useSettings'
import { getLangConfig } from '../../lang'
import { DEFAULT_MOTION_SPEED } from '../../motionSpeed'
import { type AccentPalette, DEFAULT_ACCENT_PALETTE } from '../../systemAccent'
import { isDesktopApp } from '../../utils'
import type { LookupSession, LookupState } from '../session'
import { Answer } from './Answer'
import { Dock, MODES, type PanelName } from './Dock'
import { dragWindowEdge, useWindowDrag } from './drag'
import { canExplain, Explanation } from './Explanation'
import { Fold } from './Fold'
import { useChanges, useCopy, useEscape, useReading } from './hooks'
import { Icon } from './icons'
import { LanguagePicker } from './LanguagePicker'
import { useCardMotion } from './motion'
import { cardOrigin, type InlinePlacement } from './placement'
import { SpeakButton } from './SpeakButton'
import { type CardStyles, FRAME_PADDING, useCardStyles } from './styles'
import { useSavedWidth, useWindowFit, type WindowFit } from './windowFit'

/** The card's width inside a page, where nobody drags its edges. */
const PAGE_WIDTH = 388

export interface LookupCardProps {
    session: LookupSession
    pinned?: boolean
    /** Counts the shows: each one plays the entrance; 0 until the first. */
    enterTick?: number
    /** Counts the texts a pinned popup took in place. */
    refreshTick?: number
    /** From the start of a close until the next show. */
    exiting?: boolean
    /** Desktop: where Rust put the window, how tall it is, and how tall it may get. */
    placement?: InlinePlacement | null
    height?: number
    maxHeight?: number
    /** The Windows accent palette; the card's accent follows it. */
    accent?: AccentPalette
    motionSpeed?: number
    /** The selection came from a control that accepts input. */
    sourceEditable?: boolean
    onOpenSettings?: () => void
    onReplace?: (text: string) => void
    onOutsideClick?: () => void
    onTogglePin?: () => void
    onExpand?: () => void
    onClose?: () => void
}

/** The popup: one lookup on a card, in its own transparent window or in a page. */
export function LookupCard(props: LookupCardProps) {
    const {
        session,
        enterTick = 0,
        exiting = false,
        placement = null,
        height,
        maxHeight = 640,
        accent = DEFAULT_ACCENT_PALETTE,
        motionSpeed = DEFAULT_MOTION_SPEED,
        onOutsideClick,
    } = props
    const styles = useCardStyles()
    const isDark = useCurrentThemeType() === 'dark'
    const isDesktop = isDesktopApp()
    const state = useSyncExternalStore(session.subscribe, session.getState)
    const { inlineLookupWidth } = useSettings().settings

    const frameRef = useRef<HTMLDivElement>(null)
    const cardRef = useRef<HTMLDivElement>(null)
    const isDormant = exiting || enterTick === 0
    const fit = useWindowFit(frameRef, {
        enterTick,
        isDormant,
        height,
        maxHeight,
        isAbove: placement?.placement === 'above',
        isStreaming: state.isLoading,
    })
    useSavedWidth(inlineLookupWidth, isDormant)
    const origin = useMemo(() => cardOrigin(placement), [placement])
    const { isRevealing, isDissolving } = useCardMotion(frameRef, cardRef, {
        enterTick,
        exiting,
        origin,
        speed: motionSpeed,
    })
    const handleDrag = useWindowDrag(isDesktop)

    // Clicks in the transparent margin around the card are clicks outside it.
    const handleMouseDown = (event: ReactMouseEvent) => {
        const isOutside = event.target === event.currentTarget || event.target === frameRef.current
        if (event.button === 0 && isOutside) onOutsideClick?.()
    }
    const exit = isDissolving ? styles.cardDissolving : exiting ? styles.cardExiting : ''
    const size = isDesktop
        ? { '--nt-frame': `${FRAME_PADDING}px`, '--nt-viewport-height': '100vh' }
        : { '--nt-viewport-width': `${PAGE_WIDTH}px` }

    return (
        <div
            className={styles.viewport}
            style={{
                ...designTokens(isDark, accent),
                ...size,
                ['--nt-max-height' as string]: `${maxHeight}px`,
                justifyContent: fit.isAbove ? 'flex-end' : 'flex-start',
                colorScheme: isDark ? 'dark' : 'light',
            }}
            onMouseDown={handleMouseDown}
        >
            <div ref={frameRef} className={styles.frame}>
                <div
                    key={enterTick}
                    ref={cardRef}
                    className={`${styles.surface} ${styles.card} ${isRevealing ? styles.cardRevealing : ''} ${exit}`}
                    onMouseDown={handleDrag}
                >
                    <CardContent {...props} state={state} styles={styles} fit={fit} isDesktop={isDesktop} />
                </div>
            </div>
        </div>
    )
}

interface CardContentProps extends LookupCardProps {
    state: LookupState
    styles: CardStyles
    fit: WindowFit
    isDesktop: boolean
}

function CardContent({
    session,
    state,
    styles,
    fit,
    isDesktop,
    pinned = false,
    refreshTick = 0,
    sourceEditable = false,
    onOpenSettings,
    onReplace,
    onTogglePin,
    onExpand,
    onClose,
}: CardContentProps) {
    const { settings } = useSettings()
    const { source, mode, text, isLoading, targetLang } = state
    const [panel, setPanel] = useState<PanelName>()
    const { hasCopied, copy } = useCopy(session, onClose)
    const { answerRef, hasMore, onScroll } = useReading(state, refreshTick)
    const { changes, keepMarks, versionKey } = useChanges(state, panel === 'check')
    // A click outside closes the popup, so the button is a setting - except
    // when pinned, and in a page.
    const hasCorner = Boolean(onClose) && (!isDesktop || Boolean(settings.inlineShowCloseButton) || pinned)
    const replace = sourceEditable && onReplace ? onReplace : undefined

    // Another text starts with everything folded away; another mode keeps
    // the source open.
    useEffect(() => setPanel(undefined), [source, refreshTick])
    useEffect(() => setPanel((current) => (current === 'check' ? undefined : current)), [mode, targetLang])

    useEscape(panel === 'languages', () => setPanel(undefined))
    useShortcuts({
        copy,
        replace: replace && text && !isLoading ? () => replace(text) : undefined,
        expand: onExpand,
        setMode: (next) => session.setMode(next),
    })

    return (
        <>
            <div className={`${styles.ribbon} ${isLoading ? styles.ribbonOn : ''}`} />
            {/* One sweep when a pinned popup takes a new selection. */}
            {refreshTick > 0 && <div key={refreshTick} className={`${styles.ribbon} ${styles.ribbonOnce}`} />}
            {isDesktop && (
                <>
                    <div
                        className={`${styles.edge} ${styles.edgeWest}`}
                        data-no-drag=''
                        onMouseDown={() => dragWindowEdge('West')}
                    />
                    <div
                        className={`${styles.edge} ${styles.edgeEast}`}
                        data-no-drag=''
                        onMouseDown={() => dragWindowEdge('East')}
                    />
                </>
            )}
            {hasCorner && (
                <div className={styles.corner} data-reveal=''>
                    <button
                        type='button'
                        className={styles.tool}
                        onClick={onClose}
                        title='关闭（Esc）'
                        aria-label='关闭'
                    >
                        <Icon name='close' weight={2} />
                    </button>
                </div>
            )}
            <div
                ref={answerRef}
                className={`${styles.answer} ${hasMore ? styles.answerMore : ''}`}
                data-reveal=''
                lang={targetLang}
                dir={targetLang ? getLangConfig(targetLang).direction : undefined}
                style={{ fontSize: settings.fontSize ? Math.min(18, Math.max(13, settings.fontSize)) : undefined }}
                onScroll={onScroll}
                aria-live='polite'
                aria-busy={isLoading}
            >
                {hasCorner && <span className={styles.cornerSpacer} aria-hidden='true' />}
                <Answer
                    key={versionKey}
                    state={state}
                    session={session}
                    styles={styles}
                    changes={changes}
                    keepMarks={keepMarks}
                    onOpenSettings={onOpenSettings}
                    onExpand={onExpand}
                />
            </div>

            <Panel fit={fit} styles={styles} isOpen={panel === 'source'}>
                <div className={styles.panel}>
                    <div className={styles.panelText}>{source.trim()}</div>
                    <SpeakButton
                        key={source}
                        text={source.trim()}
                        lang={state.sourceLang ?? 'en'}
                        label='朗读原文'
                        className={styles.tool}
                        styles={styles}
                    />
                </div>
            </Panel>
            <Panel fit={fit} styles={styles} isOpen={panel === 'languages'}>
                <LanguagePicker
                    value={targetLang}
                    onPick={(lang) => {
                        setPanel(undefined)
                        session.setTargetLang(lang)
                    }}
                    label='目标语言'
                    styles={styles}
                    fold={{ isInstant: fit.isAbove, onReserve: fit.reserve }}
                />
            </Panel>
            <Panel fit={fit} styles={styles} isOpen={panel === 'check' && canExplain(state)}>
                <Explanation state={state} session={session} styles={styles} />
            </Panel>

            <Dock
                state={state}
                session={session}
                styles={styles}
                panel={panel}
                onPanel={setPanel}
                hasCopied={hasCopied}
                onCopy={() => void copy()}
                onReplace={replace && (() => replace(text))}
                pinned={pinned}
                onTogglePin={onTogglePin}
                onExpand={onExpand}
                isPageHandle={!isDesktop}
            />
        </>
    )
}

interface PanelProps {
    fit: WindowFit
    styles: CardStyles
    isOpen: boolean
    children: React.ReactNode
}

function Panel({ fit, styles, isOpen, children }: PanelProps) {
    return (
        <Fold
            isOpen={isOpen}
            isInstant={fit.isAbove}
            onReserve={fit.reserve}
            className={styles.fold}
            innerClassName={styles.foldInner}
        >
            {children}
        </Fold>
    )
}

interface Shortcuts {
    copy: (closeAfter?: boolean) => Promise<void>
    replace?: () => void
    expand?: () => void
    setMode: (mode: string) => void
}

/**
 * - Ctrl+C with nothing selected: copy the answer; with Shift also close
 * - Ctrl+Shift+Enter: replace the selected text with the answer
 * - Ctrl+Enter: open in the full window
 * - Alt+1..4: switch the mode
 */
function useShortcuts(shortcuts: Shortcuts) {
    const latest = useRef(shortcuts)
    latest.current = shortcuts
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const { copy, replace, expand, setMode } = latest.current
            const isCommand = event.ctrlKey || event.metaKey
            if (isCommand && !event.altKey && event.key.toLowerCase() === 'c') {
                if (!event.shiftKey && window.getSelection()?.toString()) return
                event.preventDefault()
                void copy(event.shiftKey)
            } else if (isCommand && event.key === 'Enter') {
                event.preventDefault()
                if (event.shiftKey) replace?.()
                else expand?.()
            } else if (event.altKey && !isCommand) {
                const next = MODES[Number(event.key) - 1]
                if (!next) return
                event.preventDefault()
                setMode(next.mode)
            }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
    }, [])
}
