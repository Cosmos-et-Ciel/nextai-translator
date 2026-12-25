import { useEffect, useState } from 'react'
import type { ISettings } from '../../../common/types'
import { useWindowEvent } from '../../hooks/useWindowEvent'
import { Caps, Group, Page, Row, type RowProps } from '../controls'
import { useSettingsEditor } from '../editor'
import { HotkeyField } from '../HotkeyField'
import { isSameHotkey } from '../hotkeyText'
import { SelectRow } from '../rows'
import { useSettingsStyles } from '../styles'
import { LANGUAGES } from './TranslationPage'

type HotkeyName = 'hotkey' | 'displayWindowHotkey' | 'ocrHotkey' | 'writingHotkey'

const NAMES: Record<HotkeyName, string> = {
    hotkey: '翻译选中的文字',
    displayWindowHotkey: '打开主窗口',
    ocrHotkey: '截图识字',
    writingHotkey: '翻译正在写的内容',
}

/** The keys inside the windows; they cannot be changed. */
const FIXED: { title: string; rows: [string, string[][]][] }[] = [
    {
        title: '浮窗里',
        rows: [
            ['复制译文', [['Ctrl', 'C']]],
            ['复制并关闭', [['Ctrl', 'Shift', 'C']]],
            ['用译文替换选中的文字', [['Ctrl', 'Shift', 'Enter']]],
            ['在主窗口中打开', [['Ctrl', 'Enter']]],
            ['翻译、润色、总结、解释', [['Alt', '1–4']]],
            ['关闭', [['Esc']]],
        ],
    },
    {
        title: '主窗口里',
        rows: [
            ['翻译', [['Enter']]],
            ['换行', [['Shift', 'Enter']]],
            ['复制译文', [['Ctrl', 'C']]],
            ['把译文填进刚才的窗口', [['Ctrl', 'Shift', 'Enter']]],
            ['切换动作', [['Alt', '1–9']]],
            [
                '上一条、下一条',
                [
                    ['Alt', '←'],
                    ['Alt', '→'],
                ],
            ],
            ['设置', [['Ctrl', ',']]],
        ],
    },
]

export function HotkeysPage() {
    const styles = useSettingsStyles()
    return (
        <Page section='hotkeys'>
            <Group title='在任何地方'>
                <HotkeyRow name='hotkey' hint='不用点光球，直接打开浮窗。没有选中文字时打开主窗口。' />
                <HotkeyRow name='ocrHotkey' hint='框选屏幕上的一块，识别并翻译里面的文字。' />
                <HotkeyRow name='displayWindowHotkey' />
            </Group>
            <Group title='写作' hint='在任何输入框里，把写好的内容换成译文'>
                <HotkeyRow name='writingHotkey' hint='有选中的文字时只换选中的，没有时换整个输入框。' />
                <SelectRow name='writingTargetLanguage' label='写作时翻译成' options={LANGUAGES} />
                <SelectRow
                    name='writingNewlineHotkey'
                    label='用什么换行'
                    hint='有些聊天软件里按 Enter 会直接发送，要选它用来换行的键。'
                    options={[
                        { value: '', label: '自动' },
                        { value: 'enter', label: 'Enter' },
                        { value: 'shift+enter', label: 'Shift + Enter' },
                        { value: 'ctrl+enter', label: 'Ctrl + Enter' },
                        { value: 'alt+enter', label: 'Alt + Enter' },
                    ]}
                />
            </Group>
            {FIXED.map(({ title, rows }) => (
                <Group key={title} title={title}>
                    {rows.map(([label, keys]) => (
                        <Row key={label} label={label}>
                            <span className={styles.keys}>
                                {keys.map((caps) => (
                                    <Caps key={caps.join()} keys={caps} />
                                ))}
                            </span>
                        </Row>
                    ))}
                </Group>
            ))}
        </Page>
    )
}

function HotkeyRow({ name, ...row }: Omit<RowProps, 'label' | 'children'> & { name: HotkeyName }) {
    const { values, update } = useSettingsEditor()
    const value = values[name] ?? ''
    const [problem, setProblem] = useState<string>()
    const twin = (Object.keys(NAMES) as HotkeyName[]).find((it) => it !== name && isSameHotkey(values[it], value))
    // The page of the main window binds them, and finds out.
    const [failed, setFailed] = useState<string>()
    useWindowEvent<{ name: keyof ISettings; hotkey: string }>('hotkey-failed', (failure) => {
        if (failure.name === name) setFailed(failure.hotkey)
    })
    useEffect(() => setFailed(undefined), [value])
    return (
        <Row
            label={NAMES[name]}
            alert={
                problem ??
                (twin ? `和「${NAMES[twin]}」相同，只有一个会生效。` : undefined) ??
                (failed && value ? '没有生效，可能已被其他软件占用。' : undefined)
            }
            {...row}
        >
            <HotkeyField value={value} onChange={(hotkey) => update({ [name]: hotkey })} onProblem={setProblem} />
        </Row>
    )
}
