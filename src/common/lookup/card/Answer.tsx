import { lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { classifyInlineError } from '../errors'
import { formatCharCount } from '../longText'
import type { LookupSession, LookupState } from '../session'
import type { VersionSegment } from '../versions'
import { cutAtChanges, parseResultParagraphs, type ResultLine } from './format'
import { Icon, type IconName } from './icons'
import { SpeakButton } from './SpeakButton'
import type { CardStyles } from './styles'

/** Few answers have formulas in them: what sets them comes with the first one. */
const Latex = lazy(() => import('./Latex'))

export interface AnswerProps {
    state: LookupState
    session: LookupSession
    styles: CardStyles
    /** The checked answer cut where it differs from its draft, to mark the changes. */
    changes?: VersionSegment[]
    /** The marks stay while the two versions are being compared, and fade otherwise. */
    keepMarks: boolean
    onOpenSettings?: () => void
    onExpand?: () => void
}

/** What the lookup has come to: the answer, or what keeps it from coming. */
export function Answer(props: AnswerProps) {
    const { state, styles } = props
    const { text, isLoading, isCut, error, heldChars } = state
    if (heldChars !== undefined) return <HeldNotice {...props} chars={heldChars} />
    if (!text && isLoading) {
        return (
            <div className={styles.skeleton} aria-label='正在处理'>
                {['92%', '76%', '50%'].map((width, i) => (
                    <div key={width} className={styles.bar} style={{ width, animationDelay: `${i * 120}ms` }} />
                ))}
            </div>
        )
    }
    if (!text && error) return <ErrorNotice {...props} error={error} />
    return (
        <>
            <AnswerText {...props} />
            {error && <div className={styles.footnote}>{describe(error).title}，只收到了上面的部分。</div>}
            {isCut && <div className={styles.footnote}>模型到了长度上限，后面的内容没有写完。</div>}
        </>
    )
}

function AnswerText({ state, session, styles, changes, keepMarks }: AnswerProps) {
    const { text, isLoading, isWordMode, renderFormat } = state
    const isMarkdown = renderFormat === 'markdown'
    const paragraphs = useMemo(() => {
        if (isMarkdown) return []
        return changes && !isWordMode ? cutAtChanges(changes) : parseResultParagraphs(text, isWordMode)
    }, [text, isWordMode, isMarkdown, changes])
    if (isMarkdown) {
        return (
            <div className={`${styles.fresh} ${styles.markdown} ${isLoading ? styles.markdownLive : ''}`}>
                <ReactMarkdown remarkPlugins={[remarkGfm]} linkTarget='_blank'>
                    {text}
                </ReactMarkdown>
            </div>
        )
    }
    if (renderFormat === 'latex') {
        return (
            <div className={`${styles.fresh} ${styles.line}`}>
                <Suspense fallback={text}>
                    <Latex>{text}</Latex>
                </Suspense>
            </div>
        )
    }
    const caret = isLoading && <span className={styles.caret} />
    return (
        <div className={styles.fresh}>
            {paragraphs.map((lines, i) => (
                <div key={i} className={styles.paragraph}>
                    {lines.map((line, j) => {
                        const isLast = i === paragraphs.length - 1 && j === lines.length - 1
                        return (
                            <Line key={j} line={line} styles={styles} isEntry={isWordMode} keepMarks={keepMarks}>
                                {isLast && caret}
                                {line.kind === 'headword' && !isLast && (
                                    <WordActions state={state} session={session} styles={styles} />
                                )}
                            </Line>
                        )
                    })}
                </div>
            ))}
            {paragraphs.length === 0 && caret}
        </div>
    )
}

interface LineProps {
    line: ResultLine
    styles: CardStyles
    isEntry: boolean
    keepMarks: boolean
    /** Follows the line's last character. */
    children: ReactNode
}

function Line({ line, styles, isEntry, keepMarks, children }: LineProps) {
    switch (line.kind) {
        case 'headword':
            return (
                <div className={styles.headRow}>
                    <span className={styles.headword}>{line.text}</span>
                    {children}
                </div>
            )
        case 'phonetic':
            return (
                <div className={styles.phonetic}>
                    {line.tag && <span className={styles.phoneticTag}>{line.tag}</span>}
                    <span>{line.text}</span>
                    {children}
                </div>
            )
        case 'sense':
            return (
                <div className={styles.sense}>
                    <span className={styles.pos}>{line.pos}</span>
                    <span>
                        {line.text}
                        {children}
                    </span>
                </div>
            )
        case 'label':
            return (
                <div className={styles.label}>
                    {line.text}
                    {children}
                </div>
            )
        case 'example':
            return (
                <div className={styles.example}>
                    <span className={styles.exampleMark}>{line.mark}</span>
                    <div>
                        <div>
                            {line.text}
                            {!line.translation && children}
                        </div>
                        {line.translation && (
                            <div className={styles.exampleTranslation}>
                                {line.translation}
                                {children}
                            </div>
                        )}
                    </div>
                </div>
            )
        case 'text':
            return (
                <div className={isEntry ? styles.entryText : styles.line}>
                    {line.runs
                        ? line.runs.map(({ text, changed }, i) =>
                              changed ? (
                                  <mark
                                      key={i}
                                      className={`${styles.mark} ${keepMarks ? styles.markKept : styles.markFading}`}
                                  >
                                      {text}
                                  </mark>
                              ) : (
                                  text
                              )
                          )
                        : line.text}
                    {children}
                </div>
            )
    }
}

/** Beside the headword: hear it, keep it. */
function WordActions({ state, session, styles }: Pick<AnswerProps, 'state' | 'session' | 'styles'>) {
    const { source, sourceLang, isCollected, isLoading } = state
    const word = source.trim()
    return (
        <>
            <SpeakButton
                key={word}
                text={word}
                lang={sourceLang ?? 'en'}
                label='朗读单词'
                className={styles.tool}
                styles={styles}
            />
            {!isLoading && (
                <button
                    type='button'
                    className={`${styles.tool} ${isCollected ? styles.toolStar : ''}`}
                    onClick={() => void session.toggleCollected()}
                    title={isCollected ? '移出生词本' : '收进生词本'}
                    aria-label='生词本'
                    aria-pressed={isCollected}
                >
                    <Icon name='star' filled={isCollected} />
                </button>
            )}
        </>
    )
}

interface NoticeProps {
    icon: IconName
    isDanger?: boolean
    title: string
    hint?: string
    styles: CardStyles
    /** The buttons. */
    children: ReactNode
    details?: string
}

function Notice({ icon, isDanger, title, hint, styles, children, details }: NoticeProps) {
    return (
        <div className={styles.notice}>
            <div className={`${styles.noticeIcon} ${isDanger ? styles.noticeIconDanger : ''}`}>
                <Icon name={icon} size={15} weight={2.2} />
            </div>
            <div>
                <div className={styles.noticeTitle}>{title}</div>
                {hint && <div className={styles.noticeHint}>{hint}</div>}
                <div className={styles.noticeActions}>{children}</div>
                {details !== undefined && <div className={styles.noticeDetails}>{details}</div>}
            </div>
        </div>
    )
}

interface ActionButtonProps {
    styles: CardStyles
    kind?: 'primary' | 'quiet'
    isOpen?: boolean
    onClick: () => void
    children: ReactNode
}

function ActionButton({ styles, kind, isOpen, onClick, children }: ActionButtonProps) {
    const look = kind === 'primary' ? styles.actionPrimary : kind === 'quiet' ? styles.actionQuiet : ''
    return (
        <button type='button' className={`${styles.action} ${look}`} onClick={onClick} aria-expanded={isOpen}>
            {children}
        </button>
    )
}

function HeldNotice({ session, styles, chars, onExpand }: AnswerProps & { chars: number }) {
    return (
        <Notice
            icon='source'
            title={`这段文字较长（${formatCharCount(chars)} 字符）`}
            hint='处理会花较多时间和额度，确认后再发送。'
            styles={styles}
        >
            <ActionButton styles={styles} kind='primary' onClick={() => session.confirmLong()}>
                仍然处理
            </ActionButton>
            {onExpand && (
                <ActionButton styles={styles} onClick={onExpand}>
                    在完整界面打开
                </ActionButton>
            )}
        </Notice>
    )
}

function describe({ message, status }: NonNullable<LookupState['error']>) {
    return classifyInlineError(message, {
        status,
        online: typeof navigator === 'undefined' || navigator.onLine !== false,
    })
}

/** Whole seconds until `deadline`, kept up to date. */
function useSecondsUntil(deadline: number | undefined) {
    const [, refresh] = useState(0)
    useEffect(() => {
        if (deadline === undefined) return
        const timer = window.setInterval(() => refresh((n) => n + 1), 250)
        return () => window.clearInterval(timer)
    }, [deadline])
    return deadline === undefined ? undefined : Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
}

function ErrorNotice({
    state,
    session,
    styles,
    error,
    onOpenSettings,
}: AnswerProps & { error: NonNullable<LookupState['error']> }) {
    const [isOpen, setIsOpen] = useState(false)
    const secondsLeft = useSecondsUntil(state.retryAt)
    const isCounting = secondsLeft !== undefined
    const { kind, title, hint, action } = describe(error)
    const settings = onOpenSettings && (
        <ActionButton styles={styles} kind={action === 'settings' ? 'primary' : undefined} onClick={onOpenSettings}>
            打开设置
        </ActionButton>
    )
    return (
        <Notice
            icon='alert'
            isDanger
            title={title}
            hint={isCounting ? `${secondsLeft} 秒后自动重试` : hint}
            styles={styles}
            details={isOpen ? `${error.status ? `HTTP ${error.status}\n` : ''}${error.message}` : undefined}
        >
            {action === 'settings' && settings}
            <ActionButton
                styles={styles}
                kind={action === 'retry' ? 'primary' : undefined}
                onClick={() => session.retry()}
            >
                {isCounting ? '立即重试' : '重试'}
            </ActionButton>
            {isCounting && (
                <ActionButton styles={styles} onClick={() => session.cancelRetry()}>
                    取消
                </ActionButton>
            )}
            {kind === 'unknown' && settings}
            <ActionButton styles={styles} kind='quiet' isOpen={isOpen} onClick={() => setIsOpen(!isOpen)}>
                {isOpen ? '收起详情' : '详情'}
            </ActionButton>
        </Notice>
    )
}
