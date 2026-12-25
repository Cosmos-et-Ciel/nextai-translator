import type { VocabularyItem } from '../../common/internal-services/db'

export type WordOrder = 'recent' | 'frequent' | 'random'

/** A number that looks random, and is the same for the same word and seed. */
function scatter(word: string, seed: number) {
    let hash = seed * 2654435761
    for (const char of word) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619)
    return hash >>> 0
}

/** The words that contain `search`, or are explained with it, in the order asked for. */
export function orderWords(all: VocabularyItem[], order: WordOrder, seed = 0, search = ''): VocabularyItem[] {
    const wanted = search.trim().toLowerCase()
    const found = all.filter(
        ({ word, description }) =>
            !wanted || word.toLowerCase().includes(wanted) || description.toLowerCase().includes(wanted)
    )
    const newest = (a: VocabularyItem, b: VocabularyItem) => Number(b.createdAt) - Number(a.createdAt)
    switch (order) {
        case 'recent':
            return found.sort(newest)
        case 'frequent':
            return found.sort((a, b) => b.reviewCount - a.reviewCount || newest(a, b))
        case 'random':
            return found.sort((a, b) => scatter(a.word, seed) - scatter(b.word, seed))
    }
}
