import { createContext, type ReactNode, useContext } from 'react'

interface Search {
    /** What is searched for, or empty: then everything shows. */
    query: string
    /** The titles around: those of the page and of the group. */
    titles: string
}

const SearchContext = createContext<Search>({ query: '', titles: '' })

export function normalize(text: string): string {
    return text.toLowerCase().replace(/\s+/g, '')
}

/** Every word of the query has to be somewhere in the texts. */
export function isMatch(query: string, texts: (string | undefined)[]): boolean {
    const text = normalize(texts.join('\n'))
    return query
        .split(/\s+/)
        .filter(Boolean)
        .every((word) => text.includes(normalize(word)))
}

export function SearchProvider({ query, children }: { query: string; children: ReactNode }) {
    return <SearchContext.Provider value={{ query, titles: '' }}>{children}</SearchContext.Provider>
}

/** What is inside is also found by this title. */
export function SearchTitle({ title, children }: { title: string; children: ReactNode }) {
    const { query, titles } = useContext(SearchContext)
    return <SearchContext.Provider value={{ query, titles: `${titles}\n${title}` }}>{children}</SearchContext.Provider>
}

export function useIsFound(...texts: (string | undefined)[]): boolean {
    const { query, titles } = useContext(SearchContext)
    return query === '' || isMatch(query, [titles, ...texts])
}

export function useIsSearching(): boolean {
    return useContext(SearchContext).query !== ''
}
