/* eslint-disable @typescript-eslint/no-explicit-any */
// The operating system and the Rust side of the preview: windows, events and
// commands. It copies the behaviour the pages depend on from `src-tauri`
// (`windows.rs`, `mouse_hook.rs`), so a window can be looked at and tried out
// in a browser, with every state a real desktop rarely shows on demand.
import { answer, type ModelSettings } from './model'

export const DECORATED = {
    translator: { title: 'NextAI Translator', width: 620, height: 700 },
    settings: { title: '设置', width: 840, height: 700 },
    // eslint-disable-next-line camelcase
    action_manager: { title: 'Action Manager', width: 700, height: 600 },
    history: { title: 'History', width: 760, height: 720 },
    updater: { title: 'Updater', width: 500, height: 420 },
} as const

export interface Anchor {
    x: number
    top: number
    bottom: number
    origin?: [number, number]
}

interface FakeWindow {
    label: string
    root: HTMLDivElement
    frame: HTMLIFrameElement
    /** Physical pixels, like the real thing. The title bar is outside. */
    x: number
    y: number
    width: number
    height: number
    visible: boolean
    attached?: { page: Window; runCallback: (id: number, data: unknown) => void }
}

interface Listener {
    id: number
    label: string
    event: string
    target: { kind: string; label?: string }
    handler: number
}

const TITLE_BAR = 32
const THUMB = 72
const ORB = 32
const POPUP = { min: 340, max: 760, initial: 420, skeleton: 236, reading: 380 }

const ACCENT = {
    light3: '#99ebff',
    light2: '#4cc2ff',
    light1: '#0091f8',
    base: '#0078d4',
    dark1: '#0067c0',
    dark2: '#003e92',
    dark3: '#001a68',
}

export class PreviewHost {
    readonly windows = new Map<string, FakeWindow>()
    readonly model: ModelSettings = {
        latency: 450,
        speed: 70,
        thinking: 3500,
        refined: 'similar',
        failure: 'none',
    }
    config: Record<string, unknown> = {
        provider: 'DeepSeek',
        deepSeekAPIKey: 'preview',
        deepSeekAPIModel: 'deepseek-flash',
        thinkingEnabled: true,
        i18n: 'zh-Hans',
        defaultTargetLanguage: 'zh-Hans',
        languageDetectionEngine: 'bing',
        useCompactLookup: true,
        alwaysShowIcons: true,
        runAtStartup: false,
        themeType: 'followTheSystem',
        motionSpeed: 1.2,
        disableCollectingStatistics: true,
    }
    /** Milliseconds each request of the online language detector takes. */
    detectLatency = 150
    sourceEditable = true
    /** What there is to read in any picture. */
    pictureText = 'Take only what you need, and leave the rest for whoever comes next.'
    /** Called for things only the stage can show: a paste, a link, a log line. */
    report: (line: string) => void = () => undefined
    orb: { left: number; top: number; text: string; anchor: Anchor } | null = null

    private listeners: Listener[] = []
    private nextId = 1
    private focused: string | null = null
    private showSeq = 0
    private lastShown: object | null = null
    /** The part of the popup's window that is on show, in logical pixels. */
    private view = { above: false, height: POPUP.skeleton, room: POPUP.skeleton }
    private pinned = false
    private lastBounds: [number, number, number, number] | null = null
    private pendingFile = ''
    private streams = new Map<string, { aborted: boolean }>()
    private responses = new Map<number, string>()
    private drag: { label: string; edge?: string; x: number; y: number; start: number[] } | null = null
    private orbEpoch = 0
    private orbHovered = false

    constructor(private readonly desk: HTMLElement) {}

    get scale() {
        return window.devicePixelRatio || 1
    }

    // ---- Windows ----

    private work() {
        const rect = this.desk.getBoundingClientRect()
        return { x: 0, y: 0, width: Math.round(rect.width * this.scale), height: Math.round(rect.height * this.scale) }
    }

    private layout(win: FakeWindow) {
        const { scale } = this
        const bar = win.label in DECORATED ? TITLE_BAR : 0
        win.root.style.left = `${win.x / scale}px`
        win.root.style.top = `${win.y / scale}px`
        win.root.style.width = `${win.width / scale}px`
        win.root.style.height = `${win.height / scale + bar}px`
        win.root.classList.toggle('shown', win.visible)
    }

    ensure(label: string): FakeWindow {
        const existing = this.windows.get(label)
        if (existing) return existing
        const { scale } = this
        const decorated = DECORATED[label as keyof typeof DECORATED]
        const popupWidth = Math.min(
            Math.max(Number(this.config.inlineLookupWidth) || POPUP.initial, POPUP.min),
            POPUP.max
        )
        const size = decorated ?? { width: label === 'thumb' ? THUMB : popupWidth, height: THUMB }
        const root = document.createElement('div')
        root.className = `window ${decorated ? 'decorated' : 'bare'}`
        root.dataset.label = label
        if (decorated) {
            const bar = document.createElement('div')
            bar.className = 'title-bar'
            bar.append(decorated.title)
            const close = document.createElement('button')
            close.textContent = '✕'
            close.onclick = () => this.requestClose(label)
            bar.append(close)
            bar.addEventListener('mousedown', (event) => {
                if (event.target === close) return
                this.focus(label)
                this.beginDrag(label, event.screenX, event.screenY)
            })
            root.append(bar)
        }
        const frame = document.createElement('iframe')
        frame.src = `/src/tauri/index.html?preview=${label}`
        root.append(frame)
        this.desk.append(root)
        const work = this.work()
        const width = Math.round(size.width * scale)
        const height = Math.min(Math.round(size.height * scale), work.height - Math.round(TITLE_BAR * scale))
        const win: FakeWindow = {
            label,
            root,
            frame,
            x: Math.max(0, Math.round((work.width - width) / 2)),
            y: Math.max(0, Math.round((work.height - height) / 2) - Math.round((TITLE_BAR * scale) / 2)),
            width,
            height,
            visible: false,
        }
        this.windows.set(label, win)
        this.layout(win)
        return win
    }

    show(label: string, focus = true) {
        const win = this.ensure(label)
        win.visible = true
        win.root.style.zIndex = String(++this.nextId)
        this.layout(win)
        if (focus) this.focus(label)
    }

    hide(label: string) {
        const win = this.windows.get(label)
        if (!win) return
        win.visible = false
        this.layout(win)
        if (this.focused === label) this.focus(null)
    }

    /** As in Tauri: a page that listens closes the window itself, once it is done. */
    private requestClose(label: string) {
        const event = 'tauri://close-requested'
        if (this.listeners.some((it) => it.label === label && it.event === event)) this.emit(event, null, label)
        else this.close(label)
    }

    /** Closing takes the page with it; only the main window merely hides. */
    private close(label: string) {
        this.hide(label)
        if (label === 'translator') return
        this.listeners = this.listeners.filter((it) => it.label !== label)
        this.windows.get(label)?.root.remove()
        this.windows.delete(label)
    }

    /** Reloads every window, after a change the pages only read on load. */
    reload() {
        for (const win of this.windows.values()) {
            this.listeners = this.listeners.filter((it) => it.label !== win.label)
            win.attached = undefined
            win.frame.contentWindow?.location.reload()
        }
    }

    focus(label: string | null) {
        if (this.focused === label) return
        const previous = this.focused
        this.focused = label
        if (previous) this.emit('tauri://blur', null, previous)
        if (label) this.emit('tauri://focus', null, label)
    }

    attach(label: string, page: Window, runCallback: (id: number, data: unknown) => void) {
        const win = this.windows.get(label)
        if (win) win.attached = { page, runCallback }
    }

    private setBounds(label: string, bounds: Partial<Pick<FakeWindow, 'x' | 'y' | 'width' | 'height'>>) {
        const win = this.ensure(label)
        const resized = bounds.width !== undefined || bounds.height !== undefined
        Object.assign(win, bounds)
        this.layout(win)
        if (resized) this.emit('tauri://resize', { width: win.width, height: win.height }, label)
        if (bounds.x !== undefined) this.emit('tauri://move', { x: win.x, y: win.y }, label)
    }

    // ---- Dragging a window or its edge ----

    private beginDrag(label: string, x: number, y: number, edge?: string) {
        const win = this.ensure(label)
        this.drag = { label, edge, x, y, start: [win.x, win.y, win.width, win.height] }
    }

    private pointerAt = { x: 0, y: 0 }

    pointer(label: string | null, type: 'mousedown' | 'mousemove' | 'mouseup', screenX: number, screenY: number) {
        this.pointerAt = { x: screenX, y: screenY }
        if (type === 'mousedown') this.focus(label)
        if (type === 'mouseup') this.drag = null
        if (type !== 'mousemove' || !this.drag) return
        const { edge, start } = this.drag
        const dx = Math.round((screenX - this.drag.x) * this.scale)
        const dy = Math.round((screenY - this.drag.y) * this.scale)
        const [x, y, width, height] = start
        if (!edge) {
            this.setBounds(this.drag.label, { x: x + dx, y: y + dy })
            return
        }
        const limit = (value: number) =>
            this.drag?.label === 'inline_lookup'
                ? Math.min(Math.max(value, POPUP.min * this.scale), POPUP.max * this.scale)
                : Math.max(value, 200)
        if (edge.includes('East')) this.setBounds(this.drag.label, { width: limit(width + dx) })
        if (edge.includes('West')) {
            const next = limit(width - dx)
            this.setBounds(this.drag.label, { x: x + width - next, width: next })
        }
        if (edge.includes('South')) this.setBounds(this.drag.label, { height: Math.max(height + dy, 80) })
    }

    // ---- Events ----

    emit(event: string, payload: unknown, to?: string) {
        for (const listener of [...this.listeners]) {
            if (listener.event !== event) continue
            // As in Tauri: a listener without a target hears every event, one
            // bound to a window only what is broadcast or sent to it.
            if (to !== undefined && listener.target.kind !== 'Any' && listener.target.label !== to) continue
            // Window events reach the window they are about.
            if (event.startsWith('tauri://') && to !== undefined && listener.label !== to) continue
            const win = this.windows.get(listener.label)
            const data = payload === undefined ? null : JSON.parse(JSON.stringify(payload))
            win?.attached?.runCallback(listener.handler, { event, id: listener.id, payload: data })
        }
    }

    unlisten(id: number) {
        this.listeners = this.listeners.filter((it) => it.id !== id)
    }

    // ---- The orb (mouse_hook.rs) ----

    private get motionSpeed() {
        const speed = Number(this.config.motionSpeed)
        return Number.isFinite(speed) ? Math.min(3, Math.max(0.5, speed)) : 1.2
    }

    /** Shows the orb after a selection. Coordinates are the desk's, in CSS pixels. */
    showOrb(text: string, selection: { left: number; top: number; right: number; bottom: number }) {
        const { scale } = this
        const px = (value: number) => Math.round(value * scale)
        const work = this.work()
        const size = px(ORB)
        const left = Math.min(px(selection.right + 6), work.width - size)
        const top = Math.min(px(selection.bottom + 4), work.height - size)
        this.orb = {
            left,
            top,
            text,
            anchor: {
                x: px(selection.right),
                top: px(selection.top),
                bottom: px(selection.bottom),
                origin: [left + size / 2, top + size / 2],
            },
        }
        this.orbEpoch++
        this.orbHovered = false
        const win = this.ensure('thumb')
        const margin = (px(THUMB) - size) / 2
        this.setBounds('thumb', { x: left - margin, y: top - margin, width: px(THUMB), height: px(THUMB) })
        this.show('thumb', false)
        const present = () => this.emit('thumb-shown', { fromX: -1, fromY: -1, speed: this.motionSpeed }, 'thumb')
        if (win.attached) present()
        else win.frame.addEventListener('load', () => setTimeout(present, 400), { once: true })
    }

    hoverOrb(x: number, y: number) {
        if (!this.orb) return
        const { left, top } = this.orb
        const px = x * this.scale
        const py = y * this.scale
        const size = ORB * this.scale
        const hovered = px >= left && px < left + size && py >= top && py < top + size
        if (hovered === this.orbHovered) return
        this.orbHovered = hovered
        this.emit('thumb-hover', hovered, 'thumb')
    }

    get orbIsHovered() {
        return Boolean(this.orb) && this.orbHovered
    }

    private endOrb(event: 'thumb-hide' | 'thumb-open', duration: number) {
        this.orb = null
        const epoch = this.orbEpoch
        this.emit(event, null, 'thumb')
        setTimeout(() => {
            if (this.orbEpoch === epoch) this.hide('thumb')
        }, duration / this.motionSpeed)
    }

    dismissOrb() {
        if (this.orb) this.endOrb('thumb-hide', 150)
    }

    clickOrb() {
        const { orb } = this
        if (!orb) return
        this.endOrb('thumb-open', 260)
        this.openLookup(orb.text, orb.anchor)
    }

    // ---- The popup (windows.rs) ----

    openLookup(text: string, anchor: Anchor) {
        if (this.config.useCompactLookup === false) {
            this.show('translator')
            this.emit('change-text', text)
            return
        }
        this.showPopup({ text, anchor })
    }

    private placePopup(anchor: Anchor) {
        const { scale } = this
        const px = (value: number) => Math.round(value * scale)
        const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
        const win = this.ensure('inline_lookup')
        const work = this.work()
        const width = clamp(win.width, px(POPUP.min), px(POPUP.max))
        const height = px(POPUP.skeleton)
        const gap = px(2)
        const reading = Math.min(px(POPUP.reading), work.height)
        const below = work.height - (anchor.bottom + gap)
        const room = anchor.top - gap
        const above = below < reading && below < room
        const edge = above
            ? clamp(anchor.top - gap, reading, work.height)
            : clamp(anchor.bottom + gap, 0, work.height - reading)
        const x = clamp(anchor.x - px(28), 0, Math.max(work.width - width, 0))
        this.lastBounds = null
        const max = Math.min(above ? edge : work.height - edge, Math.round(work.height * 0.75))
        this.layOutPopup([x, above ? edge - height : edge, width], {
            above,
            height: POPUP.skeleton,
            room: max / scale,
        })
        const [originX, originY] = anchor.origin ?? [anchor.x, above ? anchor.top : anchor.bottom]
        return {
            placement: above ? 'above' : 'below',
            originX: Math.round(originX - x),
            originY: Math.round(originY - edge),
            scale,
        }
    }

    /** The window keeps the size of the tallest popup; only the part the card needs is there. */
    private layOutPopup([x, y, width]: [number, number, number], view: PreviewHost['view']) {
        this.view = view
        const shown = Math.ceil(view.height * this.scale)
        const height = Math.max(Math.round(view.room * this.scale), shown)
        const hidden = view.above ? height - shown : 0
        const win = this.ensure('inline_lookup')
        const [top, bottom] = [hidden, height - hidden - shown].map((value) => `${value / this.scale}px`)
        win.frame.style.clipPath = `inset(${top} 0 ${bottom} 0)`
        const next = { x, y: y - hidden, width, height }
        if (win.x !== next.x || win.y !== next.y || win.width !== width || win.height !== height) {
            this.setBounds('inline_lookup', next)
        }
    }

    private popupBounds(): [number, number, number, number] {
        const { x, y, width, height } = this.ensure('inline_lookup')
        const shown = Math.min(Math.ceil(this.view.height * this.scale), height)
        return [x, this.view.above ? y + height - shown : y, width, shown]
    }

    private showPopup(content: { text: string; anchor: Anchor } | { handoff: string }) {
        const win = this.ensure('inline_lookup')
        const inPlace = 'text' in content && win.visible && this.pinned
        const placement = 'text' in content && !inPlace ? this.placePopup(content.anchor) : null
        this.lastShown = {
            showSeq: ++this.showSeq,
            placement,
            height: this.view.height,
            maxHeight: this.view.room,
            inPlace,
            sourceEditable: this.sourceEditable,
            motionSpeed: this.motionSpeed,
            text: 'text' in content ? content.text : null,
            handoff: 'handoff' in content ? content.handoff : null,
        }
        this.show('inline_lookup')
        this.emit('inline-lookup-shown', this.lastShown, 'inline_lookup')
    }

    private fitPopup(logicalHeight: number) {
        const [x, top, width, current] = this.popupBounds()
        const view = { ...this.view, height: Math.min(logicalHeight, this.view.room) }
        const height = Math.ceil(view.height * this.scale)
        const y = view.above ? top + current - height : top
        this.layOutPopup([x, Math.max(Math.min(y, this.work().height - height), 0), width], view)
    }

    private closePopup() {
        this.pinned = false
        this.hide('inline_lookup')
    }

    // ---- Commands ----

    async invoke(label: string, cmd: string, args: any, options?: any): Promise<unknown> {
        const plugin = cmd.startsWith('plugin:') ? cmd.slice('plugin:'.length).split('|') : null
        if (plugin) return this.invokePlugin(label, plugin[0], plugin[1], args, options)
        switch (cmd) {
            case 'get_config_content':
                return JSON.stringify(this.config)
            case 'get_system_accent':
                return ACCENT
            case 'get_update_result':
                return [false, null]
            case 'get_translator_window_always_on_top':
            case 'remember_active_window_command':
                return false
            case 'fetch_stream':
                return this.fetchStream(args.id, args.optionsStr)
            case 'log_perf_line':
                this.report(args.line)
                return null
            case 'get_inline_lookup_shown':
                return this.windows.get('inline_lookup')?.visible && this.lastShown
                    ? JSON.stringify(this.lastShown)
                    : ''
            case 'fit_inline_lookup':
                this.fitPopup(args.height)
                return null
            case 'set_inline_lookup_pinned':
                this.pinned = Boolean(args.pinned)
                return null
            case 'dismiss_inline_lookup_window':
                if (args.showSeq === 0 || args.showSeq === this.showSeq) this.closePopup()
                return null
            case 'hide_inline_lookup_window':
                this.closePopup()
                return null
            case 'expand_inline_lookup': {
                this.lastBounds = this.popupBounds()
                const [x, y] = this.lastBounds
                const work = this.work()
                const full = this.ensure('translator')
                const pad = Math.round(16 * this.scale)
                const bar = Math.round(TITLE_BAR * this.scale)
                this.setBounds('translator', {
                    x: Math.min(x + pad, Math.max(0, work.width - full.width)),
                    y: Math.min(y + pad, Math.max(0, work.height - full.height - bar)),
                })
                this.emit('lookup-handoff', args.handoff, 'translator')
                this.show('translator')
                return null
            }
            case 'show_inline_lookup_window_command': {
                if (this.lastBounds) {
                    const [x, y, width, height] = this.lastBounds
                    this.layOutPopup([x, y, width], {
                        above: false,
                        height: height / this.scale,
                        room: Math.max(this.work().height * 0.75, height) / this.scale,
                    })
                }
                this.showPopup({ handoff: args.handoff })
                return null
            }
            case 'replace_source_text':
                this.closePopup()
                this.report(`Pasted over the selection: ${args.text}`)
                return null
            case 'insert_translation_into_previous_input':
                this.report(`Inserted: ${args.text}`)
                return null
            case 'show_translator_window_command':
                this.show('translator')
                return null
            case 'hide_translator_window':
                this.hide('translator')
                return null
            case 'auto_hide_translator_window':
                if (!this.focused) this.hide('translator')
                return null
            case 'offer_lookup': {
                const { scale } = this
                const lines = (args.lines as number[][]).map((line) => line.map((value) => value / scale))
                const [left, top, right, bottom] = lines[lines.length - 1]
                this.showOrb(args.text, { left, top, right, bottom })
                return null
            }
            case 'recognize_image':
                await new Promise((resolve) => setTimeout(resolve, 600))
                return this.pictureText
            case 'show_settings_window_command':
                this.show('settings')
                return null
            case 'show_history_window':
                this.show('history')
                return null
            case 'show_action_manager_window':
                this.show('action_manager')
                return null
            case 'show_updater_window':
                this.show('updater')
                return null
            default:
                this.report(`command ${cmd} ${JSON.stringify(args)}`)
                return null
        }
    }

    private async fetchStream(id: string, optionsStr: string) {
        const stream = { aborted: false }
        this.streams.set(id, stream)
        try {
            await answer(optionsStr, this.model, {
                status: (status) => this.emit('fetch-stream-status-code', { id, status }),
                chunk: (data, status) => {
                    if (!stream.aborted) this.emit('fetch-stream-chunk', { id, data, done: false, status })
                },
                done: (status) => this.emit('fetch-stream-chunk', { id, data: '', done: true, status }),
                aborted: () => stream.aborted,
            })
        } finally {
            this.streams.delete(id)
        }
        return ''
    }

    private async invokePlugin(label: string, plugin: string, cmd: string, args: any, options: any): Promise<unknown> {
        switch (plugin) {
            case 'event':
                if (cmd === 'listen') {
                    const id = this.nextId++
                    this.listeners.push({ id, label, event: args.event, target: args.target, handler: args.handler })
                    return id
                }
                if (cmd === 'unlisten') this.unlisten(args.eventId)
                if (cmd === 'emit' && args.event === 'abort-fetch-stream') {
                    const stream = this.streams.get(args.payload?.id)
                    if (stream) stream.aborted = true
                }
                if (cmd === 'emit') this.emit(args.event, args.payload)
                if (cmd === 'emit_to') this.emit(args.event, args.payload, args.target?.label)
                return null
            case 'window':
                return this.windowCommand(args?.label ?? label, cmd, args?.value ?? args)
            case 'fs':
                return this.fileCommand(cmd, args, options)
            case 'http':
                return this.httpCommand(label, cmd, args)
            case 'autostart':
                if (cmd === 'is_enabled') return this.startsWithSystem
                this.startsWithSystem = cmd === 'enable'
                return null
            case 'global-shortcut':
                return this.hotkeyCommand(cmd, args)
            case 'shell':
                if (cmd === 'open') this.report(`Opened ${args.path}`)
                return null
            default:
                return null
        }
    }

    private startsWithSystem = false
    private readonly hotkeys = new Set<string>()

    private hotkeyCommand(cmd: string, { shortcut, shortcuts = [] }: any): boolean {
        if (cmd === 'is_registered') return this.hotkeys.has(shortcut)
        for (const key of shortcuts) {
            if (cmd === 'unregister') this.hotkeys.delete(key)
            // Some other program has this one.
            else if (key === 'ctrl+alt+a') throw new Error('HotKey already registered')
            else this.hotkeys.add(key)
        }
        return true
    }

    private windowCommand(label: string, cmd: string, value: any): unknown {
        const win = this.ensure(label)
        const work = this.work()
        const monitor = {
            name: 'Preview',
            scaleFactor: this.scale,
            position: { x: 0, y: 0 },
            size: { width: work.width, height: work.height },
            workArea: { position: { x: 0, y: 0 }, size: { width: work.width, height: work.height } },
        }
        const physical = (input: any): any => {
            if (input?.Physical) return input.Physical
            const logical = input?.Logical ?? {}
            return Object.fromEntries(Object.entries(logical).map(([k, v]) => [k, Math.round(Number(v) * this.scale)]))
        }
        switch (cmd) {
            case 'scale_factor':
                return this.scale
            case 'inner_size':
            case 'outer_size':
                return { width: win.width, height: win.height }
            case 'inner_position':
                return { x: win.x, y: win.y + (label in DECORATED ? Math.round(TITLE_BAR * this.scale) : 0) }
            case 'outer_position':
                return { x: win.x, y: win.y }
            case 'current_monitor':
            case 'primary_monitor':
                return monitor
            case 'available_monitors':
                return [monitor]
            case 'is_visible':
                return win.visible
            case 'is_focused':
                return this.focused === label
            case 'is_maximized':
            case 'is_minimized':
            case 'is_fullscreen':
                return false
            case 'theme':
                return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
            case 'set_size':
                this.setBounds(label, physical(value))
                return null
            case 'set_position':
                this.setBounds(label, physical(value))
                return null
            case 'show':
                this.show(label)
                return null
            case 'hide':
                this.hide(label)
                return null
            case 'close':
                this.requestClose(label)
                return null
            case 'destroy':
                this.close(label)
                return null
            case 'set_focus':
                this.focus(label)
                return null
            case 'start_dragging':
                this.beginDrag(label, this.pointerAt.x, this.pointerAt.y)
                return null
            case 'start_resize_dragging':
                this.beginDrag(label, this.pointerAt.x, this.pointerAt.y, String(value))
                return null
            default:
                return null
        }
    }

    private fileCommand(cmd: string, args: any, options: any): unknown {
        if (cmd === 'write_text_file') {
            const path = decodeURIComponent(options?.headers?.path ?? '')
            const text = new TextDecoder().decode(args)
            if (path.endsWith('config.json.tmp')) this.pendingFile = text
            else this.report(`Wrote ${path}`)
            return null
        }
        if (cmd === 'rename' && this.pendingFile) {
            this.config = JSON.parse(this.pendingFile)
            this.pendingFile = ''
            this.onConfig()
            return null
        }
        return cmd === 'exists' ? false : null
    }

    /** The config changed from inside a window. */
    onConfig: () => void = () => undefined

    private async httpCommand(label: string, cmd: string, args: any): Promise<unknown> {
        if (cmd === 'fetch') {
            const id = this.nextId++
            const { url, data } = args.clientConfig
            let body = ''
            if (url.includes('/translate/auth')) body = 'preview-token'
            if (url.includes('/detect')) {
                const text = JSON.parse(new TextDecoder().decode(new Uint8Array(data)))[0].Text as string
                const language = /[\u3040-\u30ff]/.test(text) ? 'ja' : /[\u4e00-\u9fff]/.test(text) ? 'zh-Hans' : 'en'
                body = JSON.stringify([{ language }])
            }
            this.responses.set(id, body)
            return id
        }
        if (cmd === 'fetch_send') {
            await new Promise((resolve) => setTimeout(resolve, this.detectLatency))
            const known = Boolean(this.responses.get(args.rid))
            return { status: known ? 200 : 503, statusText: '', url: '', headers: [], rid: args.rid }
        }
        if (cmd === 'fetch_read_body') {
            const channel = Number(String(args.streamChannel).replace('__CHANNEL__:', ''))
            const page = this.windows.get(label)?.attached
            const bytes = Array.from(new TextEncoder().encode(this.responses.get(args.rid) ?? ''))
            page?.runCallback(channel, { index: 0, message: [...bytes, 0] })
            page?.runCallback(channel, { index: 1, message: [1] })
            page?.runCallback(channel, { index: 2, end: true })
        }
        return null
    }
}
