import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { HistoryItem } from '../../common/internal-services/db'
import { Icon } from '../../common/lookup/card/icons'
import type { CardStyles } from '../../common/lookup/card/styles'
import { historyService } from '../../common/services/history'
import { dayOf, HistoryRow } from './HistoryRow'
import { SearchField } from './SearchField'
import type { TranslatorStyles } from './styles'

const PAGE = 100

interface HistoryViewProps {
    onOpen: (item: HistoryItem) => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** Everything looked up so far, by day. */
export function HistoryView({ onOpen, cards, styles }: HistoryViewProps) {
    const [search, setSearch] = useState('')
    const [favoritesOnly, setFavoritesOnly] = useState(false)
    const [limit, setLimit] = useState(PAGE)
    const [isClearing, setIsClearing] = useState(false)
    // One more than shown tells whether there are more.
    const found = useLiveQuery(
        () => historyService.list({ search, favoritesOnly, limit: limit + 1 }),
        [search, favoritesOnly, limit]
    )
    if (!found) return <section className={`${styles.card} ${styles.view}`} />
    const items = found.slice(0, limit)
    const isFiltered = Boolean(search.trim()) || favoritesOnly
    return (
        <section className={`${styles.card} ${styles.view}`} aria-label='历史记录'>
            <div className={styles.viewHead}>
                <SearchField
                    value={search}
                    onChange={(value) => {
                        setSearch(value)
                        setLimit(PAGE)
                    }}
                    placeholder='搜索原文、结果或动作'
                    cards={cards}
                    styles={styles}
                />
                <button
                    type='button'
                    className={`${cards.tool} ${favoritesOnly ? cards.toolOn : ''}`}
                    onClick={() => setFavoritesOnly(!favoritesOnly)}
                    title={favoritesOnly ? '显示全部' : '只看收藏'}
                    aria-label='只看收藏'
                    aria-pressed={favoritesOnly}
                >
                    <Icon name='star' filled={favoritesOnly} />
                </button>
                <button
                    type='button'
                    className={cards.tool}
                    onClick={() => setIsClearing(!isClearing)}
                    disabled={items.length === 0 && !isFiltered}
                    title='清空历史记录'
                    aria-label='清空历史记录'
                >
                    <Icon name='trash' />
                </button>
            </div>
            {isClearing && (
                <div className={styles.confirm} role='alert'>
                    <span>删除全部历史记录，收藏的也一起删除？无法恢复。</span>
                    <button type='button' className={cards.action} onClick={() => setIsClearing(false)}>
                        取消
                    </button>
                    <button
                        type='button'
                        className={`${cards.action} ${cards.actionDanger}`}
                        onClick={() => {
                            setIsClearing(false)
                            void historyService.clear()
                        }}
                    >
                        全部删除
                    </button>
                </div>
            )}
            {items.length === 0 ? (
                <div className={styles.empty}>
                    <strong>{isFiltered ? '没有符合的记录' : '还没有历史记录'}</strong>
                    {!isFiltered && '翻译过的内容会按日期留在这里。'}
                </div>
            ) : (
                <div className={styles.scroller}>
                    {items.map((item, i) => {
                        const day = dayOf(item.updatedAt)
                        const isFirst = i === 0 || dayOf(items[i - 1].updatedAt) !== day
                        return (
                            <div key={item.id}>
                                {isFirst && <div className={styles.day}>{day}</div>}
                                <HistoryRow item={item} onOpen={onOpen} cards={cards} styles={styles} />
                            </div>
                        )
                    })}
                    {found.length > limit && (
                        <div className={styles.more}>
                            <button type='button' className={cards.action} onClick={() => setLimit(limit + PAGE)}>
                                显示更早的记录
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}
