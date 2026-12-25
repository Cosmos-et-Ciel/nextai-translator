import type { HistoryItem } from '../../common/internal-services/db'
import { glance } from '../../common/lookup/card/format'
import { useClipboard } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import type { CardStyles } from '../../common/lookup/card/styles'
import { historyService } from '../../common/services/history'
import { modeLabel } from './modes'
import type { TranslatorStyles } from './styles'

const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
const monthAndDay = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' })
const fullDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0)

/** 今天, 昨天, or the date. */
export function dayOf(at: number, now = Date.now()): string {
    const days = Math.round((startOfDay(now) - startOfDay(at)) / 86400000)
    if (days <= 0) return '今天'
    if (days === 1) return '昨天'
    return (new Date(at).getFullYear() === new Date(now).getFullYear() ? monthAndDay : fullDate).format(at)
}

/** Long texts are cut by the row anyway. */
const oneLine = (text: string) => text.slice(0, 400).replace(/\s+/g, ' ').trim()

interface HistoryRowProps {
    item: HistoryItem
    /** The rows are not under a heading with their day. */
    showsDay?: boolean
    onOpen: (item: HistoryItem) => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** One earlier lookup: a click opens it again as it was. */
export function HistoryRow({ item, showsDay, onOpen, cards, styles }: HistoryRowProps) {
    const { id, text, translatedText, favorite, updatedAt, wordMode } = item
    const { hasCopied, write } = useClipboard()
    if (id === undefined) return null
    const day = dayOf(updatedAt)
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
                <div className={styles.rowMain}>{oneLine(text)}</div>
                <div className={styles.rowSub}>{(wordMode && glance(translatedText)) || oneLine(translatedText)}</div>
            </div>
            <div className={styles.rowEnd}>
                <span className={styles.rowTime}>
                    {favorite && (
                        <span className={styles.starred}>
                            <Icon name='star' size={11} filled />
                        </span>
                    )}
                    {modeLabel(item.actionMode, item.actionName)}
                    <span>{showsDay && day !== '今天' ? day : time.format(updatedAt)}</span>
                </span>
                <span className={styles.rowTools}>
                    <button
                        type='button'
                        className={`${cards.tool} ${favorite ? cards.toolStar : ''}`}
                        onClick={() => void historyService.updateFavorite(id, !favorite)}
                        title={favorite ? '取消收藏' : '收藏'}
                        aria-label='收藏'
                        aria-pressed={favorite}
                    >
                        <Icon name='star' filled={favorite} />
                    </button>
                    <button
                        type='button'
                        className={`${cards.tool} ${hasCopied ? cards.toolDone : ''}`}
                        onClick={() => void write(translatedText)}
                        title={hasCopied ? '已复制' : '复制结果'}
                        aria-label='复制结果'
                    >
                        <Icon name={hasCopied ? 'check' : 'copy'} weight={hasCopied ? 2.4 : undefined} />
                    </button>
                    <button
                        type='button'
                        className={cards.tool}
                        onClick={() => void historyService.delete(id)}
                        title='删除'
                        aria-label='删除'
                    >
                        <Icon name='trash' />
                    </button>
                </span>
            </div>
        </div>
    )
}
