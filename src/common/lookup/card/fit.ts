/** While an answer comes in, the popup grows this many logical pixels at a time. */
export const GROW_STEP = 72
/** A line of the largest text and a bit: what has to be free before it comes in. */
export const NEXT_LINE = 28

interface FitOptions {
    /** More is on its way. */
    isStreaming: boolean
    min: number
    max: number
    step?: number
}

/**
 * The popup's logical height for `content`. While an answer comes in it
 * never shrinks and grows in whole steps, so there is always room for the
 * next line; once the answer is there it fits exactly.
 */
export function fitPopupHeight(
    content: number,
    current: number,
    { isStreaming, min, max, step = GROW_STEP }: FitOptions
): number {
    const clamp = (value: number) => Math.min(max, Math.max(min, value))
    if (!isStreaming) return clamp(Math.ceil(content))
    const from = clamp(Math.round(current))
    const wanted = Math.ceil(content) + NEXT_LINE
    if (wanted <= from) return from
    return clamp(from + Math.ceil((wanted - from) / step) * step)
}

/** Whether a scroll container sits at (or within `slack` of) its bottom. */
export function isScrolledToBottom(
    el: { scrollTop: number; scrollHeight: number; clientHeight: number },
    slack = 24
): boolean {
    return el.scrollTop + el.clientHeight >= el.scrollHeight - slack
}
