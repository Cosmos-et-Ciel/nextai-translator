import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import { commands } from '../bindings'

/** After a double click, for one more that makes it the whole paragraph. */
const TRIPLE_CLICK_MS = 230

async function offer() {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || !selection.toString().trim()) return
    const range = selection.getRangeAt(0)
    const { commonAncestorContainer: node } = range
    if (!(node instanceof Element ? node : node.parentElement)?.closest('[data-answer]')) return
    const text = selection.toString()
    const scale = window.devicePixelRatio
    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0)
    const { x, y } = await getCurrentWindow().innerPosition()
    await commands.offerLookup(
        text,
        rects.map(({ left, top, right, bottom }) => [
            Math.round(x + left * scale),
            Math.round(y + top * scale),
            Math.round(x + right * scale),
            Math.round(y + bottom * scale),
        ])
    )
}

/** Text selected with the mouse in an answer (`data-answer`) gets the orb, as it does in any other app. */
export function useOfferLookup() {
    useEffect(() => {
        let timer: number | undefined
        const cancel = () => window.clearTimeout(timer)
        const onMouseUp = (event: MouseEvent) => {
            if (event.button !== 0) return
            cancel()
            timer = window.setTimeout(() => void offer().catch(console.error), event.detail === 2 ? TRIPLE_CLICK_MS : 0)
        }
        document.addEventListener('mousedown', cancel)
        document.addEventListener('mouseup', onMouseUp)
        return () => {
            cancel()
            document.removeEventListener('mousedown', cancel)
            document.removeEventListener('mouseup', onMouseUp)
        }
    }, [])
}
