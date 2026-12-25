import { type MouseEvent as ReactMouseEvent, useCallback } from 'react'

/** What never moves the window: controls, and anything marked not to. */
const EXCLUDED = 'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [data-no-drag]'

/** Whether (x, y) is on a glyph of some text (with a little slack), not beside it. */
function isOverText(x: number, y: number) {
    const range = document.caretRangeFromPoint?.(x, y)
    const node = range?.startContainer
    if (!range || !node || node.nodeType !== Node.TEXT_NODE) return false
    const length = (node as Text).length
    const glyph = document.createRange()
    for (const start of [range.startOffset - 1, range.startOffset]) {
        if (start < 0 || start + 1 > length) continue
        glyph.setStart(node, start)
        glyph.setEnd(node, start + 1)
        for (const box of Array.from(glyph.getClientRects())) {
            if (x >= box.left - 3 && x <= box.right + 3 && y >= box.top - 3 && y <= box.bottom + 3) return true
        }
    }
    return false
}

/** Whether (x, y) is on `element`'s own scrollbar. */
function isOnScrollbar(element: HTMLElement, x: number, y: number) {
    const box = element.getBoundingClientRect()
    return (
        (element.scrollHeight > element.clientHeight && x > box.left + element.clientLeft + element.clientWidth) ||
        (element.scrollWidth > element.clientWidth && y > box.top + element.clientTop + element.clientHeight)
    )
}

/**
 * Any empty part of the card moves the window: its margins, the gaps between
 * rows, the space beside and between lines of text, and whatever is marked
 * `data-drag-anywhere` but its buttons. Text stays selectable, controls stay
 * controls. The move starts only after the pointer travels 3px, so a click
 * (or a double click) is never swallowed.
 */
export function useWindowDrag(isEnabled: boolean) {
    return useCallback(
        (event: ReactMouseEvent) => {
            if (!isEnabled || event.button !== 0) return
            const target = event.target as HTMLElement
            if (target.closest(EXCLUDED)) return
            if (!target.closest('[data-drag-anywhere]')) {
                const { clientX, clientY } = event
                if (isOnScrollbar(target, clientX, clientY) || isOverText(clientX, clientY)) return
            }
            // Not over text: no text selection starts here either.
            event.preventDefault()
            const { screenX, screenY } = event
            const end = () => {
                window.removeEventListener('mousemove', onMove)
                window.removeEventListener('mouseup', onUp)
            }
            const onUp = () => {
                end()
                // A plain click on empty space still clears a selection.
                window.getSelection()?.removeAllRanges()
            }
            const onMove = (move: MouseEvent) => {
                if ((move.buttons & 1) === 0) {
                    end()
                    return
                }
                if (Math.hypot(move.screenX - screenX, move.screenY - screenY) < 3) return
                end()
                import('@tauri-apps/api/webviewWindow')
                    .then(({ getCurrentWebviewWindow }) => getCurrentWebviewWindow().startDragging())
                    .catch(() => undefined)
            }
            window.addEventListener('mousemove', onMove)
            window.addEventListener('mouseup', onUp)
        },
        [isEnabled]
    )
}

/** Starts dragging one of the window's side edges. */
export function dragWindowEdge(edge: 'East' | 'West') {
    import('@tauri-apps/api/webviewWindow')
        .then(({ getCurrentWebviewWindow }) => getCurrentWebviewWindow().startResizeDragging(edge))
        .catch(() => undefined)
}
