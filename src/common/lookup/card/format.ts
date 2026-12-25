import { tidyEntry } from '../entry'
import type { VersionSegment } from '../versions'

/**
 * Turns a plain-text answer into paragraphs of typed lines. Built-in actions
 * answer in plain text: a single newline is a real line break and a blank
 * line starts a new paragraph, which Markdown would have merged. Dictionary
 * entries (word mode) get a headword, phonetics, part-of-speech tags and
 * examples with their translations.
 */
export type ResultLine =
    | { kind: 'headword'; text: string }
    | { kind: 'phonetic'; tag?: string; text: string }
    | { kind: 'sense'; pos: string; text: string }
    | { kind: 'label'; text: string }
    | { kind: 'example'; mark: string; text: string; translation?: string }
    /** `runs`: the line cut where a checked answer differs from its draft. */
    | { kind: 'text'; text: string; runs?: VersionSegment[] }

export type ResultParagraph = ResultLine[]

const PHONETIC_WITH_TAG = /^\[([^\]]{1,24})\]\s*·\s*(.*)$/
const PHONETIC_ONLY = /^[·\s]*\/[^/]+\/\s*$/
const SENSE = /^\[([^\]]{1,24})\]\s*(.+)$/
const LABEL = /^(例句|词源|释义|Examples?|Etymology|Definitions?)\s*[:：]\s*$/i
/** The headings are part of the card, which speaks Chinese whatever the entry is written in. */
const LABELS: [RegExp, string][] = [
    [/^example/i, '例句'],
    [/^etymology/i, '词源'],
    [/^definition/i, '释义'],
]
const EXAMPLE = /^(\d{1,2})\s*[.、．)）]\s*(\S.*)$/

/** "A sentence.(它的译文。)" in two; the translation may still be coming in. */
function splitTranslation(line: string): { text: string; translation?: string } {
    const opened: number[] = []
    let start = -1
    for (let i = 0; i < line.length; i++) {
        if ('(（'.includes(line[i])) opened.push(i)
        else if (')）'.includes(line[i]) && opened.length > 0) {
            const from = opened.pop() ?? -1
            if (i === line.length - 1) start = from
        }
    }
    const isOpen = opened.length > 0
    if (isOpen) start = opened[0]
    const text = line.slice(0, Math.max(0, start)).trim()
    if (!text) return { text: line }
    return { text, translation: line.slice(start + 1, isOpen ? undefined : -1).trim() }
}

function parseEntryLine(line: string): ResultLine {
    const tagged = line.match(PHONETIC_WITH_TAG)
    if (tagged) return { kind: 'phonetic', tag: tagged[1], text: tagged[2].trim() }
    if (PHONETIC_ONLY.test(line)) return { kind: 'phonetic', text: line.replace(/^[·\s]+/, '') }
    if (LABEL.test(line)) {
        const label = LABELS.find(([pattern]) => pattern.test(line))
        return { kind: 'label', text: label ? label[1] : line.replace(/\s*[:：]\s*$/, '') }
    }
    const sense = line.match(SENSE)
    if (sense) return { kind: 'sense', pos: sense[1], text: sense[2] }
    const example = line.match(EXAMPLE)
    if (example) return { kind: 'example', mark: example[1], ...splitTranslation(example[2]) }
    return { kind: 'text', text: line }
}

export function parseResultParagraphs(text: string, wordMode: boolean): ResultParagraph[] {
    const plain = text.replace(/\r\n?/g, '\n').trim()
    // Entries kept before this was done to every answer still need it.
    const normalized = wordMode ? tidyEntry(plain) : plain
    if (!normalized) return []
    let headwordTaken = !wordMode
    return normalized
        .split(/\n[ \t]*\n+/)
        .map((block) =>
            block
                .split('\n')
                .map((line) => line.replace(/\s+$/, ''))
                .filter((line) => line.trim() !== '')
                .map((line): ResultLine => {
                    if (headwordTaken) return wordMode ? parseEntryLine(line.trim()) : { kind: 'text', text: line }
                    headwordTaken = true
                    return { kind: 'headword', text: line.trim() }
                })
        )
        .filter((paragraph) => paragraph.length > 0)
}

/** A dictionary entry in one line: what the word means, without how it sounds or is used. */
export function glance(entry: string): string {
    const lines = parseResultParagraphs(entry, true).flat()
    const senses = lines.flatMap((line) => (line.kind === 'sense' ? [`${line.pos} ${line.text}`] : []))
    if (senses.length > 0) return senses.slice(0, 3).join('　')
    const texts = lines.flatMap((line) => (line.kind === 'text' ? [line.text] : []))
    return texts.join(' ').slice(0, 200)
}

/** The paragraphs of a checked answer, each line cut at what changed. */
export function cutAtChanges(segments: VersionSegment[]): ResultParagraph[] {
    const lines: VersionSegment[][] = [[]]
    for (const { text, changed } of segments) {
        text.split('\n').forEach((part, i) => {
            if (i > 0) lines.push([])
            if (part) lines[lines.length - 1].push({ text: part, changed })
        })
    }
    const paragraphs: ResultParagraph[] = []
    let isInside = false
    for (const runs of lines) {
        const text = runs.map((run) => run.text).join('')
        if (!text.trim()) {
            isInside = false
            continue
        }
        if (!isInside) paragraphs.push([])
        isInside = true
        paragraphs[paragraphs.length - 1].push({ kind: 'text', text, runs })
    }
    return paragraphs
}
