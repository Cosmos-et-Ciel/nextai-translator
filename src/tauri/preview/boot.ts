/* eslint-disable @typescript-eslint/no-explicit-any */
// Installs a fake Tauri runtime in one window of the preview stage, before any
// app module loads. Every call goes to the stage around it (host.ts), which
// plays the operating system and the Rust side. The dev server injects this
// module into `index.html?preview=<label>`; no build contains it.
import type { PreviewHost } from './host'

const SERIALIZE_TO_IPC_FN = '__TAURI_TO_IPC_KEY__'

const label = new URLSearchParams(window.location.search).get('preview') ?? ''
const host = (window.parent as unknown as { previewHost?: PreviewHost }).previewHost

if (!host || window.parent === window) {
    document.title = 'Preview window'
    throw new Error('Open /src/tauri/preview/index.html: a window of the preview only runs on its stage.')
}

const callbacks = new Map<number, { fn: (data: unknown) => void; once: boolean }>()
let nextCallback = 1

function runCallback(id: number, data: unknown) {
    const entry = callbacks.get(id)
    if (!entry) return
    if (entry.once) callbacks.delete(id)
    entry.fn(data)
}

/** What the arguments look like once they crossed the IPC boundary. */
function serialize(args: unknown): any {
    if (args instanceof Uint8Array || args instanceof ArrayBuffer) return args
    return JSON.parse(
        JSON.stringify(args ?? {}, (_key, value) => {
            if (value instanceof Map) return Object.fromEntries(value.entries())
            if (value instanceof Uint8Array) return Array.from(value)
            if (value instanceof ArrayBuffer) return Array.from(new Uint8Array(value))
            if (typeof value === 'object' && value !== null && SERIALIZE_TO_IPC_FN in value) {
                return value[SERIALIZE_TO_IPC_FN]()
            }
            return value
        })
    )
}

const target = window as any
target.__TAURI__ = {}
target.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label }, currentWebview: { windowLabel: label, label } },
    plugins: { path: { sep: '\\', delimiter: ';' } },
    callbacks,
    transformCallback(fn: (data: unknown) => void, once = false) {
        const id = nextCallback++
        callbacks.set(id, { fn, once })
        return id
    },
    unregisterCallback: (id: number) => callbacks.delete(id),
    runCallback,
    convertFileSrc: (path: string) => path,
    invoke: (cmd: string, args: unknown, options?: unknown) => host.invoke(label, cmd, serialize(args), options),
}
target.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (_event: string, id: number) => host.unlisten(id),
}

const MODELS = ['deepseek-flash', 'deepseek-pro', 'deepseek-pro-2026-11-02', 'deepseek-coder']

// Nothing in the preview talks to the outside world (promotions, analytics).
const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href)
    if (url.origin === window.location.origin) return await realFetch(input, init)
    if (url.pathname.endsWith('/models')) {
        await new Promise((resolve) => setTimeout(resolve, 500))
        return new Response(JSON.stringify({ data: MODELS.map((id) => ({ id })) }))
    }
    throw new TypeError(`The preview is offline: ${url.host}`)
}

host.attach(label, window, runCallback)
for (const type of ['mousedown', 'mousemove', 'mouseup'] as const) {
    window.addEventListener(type, (event) => host.pointer(label, type, event.screenX, event.screenY), true)
}
window.addEventListener('focus', () => host.focus(label))
