/** Rectangles and pointers come in the window's pixels, styles inside zoomed content do not. */
export const zoomOf = (element: Element) => (element as { currentCSSZoom?: number }).currentCSSZoom ?? 1

/** `items` with the one at `from` moved to `to`. */
export function moved<T>(items: T[], from: number, to: number): T[] {
    const next = [...items]
    next.splice(to, 0, ...next.splice(from, 1))
    return next
}

/** How many places a row at `index` makes room while another is dragged from `from` to `to`. */
export function shiftOf(index: number, from: number, to: number): number {
    if (from < to && index > from && index <= to) return -1
    if (to < from && index >= to && index < from) return 1
    return 0
}
