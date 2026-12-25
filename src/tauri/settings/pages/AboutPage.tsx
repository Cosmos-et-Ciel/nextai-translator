import icon from '../../../common/assets/images/icon-large.png'
import { useClipboard } from '../../../common/lookup/card/hooks'
import { BUILD } from '../../build'
import { Button, Page, Group, Row } from '../controls'
import { SwitchRow } from '../rows'
import { useIsSearching } from '../search'
import { useSettingsStyles } from '../styles'

const FORK = 'https://github.com/Cosmos-et-Ciel/nextai-translator'
const UPSTREAM = 'https://github.com/nextai-translator/nextai-translator'

export function AboutPage() {
    const styles = useSettingsStyles()
    const isSearching = useIsSearching()
    const { hasCopied, write } = useClipboard()
    const build = [BUILD.commit, BUILD.date].filter(Boolean).join(' · ')
    return (
        <Page section='about'>
            {!isSearching && (
                <div className={`${styles.group} ${styles.card} ${styles.about}`}>
                    <img src={icon} alt='' />
                    <div className={styles.rowText}>
                        <div className={styles.aboutName}>NextAI Translator</div>
                        <div className={styles.rowHint}>自己改的划词翻译版{build && `，构建 ${build}`}</div>
                    </div>
                    {build && (
                        <Button icon={hasCopied ? 'check' : 'copy'} onClick={() => void write(build)}>
                            {hasCopied ? '已复制' : '复制版本'}
                        </Button>
                    )}
                </div>
            )}
            <Group title='项目'>
                <Row
                    label='这个版本'
                    hint={<a href={FORK}>Cosmos-et-Ciel/nextai-translator</a>}
                    keywords='github 源代码'
                />
                <Row
                    label='原项目'
                    hint={
                        <>
                            <a href={UPSTREAM}>nextai-translator/nextai-translator</a>，以 AGPL-3.0 许可开源。
                        </>
                    }
                    keywords='github 上游'
                />
            </Group>
            <Group title='隐私'>
                <SwitchRow
                    name='disableCollectingStatistics'
                    label='向原项目发送使用统计'
                    hint='启动、退出和报错等记录，发给原作者的 Aptabase、Sentry 和 Google Analytics。这个版本默认不发。重启后完全生效。'
                    keywords='遥测 收集'
                    isInverted
                />
            </Group>
        </Page>
    )
}
