import {
    type ClipboardEvent,
    type KeyboardEvent,
    type RefObject,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react'
import { Fold } from '../../common/lookup/card/Fold'
import { useClipboard, useEscape } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import { LanguagePicker } from '../../common/lookup/card/LanguagePicker'
import { shortLangName } from '../../common/lookup/card/languages'
import { SpeakButton } from '../../common/lookup/card/SpeakButton'
import type { CardStyles } from '../../common/lookup/card/styles'
import { guessLang } from '../../common/lookup/direction'
import { countChars, formatCharCount } from '../../common/lookup/longText'
import type { LookupSession, LookupState } from '../../common/lookup/session'
import type { TranslatorStyles } from './styles'

/** A longer selection is no word or phrase to be explained. */
const MAX_PICKED = 60

export interface Note {
    text: string
    isAlert?: boolean
}

interface SourceCardProps {
    state: LookupState
    session: LookupSession
    draft: string
    onDraft: (text: string) => void
    /** `isPasted`: nobody has looked at its length yet. */
    onSubmit: (text: string, isPasted?: boolean) => void
    /** Sends an edited text before something is done with it. */
    onBefore: () => void
    /** The draft is not what the answer is about. */
    isEdited: boolean
    /** What sending it does: the name of the current action. */
    verb: string
    editorRef: RefObject<HTMLTextAreaElement>
    fontSize: number
    onImage: (file: File) => void
    isDropping: boolean
    /** Said in place of the character count, for a moment. */
    note?: Note
    /** The user selected something in the text. */
    onPick?: (text: string) => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** The text: write it, paste it, read it from a picture. */
export function SourceCard(props: SourceCardProps) {
    const { state, session, draft, onDraft, onSubmit, isEdited, verb, editorRef, fontSize, onImage, note } = props
    const { cards, styles } = props
    const { view, sourceLang, choices } = state
    const [isPicking, setIsPicking] = useState(false)
    const [selection, setSelection] = useState('')
    const wasReplaced = useRef(false)
    const fileRef = useRef<HTMLInputElement>(null)
    const { hasCopied, write } = useClipboard()
    useEscape(isPicking, () => setIsPicking(false))
    // Read from the start, next to an answer that is.
    useLayoutEffect(() => {
        if (editorRef.current) editorRef.current.scrollTop = 0
    }, [editorRef, view])
    useEffect(() => setSelection(''), [draft])
    const isEmpty = !draft.trim()
    const picked = selection.trim()
    const isPhrase = picked !== '' && picked.length <= MAX_PICKED && picked !== draft.trim() && !/\n/.test(picked)
    const canExplain = isPhrase && !isEdited && picked !== state.word

    const handleKeyDown = (event: KeyboardEvent) => {
        // Enter also ends what an input method composes.
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
        event.preventDefault()
        onSubmit(draft)
    }

    const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
        const { items } = event.clipboardData
        const image = Array.from(items).find((it) => it.kind === 'file' && it.type.startsWith('image/'))
        const hasText = Array.from(items).some((it) => it.type === 'text/plain')
        const file = !hasText && image?.getAsFile()
        if (file) {
            event.preventDefault()
            onImage(file)
            return
        }
        const { selectionStart, selectionEnd, value } = event.currentTarget
        wasReplaced.current = selectionStart === 0 && selectionEnd === value.length
    }

    const handleChange = (text: string) => {
        onDraft(text)
        // A text pasted over everything is there to be looked up.
        if (wasReplaced.current && text.trim()) onSubmit(text, true)
        wasReplaced.current = false
    }

    const language = choices.from ? (
        <span className={styles.chipStrong}>{shortLangName(choices.from)}</span>
    ) : sourceLang && !isEdited ? (
        <span>
            自动 · <span className={styles.chipStrong}>{shortLangName(sourceLang)}</span>
        </span>
    ) : (
        <span>自动识别</span>
    )

    return (
        <section
            className={`${styles.card} ${styles.source} ${props.isDropping ? styles.sourceDropping : ''}`}
            aria-label='原文'
        >
            <textarea
                ref={editorRef}
                className={styles.editor}
                style={{ fontSize }}
                value={draft}
                onChange={(event) => handleChange(event.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                onSelect={({ currentTarget: { value, selectionStart, selectionEnd } }) => {
                    const text = value.slice(selectionStart, selectionEnd)
                    if (text === selection) return
                    setSelection(text)
                    if (text) props.onPick?.(text)
                }}
                // The selection is still there when the window comes back, but not when something else has the focus.
                onBlur={() => document.hasFocus() && setSelection('')}
                placeholder={props.isDropping ? '松开鼠标，读取图片里的文字' : `输入或粘贴文字，按 Enter ${verb}`}
                aria-label='原文'
                dir='auto'
                spellCheck={false}
            />
            <Fold isOpen={isPicking} className={cards.fold} innerClassName={cards.foldInner}>
                <LanguagePicker
                    isSource
                    value={choices.from ?? sourceLang}
                    automatic={{ hint: '由文字本身决定', isOn: !choices.from }}
                    onPick={(lang) => {
                        setIsPicking(false)
                        props.onBefore()
                        session.setSourceLang(lang)
                    }}
                    label='原文的语言'
                    styles={cards}
                />
            </Fold>
            <div className={`${cards.dock} ${styles.dock}`}>
                <button
                    type='button'
                    className={`${cards.chip} ${isPicking ? cards.chipOn : ''}`}
                    onClick={() => setIsPicking(!isPicking)}
                    title='指定原文的语言'
                    aria-expanded={isPicking}
                >
                    {language}
                    <Icon
                        name='chevron'
                        size={9}
                        weight={3}
                        className={`${cards.chevron} ${isPicking ? cards.chevronUp : ''}`}
                    />
                </button>
                <button
                    type='button'
                    className={cards.tool}
                    onClick={() => fileRef.current?.click()}
                    title='读取图片里的文字，也可以把图片粘贴或拖进来'
                    aria-label='读取图片里的文字'
                >
                    <Icon name='scan' />
                </button>
                <input
                    ref={fileRef}
                    type='file'
                    accept='image/*'
                    hidden
                    onChange={({ currentTarget }) => {
                        const file = currentTarget.files?.[0]
                        currentTarget.value = ''
                        if (file) onImage(file)
                    }}
                />
                {note ? (
                    <span key={note.text} className={`${styles.quiet} ${note.isAlert ? styles.quietAlert : ''}`}>
                        {note.text}
                    </span>
                ) : canExplain ? (
                    <button
                        key='explain'
                        type='button'
                        className={`${cards.chip} ${cards.chipOn} ${cards.chipFresh}`}
                        // The selection stays.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => session.explain(picked)}
                        title={`解释“${picked}”在这段文字里的意思`}
                    >
                        <Icon name='analyze' size={11} weight={2.2} />
                        <span>解释</span>
                        <span className={styles.chipText}>“{picked}”</span>
                    </button>
                ) : (
                    !isEmpty && (
                        <span className={styles.quiet}>
                            {selection
                                ? `选中 ${formatCharCount(countChars(selection))} 字符`
                                : `${formatCharCount(countChars(draft.trim()))} 字符`}
                        </span>
                    )
                )}
                <span className={cards.spacer} />
                {!isEmpty && (
                    <div className={`${cards.dockActions} ${cards.chipFresh}`}>
                        <button
                            type='button'
                            className={cards.tool}
                            onClick={() => {
                                onDraft('')
                                editorRef.current?.focus()
                            }}
                            title='清空'
                            aria-label='清空'
                        >
                            <Icon name='close' weight={2} />
                        </button>
                        <SpeakButton
                            key={picked || draft}
                            text={picked || draft}
                            lang={(!isEdited && sourceLang) || guessLang(draft)}
                            label={picked ? '朗读选中的文字' : '朗读原文'}
                            className={cards.tool}
                            styles={cards}
                        />
                        <button
                            type='button'
                            className={`${cards.tool} ${hasCopied ? cards.toolDone : ''}`}
                            onClick={() => void write(draft)}
                            title={hasCopied ? '已复制' : '复制原文'}
                            aria-label='复制原文'
                        >
                            <Icon name={hasCopied ? 'check' : 'copy'} weight={hasCopied ? 2.4 : undefined} />
                        </button>
                    </div>
                )}
                <button
                    type='button'
                    className={`${styles.submit} ${isEdited && !isEmpty ? styles.submitOn : ''}`}
                    onClick={() => {
                        onSubmit(draft)
                        editorRef.current?.focus()
                    }}
                    disabled={!isEdited || isEmpty}
                    title={`${verb}（Enter），换行用 Shift+Enter`}
                >
                    <span>{verb}</span>
                    <Icon name='enter' size={12} weight={2.4} />
                </button>
            </div>
        </section>
    )
}
