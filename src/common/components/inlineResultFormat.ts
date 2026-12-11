/**
 * Turns a plain-text result into paragraphs of typed lines for the inline
 * popup. Built-in actions answer in plain text: a single newline is a real
 * line break and a blank line starts a new paragraph, which Markdown would
 * have merged. Dictionary answers (word mode) get a headword, phonetics and
 * part-of-speech tags.
 */
export type ResultLine =
    | { kind: 'headword'; text: string }
    | { kind: 'phonetic'; tag?: string; text: string }
    | { kind: 'sense'; pos: string; text: string }
    | { kind: 'label'; text: string }
    | { kind: 'text'; text: string }

export type ResultParagraph = ResultLine[]

const PHONETIC_WITH_TAG = /^\[([^\]]{1,24})\]\s*·\s*(.*)$/
const PHONETIC_ONLY = /^[·\s]*\/[^/]+\/\s*$/
const SENSE = /^\[([^\]]{1,24})\]\s*(.+)$/
const LABEL = /^(例句|词源|释义|Examples?|Etymology|Definitions?)\s*[:：]\s*$/i

export function parseResultParagraphs(text: string, wordMode: boolean): ResultParagraph[] {
    const normalized = text.replace(/\r\n?/g, '\n').trim()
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
                    if (!wordMode) return { kind: 'text', text: line }
                    const trimmed = line.trim()
                    if (!headwordTaken) {
                        headwordTaken = true
                        return { kind: 'headword', text: trimmed }
                    }
                    const tagged = trimmed.match(PHONETIC_WITH_TAG)
                    if (tagged) return { kind: 'phonetic', tag: tagged[1], text: tagged[2].trim() }
                    if (PHONETIC_ONLY.test(trimmed)) return { kind: 'phonetic', text: trimmed.replace(/^[·\s]+/, '') }
                    if (LABEL.test(trimmed)) return { kind: 'label', text: trimmed.replace(/\s*[:：]\s*$/, '') }
                    const sense = trimmed.match(SENSE)
                    if (sense) return { kind: 'sense', pos: sense[1], text: sense[2] }
                    return { kind: 'text', text: line }
                })
        )
        .filter((paragraph) => paragraph.length > 0)
}
