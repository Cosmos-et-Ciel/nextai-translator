import type { RefinementVerdict } from './versions'

/** Selections differ in line ends and outer spaces from one program to the next. */
export function normalizeSource(text: string): string {
    return text.replace(/\r\n?/g, '\n').trim()
}

export function sameSource(a: string, b: string): boolean {
    return normalizeSource(a) === normalizeSource(b)
}

/** A finished answer the popup can show again without asking the model. */
export interface LookupResult {
    text: string
    isWordMode: boolean
    model?: string
    /** The model stopped at its length limit. */
    isCut?: boolean
    thinking?: { ms: number; text: string }
    /** What checking the quick answer led to; absent when it was not checked. */
    refinement?: { verdict: RefinementVerdict; draft: string; refined: string }
}

/** The latest answers by text, mode, target language and explained word; the oldest go first. */
export class ResultCache {
    private entries = new Map<string, LookupResult>()

    constructor(private readonly limit = 48) {}

    static key(source: string, mode: string, targetLang: string, word = '') {
        return [normalizeSource(source), mode, targetLang, word].join('\u0000')
    }

    get(key: string): LookupResult | undefined {
        const entry = this.entries.get(key)
        if (entry) {
            this.entries.delete(key)
            this.entries.set(key, entry)
        }
        return entry
    }

    put(key: string, result: LookupResult) {
        if (!result.text.trim()) return
        this.entries.delete(key)
        this.entries.set(key, result)
        while (this.entries.size > this.limit) {
            this.entries.delete(this.entries.keys().next().value as string)
        }
    }

    delete(key: string) {
        this.entries.delete(key)
    }

    clear() {
        this.entries.clear()
    }

    get size() {
        return this.entries.size
    }
}
