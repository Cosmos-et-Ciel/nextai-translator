import { type ReactNode, useEffect, useRef, useState } from 'react'
import { getLangConfig } from '../../common/lang'
import { Answer } from '../../common/lookup/card/Answer'
import { canExplain, Explanation } from '../../common/lookup/card/Explanation'
import { Fold } from '../../common/lookup/card/Fold'
import { useChanges, useEscape, useReading, useWidth } from '../../common/lookup/card/hooks'
import { Icon } from '../../common/lookup/card/icons'
import { LanguagePicker } from '../../common/lookup/card/LanguagePicker'
import { shortLangName } from '../../common/lookup/card/languages'
import { SpeakButton } from '../../common/lookup/card/SpeakButton'
import { StatusChip } from '../../common/lookup/card/StatusChip'
import type { CardStyles } from '../../common/lookup/card/styles'
import type { LookupSession, LookupState } from '../../common/lookup/session'
import { commands } from '../bindings'
import type { TranslatorStyles } from './styles'

/** Below this the dock leaves out which model answered. */
const NARROW = 460

interface ResultCardProps {
    state: LookupState
    session: LookupSession
    /** The text has been edited since. */
    isStale: boolean
    fontSize: number
    hasCopied: boolean
    onCopy: () => void
    onInsert: () => void
    /** Sends an edited text before something is done with it. */
    onBefore: () => void
    /** Shown while there is no text. */
    children: ReactNode
    cards: CardStyles
    styles: TranslatorStyles
}

/** The answer, and what can be done with it. */
export function ResultCard(props: ResultCardProps) {
    const { state, session, isStale, fontSize, hasCopied, onCopy, onInsert, onBefore, children, cards, styles } = props
    const { view, source, word, mode, text, isLoading, sourceLang, targetLang, choices, provider, model } = state
    const [panel, setPanel] = useState<'languages' | 'check'>()
    const [turns, setTurns] = useState(0)
    const { answerRef, hasMore, onScroll } = useReading(state)
    const { changes, keepMarks, versionKey } = useChanges(state, panel === 'check')
    const dockRef = useRef<HTMLDivElement>(null)
    const isNarrow = useWidth(dockRef) < NARROW
    const toggle = (name: 'languages' | 'check') => setPanel(panel === name ? undefined : name)
    useEffect(() => setPanel(undefined), [view])
    useEscape(panel !== undefined, () => setPanel(undefined))

    // Polishing stays in the language of the text.
    const canPickLanguage = mode !== 'polishing' || word !== undefined

    if (!source) {
        return (
            <section className={`${styles.card} ${styles.result}`} aria-label='最近'>
                {children}
            </section>
        )
    }
    return (
        <section className={`${styles.card} ${styles.result}`} aria-label='结果'>
            <div className={`${cards.ribbon} ${isLoading ? cards.ribbonOn : ''}`} />
            <div
                ref={answerRef}
                className={`${cards.answer} ${hasMore ? cards.answerMore : ''} ${styles.answer} ${
                    isStale ? styles.answerStale : ''
                }`}
                data-answer=''
                lang={targetLang}
                dir={targetLang ? getLangConfig(targetLang).direction : undefined}
                style={{ fontSize }}
                onScroll={onScroll}
                aria-live='polite'
                aria-busy={isLoading}
            >
                {word !== undefined && (
                    <div className={styles.word}>
                        <span>
                            <b>{word}</b> 在这段文字里的意思
                        </span>
                        <button type='button' className={cards.chip} onClick={() => session.explain()}>
                            <Icon name='back' size={10} weight={2.6} />
                            回到全文
                        </button>
                    </div>
                )}
                <Answer
                    key={`${view}\u0000${versionKey}`}
                    state={state}
                    session={session}
                    styles={cards}
                    changes={changes}
                    keepMarks={keepMarks}
                    onOpenSettings={() => void commands.showSettingsWindowCommand()}
                />
            </div>
            <Fold isOpen={panel === 'languages'} className={cards.fold} innerClassName={cards.foldInner}>
                <LanguagePicker
                    value={targetLang}
                    automatic={{ hint: '按原文和设置决定', isOn: !choices.to }}
                    onPick={(lang) => {
                        setPanel(undefined)
                        onBefore()
                        session.setTargetLang(lang)
                    }}
                    label='目标语言'
                    styles={cards}
                />
            </Fold>
            <Fold
                isOpen={panel === 'check' && canExplain(state)}
                className={cards.fold}
                innerClassName={cards.foldInner}
            >
                <Explanation state={state} session={session} styles={cards} />
            </Fold>
            <div ref={dockRef} className={`${cards.dock} ${styles.dock}`}>
                {targetLang && (
                    <button
                        type='button'
                        className={`${cards.chip} ${panel === 'languages' ? cards.chipOn : ''}`}
                        onClick={() => toggle('languages')}
                        disabled={!canPickLanguage}
                        title={canPickLanguage ? '换一种目标语言' : '润色不改变语言'}
                        aria-expanded={panel === 'languages'}
                    >
                        <span className={panel === 'languages' ? undefined : styles.chipStrong}>
                            {shortLangName(targetLang)}
                        </span>
                        {canPickLanguage && (
                            <Icon
                                name='chevron'
                                size={9}
                                weight={3}
                                className={`${cards.chevron} ${panel === 'languages' ? cards.chevronUp : ''}`}
                            />
                        )}
                    </button>
                )}
                <StatusChip
                    state={state}
                    session={session}
                    styles={cards}
                    isOpen={panel === 'check'}
                    onToggle={() => toggle('check')}
                />
                {!isNarrow && text && (
                    <span className={styles.quiet} title={model ? `由 ${provider} 的 ${model} 生成` : undefined}>
                        {model || provider}
                    </span>
                )}
                <span className={cards.spacer} />
                <div className={cards.dockActions}>
                    <button
                        type='button'
                        className={`${cards.tool} ${hasCopied ? cards.toolDone : ''}`}
                        onClick={onCopy}
                        disabled={!text}
                        title={hasCopied ? '已复制' : '复制（没有选中文字时 Ctrl+C）'}
                        aria-label='复制'
                    >
                        <Icon name={hasCopied ? 'check' : 'copy'} weight={hasCopied ? 2.4 : undefined} />
                    </button>
                    <button
                        type='button'
                        className={cards.tool}
                        onClick={onInsert}
                        disabled={!text || isLoading}
                        title='填入刚才的输入框（Ctrl+Shift+Enter）'
                        aria-label='填入刚才的输入框'
                    >
                        <Icon name='insert' />
                    </button>
                    {isLoading ? (
                        <button
                            type='button'
                            className={cards.tool}
                            onClick={() => session.stop()}
                            title='停止'
                            aria-label='停止'
                        >
                            <Icon name='stop' />
                        </button>
                    ) : (
                        <button
                            type='button'
                            className={cards.tool}
                            onClick={() => {
                                setTurns((n) => n + 1)
                                session.retry()
                            }}
                            disabled={state.heldChars !== undefined}
                            title='重新生成'
                            aria-label='重新生成'
                        >
                            <Icon key={turns} name='retry' className={turns > 0 ? cards.turning : undefined} />
                        </button>
                    )}
                    <SpeakButton
                        key={view}
                        text={text}
                        lang={targetLang ?? sourceLang ?? 'en'}
                        label='朗读结果'
                        className={cards.tool}
                        styles={cards}
                    />
                </div>
            </div>
        </section>
    )
}
