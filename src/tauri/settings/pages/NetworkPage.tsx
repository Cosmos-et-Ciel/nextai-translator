import { fetch } from '@tauri-apps/plugin-http'
import { useEffect, useState } from 'react'
import { Icon } from '../../../common/lookup/card/icons'
import { getFetchProxy } from '../../../common/polyfills/tauri'
import type { ISettings } from '../../../common/types'
import { Button, Choice, Group, MoreRows, Page, Row, Switch, TextField } from '../controls'
import { flushSettings, useSettingsEditor } from '../editor'
import { useSettingsStyles } from '../styles'
import { SyncGroup } from '../SyncGroup'

type Proxy = NonNullable<ISettings['proxy']>

export function NetworkPage() {
    return (
        <Page section='network'>
            <ProxyGroup />
            <SyncGroup />
        </Page>
    )
}

function ProxyGroup() {
    const styles = useSettingsStyles()
    const { values, update } = useSettingsEditor()
    const proxy: Proxy = values.proxy ?? {}
    const change = (patch: Partial<Proxy>) => update({ proxy: { ...proxy, ...patch } })
    const auth = { ...proxy.basicAuth }
    return (
        <Group title='代理'>
            <Row label='通过代理联网' hint='关闭时跟随系统的代理设置。' keywords='proxy vpn 科学上网'>
                <Switch value={Boolean(proxy.enabled)} onChange={(enabled) => change({ enabled })} />
            </Row>
            {proxy.enabled && (
                <>
                    <Row label='协议' hint='代理软件给出的本地端口一般都是 HTTP。'>
                        <Choice
                            value={proxy.protocol ?? 'HTTP'}
                            options={[
                                { value: 'HTTP', label: 'HTTP' },
                                { value: 'HTTPS', label: 'HTTPS' },
                            ]}
                            onChange={(protocol) => change({ protocol })}
                            label='协议'
                        />
                    </Row>
                    <Row label='地址和端口'>
                        <TextField
                            value={proxy.server ?? ''}
                            onChange={(server) => change({ server })}
                            placeholder='127.0.0.1'
                            label='地址'
                            className={styles.fieldHostName}
                        />
                        <TextField
                            value={proxy.port ?? ''}
                            onChange={(port) => change({ port })}
                            placeholder='7890'
                            label='端口'
                            isBad={!/^\d{0,5}$/.test(proxy.port ?? '') || Number(proxy.port) > 65535}
                            className={styles.fieldNarrow}
                        />
                    </Row>
                    <ProxyTest proxy={proxy} />
                    <MoreRows label='更多选项'>
                        <Row label='用户名' hint='代理需要登录时才填。'>
                            <TextField
                                value={auth.username ?? ''}
                                onChange={(username) => change({ basicAuth: { ...auth, username } })}
                            />
                        </Row>
                        <Row label='密码'>
                            <TextField
                                value={auth.password ?? ''}
                                onChange={(password) => change({ basicAuth: { ...auth, password } })}
                                isSecret
                            />
                        </Row>
                        <Row label='不走代理的地址' hint='用英文逗号隔开。'>
                            <TextField value={proxy.noProxy ?? ''} onChange={(noProxy) => change({ noProxy })} />
                        </Row>
                    </MoreRows>
                </>
            )}
        </Group>
    )
}

type TestResult = { ok: true; text: string } | { ok: false; detail: string }

function ProxyTest({ proxy }: { proxy: Proxy }) {
    const styles = useSettingsStyles()
    const [isRunning, setIsRunning] = useState(false)
    const [result, setResult] = useState<TestResult>()
    const tried = JSON.stringify(proxy)
    useEffect(() => setResult(undefined), [tried])
    const test = async () => {
        setIsRunning(true)
        setResult(undefined)
        await flushSettings()
        const startedAt = performance.now()
        try {
            const response = await fetch('https://api.ip.sb/geoip', {
                proxy: getFetchProxy(proxy, true),
                connectTimeout: 10_000,
            })
            const { country, city, ip } = await response.json()
            const seconds = ((performance.now() - startedAt) / 1000).toFixed(1)
            const place = [country, city].filter(Boolean).join(' ') || ip
            setResult({ ok: true, text: `可用，${seconds} 秒，出口在 ${place}` })
        } catch (error) {
            setResult({ ok: false, detail: String(error) })
        } finally {
            setIsRunning(false)
        }
    }
    return (
        <Row
            label='测试代理'
            hint={
                result && !result.ok ? (
                    <div className={styles.detail}>{result.detail}</div>
                ) : (
                    '通过它访问 api.ip.sb，看看通不通、出口在哪里。'
                )
            }
        >
            {result && (
                <span className={`${styles.result} ${result.ok ? styles.resultOk : styles.resultBad}`} role='status'>
                    <Icon name={result.ok ? 'check' : 'alert'} size={13} weight={2.4} />
                    {result.ok ? result.text : '连不上'}
                </span>
            )}
            <Button onClick={() => void test()} isBusy={isRunning} disabled={isRunning}>
                {result ? '再测一次' : '测试'}
            </Button>
        </Row>
    )
}
