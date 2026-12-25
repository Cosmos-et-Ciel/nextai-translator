import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart'
import { useEffect, useState } from 'react'
import { Group, Page, Row, Switch } from '../controls'
import { useSettingsEditor } from '../editor'
import { ChoiceRow, StepperRow, SwitchRow } from '../rows'

export function AppearancePage() {
    return (
        <Page section='appearance'>
            <Group title='外观'>
                <ChoiceRow
                    name='themeType'
                    label='颜色'
                    keywords='主题 深色 浅色 暗色 夜间'
                    options={[
                        { value: 'followTheSystem', label: '跟随系统' },
                        { value: 'light', label: '浅色' },
                        { value: 'dark', label: '深色' },
                    ]}
                />
                <StepperRow name='fontSize' label='译文字号' min={13} max={20} />
                <StepperRow
                    name='uiFontSize'
                    label='界面字号'
                    hint='主窗口和设置会整体放大或缩小。'
                    min={12}
                    max={18}
                />
                <SwitchRow
                    name='enableBackgroundBlur'
                    label='窗口背景透出桌面颜色'
                    hint='Windows 11 的云母效果。'
                    keywords='mica 模糊 透明'
                />
            </Group>
            <Group title='主窗口'>
                <SwitchRow name='autoHideWindowWhenOutOfFocus' label='切到别的窗口时自动隐藏' hint='固定后不会隐藏。' />
                <SwitchRow
                    name='restorePreviousPosition'
                    label='总在上次的位置打开'
                    hint='关闭时，用快捷键打开会出现在鼠标旁边。'
                />
                <SwitchRow name='hideTheIconInTheDock' label='在任务栏显示图标' isInverted />
            </Group>
            <Group title='启动'>
                <AutostartRow />
            </Group>
        </Page>
    )
}

/** Windows knows best whether the app starts with it. */
function AutostartRow() {
    const { values, update } = useSettingsEditor()
    const [isOn, setIsOn] = useState(Boolean(values.runAtStartup))
    const [alert, setAlert] = useState<string>()
    useEffect(() => {
        isEnabled().then(setIsOn, () => undefined)
    }, [])
    const change = async (value: boolean) => {
        setIsOn(value)
        setAlert(undefined)
        try {
            await (value ? enable() : disable())
            update({ runAtStartup: value })
        } catch (error) {
            setIsOn(!value)
            setAlert(`没有成功：${error}`)
        }
    }
    return (
        <Row label='开机时自动启动' hint='启动后留在托盘，不会弹出窗口。' keywords='自启' alert={alert}>
            <Switch value={isOn} onChange={(value) => void change(value)} />
        </Row>
    )
}
