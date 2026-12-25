import { useLiveQuery } from 'dexie-react-hooks'
import { getLangName, type LangCode, pickTranslateAutoTargetLang } from '../../../common/lang'
import { findLanguages, langName, QUICK_TARGETS } from '../../../common/lookup/card/languages'
import { actionService } from '../../../common/services/action'
import type { ISettings } from '../../../common/types'
import { modeItems } from '../../translator/modes'
import { Group, Page, Row } from '../controls'
import { useSettingsEditor } from '../editor'
import { SelectRow, SwitchRow } from '../rows'
import { type Option, Select } from '../Select'

/** The common ones first. */
export const LANGUAGES: Option[] = [
    ...QUICK_TARGETS,
    ...findLanguages('', false)
        .map(({ code }) => code)
        .filter((code) => !QUICK_TARGETS.includes(code)),
].map((code) => ({ value: code, label: langName(code), keywords: `${code} ${getLangName(code)}` }))

export function TranslationPage() {
    const { values, update } = useSettingsEditor()
    const actions = useLiveQuery(() => actionService.list(), []) ?? []
    const target = values.defaultTargetLanguage as LangCode
    const turned = pickTranslateAutoTargetLang(target, target, values.writingTargetLanguage)
    const mode = values.defaultTranslateMode === 'nop' ? 'translate' : values.defaultTranslateMode
    return (
        <Page section='translation'>
            <Group title='语言'>
                <SelectRow
                    name='defaultTargetLanguage'
                    label='翻译成'
                    hint={`原文本来就是${langName(target)}时，译为${langName(turned)}。`}
                    keywords='目标语言'
                    options={LANGUAGES}
                />
                <SelectRow
                    name='languageDetectionEngine'
                    label='判断原文语言'
                    hint={
                        values.languageDetectionEngine === 'local'
                            ? '在本机判断，不联网。相近的语言偶尔会认错。'
                            : '从文字就能看出来时在本机判断；看不出来时，把原文的前 1000 个字符发给所选的服务。'
                    }
                    keywords='语言检测'
                    options={[
                        { value: 'bing', label: '必应' },
                        { value: 'baidu', label: '百度' },
                        { value: 'google', label: '谷歌' },
                        { value: 'local', label: '只在本机' },
                    ]}
                />
            </Group>
            <Group title='习惯'>
                <Row label='默认动作' hint='打开浮窗和主窗口时，先用哪一个。' keywords='模式'>
                    <Select
                        value={mode as string}
                        options={modeItems(actions).map(({ value, label }) => ({ value, label }))}
                        onChange={(value) =>
                            update({ defaultTranslateMode: value as ISettings['defaultTranslateMode'] })
                        }
                        fallback='翻译'
                    />
                </Row>
                <SwitchRow name='autoCollect' label='查过的单词自动收进生词本' keywords='收藏 单词本' />
            </Group>
        </Page>
    )
}
