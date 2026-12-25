import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Icon } from '../../common/lookup/card/icons'
import {
    getWebDAVState,
    nextWebDAVRun,
    readLegacyWebDAVState,
    saveWebDAVState,
    syncWebDAV,
    WEBDAV_INTERVALS,
    type WebDAVInterval,
    withWebDAVLock,
} from '../../common/webdav-schedule'
import {
    type ConflictPreference,
    MIN_PASSPHRASE_LENGTH,
    SyncConflict,
    SyncError,
    validateWebDAVConnection,
    type WebDAVConnection,
} from '../../common/webdav-sync'
import { desktopWebDAV } from '../webdav'
import { Button, Group, Row, TextField } from './controls'
import { flushSettings } from './editor'
import { PROVIDERS } from './providers'
import { Select } from './Select'
import { useSettingsStyles } from './styles'

/** What went wrong, and what to do about it. */
export function describeSyncError(code: string, status?: number): string {
    const messages: Record<string, string> = {
        'url': '请填写以 https:// 开头的文件夹地址。',
        'credentials': '请填写用户名和密码。',
        'passphrase': `加密口令至少要 ${MIN_PASSPHRASE_LENGTH} 个字符。`,
        'conflict': '自动同步时发现两边都改过同一项。点「立即同步」来选择保留哪一边。',
        'conflict-changed': '刚才又有改动，请再同步一次。',
        'unauthorized': '用户名或密码不对。坚果云等服务要用专门的应用密码。',
        'missing-folder': '找不到这个文件夹，或者不能写入。',
        'create-folder': `无法新建文件夹（HTTP ${status}）。`,
        'etag': '这个服务器不支持安全地更新文件（缺少 ETag），不能用来同步。',
        'file': '读不出已有的设置文件，多半是加密口令和另一台设备上的不一样。',
        'http': `服务器返回了 HTTP ${status}。`,
        'network': '连不上，请检查地址和网络。',
        'timeout': '服务器太久没有回应。',
        'remote-changed': '同步时另一台设备也在写入，请再试一次。',
        'local-changed': '同步时设置又改动了，请再试一次。',
        'size': '设置文件太大。',
        'storage': '无法把同步来的设置保存到这台电脑。',
    }
    return messages[code] ?? '同步没有成功。'
}

const SETTING_NAMES: Record<string, string> = {
    provider: '服务商',
    defaultTargetLanguage: '翻译成',
    writingTargetLanguage: '写作时翻译成',
    languageDetectionEngine: '判断原文语言',
    themeType: '颜色',
    fontSize: '译文字号',
    uiFontSize: '界面字号',
    thinkingEnabled: '回答前先思考',
    claudeThinking: 'Claude 回答前先思考',
    claudeThinkingLevel: 'Claude 思考强度',
    autoCollect: '自动收进生词本',
    useCompactLookup: '用浮窗显示翻译',
    disableCollectingStatistics: '使用统计',
    readSelectedWordsFromInputElementsText: '在原文里选中文字时朗读',
    miniMaxAPIURL: 'MiniMax 地区',
    miniMaxM4ThinkingLevel: 'MiniMax 思考强度',
    miniMaxGroupID: 'MiniMax Group ID',
}

/** What the settings page calls a setting. Some that are kept in step mean something to other versions only. */
export function settingName(key: string): string {
    for (const { name, fields, model, more = [] } of PROVIDERS) {
        const field = [...fields, ...more].find((it) => it.name === key)
        if (field) return `${name} ${field.label}`
        if (key === model?.name || key === model?.customName) return `${name} 模型`
    }
    return SETTING_NAMES[key] ?? '其他版本的设置'
}

type Outcome = SyncError | SyncConflict | 'synced'

/** The same settings on several computers, by way of a folder in the cloud. */
export function SyncGroup() {
    const styles = useSettingsStyles()
    const saved = useLiveQuery(async () => (await getWebDAVState()) ?? readLegacyWebDAVState() ?? null)
    const [draft, setDraft] = useState<Partial<WebDAVConnection>>({})
    const [isRunning, setIsRunning] = useState(false)
    const [outcome, setOutcome] = useState<Outcome>()
    /** What to go on with once a conflict is settled. */
    const wantedInterval = useRef<WebDAVInterval>()
    const schedule = saved?.schedule
    const connection: WebDAVConnection = {
        url: saved?.url ?? '',
        username: saved?.username ?? '',
        password: '',
        passphrase: '',
        ...(schedule ? { password: schedule.password, passphrase: schedule.passphrase } : draft),
    }
    const edit = (patch: Partial<WebDAVConnection>) => {
        setOutcome(undefined)
        setDraft((current) => ({ ...current, ...patch }))
    }

    const run = async (work: () => Promise<Outcome | undefined>) => {
        if (isRunning) return
        setIsRunning(true)
        setOutcome(undefined)
        try {
            setOutcome(await work())
        } catch (error) {
            setOutcome(error instanceof SyncError || error instanceof SyncConflict ? error : new SyncError('storage'))
        } finally {
            setIsRunning(false)
        }
    }

    const sync = (interval?: WebDAVInterval, preference?: ConflictPreference) =>
        run(async () => {
            wantedInterval.current = interval
            await flushSettings()
            const { username, password, passphrase } = connection
            const { href: url } = validateWebDAVConnection(connection)
            const resolution =
                preference && outcome instanceof SyncConflict ? { preference, snapshot: outcome.snapshot } : undefined
            await withWebDAVLock(async () => {
                const current = (await getWebDAVState()) ?? readLegacyWebDAVState()
                const active = current?.schedule
                const isSame =
                    !active ||
                    (current.url === url &&
                        current.username === username &&
                        active.password === password &&
                        active.passphrase === passphrase)
                if (!isSame) throw new SyncError('local-changed')
                const baseline = await syncWebDAV(desktopWebDAV, connection, current, resolution)
                await saveWebDAVState({
                    url,
                    username,
                    baseline,
                    schedule: interval
                        ? { interval, password, passphrase, nextRunAt: nextWebDAVRun(interval) }
                        : active,
                    lastSuccess: Date.now(),
                })
                setDraft(interval || active ? {} : { password, passphrase })
            })
            return 'synced'
        })

    const changeInterval = (interval: WebDAVInterval | undefined) => {
        if (!schedule) return interval && void sync(interval)
        void run(() =>
            withWebDAVLock(async () => {
                const current = await getWebDAVState()
                if (!current?.schedule) return undefined
                await saveWebDAVState({
                    ...current,
                    schedule: interval && { ...current.schedule, interval, nextRunAt: nextWebDAVRun(interval) },
                    failure: interval ? current.failure : undefined,
                })
                setDraft({})
                return undefined
            })
        )
    }

    const conflict = outcome instanceof SyncConflict ? outcome : undefined
    const failure = outcome instanceof SyncError ? outcome : outcome === undefined ? saved?.failure : undefined
    const lastSuccess = saved?.lastSuccess && new Date(saved.lastSuccess).toLocaleString('zh-CN', { hour12: false })
    return (
        <Group title='多台电脑同步' hint='通过 WebDAV，例如坚果云'>
            {!schedule && (
                <>
                    <Row label='文件夹地址' keywords='webdav 云端'>
                        <TextField
                            value={connection.url}
                            onChange={(url) => edit({ url })}
                            placeholder='https://dav.jianguoyun.com/dav/'
                            type='url'
                            disabled={isRunning}
                        />
                    </Row>
                    <Row label='用户名'>
                        <TextField
                            value={connection.username}
                            onChange={(username) => edit({ username })}
                            disabled={isRunning}
                        />
                    </Row>
                    <Row label='密码' hint='坚果云等服务要用专门的应用密码。'>
                        <TextField
                            value={connection.password}
                            onChange={(password) => edit({ password })}
                            isSecret
                            disabled={isRunning}
                        />
                    </Row>
                    <Row
                        label='加密口令'
                        hint={`至少 ${MIN_PASSPHRASE_LENGTH} 个字符，每台电脑填一样的。设置和 API Key 加密后才上传。`}
                    >
                        <TextField
                            value={connection.passphrase}
                            onChange={(passphrase) => edit({ passphrase })}
                            isSecret
                            disabled={isRunning}
                        />
                    </Row>
                </>
            )}
            <Row
                label='自动同步'
                hint={
                    schedule
                        ? `${connection.username} 在 ${new URL(connection.url).host}。要改连接信息，先选「关闭」。`
                        : '开启后，密码和加密口令会保存在这台电脑上。'
                }
            >
                <Select
                    value={String(schedule?.interval ?? '')}
                    options={[
                        { value: '', label: '关闭' },
                        ...WEBDAV_INTERVALS.map((minutes) => ({
                            value: String(minutes),
                            label: minutes === 60 ? '每小时' : `每 ${minutes} 分钟`,
                        })),
                    ]}
                    onChange={(value) => changeInterval(WEBDAV_INTERVALS.find((minutes) => String(minutes) === value))}
                    disabled={isRunning || saved === undefined}
                    isAuto
                />
            </Row>
            <Row
                label='立即同步'
                hint={
                    lastSuccess
                        ? `上次成功：${lastSuccess}`
                        : '同步服务和 Key、语言、外观、动作。划词、快捷键、窗口和代理留在各自的电脑上。'
                }
                alert={failure && describeSyncError(failure.code, failure.status)}
            >
                {outcome === 'synced' && (
                    <span className={`${styles.result} ${styles.resultOk}`} role='status'>
                        <Icon name='check' size={13} weight={2.4} />
                        已同步
                    </span>
                )}
                <Button onClick={() => void sync()} isBusy={isRunning} disabled={isRunning || saved === undefined}>
                    同步
                </Button>
            </Row>
            {conflict && (
                <Row
                    label='两边都改过这些设置'
                    hint={[
                        ...new Set(
                            conflict.items.map(({ key, action }) => (action ? `动作「${action}」` : settingName(key)))
                        ),
                    ].join('、')}
                    isStacked
                >
                    <div className={styles.tags}>
                        <Button look='strong' onClick={() => void sync(wantedInterval.current, 'local')}>
                            保留这台电脑的
                        </Button>
                        <Button onClick={() => void sync(wantedInterval.current, 'remote')}>改用云端的</Button>
                    </div>
                </Row>
            )}
        </Group>
    )
}
