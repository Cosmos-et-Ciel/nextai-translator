import { getLangName, type LangCode, langMap, sourceLanguages, targetLanguages } from '../../lang'

/** The target languages within one click. */
export const QUICK_TARGETS: LangCode[] = ['zh-Hans', 'zh-Hant', 'en', 'ja', 'ko', 'fr', 'de', 'es', 'ru']

/** For a button. */
const SHORT_NAMES: Partial<Record<LangCode, string>> = {
    'zh-Hans': '简中',
    'zh-Hant': '繁中',
    'es': '西语',
    'pt': '葡语',
    'it': '意语',
    'ar': '阿语',
    'vi': '越语',
    'tr': '土语',
}

/** Where the system's name would be missing or puzzling. */
const NAMES: Partial<Record<LangCode, string>> = {
    'zh-Hans': '简体中文',
    'zh-Hant': '繁体中文',
    'yue': '粤语',
    'lzh': '文言文',
    'jdbhw': '近代白话文',
    'xdbhw': '现代白话文',
    'en-US': '美式英语',
    'en-GB': '英式英语',
    'en-CA': '加拿大英语',
    'en-AU': '澳大利亚英语',
    'ko-banmal': '韩语（非敬语）',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const DisplayNames = (Intl as any).DisplayNames as
    | (new (locales: string[], options: { type: 'language' }) => { of(code: string): string | undefined })
    | undefined
const systemNames = DisplayNames && new DisplayNames(['zh-Hans'], { type: 'language' })

/** The language's name in Chinese. */
export function langName(code: LangCode): string {
    const name = NAMES[code] ?? systemNames?.of(code)
    return name && name !== code ? name : langMap.get(code) ?? code
}

export function shortLangName(code: LangCode): string {
    return SHORT_NAMES[code] ?? langName(code)
}

const byName = (codes: LangCode[]) =>
    codes.map((code) => ({ code, name: langName(code) })).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))

const SOURCES = byName(sourceLanguages.map(([code]) => code))
const TARGETS = byName(targetLanguages.map(([code]) => code))

/** All languages, or those whose Chinese, English or own name, or code, contains `query`. */
export function findLanguages(query: string, isSource: boolean): { code: LangCode; name: string }[] {
    const wanted = query.trim().toLowerCase()
    const all = isSource ? SOURCES : TARGETS
    if (!wanted) return all
    return all.filter(({ code, name }) =>
        [name, code, getLangName(code), langMap.get(code) ?? ''].some((it) => it.toLowerCase().includes(wanted))
    )
}
