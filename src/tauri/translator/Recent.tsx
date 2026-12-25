import { useLiveQuery } from 'dexie-react-hooks'
import type { HistoryItem } from '../../common/internal-services/db'
import { Icon, type IconName } from '../../common/lookup/card/icons'
import type { CardStyles } from '../../common/lookup/card/styles'
import { historyService } from '../../common/services/history'
import { HistoryRow } from './HistoryRow'
import type { TranslatorStyles } from './styles'

const TIPS: [IconName, string][] = [
    ['translate', '在任何软件里选中文字，点旁边的光球就能翻译'],
    ['scan', '图片可以直接粘贴或拖进来，会先读出里面的文字'],
    ['analyze', '在原文里选一个词，可以问它在这句话里的意思'],
]

interface RecentProps {
    onOpen: (item: HistoryItem) => void
    onShowAll: () => void
    cards: CardStyles
    styles: TranslatorStyles
}

/** What stands in for an answer while there is no text: the latest lookups. */
export function Recent({ onOpen, onShowAll, cards, styles }: RecentProps) {
    const items = useLiveQuery(() => historyService.list({ limit: 12 }), [])
    if (!items) return null
    if (items.length === 0) {
        return (
            <div className={styles.empty}>
                <div>
                    {TIPS.map(([icon, text]) => (
                        <div key={icon} className={styles.tip}>
                            <Icon name={icon} size={13} />
                            {text}
                        </div>
                    ))}
                </div>
            </div>
        )
    }
    return (
        <div className={styles.scroller}>
            <div className={styles.recentHead}>
                <span>最近</span>
                <button type='button' className={cards.chip} onClick={onShowAll}>
                    全部
                    <Icon name='forward' size={9} weight={3} />
                </button>
            </div>
            {items.map((item) => (
                <HistoryRow key={item.id} item={item} showsDay onOpen={onOpen} cards={cards} styles={styles} />
            ))}
        </div>
    )
}
