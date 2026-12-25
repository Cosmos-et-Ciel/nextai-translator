import { DEFAULT_MOTION_SPEED, MOTION_SPEEDS } from '../../../common/motionSpeed'
import { Button, Choice, Group, Page, Row, Tags } from '../controls'
import { useSettingsEditor } from '../editor'
import { ChoiceRow, StepperRow, SwitchRow } from '../rows'

/** As the popup is built; see `windows.rs`. */
const DEFAULT_WIDTH = 420

export function SelectionPage() {
    const { values, update } = useSettingsEditor()
    const blocked = (values.selectionBlockedApps ?? '')
        .split('\n')
        .map((it) => it.trim())
        .filter(Boolean)
    const isOrbOn = values.alwaysShowIcons
    const width = Math.round(values.inlineLookupWidth ?? DEFAULT_WIDTH)
    return (
        <Page section='selection'>
            <Group title='光球'>
                <SwitchRow
                    name='alwaysShowIcons'
                    label='选中文字后显示光球'
                    hint='点一下光球，就在旁边看翻译。关闭后仍可以用快捷键。'
                    keywords='图标 悬浮 orb'
                />
                {isOrbOn && (
                    <>
                        <ChoiceRow
                            name='orbPosition'
                            label='出现的位置'
                            hint='程序不提供选中文字的位置时，总是出现在鼠标旁。'
                            options={[
                                { value: 'selection', label: '选中文字旁' },
                                { value: 'cursor', label: '鼠标旁' },
                            ]}
                        />
                        <SwitchRow
                            name='orbAvoidToolbars'
                            label='避开其他工具栏'
                            hint='程序自带的划词工具栏或别的窗口占着位置时，挪到旁边。'
                        />
                        <SwitchRow
                            name='orbOffInFullscreen'
                            label='全屏程序里不显示'
                            hint='包括无边框全屏的游戏、视频和幻灯片。快捷键不受影响。'
                            keywords='游戏'
                        />
                        <Row
                            label='在这些程序里不显示'
                            hint='填进程名，例如 game.exe。WPS 表格是 et.exe。快捷键不受影响。'
                            keywords='黑名单 屏蔽'
                            isStacked
                        >
                            <Tags
                                values={blocked}
                                onChange={(apps) => update({ selectionBlockedApps: apps.join('\n') })}
                                placeholder='输入进程名，按 Enter 添加'
                            />
                        </Row>
                    </>
                )}
            </Group>
            {isOrbOn && (
                <Group title='光球自动消失' hint='点击别处或切换窗口时总会消失'>
                    <SwitchRow name='orbHideOnIdle' label='鼠标一段时间没有靠近时' />
                    {values.orbHideOnIdle && (
                        <StepperRow name='orbIdleSeconds' label='等待' min={2} max={60} unit='秒' isInner />
                    )}
                    <SwitchRow name='orbHideOnLeave' label='鼠标移远时' />
                    {values.orbHideOnLeave && (
                        <StepperRow
                            name='orbLeaveDistance'
                            label='距离'
                            hint='从光球和选中的文字算起。'
                            min={40}
                            max={800}
                            step={20}
                            unit='像素'
                            isInner
                        />
                    )}
                    <SwitchRow name='orbHideOnScroll' label='滚动滚轮时' />
                    <SwitchRow name='orbHideOnKeyboard' label='按下键盘时' />
                    <SwitchRow name='orbHideOnOtherButtons' label='点击右键或中键时' />
                </Group>
            )}
            <Group title='浮窗'>
                <SwitchRow name='useCompactLookup' label='用浮窗显示翻译' hint='关闭后，光球和快捷键直接打开主窗口。' />
                {values.useCompactLookup && (
                    <>
                        <SwitchRow name='inlineAutoCloseAfterCopy' label='复制译文后自动关闭' />
                        <SwitchRow
                            name='inlineShowCloseButton'
                            label='显示关闭按钮'
                            hint='不显示时，点击浮窗外任意处或按 Esc 关闭。固定后总会显示。'
                        />
                        <Row label='宽度' hint={`现在是 ${width} 像素。拖动浮窗的左右边缘来调整，会记住。`}>
                            {width !== DEFAULT_WIDTH && (
                                <Button onClick={() => update({ inlineLookupWidth: DEFAULT_WIDTH })}>恢复默认</Button>
                            )}
                        </Row>
                    </>
                )}
                <Row label='动画速度' hint='光球和浮窗出现、展开、收起的快慢。'>
                    <Choice
                        value={String(values.motionSpeed ?? DEFAULT_MOTION_SPEED)}
                        options={MOTION_SPEEDS.map((speed) => ({ value: String(speed), label: `${speed}×` }))}
                        onChange={(speed) => update({ motionSpeed: Number(speed) })}
                        label='动画速度'
                    />
                </Row>
            </Group>
            <Group title='取词'>
                <ChoiceRow
                    name='selectionReadMode'
                    label='读取选中文字的方式'
                    hint={
                        values.selectionReadMode === 'compat'
                            ? '总是通过复制来读取，随后还原剪贴板。只在智能方式读不到或读错时才需要。'
                            : '直接读取，不碰剪贴板；读不到时，点击光球后才用复制的办法。'
                    }
                    keywords='剪贴板 兼容'
                    options={[
                        { value: 'smart', label: '智能' },
                        { value: 'compat', label: '兼容' },
                    ]}
                />
            </Group>
        </Page>
    )
}
