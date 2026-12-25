// The stage of the preview: a page of text to select, the windows of the app
// above it, and the switches for what the fake provider and system do.
// Everything here is also reachable from the console as `previewHost`.
import { DECORATED, PreviewHost } from './host'
import { requests, SAMPLES } from './model'

const desk = document.getElementById('desk') as HTMLElement
const page = document.getElementById('page') as HTMLElement
const controls = document.getElementById('controls') as HTMLElement
const log = document.getElementById('log') as HTMLElement

const host = new PreviewHost(desk)
Object.assign(window, { previewHost: host, previewRequests: requests, previewSamples: SAMPLES })

/** Set by a script that drives the stage, before any window reads its settings. */
interface PreviewDefaults {
    config?: Record<string, unknown>
    model?: Partial<PreviewHost['model']>
}
const defaults = (window as unknown as { previewDefaults?: PreviewDefaults }).previewDefaults
host.config = { ...host.config, ...defaults?.config }
Object.assign(host.model, defaults?.model)

for (const sample of Object.values(SAMPLES)) {
    const paragraph = document.createElement('p')
    paragraph.textContent = sample.source
    page.append(paragraph)
}

host.report = (line) => {
    const item = document.createElement('li')
    item.textContent = line
    log.prepend(item)
    while (log.childElementCount > 30) log.lastElementChild?.remove()
}

// ---- Selecting text, the orb and the clicks around the popup ----

const within = (event: MouseEvent) => {
    const rect = desk.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

desk.addEventListener('mousemove', (event) => {
    const { x, y } = within(event)
    host.hoverOrb(x, y)
})
window.addEventListener('mousemove', (event) => host.pointer(null, 'mousemove', event.screenX, event.screenY))
window.addEventListener('mouseup', (event) => host.pointer(null, 'mouseup', event.screenX, event.screenY))

desk.addEventListener('mousedown', (event) => {
    if (host.orbIsHovered) {
        event.preventDefault()
        host.clickOrb()
        return
    }
    if ((event.target as HTMLElement).closest('.window')) return
    host.pointer(null, 'mousedown', event.screenX, event.screenY)
    host.dismissOrb()
})

page.addEventListener('mouseup', () => {
    setTimeout(() => {
        const selection = window.getSelection()
        const text = selection?.toString() ?? ''
        if (!selection?.rangeCount || !text.trim()) return
        const rects = Array.from(selection.getRangeAt(0).getClientRects()).filter((it) => it.width > 1)
        const last = rects[rects.length - 1]
        if (!last) return
        const origin = desk.getBoundingClientRect()
        host.showOrb(text, {
            left: Math.min(...rects.map((it) => it.left)) - origin.left,
            top: Math.min(...rects.map((it) => it.top)) - origin.top,
            right: last.right - origin.left,
            bottom: last.bottom - origin.top,
        })
    })
})

// ---- The panel ----

type Choice = [value: string, name: string]

function select(name: string, choices: Choice[], current: string, onChange: (value: string) => void) {
    const label = document.createElement('label')
    const input = document.createElement('select')
    input.append(...choices.map(([value, text]) => new Option(text, value, false, value === current)))
    input.addEventListener('change', () => onChange(input.value))
    label.append(name, input)
    controls.append(label)
}

const numbers = (values: number[], unit: string): Choice[] => values.map((it) => [String(it), `${it}${unit}`])

function setConfig(key: string, value: unknown) {
    host.config = { ...host.config, [key]: value }
    host.emit('config-updated-event', null)
    host.reload()
}

function applyTheme() {
    const theme = host.config.themeType
    const dark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.classList.toggle('dark', dark)
}
host.onConfig = applyTheme
applyTheme()

select(
    '主题',
    [
        ['followTheSystem', '跟随系统'],
        ['light', '浅色'],
        ['dark', '深色'],
    ],
    String(host.config.themeType),
    (value) => {
        setConfig('themeType', value)
        applyTheme()
    }
)
select(
    '思考模式',
    [
        ['on', '开'],
        ['off', '关'],
    ],
    host.config.thinkingEnabled ? 'on' : 'off',
    (value) => setConfig('thinkingEnabled', value === 'on')
)
select('思考时长', numbers([0, 1500, 3500, 8000, 20000], ' ms'), String(host.model.thinking), (value) => {
    host.model.thinking = Number(value)
})
select(
    '精修结果',
    [
        ['same', '和快译一样'],
        ['similar', '改几个词'],
        ['different', '完全重写'],
    ],
    host.model.refined,
    (value) => {
        host.model.refined = value as typeof host.model.refined
    }
)
select('首字延迟', numbers([50, 450, 1500, 5000], ' ms'), String(host.model.latency), (value) => {
    host.model.latency = Number(value)
})
select('出字速度', numbers([20, 70, 200, 2000], ' 字/秒'), String(host.model.speed), (value) => {
    host.model.speed = Number(value)
})
select(
    '故障',
    [
        ['none', '无'],
        ['401', '401 密钥错误'],
        ['402', '402 余额不足'],
        ['429', '429 限流'],
        ['500', '500 服务出错'],
        ['offline', '断网'],
        ['filter', '内容过滤'],
        ['length', '长度截断'],
    ],
    host.model.failure,
    (value) => {
        host.model.failure = value as typeof host.model.failure
    }
)
select('动画速度', numbers([0.5, 0.8, 1, 1.2, 1.5, 2], '×'), String(host.config.motionSpeed), (value) => {
    host.config = { ...host.config, motionSpeed: Number(value) }
})
select(
    '原文可编辑',
    [
        ['yes', '是'],
        ['no', '否'],
    ],
    'yes',
    (value) => {
        host.sourceEditable = value === 'yes'
    }
)

const names: Record<keyof typeof DECORATED, string> = {
    translator: '完整窗口',
    settings: '设置',
    // eslint-disable-next-line camelcase
    action_manager: '动作管理',
    history: '历史',
    updater: '更新',
}
const buttons = document.getElementById('windows') as HTMLElement
for (const [label, name] of Object.entries(names)) {
    const button = document.createElement('button')
    button.textContent = name
    button.addEventListener('click', () => host.show(label))
    buttons.append(button)
}

// The app keeps these loaded from the start, too.
host.ensure('translator')
host.ensure('thumb')
