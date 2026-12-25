import { getCurrentWindow } from '@tauri-apps/api/window'
import { useLiveQuery } from 'dexie-react-hooks'
import {
    type CSSProperties,
    type DragEvent,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react'
import { usePinned } from '../../common/hooks/usePinned'
import { useSettings } from '../../common/hooks/useSettings'
import type { HistoryItem, VocabularyItem } from '../../common/internal-services/db'
import { useCopy } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import { useCardStyles } from '../../common/lookup/card/styles'
import { guessLang } from '../../common/lookup/direction'
import { classifyInlineError } from '../../common/lookup/errors'
import { lookupFromHistory } from '../../common/lookup/history'
import type { LookupSession, LookupState } from '../../common/lookup/session'
import { actionService } from '../../common/services/action'
import { historyService } from '../../common/services/history'
import { defaultTTSProvider, doSpeak } from '../../common/tts'
import { isMacOS } from '../../common/utils'
import { commands } from '../bindings'
import { Surface } from '../components/Surface'
import { useSettingsSync } from '../hooks/useSettingsSync'
import { useWindowEvent } from '../hooks/useWindowEvent'
import { HistoryView } from './HistoryView'
import { readImage } from './image'
import { modeItems } from './modes'
import { Recent } from './Recent'
import { ResultCard } from './ResultCard'
import { type Note, SourceCard } from './SourceCard'
import { useTranslatorStyles } from './styles'
import { type SideView, Toolbar } from './Toolbar'
import type { LookupTrail } from './trail'
import { useOfferLookup } from './useOfferLookup'
import { VocabularyView } from './VocabularyView'

const NOTE_MS = 6000
const NO_ACTIONS: never[] = []

interface TranslatorViewProps {
    session: LookupSession
    trail: LookupTrail
}

/** The full window: a text, what the model makes of it, and everything looked up before. */
export function TranslatorView({ session, trail }: TranslatorViewProps) {
    const cards = useCardStyles()
    const styles = useTranslatorStyles()
    const { settings } = useSettings()
    const { pinned, setPinned } = usePinned()
    const state = useSyncExternalStore(session.subscribe, session.getState)
    const { view: lookup, source, mode, text, error, isLoading } = state
    const actions = useLiveQuery(() => actionService.list(), []) ?? NO_ACTIONS
    const modes = useMemo(() => modeItems(actions), [actions])
    /** What is being typed over the text of a lookup. */
    const [edit, setEdit] = useState<{ view: number; text: string }>()
    const [side, setSide] = useState<SideView>()
    const [note, setNote] = useState<Note>()
    const [isDropping, setIsDropping] = useState(false)
    const editorRef = useRef<HTMLTextAreaElement>(null)
    /** When something was last pressed, and when a text last came in by itself. */
    const pressedAt = useRef(0)
    const arrivedAt = useRef(0)
    // Another lookup brings its own text.
    const draft = edit?.view === lookup ? edit.text : source
    const isEdited = draft !== source
    const { hasCopied, copy } = useCopy(session)
    useOfferLookup()

    useEffect(() => {
        setEdit(undefined)
        setSide(undefined)
    }, [lookup])
    useEffect(() => session.refresh(), [session, actions])
    useEffect(() => {
        const timer = window.setTimeout(() => setNote(undefined), NOTE_MS)
        return () => window.clearTimeout(timer)
    }, [note])

    const submit = useCallback(
        (value: string, isPasted = false) => {
            if (!value.trim()) return
            const { source, isLoading, isStopped } = session.getState()
            if (value !== source) session.open(value, { keepChoices: true, confirmed: !isPasted })
            else if (!isLoading || isStopped) session.retry()
        },
        [session]
    )
    /** A text that is still being edited is what the next choice is about. */
    const settle = () => {
        if (isEdited && draft.trim()) session.open(draft, { keepChoices: true, confirmed: true })
    }
    const chooseMode = (value: string) => {
        setSide(undefined)
        if (isEdited && draft.trim()) session.open(draft, { mode: value, keepChoices: true, confirmed: true })
        else session.setMode(value)
    }
    const handleDraft = (value: string) => {
        setNote(undefined)
        const { source, view } = session.getState()
        const isEmptied = Boolean(source) && !value.trim()
        setEdit(isEmptied ? undefined : { view, text: value })
        if (isEmptied) session.clear()
    }

    // ---- What comes in from outside ----

    const takeOver = (next: LookupState) => {
        arrivedAt.current = Date.now()
        session.takeOver(next)
        setSide(undefined)
    }
    const openHistory = (item: HistoryItem) => {
        takeOver(lookupFromHistory(item, actions, settings))
        if (item.id !== undefined) void historyService.touch(item.id)
    }
    const openWord = ({ word, description }: VocabularyItem) => {
        const from = guessLang(word)
        takeOver({
            ...lookupFromHistory(
                {
                    text: word,
                    translatedText: `${word}\n${description}`,
                    sourceLang: from,
                    targetLang: guessLang(description),
                    actionMode: 'translate',
                    wordMode: true,
                    favorite: false,
                    createdAt: 0,
                    updatedAt: 0,
                },
                actions,
                settings
            ),
            isCollected: true,
        })
    }
    useWindowEvent<string>('change-text', (value) => {
        arrivedAt.current = Date.now()
        setSide(undefined)
        if (value.trim()) session.open(value, { keepChoices: true })
        // Only a screenshot without any text in it sends nothing.
        else setNote({ text: '没有读到文字', isAlert: true })
    })
    useWindowEvent<string>('lookup-handoff', (handoff) => takeOver(JSON.parse(handoff) as LookupState))
    useSettingsSync(() => {
        session.refresh()
        const { error, source } = session.getState()
        // The key was missing or wrong: with other settings it is worth another try.
        if (source && error && classifyInlineError(error.message, { status: error.status }).kind === 'auth') {
            session.retry()
        }
    })

    const readPicture = async (file: Blob) => {
        setSide(undefined)
        setNote({ text: '正在读取图片…' })
        try {
            const found = await readImage(file)
            if (found) submit(found, true)
            setNote(found ? undefined : { text: '图片里没有读到文字', isAlert: true })
        } catch (error) {
            console.error('Failed to read the picture', error)
            const isMissing = /Language package/i.test(String(error))
            setNote({ text: isMissing ? 'Windows 没有安装文字识别语言包' : '这张图片读不了', isAlert: true })
        }
    }
    const handleDragOver = (event: DragEvent) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setIsDropping(true)
    }
    const handleDrop = async (event: DragEvent) => {
        setIsDropping(false)
        const [file] = Array.from(event.dataTransfer.files)
        if (!file) return
        // Or the page would leave for the file.
        event.preventDefault()
        if (file.type.startsWith('image/')) await readPicture(file)
        else if (file.type.startsWith('text/') || /\.(txt|md|srt|log|csv|json)$/i.test(file.name)) {
            submit(await file.text(), true)
        } else setNote({ text: '只能读取图片和文本文件', isAlert: true })
    }

    // ---- Out to other apps, and to the popup ----

    const insert = useCallback(async () => {
        const { text, isLoading } = session.getState()
        if (!text || isLoading) return
        session.markUsed()
        try {
            await commands.insertTranslationIntoPreviousInput(text)
        } catch (error) {
            console.error('Failed to insert the answer', error)
            setNote({ text: '没有找到刚才的输入框', isAlert: true })
        }
    }, [session])
    const shrink = async () => {
        settle()
        const state = session.getState()
        await commands.showInlineLookupWindowCommand(JSON.stringify(state))
        await commands.hideTranslatorWindow()
        // The popup asks for the answer itself.
        if (state.isLoading) session.stop()
    }

    const togglePin = () => {
        void getCurrentWindow().setAlwaysOnTop(!pinned)
        setPinned(() => !pinned)
    }

    // ---- The keyboard ----

    const latest = useRef({ side, draft, modes, chooseMode })
    latest.current = { side, draft, modes, chooseMode }

    useEffect(() => editorRef.current?.focus(), [side])
    useWindowEvent('tauri://focus', () => {
        // A click that brought the window to the front comes first.
        window.setTimeout(() => {
            const { side, draft } = latest.current
            const editor = editorRef.current
            if (side || !editor) return
            const now = Date.now()
            const isClicked = now - pressedAt.current < 500
            if (isClicked) return
            editor.focus({ preventScroll: true })
            // Back for another text, most likely: typing or pasting replaces the last one.
            const { source, isLoading } = session.getState()
            if (draft === source && !isLoading && now - arrivedAt.current > 2000) editor.select()
        }, 80)
    })
    useEffect(() => {
        const onPress = () => {
            pressedAt.current = Date.now()
        }
        const onKeyDown = (event: KeyboardEvent) => {
            const { side, modes, chooseMode } = latest.current
            const { key, shiftKey, altKey } = event
            const isCommand = event.ctrlKey || event.metaKey
            const isIn = (tag: string) => document.activeElement?.tagName === tag
            if (key === 'Escape') {
                if (side) setSide(undefined)
            } else if ((isCommand && !shiftKey && !altKey && key === '[') || (altKey && key === 'ArrowLeft')) {
                event.preventDefault()
                trail.go(-1)
            } else if ((isCommand && !shiftKey && !altKey && key === ']') || (altKey && key === 'ArrowRight')) {
                event.preventDefault()
                trail.go(1)
            } else if (altKey && !isCommand && modes[Number(key) - 1]) {
                event.preventDefault()
                chooseMode(modes[Number(key) - 1].value)
            } else if (isCommand && shiftKey && key === 'Enter') {
                event.preventDefault()
                void insert()
            } else if (isCommand && !shiftKey && !altKey && key.toLowerCase() === 'c' && !side) {
                const editor = editorRef.current
                const isSelected =
                    Boolean(window.getSelection()?.toString()) ||
                    (isIn('TEXTAREA') && editor?.selectionStart !== editor?.selectionEnd)
                if (isSelected || isIn('INPUT')) return
                event.preventDefault()
                void copy()
            } else if (!side && !isIn('TEXTAREA') && !isIn('INPUT') && !altKey) {
                // Typing or pasting goes to the text, wherever the focus is.
                const isTyping = key.length === 1 && key !== ' ' && !isCommand
                const isPasting = isCommand && key.toLowerCase() === 'v'
                if (isTyping || isPasting) editorRef.current?.focus()
            }
        }
        // The side buttons of a mouse, as in a browser.
        const onMouseUp = (event: MouseEvent) => {
            if (event.button !== 3 && event.button !== 4) return
            event.preventDefault()
            trail.go(event.button === 3 ? -1 : 1)
        }
        document.addEventListener('mousedown', onPress, true)
        document.addEventListener('keydown', onKeyDown)
        document.addEventListener('mouseup', onMouseUp)
        return () => {
            document.removeEventListener('mousedown', onPress, true)
            document.removeEventListener('keydown', onKeyDown)
            document.removeEventListener('mouseup', onMouseUp)
        }
    }, [copy, insert, trail])

    const speakPicked = (picked: string) => {
        if (!settings.readSelectedWordsFromInputElementsText || picked.trim() === draft.trim()) return
        const lang = state.sourceLang ?? guessLang(draft)
        const { tts } = settings
        void doSpeak({
            text: picked,
            lang,
            provider: tts?.provider ?? defaultTTSProvider,
            voice: tts?.voices?.find((voice) => voice.lang === lang)?.voice,
            rate: tts?.rate,
            volume: tts?.volume,
            signal: new AbortController().signal,
        }).catch(console.error)
    }

    // ---- What it looks like ----

    const zoom = (settings.uiFontSize || 14) / 14
    const fontSize = Math.min(20, Math.max(13, settings.fontSize || 15)) / zoom
    const verb = modes.find((it) => it.value === mode)?.label ?? '发送'
    const canSwap = Boolean(text) && !isLoading && !error && !state.isWordMode && state.word === undefined && !isEdited
    const look = [
        styles.window,
        settings.enableBackgroundBlur ? styles.windowClear : '',
        isMacOS ? styles.windowMac : '',
    ].join(' ')

    return (
        <Surface
            className={look}
            style={{ zoom, '--nt-zoom': zoom } as CSSProperties}
            onDragOver={handleDragOver}
            onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropping(false)
            }}
            onDrop={(event) => void handleDrop(event).catch(console.error)}
        >
            <Toolbar
                trail={trail}
                modes={modes}
                mode={mode}
                onMode={chooseMode}
                view={side}
                onView={setSide}
                pinned={pinned}
                // On macOS it is in the title bar.
                onTogglePin={isMacOS ? undefined : togglePin}
                onPopup={draft.trim() ? () => void shrink().catch(console.error) : undefined}
                cards={cards}
                styles={styles}
            />
            {side === 'history' ? (
                <HistoryView onOpen={openHistory} cards={cards} styles={styles} />
            ) : side === 'vocabulary' ? (
                <VocabularyView onOpen={openWord} cards={cards} styles={styles} />
            ) : (
                <div className={styles.cards}>
                    <SourceCard
                        state={state}
                        session={session}
                        draft={draft}
                        onDraft={handleDraft}
                        onSubmit={submit}
                        onBefore={settle}
                        isEdited={isEdited}
                        verb={verb}
                        editorRef={editorRef}
                        fontSize={fontSize}
                        onImage={(file) => void readPicture(file)}
                        isDropping={isDropping}
                        note={note}
                        onPick={speakPicked}
                        cards={cards}
                        styles={styles}
                    />
                    <div className={styles.swapHost}>
                        <button
                            type='button'
                            className={styles.swap}
                            onClick={() => session.swap()}
                            disabled={!canSwap}
                            title='把结果译回去'
                            aria-label='对调方向'
                        >
                            <Icon name='swap' size={13} weight={2.1} />
                        </button>
                    </div>
                    <ResultCard
                        state={state}
                        session={session}
                        isStale={isEdited}
                        fontSize={fontSize}
                        hasCopied={hasCopied}
                        onCopy={() => void copy()}
                        onInsert={() => void insert()}
                        onBefore={settle}
                        cards={cards}
                        styles={styles}
                    >
                        <Recent
                            onOpen={openHistory}
                            onShowAll={() => setSide('history')}
                            cards={cards}
                            styles={styles}
                        />
                    </ResultCard>
                </div>
            )}
        </Surface>
    )
}
