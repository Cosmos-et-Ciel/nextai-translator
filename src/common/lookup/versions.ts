/**
 * The quick answer against the checked one: how much of it changed, and
 * where, so the popup can swap in a correction without the reader losing
 * their place - or leave the choice to them when it reads like another text.
 */
export interface VersionSegment {
    text: string
    changed: boolean
}

export interface VersionComparison {
    /** 1 for the same text, 0 for nothing in common. */
    similarity: number
    /** The second version, cut into what it shares with the first and what it does not. */
    segments: VersionSegment[]
}

/**
 * - `confirmed`: the check found nothing to change.
 * - `applied`: a correction, close enough to take the place of the draft.
 * - `offered`: another text altogether; the reader decides.
 */
export type RefinementVerdict = 'confirmed' | 'applied' | 'offered'

/** From here on, two versions read as one text with corrections. */
const SIMILAR = 0.5
/** A text this short is read at a glance, so replacing all of it disturbs nobody. */
const SHORT = 30
/** Past this many edits the versions are different texts; no need to know how. */
const MAX_EDITS = 1200

const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\p{Script=Thai}'
const CJK_CHARACTER = new RegExp(`^[${CJK}]$`, 'u')
/** One CJK character, one word, one stretch of spaces, or one punctuation mark. */
const TOKEN = new RegExp(`[${CJK}]|(?:(?![${CJK}])[\\p{L}\\p{M}\\p{N}'’])+|\\s+|.`, 'gsu')

function tokenize(text: string): string[] {
    return text.match(TOKEN) ?? []
}

function isWordToken(token: string): boolean {
    return /[\p{L}\p{N}]/u.test(token)
}

/**
 * Which tokens of `b` are also in `a`, in order (Myers' O(ND) difference).
 * `undefined` when they differ by more than `limit` edits.
 */
function sharedTokens(a: string[], b: string[], limit: number): boolean[] | undefined {
    const shared = new Array<boolean>(b.length).fill(false)
    let start = 0
    while (start < a.length && start < b.length && a[start] === b[start]) shared[start++] = true
    let endA = a.length
    let endB = b.length
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
        endA--
        shared[--endB] = true
    }
    const n = endA - start
    const m = endB - start
    if (n === 0 || m === 0) return shared
    // `reached[k]`: the furthest x on diagonal k = x - y, after each edit.
    const reached = new Map<number, number>([[1, 0]])
    const trace: Map<number, number>[] = []
    for (let edits = 0; edits <= Math.min(limit, n + m); edits++) {
        trace.push(new Map(reached))
        for (let k = -edits; k <= edits; k += 2) {
            const down = k === -edits || (k !== edits && (reached.get(k - 1) ?? 0) < (reached.get(k + 1) ?? 0))
            let x = down ? reached.get(k + 1) ?? 0 : (reached.get(k - 1) ?? 0) + 1
            let y = x - k
            while (x < n && y < m && a[start + x] === b[start + y]) {
                x++
                y++
            }
            reached.set(k, x)
            if (x < n || y < m) continue
            // Walk back, marking the runs both versions share.
            for (let step = edits; step >= 0; step--) {
                const before = trace[step]
                const diagonal = x - y
                const fromAbove =
                    diagonal === -step ||
                    (diagonal !== step && (before.get(diagonal - 1) ?? 0) < (before.get(diagonal + 1) ?? 0))
                const previous = fromAbove ? diagonal + 1 : diagonal - 1
                const previousX = step === 0 ? 0 : before.get(previous) ?? 0
                const previousY = step === 0 ? 0 : previousX - previous
                while (x > previousX && y > previousY) {
                    x--
                    y--
                    shared[start + y] = true
                }
                x = previousX
                y = previousY
            }
            return shared
        }
    }
    return undefined
}

interface WordSegmenter {
    segment(text: string): Iterable<{ segment: string; isWordLike?: boolean }>
}

/** Chinese and Japanese words, which nothing in the text itself sets apart. */
const segmenter = (() => {
    const { Segmenter } = Intl as unknown as {
        Segmenter?: new (locale: string, options: { granularity: 'word' }) => WordSegmenter
    }
    return Segmenter && new Segmenter('zh', { granularity: 'word' })
})()

/** A word with one changed character reads as another word: it counts as changed as a whole. */
function keepWordsWhole(tokens: string[], shared: boolean[]) {
    if (!segmenter) return
    let index = 0
    for (const { segment, isWordLike } of segmenter.segment(tokens.join(''))) {
        const start = index
        for (let length = 0; length < segment.length && index < tokens.length; index++) length += tokens[index].length
        if (isWordLike && shared.slice(start, index).includes(false)) shared.fill(false, start, index)
    }
}

/** Characters that end a phrase without being part of its last word. */
const PARTICLE = /[的了着过吗呢吧啊]/

/**
 * One character left alone between a change and the next mark is the rest of
 * a word the segmenter did not know; between two changes it only breaks them up.
 */
function takeInLoneCharacters(tokens: string[], shared: boolean[]) {
    const isChanged = (i: number) => i >= 0 && i < tokens.length && !shared[i]
    const isMark = (i: number) => tokens[i] === undefined || !isWordToken(tokens[i])
    tokens.forEach((token, i) => {
        if (!shared[i] || !CJK_CHARACTER.test(token)) return
        const [before, after] = [isChanged(i - 1), isChanged(i + 1)]
        const isRest = (before && isMark(i + 1)) || (after && isMark(i - 1))
        if ((before && after) || (isRest && !PARTICLE.test(token))) shared[i] = false
    })
}

export function compareVersions(first: string, second: string): VersionComparison {
    const a = tokenize(first)
    const b = tokenize(second)
    const shared = sharedTokens(a, b, MAX_EDITS)
    if (!shared) return { similarity: 0, segments: [{ text: second, changed: true }] }
    const words = b.filter((token, i) => shared[i] && isWordToken(token)).length
    const total = a.filter(isWordToken).length + b.filter(isWordToken).length
    keepWordsWhole(b, shared)
    takeInLoneCharacters(b, shared)
    const segments: VersionSegment[] = []
    b.forEach((token, i) => {
        // A space or comma between two changed words belongs to the change.
        const between = !isWordToken(token) && !token.includes('\n') && i > 0 && !shared[i - 1] && !shared[i + 1]
        const changed = !shared[i] || (between && i + 1 < b.length)
        const last = segments[segments.length - 1]
        if (last && last.changed === changed) last.text += token
        else segments.push({ text: token, changed })
    })
    return { similarity: total === 0 ? 1 : (2 * words) / total, segments }
}

/** Spaces and line ends carry no correction worth a flicker. */
function squeeze(text: string): string {
    return text.replace(/\s+/g, ' ').trim()
}

export function judgeRefinement(draft: string, refined: string): RefinementVerdict {
    const before = squeeze(draft)
    const after = squeeze(refined)
    if (before === after || !after) return 'confirmed'
    // A comment on the draft instead of a corrected version is never the right length.
    const ratio = after.length / before.length
    const plausible = Math.abs(after.length - before.length) <= 8 || (ratio >= 0.4 && ratio <= 2.5)
    if (!plausible) return 'offered'
    if (before.length <= SHORT && after.length <= SHORT) return 'applied'
    return compareVersions(draft, refined).similarity >= SIMILAR ? 'applied' : 'offered'
}
