import type { LangCode } from '../../lang'

/** The target languages within one click. */
export const QUICK_TARGETS: LangCode[] = ['zh-Hans', 'zh-Hant', 'en', 'ja', 'ko', 'fr', 'de', 'es', 'ru']

const SHORT_NAMES: Partial<Record<LangCode, string>> = {
    'zh-Hans': '简中',
    'zh-Hant': '繁中',
    'yue': '粤语',
    'lzh': '文言',
    'en': '英语',
    'ja': '日语',
    'ko': '韩语',
    'fr': '法语',
    'de': '德语',
    'es': '西语',
    'ru': '俄语',
    'pt': '葡语',
    'it': '意语',
    'ar': '阿语',
    'th': '泰语',
    'vi': '越语',
    'tr': '土语',
    'nl': '荷兰语',
    'pl': '波兰语',
    'uk': '乌克兰语',
    'id': '印尼语',
    'hi': '印地语',
}

export function shortLangName(code: LangCode): string {
    return SHORT_NAMES[code] ?? code.toUpperCase()
}
