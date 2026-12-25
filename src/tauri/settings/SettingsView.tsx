import { getCurrentWindow } from '@tauri-apps/api/window'
import {
    type CSSProperties,
    useCallback,
    useDeferredValue,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react'
import { useEscape } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import { Surface } from '../components/Surface'
import { useSettingsSync } from '../hooks/useSettingsSync'
import { flushSettings, SettingsEditorProvider, useEditor } from './editor'
import { NavContext } from './nav'
import { AboutPage } from './pages/AboutPage'
import { ActionsPage } from './pages/ActionsPage'
import { AppearancePage } from './pages/AppearancePage'
import { HotkeysPage } from './pages/HotkeysPage'
import { ModelPage } from './pages/ModelPage'
import { NetworkPage } from './pages/NetworkPage'
import { SelectionPage } from './pages/SelectionPage'
import { SpeechPage } from './pages/SpeechPage'
import { TranslationPage } from './pages/TranslationPage'
import type { SaveStatus } from './saveQueue'
import { SearchProvider } from './search'
import { onSectionWanted, type SectionId, SECTIONS, wantedSection } from './sections'
import { useSettingsStyles } from './styles'

const PAGES: Record<SectionId, () => JSX.Element> = {
    model: ModelPage,
    selection: SelectionPage,
    translation: TranslationPage,
    actions: ActionsPage,
    hotkeys: HotkeysPage,
    speech: SpeechPage,
    appearance: AppearancePage,
    network: NetworkPage,
    about: AboutPage,
}

export function SettingsView() {
    const styles = useSettingsStyles()
    const editor = useEditor()
    const [section, setSection] = useState<SectionId>(() => wantedSection() ?? 'model')
    const [action, setAction] = useState<{ id?: number; lastId?: number }>({})
    const [text, setText] = useState('')
    const query = useDeferredValue(text.trim())
    const content = useRef<HTMLDivElement>(null)
    useSettingsSync()
    useSaveBeforeClosing()

    const go = useCallback((next: SectionId) => {
        setText('')
        setAction({})
        setSection(next)
    }, [])
    useEffect(() => onSectionWanted(go), [go])
    const nav = useMemo(
        () => ({
            go,
            actionId: action.id,
            lastActionId: action.lastId,
            openAction: (id: number | undefined) => {
                setText('')
                setSection('actions')
                setAction((current) => ({ id, lastId: current.id }))
            },
        }),
        [go, action]
    )

    const isSearching = query !== ''
    useLayoutEffect(() => {
        if (content.current) content.current.scrollTop = 0
    }, [section, action.id, query])

    const { enableBackgroundBlur, uiFontSize } = editor.values
    const Page = PAGES[section]
    return (
        <SettingsEditorProvider value={editor}>
            <NavContext.Provider value={nav}>
                <Surface
                    className={`${styles.window} ${enableBackgroundBlur ? styles.windowClear : ''}`}
                    style={{ zoom: (uiFontSize || 14) / 14 } as CSSProperties}
                >
                    <Navigation
                        section={isSearching ? undefined : section}
                        onGo={go}
                        search={text}
                        onSearch={setText}
                        status={editor.status}
                        onRetry={() => editor.save()}
                    />
                    <main ref={content} className={`${styles.content} ${isSearching ? styles.contentFound : ''}`}>
                        <SearchProvider query={query}>
                            {isSearching ? (
                                <>
                                    {SECTIONS.map(({ id }) => {
                                        const Found = PAGES[id]
                                        return <Found key={id} />
                                    })}
                                    <p className={styles.nothing}>没有找到「{query}」</p>
                                </>
                            ) : (
                                <Page key={section} />
                            )}
                        </SearchProvider>
                    </main>
                </Surface>
            </NavContext.Provider>
        </SettingsEditorProvider>
    )
}

interface NavigationProps {
    section: SectionId | undefined
    onGo: (section: SectionId) => void
    search: string
    onSearch: (text: string) => void
    status: SaveStatus
    onRetry: () => void
}

/** As high as an entry and the space below it. */
const STEP = 36

function Navigation({ section, onGo, search, onSearch, status, onRetry }: NavigationProps) {
    const styles = useSettingsStyles()
    const field = useRef<HTMLInputElement>(null)
    const list = useRef<HTMLDivElement>(null)
    const index = SECTIONS.findIndex((it) => it.id === section)

    useEscape(search !== '', () => onSearch(''))
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return
            event.preventDefault()
            field.current?.select()
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
    }, [])

    const onArrow = (event: React.KeyboardEvent) => {
        const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
        const next = step && SECTIONS[index + step]
        if (!next) return
        event.preventDefault()
        onGo(next.id)
        list.current?.querySelectorAll('button')[index + step].focus()
    }

    return (
        <nav className={styles.nav} aria-label='设置'>
            <div className={styles.search}>
                <Icon name='search' size={14} />
                <input
                    ref={field}
                    type='search'
                    value={search}
                    onChange={(event) => onSearch(event.target.value)}
                    placeholder='搜索设置'
                    aria-label='搜索设置'
                    spellCheck={false}
                />
            </div>
            <div ref={list} className={styles.navItems} onKeyDown={onArrow}>
                {index >= 0 && (
                    <span className={styles.navMark} style={{ transform: `translateY(${index * STEP + 9}px)` }} />
                )}
                {SECTIONS.map(({ id, title, icon }) => (
                    <button
                        key={id}
                        type='button'
                        className={`${styles.navItem} ${id === section ? styles.navItemOn : ''}`}
                        onClick={() => onGo(id)}
                        aria-current={id === section ? 'page' : undefined}
                    >
                        <Icon name={icon} size={16} weight={1.8} />
                        {title}
                    </button>
                ))}
            </div>
            <Status status={status} onRetry={onRetry} />
        </nav>
    )
}

/** There is no button to save with, so this tells that it was done. */
function Status({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
    const styles = useSettingsStyles()
    const [isShown, setIsShown] = useState(false)
    useEffect(() => {
        if (status !== 'saved') return
        setIsShown(true)
        const timer = window.setTimeout(() => setIsShown(false), 1600)
        return () => window.clearTimeout(timer)
    }, [status])
    if (status === 'failed') {
        return (
            <div className={`${styles.status} ${styles.statusOn} ${styles.statusBad}`} role='alert'>
                没有保存成功
                <button type='button' className={styles.statusRetry} onClick={onRetry}>
                    重试
                </button>
            </div>
        )
    }
    return (
        <div className={`${styles.status} ${isShown ? styles.statusOn : ''}`} role='status'>
            <Icon name='check' size={12} weight={2.4} />
            已保存
        </div>
    )
}

/** Closing the window takes the page with it: what is being typed is saved first. */
function useSaveBeforeClosing() {
    useEffect(() => {
        const current = getCurrentWindow()
        const listening = current.onCloseRequested(async () => {
            await current.hide().catch(() => undefined)
            await flushSettings()
        })
        return () => {
            void listening.then((stop) => stop())
        }
    }, [])
}
