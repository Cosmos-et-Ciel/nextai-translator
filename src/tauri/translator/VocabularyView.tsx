import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import type { VocabularyItem } from '../../common/internal-services/db'
import { classifyInlineError } from '../../common/lookup/errors'
import { glance } from '../../common/lookup/card/format'
import { useClipboard } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import { Rail } from '../../common/lookup/card/Rail'
import { SpeakButton } from '../../common/lookup/card/SpeakButton'
import type { CardStyles } from '../../common/lookup/card/styles'
import { guessLang } from '../../common/lookup/direction'
import { vocabularyService } from '../../common/services/vocabulary'
import { translate } from '../../common/translate'
import { exportToCsv } from '../../common/utils'
import { Menu } from './Menu'
import { SearchField } from './SearchField'
import type { TranslatorStyles } from './styles'
import { orderWords, type WordOrder } from './words'

/** What the model can write around the words met most often. */
const ARTICLES = [
    { label: '小故事', prompt: 'an interesting story' },
    { label: '时政简报', prompt: 'a political newsletter' },
    { label: '体育快讯', prompt: 'a sports bulletin' },
    { label: '歌词', prompt: 'a catchy lyric' },
    { label: '小诗', prompt: 'a smooth poem' },
]
const ARTICLE_WORDS = 50

interface VocabularyViewProps {
    onOpen: (item: VocabularyItem) => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** The words kept from dictionary entries. */
export function VocabularyView({ onOpen, cards, styles }: VocabularyViewProps) {
    const all = useLiveQuery(() => vocabularyService.listItems(), [])
    const [search, setSearch] = useState('')
    const [order, setOrder] = useState<WordOrder>('recent')
    const [seed, setSeed] = useState(0)
    const [article, setArticle] = useState<(typeof ARTICLES)[number]>()
    const [note, setNote] = useState<{ text: string; isDone: boolean }>()
    const words = useMemo(() => orderWords(all ?? [], order, seed, search), [all, order, seed, search])
    useEffect(() => {
        if (!note) return
        const timer = window.setTimeout(() => setNote(undefined), 5000)
        return () => window.clearTimeout(timer)
    }, [note])

    if (!all) return <section className={`${styles.card} ${styles.view}`} />
    if (article) {
        return (
            <Article
                key={article.label}
                {...article}
                words={orderWords(all, 'frequent').slice(0, ARTICLE_WORDS)}
                onClose={() => setArticle(undefined)}
                cards={cards}
                styles={styles}
            />
        )
    }
    const handleExport = async () => {
        try {
            await exportToCsv(`nextai-translator-collection-${Date.now()}`, all)
            setNote({ text: '已存到桌面', isDone: true })
        } catch (error) {
            console.error('Failed to export the vocabulary', error)
            setNote({ text: '没能写入桌面', isDone: false })
        }
    }
    return (
        <section className={`${styles.card} ${styles.view}`} aria-label='生词本'>
            <div className={styles.viewHead}>
                <SearchField
                    value={search}
                    onChange={setSearch}
                    placeholder={all.length > 0 ? `搜索 ${all.length} 个生词` : '搜索生词'}
                    cards={cards}
                    styles={styles}
                />
                <Rail
                    items={[
                        { value: 'recent', label: '最近' },
                        { value: 'frequent', label: '常查' },
                        { value: 'random', label: '随机', title: '再点一次换一批顺序' },
                    ]}
                    value={order}
                    onChange={(value) => {
                        setOrder(value as WordOrder)
                        setSeed((n) => n + 1)
                    }}
                    label='排序'
                    className={styles.modeRail}
                    styles={cards}
                />
                <Menu
                    icon='spark'
                    label='用常查的生词写一篇短文'
                    align='end'
                    disabled={all.length === 0}
                    groups={[ARTICLES.map((it) => ({ label: it.label, onClick: () => setArticle(it) }))]}
                    cards={cards}
                    styles={styles}
                />
                {note && (
                    <span className={`${styles.quiet} ${note.isDone ? '' : styles.quietAlert}`} role='status'>
                        {note.text}
                    </span>
                )}
                <button
                    type='button'
                    className={`${cards.tool} ${note?.isDone ? cards.toolDone : ''}`}
                    onClick={() => void handleExport()}
                    disabled={all.length === 0}
                    title='导出 CSV 到桌面'
                    aria-label='导出 CSV'
                >
                    <Icon name={note?.isDone ? 'check' : 'export'} weight={note?.isDone ? 2.4 : undefined} />
                </button>
            </div>
            {words.length === 0 ? (
                <div className={styles.empty}>
                    <strong>{all.length > 0 ? '没有符合的生词' : '生词本还是空的'}</strong>
                    {all.length === 0 && '查单词时点词条旁边的星星，就会收在这里。'}
                </div>
            ) : (
                <div className={styles.scroller}>
                    {words.map((item) => (
                        <WordRow key={item.word} item={item} onOpen={onOpen} cards={cards} styles={styles} />
                    ))}
                </div>
            )}
        </section>
    )
}

function WordRow({ item, onOpen, cards, styles }: VocabularyViewProps & { item: VocabularyItem }) {
    const { word, description, reviewCount } = item
    const meaning = useMemo(() => glance(`${word}\n${description}`), [word, description])
    return (
        <div
            className={styles.row}
            role='button'
            tabIndex={0}
            onClick={(event) => {
                if (!(event.target as HTMLElement).closest('button')) onOpen(item)
            }}
            onKeyDown={(event) => {
                if (event.key === 'Enter' && event.target === event.currentTarget) onOpen(item)
            }}
        >
            <div className={styles.rowText}>
                <div className={`${styles.rowMain} ${styles.rowWord}`}>{word}</div>
                <div className={styles.rowSub}>{meaning}</div>
            </div>
            <div className={`${styles.rowEnd} ${styles.rowEndNarrow}`}>
                <span className={styles.rowTime}>{reviewCount > 1 && `查过 ${reviewCount} 次`}</span>
                <span className={styles.rowTools}>
                    <SpeakButton
                        text={word}
                        lang={guessLang(word)}
                        label='朗读单词'
                        className={cards.tool}
                        styles={cards}
                    />
                    <button
                        type='button'
                        className={cards.tool}
                        onClick={() => void vocabularyService.deleteItem(word)}
                        title='移出生词本'
                        aria-label='移出生词本'
                    >
                        <Icon name='trash' />
                    </button>
                </span>
            </div>
        </div>
    )
}

interface ArticleProps {
    label: string
    prompt: string
    words: VocabularyItem[]
    onClose: () => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** A short text around the collected words, which stand out in it. */
function Article({ label, prompt, words, onClose, cards, styles }: ArticleProps) {
    const [text, setText] = useState('')
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState('')
    const [run, setRun] = useState(0)
    const { hasCopied, write } = useClipboard()
    // The words as they were when it was asked for.
    const [used] = useState(() => words.map((it) => it.word))
    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        let written = ''
        const end = (message = '') => {
            if (signal.aborted) return
            setIsLoading(false)
            setError(message && classifyInlineError(message, { online: navigator.onLine }).title)
        }
        setText('')
        setError('')
        setIsLoading(true)
        translate({
            mode: 'big-bang',
            signal,
            text: used.join(','),
            articlePrompt: prompt,
            onMessage: async ({ content, isFullText }) => {
                if (signal.aborted || !content) return
                written = isFullText ? content : written + content
                setText(written)
            },
            onFinish: () => end(),
            onError: end,
        }).then(
            () => end(),
            (reason: Error) => end(String(reason?.message ?? reason))
        )
        return () => controller.abort()
    }, [prompt, used, run])

    const pieces = useMemo(() => {
        const names = used
            .slice()
            .sort((a, b) => b.length - a.length)
            .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        return names.length > 0 ? text.split(new RegExp(`(?<![\\p{L}])(${names.join('|')})`, 'giu')) : [text]
    }, [text, used])

    return (
        <section className={`${styles.card} ${styles.view}`} aria-label={label}>
            <div className={`${cards.ribbon} ${isLoading ? cards.ribbonOn : ''}`} />
            <div className={`${cards.answer} ${styles.answer}`} data-answer=''>
                {!text && isLoading && (
                    <div className={cards.skeleton} aria-label='正在写'>
                        {['92%', '84%', '90%', '56%'].map((width, i) => (
                            <div key={i} className={cards.bar} style={{ width, animationDelay: `${i * 120}ms` }} />
                        ))}
                    </div>
                )}
                <div className={cards.line}>
                    {pieces.map((piece, i) =>
                        i % 2 === 1 ? (
                            <mark key={i} className={`${cards.mark} ${cards.markKept}`}>
                                {piece}
                            </mark>
                        ) : (
                            piece
                        )
                    )}
                    {text && isLoading && <span className={cards.caret} />}
                </div>
                {error && <div className={cards.footnote}>{error}</div>}
            </div>
            <div className={styles.articleBar}>
                <button type='button' className={cards.chip} onClick={onClose}>
                    <Icon name='back' size={10} weight={2.6} />
                    回到生词本
                </button>
                <span className={styles.quiet}>
                    {label}，用到最常查的 {used.length} 个生词
                </span>
                <span className={cards.spacer} />
                <button
                    type='button'
                    className={`${cards.tool} ${hasCopied ? cards.toolDone : ''}`}
                    onClick={() => void write(text)}
                    disabled={!text}
                    title={hasCopied ? '已复制' : '复制'}
                    aria-label='复制'
                >
                    <Icon name={hasCopied ? 'check' : 'copy'} weight={hasCopied ? 2.4 : undefined} />
                </button>
                <button
                    type='button'
                    className={cards.tool}
                    onClick={() => setRun((n) => n + 1)}
                    disabled={isLoading}
                    title='换一篇'
                    aria-label='换一篇'
                >
                    <Icon name='retry' />
                </button>
                <SpeakButton
                    key={isLoading ? '' : text}
                    text={isLoading ? '' : text}
                    lang='en'
                    label='朗读'
                    className={cards.tool}
                    styles={cards}
                />
            </div>
        </section>
    )
}
