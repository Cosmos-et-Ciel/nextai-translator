import { normalizeSource } from './inlineSnapshot'

/** A finished result the popup can show again without asking the translator. */
export interface CachedResult {
    text: string
    sourceLang?: string
    targetLang?: string
    renderFormat?: string
    isWordMode: boolean
    provider?: string
    reasoning?: string
    thinkingMs?: number
}

/**
 * Finished results of the current selection by mode, so switching back to a
 * mode shows its result at once instead of a skeleton. Least recently used
 * entries go first.
 */
export class InlineResultCache {
    private entries = new Map<string, CachedResult>()

    constructor(private readonly limit = 24) {}

    private static key(source: string, mode: string) {
        return `${normalizeSource(source)}\u0000${mode}`
    }

    get(source: string, mode: string): CachedResult | undefined {
        const key = InlineResultCache.key(source, mode)
        const entry = this.entries.get(key)
        if (entry) {
            this.entries.delete(key)
            this.entries.set(key, entry)
        }
        return entry
    }

    put(source: string, mode: string, result: CachedResult) {
        if (!normalizeSource(source) || !result.text.trim()) return
        const key = InlineResultCache.key(source, mode)
        this.entries.delete(key)
        this.entries.set(key, result)
        while (this.entries.size > this.limit) {
            const oldest = this.entries.keys().next().value
            if (oldest === undefined) break
            this.entries.delete(oldest)
        }
    }

    delete(source: string, mode: string) {
        this.entries.delete(InlineResultCache.key(source, mode))
    }

    /** Drops every result of `source` that depends on the target language. */
    deleteTargetDependent(source: string, keepModes: string[] = ['polishing']) {
        const prefix = `${normalizeSource(source)}\u0000`
        for (const key of Array.from(this.entries.keys())) {
            if (key.startsWith(prefix) && !keepModes.includes(key.slice(prefix.length))) {
                this.entries.delete(key)
            }
        }
    }

    get size() {
        return this.entries.size
    }
}
