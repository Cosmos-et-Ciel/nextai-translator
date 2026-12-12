/**
 * Selections longer than this many characters ask before the popup sends
 * them to the model: selecting a whole page by accident should not cost a
 * long, expensive request.
 */
export const INLINE_LONG_TEXT_CHARS = 8000

/** Characters as a reader counts them: code points, not UTF-16 units. */
export function countChars(text: string): number {
    let count = 0
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    for (const _ of text) count++
    return count
}

/** Whether `text` (ignoring surrounding whitespace) is over `limit` characters. */
export function isLongText(text: string, limit = INLINE_LONG_TEXT_CHARS): boolean {
    // A string has at least as many UTF-16 units as code points.
    if (text.length <= limit) return false
    return countChars(text.trim()) > limit
}

/** 12345 → "12,345". */
export function formatCharCount(count: number): string {
    return Math.max(0, Math.round(count)).toLocaleString('en-US')
}
