/** Window growth step while a result streams in, in logical pixels. */
export const STREAM_GROW_STEP = 24

/**
 * The popup's logical height for its content. While a result streams in the
 * window never shrinks and grows in whole steps, so it does not resize on
 * every line or bounce when the layout reflows; once the result is complete
 * it fits the content exactly.
 */
export function fitPopupHeight(
    contentHeight: number,
    currentHeight: number,
    streaming: boolean,
    min: number,
    max: number,
    step = STREAM_GROW_STEP
): number {
    const clamp = (value: number) => Math.min(max, Math.max(min, value))
    const exact = clamp(Math.ceil(contentHeight))
    if (!streaming) return exact
    const current = clamp(Math.round(currentHeight))
    if (exact <= current) return current
    return clamp(current + Math.ceil((exact - current) / step) * step)
}

/** Whether a scroll container sits at (or within `slack` of) its bottom. */
export function isScrolledToBottom(
    el: { scrollTop: number; scrollHeight: number; clientHeight: number },
    slack = 24
): boolean {
    return el.scrollTop + el.clientHeight >= el.scrollHeight - slack
}
