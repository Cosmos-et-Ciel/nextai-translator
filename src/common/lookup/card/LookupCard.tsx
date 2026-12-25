import {
    type MouseEvent as ReactMouseEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react'
import { designTokens } from '../../design/tokens'
import { useCurrentThemeType } from '../../hooks/useCurrentThemeType'
import { useSettings } from '../../hooks/useSettings'
import { getLangConfig } from '../../lang'
import { DEFAULT_MOTION_SPEED } from '../../motionSpeed'
import { type AccentPalette, DEFAULT_ACCENT_PALETTE } from '../../systemAccent'
import { isDesktopApp } from '../../utils'
import type { LookupSession, LookupState } from '../session'
import { compareVersions } from '../versions'
import { Answer } from './Answer'
import { canExplain, Dock, MODES, type PanelName } from './Dock'
import { dragWindowEdge, useWindowDrag } from './drag'
import { isScrolledToBottom } from './fit'
import { Fold } from './Fold'
import { Icon } from './icons'
import { QUICK_TARGETS, shortLangName } from './languages'
import { useCardMotion } from './motion'
import { cardOrigin, type InlinePlacement } from './placement'
import { Rail } from './Rail'
import { SpeakButton } from './SpeakButton'
import { statusOf } from './status'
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
                    className={`${styles.card} ${isRevealing ? styles.cardRevealing : ''} ${exit}`}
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

    useShortcuts({
        isLanguagesOpen: panel === 'languages',
        closeLanguages: () => setPanel(undefined),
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
                <Languages state={state} session={session} styles={styles} onDone={() => setPanel(undefined)} />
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

type PanelContentProps = Pick<CardContentProps, 'state' | 'session' | 'styles'>

function Languages({ state, session, styles, onDone }: PanelContentProps & { onDone: () => void }) {
    const { targetLang } = state
    const languages = !targetLang || QUICK_TARGETS.includes(targetLang) ? QUICK_TARGETS : [targetLang, ...QUICK_TARGETS]
    return (
        <div className={styles.languages} role='radiogroup' aria-label='目标语言'>
            {languages.map((lang) => (
                <button
                    key={lang}
                    type='button'
                    role='radio'
                    aria-checked={lang === targetLang}
                    className={`${styles.language} ${lang === targetLang ? styles.languageOn : ''}`}
                    onClick={() => {
                        onDone()
                        session.setTargetLang(lang)
                    }}
                >
                    {shortLangName(lang)}
                </button>
            ))}
        </div>
    )
}

/** The two versions of a checked answer, and what the model thought. */
function Explanation({ state, session, styles }: PanelContentProps) {
    const { thinking, refinement } = state
    const hasVersions = Boolean(refinement?.refined) && refinement?.status !== 'confirmed'
    return (
        <>
            <div className={styles.panelHead}>
                {hasVersions && refinement && (
                    <Rail
                        items={[
                            { value: 'refined', label: '精修版' },
                            { value: 'draft', label: '初稿' },
                        ]}
                        value={refinement.showing}
                        onChange={(version) => session.showVersion(version as 'draft' | 'refined')}
                        label='版本'
                        styles={styles}
                    />
                )}
                <span>{statusOf(state)?.hint}</span>
            </div>
            {thinking?.text.trim() && (
                <div className={styles.panel}>
                    <div className={styles.panelText}>{thinking.text.trim()}</div>
                </div>
            )}
        </>
    )
}

/** Copies the answer, and closes the popup afterwards if asked to or set to. */
function useCopy(session: LookupSession, onClose?: () => void) {
    const { inlineAutoCloseAfterCopy } = useSettings().settings
    const [hasCopied, setHasCopied] = useState(false)
    const timer = useRef<number>()
    useEffect(() => () => window.clearTimeout(timer.current), [])
    const copy = useCallback(
        async (closeAfter = false) => {
            const { text } = session.getState()
            if (!text) return
            session.markUsed()
            try {
                await navigator.clipboard.writeText(text)
            } catch {
                const area = document.createElement('textarea')
                area.value = text
                area.style.position = 'fixed'
                area.style.opacity = '0'
                document.body.append(area)
                area.select()
                document.execCommand('copy')
                area.remove()
            }
            setHasCopied(true)
            window.clearTimeout(timer.current)
            timer.current = window.setTimeout(() => setHasCopied(false), 1600)
            // Long enough to see the check mark.
            if (onClose && (closeAfter || inlineAutoCloseAfterCopy)) window.setTimeout(onClose, closeAfter ? 160 : 420)
        },
        [session, onClose, inlineAutoCloseAfterCopy]
    )
    return { hasCopied, copy }
}

/**
 * The scroll position of the answer. It stays at the start while text comes
 * in - people read from there - and follows the end only for a reader who
 * has scrolled down to it.
 */
function useReading({ source, mode, targetLang, text, isLoading, thinking }: LookupState, refreshTick: number) {
    const answerRef = useRef<HTMLDivElement>(null)
    const isFollowing = useRef(false)
    const [hasMore, setHasMore] = useState(false)
    const measure = useCallback(() => {
        const element = answerRef.current
        if (element) setHasMore(!isScrolledToBottom(element, 6))
    }, [])
    useLayoutEffect(() => {
        isFollowing.current = false
        if (answerRef.current) answerRef.current.scrollTop = 0
    }, [source, mode, targetLang, refreshTick])
    useLayoutEffect(() => {
        const element = answerRef.current
        if (element && isLoading && isFollowing.current) element.scrollTop = element.scrollHeight
        measure()
    }, [text, isLoading, thinking, measure])
    useEffect(() => {
        const element = answerRef.current
        if (!element || typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [measure])
    const onScroll = useCallback(() => {
        const element = answerRef.current
        if (element) isFollowing.current = element.scrollTop > 0 && isScrolledToBottom(element)
        measure()
    }, [measure])
    return { answerRef, hasMore, onScroll }
}

/** Below this the versions are too different for marks to help: the new one just fades in. */
const MARKABLE = 0.35

/** What a check changed, to mark it when it happens and while the versions are compared. */
function useChanges({ refinement, text }: LookupState, isComparing: boolean) {
    const [isNews, setIsNews] = useState(false)
    const { status, draft } = refinement ?? {}
    const previous = useRef({ status, draft })
    useLayoutEffect(() => {
        const { status: before, draft: draftBefore } = previous.current
        previous.current = { status, draft }
        const isNews = status === 'applied' && draft === draftBefore && before !== undefined && before !== 'applied'
        setIsNews(isNews)
        if (!isNews) return
        const timer = window.setTimeout(() => setIsNews(false), 2600)
        return () => window.clearTimeout(timer)
    }, [status, draft])
    const isShown = status === 'applied' && refinement?.showing === 'refined'
    const comparison = useMemo(
        () => (isShown && refinement?.refined ? compareVersions(refinement.draft, refinement.refined) : undefined),
        [isShown, refinement?.draft, refinement?.refined]
    )
    const isMarkable = comparison !== undefined && comparison.similarity >= MARKABLE
    return {
        changes: isMarkable && (isNews || isComparing) ? comparison.segments : undefined,
        keepMarks: isComparing,
        // Another text altogether: replace it as a whole.
        versionKey: comparison && !isMarkable ? text : 'text',
    }
}

interface Shortcuts {
    isLanguagesOpen: boolean
    closeLanguages: () => void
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
 * - Esc: fold the languages away first (the popup's window closes it)
 */
function useShortcuts(shortcuts: Shortcuts) {
    const latest = useRef(shortcuts)
    latest.current = shortcuts
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const { isLanguagesOpen, closeLanguages, copy, replace, expand, setMode } = latest.current
            const isCommand = event.ctrlKey || event.metaKey
            if (event.key === 'Escape') {
                if (!isLanguagesOpen) return
                event.preventDefault()
                event.stopImmediatePropagation()
                closeLanguages()
            } else if (isCommand && !event.altKey && event.key.toLowerCase() === 'c') {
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
        // Capture: before the popup window's own Esc handler on the document.
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
    }, [])
}
