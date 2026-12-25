/** While an answer comes in, the window grows this many logical pixels at a time. */
export const GROW_STEP = 72

interface FitOptions {
    /** More is on its way. */
    isStreaming: boolean
    min: number
    max: number
    step?: number
}

/**
 * The window's logical height for `content`. While an answer comes in it
 * never shrinks and grows in whole steps, so it is not resized for every
 * line; once the answer is there it fits exactly.
 */
export function fitPopupHeight(
    content: number,
    current: number,
    { isStreaming, min, max, step = GROW_STEP }: FitOptions
): number {
    const clamp = (value: number) => Math.min(max, Math.max(min, value))
    const exact = clamp(Math.ceil(content))
    if (!isStreaming) return exact
    const from = clamp(Math.round(current))
    if (exact <= from) return from
    return clamp(from + Math.ceil((exact - from) / step) * step)
}

/** Whether a scroll container sits at (or within `slack` of) its bottom. */
export function isScrolledToBottom(
    el: { scrollTop: number; scrollHeight: number; clientHeight: number },
    slack = 24
): boolean {
    return el.scrollTop + el.clientHeight >= el.scrollHeight - slack
}
