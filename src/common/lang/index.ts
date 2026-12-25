/* eslint-disable no-control-regex */
/* eslint-disable no-misleading-character-class */

import { isTraditional } from '../traditional-or-simplified'
import ISO6391 from 'iso-639-1'
import { LANG_CONFIGS, Config as OptionalLangConfig } from './data'
import { oneLine } from 'common-tags'
import { getUniversalFetch } from '../universal-fetch'
import qs from 'qs'
import { getSettings } from '../utils'

export type LangCode =
    | 'en'
    | 'en-US'
    | 'en-GB'
    | 'en-CA'
    | 'en-AU'
    | 'zh-Hans'
    | 'zh-Hant'
    | 'yue'
    | 'lzh'
    | 'jdbhw'
    | 'xdbhw'
    | 'ja'
    | 'ko'
    | 'ko-banmal'
    | 'fr'
    | 'de'
    | 'es'
    | 'it'
    | 'ru'
    | 'pt'
    | 'nl'
    | 'pl'
    | 'ar'
    | 'af'
    | 'am'
    | 'az'
    | 'be'
    | 'bg'
    | 'bn'
    | 'bs'
    | 'ca'
    | 'ceb'
    | 'co'
    | 'cs'
    | 'cy'
    | 'da'
    | 'el'
    | 'eo'
    | 'et'
    | 'eu'
    | 'fa'
    | 'fi'
    | 'fj'
    | 'fy'
    | 'ga'
    | 'gd'
    | 'gl'
    | 'gu'
    | 'ha'
    | 'haw'
    | 'he'
    | 'hi'
    | 'hmn'
    | 'hr'
    | 'ht'
    | 'hu'
    | 'hy'
    | 'id'
    | 'ig'
    | 'is'
    | 'jw'
    | 'ka'
    | 'kk'
    | 'mn'
    | 'tr'
    | 'ug'
    | 'uk'
    | 'ur'
    | 'vi'
    | 'sv'
    | 'th'
export type LanguageConfig = Required<OptionalLangConfig>
export const supportedLanguages = Object.entries(LANG_CONFIGS).map(
    ([code, config]) => [code, config.name] as [LangCode, string]
)
export const sourceLanguages = Object.entries(LANG_CONFIGS)
    .filter(([, config]) => config.isSource !== false)
    .map(([code, config]) => [code, config.name] as [LangCode, string])
export const targetLanguages = Object.entries(LANG_CONFIGS)
    .filter(([, config]) => config.isTarget !== false)
    .map(([code, config]) => [code, config.name] as [LangCode, string])
export const langMap = new Map(Object.entries(LANG_CONFIGS).map(([code, config]) => [code, config.name]))
export const langMapReverse = new Map(Object.entries(LANG_CONFIGS).map(([code, config]) => [config.name, code]))

export function getLangName(langCode: string): string {
    const langName = ISO6391.getName(langCode)
    return langName || langMap.get(langCode) || langCode
}

/**
 * Target language when the UI follows "default target language" for translate mode.
 * Avoids source === target (e.g. Japanese input with Japanese as default → Japanese output).
 * Chinese input uses English when the configured default is also Chinese.
 * Other matching source and default languages use {@link writingTargetLanguage}
 * when it differs from source, otherwise English.
 */
export function pickTranslateAutoTargetLang(
    sourceLang: LangCode,
    defaultTargetLanguage: LangCode | string | undefined,
    writingTargetLanguage: LangCode | string | undefined
): LangCode {
    const defaultTarget = (defaultTargetLanguage as LangCode | undefined) ?? 'en'
    if (
        (sourceLang === 'zh-Hans' || sourceLang === 'zh-Hant') &&
        (defaultTarget === 'zh-Hans' || defaultTarget === 'zh-Hant')
    ) {
        return 'en'
    }
    if (sourceLang !== defaultTarget) {
        return defaultTarget
    }
    const writing = (writingTargetLanguage as LangCode | undefined) ?? 'en'
    if (writing !== sourceLang) {
        return writing
    }
    return 'en'
}

export async function googleDetectLang(text: string): Promise<LangCode | undefined> {
    const langMap: Record<string, LangCode> = {
        'zh-CN': 'zh-Hans',
        'zh-TW': 'zh-Hant',
        'ja': 'ja',
        'en': 'en',
        'ko': 'ko',
        'fr': 'fr',
        'es': 'es',
        'ru': 'ru',
        'de': 'de',
        'it': 'it',
        'tr': 'tr',
        'pt': 'pt',
        'vi': 'vi',
        'id': 'id',
        'th': 'th',
        'ar': 'ar',
        'hi': 'hi',
        'mn': 'mn',
        'fa': 'fa',
    }

    const fetcher = getUniversalFetch()
    const resp = await fetcher(
        `https://translate.google.com/translate_a/single?dt=at&dt=bd&dt=ex&dt=ld&dt=md&dt=qca&dt=rw&dt=rm&dt=ss&dt=t&${qs.stringify(
            {
                client: 'gtx',
                sl: 'auto',
                tl: 'zh-CN',
                hl: 'zh-CN',
                ie: 'UTF-8',
                oe: 'UTF-8',
                otf: '1',
                ssel: '0',
                tsel: '0',
                kc: '7',
                q: text,
            }
        )}`,
        {
            method: 'GET',
            headers: { 'content-type': 'application/json' },
        }
    )
    if (resp.ok) {
        const result = await resp.json()
        if (result[2] && result[2] in langMap) {
            return langMap[result[2] as string]
        }
    }
    return undefined
}

/** Bing's token is good for ten minutes, and asking for one costs a round trip. */
const BING_TOKEN_TTL_MS = 8 * 60 * 1000
let bingToken: { value: string; expiresAt: number } | undefined

async function getBingToken(): Promise<string | undefined> {
    if (bingToken && Date.now() < bingToken.expiresAt) return bingToken.value
    const resp = await getUniversalFetch()('https://edge.microsoft.com/translate/auth', {
        method: 'GET',
        headers: {
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Safari/537.36 Edg/113.0.1774.42',
        },
    })
    if (!resp.ok) return undefined
    const value = await resp.text()
    bingToken = { value, expiresAt: Date.now() + BING_TOKEN_TTL_MS }
    return value
}

export async function bingDetectLang(text: string): Promise<LangCode | undefined> {
    const fetcher = getUniversalFetch()
    const token = await getBingToken()

    if (token) {
        const url = `https://api-edge.cognitive.microsofttranslator.com/detect?${qs.stringify({
            'api-version': '3.0',
        })}`

        const resp = await fetcher(url, {
            method: 'POST',
            headers: {
                'accept': '*/*',
                'accept-language': 'zh-TW,zh;q=0.9,ja;q=0.8,zh-CN;q=0.7,en-US;q=0.6,en;q=0.5',
                'authorization': 'Bearer ' + token,
                'cache-control': 'no-cache',
                'content-type': 'application/json',
                'pragma': 'no-cache',
                'sec-ch-ua': '"Microsoft Edge";v="113", "Chromium";v="113", "Not-A.Brand";v="24"',
                'sec-ch-ua-mobile': '?0',
                'sec-ch-ua-platform': '"Windows"',
                'sec-fetch-dest': 'empty',
                'sec-fetch-mode': 'cors',
                'sec-fetch-site': 'cross-site',
                'Referer': 'https://appsumo.com/',
                'Referrer-Policy': 'strict-origin-when-cross-origin',
                'User-Agent':
                    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Safari/537.36 Edg/113.0.1774.42',
            },
            body: JSON.stringify([{ Text: text }]),
        })

        if (resp.ok) {
            const result = await resp.json()
            const lang = result?.[0]?.language
            if (lang) {
                return lang as LangCode
            }
        } else {
            // Turned down, perhaps for the token: ask for another next time.
            bingToken = undefined
        }
    }
    return undefined
}

export async function baiduDetectLang(text: string): Promise<LangCode | undefined> {
    const langMap: Record<string, LangCode> = {
        zh: 'zh-Hans',
        cht: 'zh-Hant',
        en: 'en',
        jp: 'ja',
        kor: 'ko',
        fra: 'fr',
        spa: 'es',
        ru: 'ru',
        de: 'de',
        it: 'it',
        tr: 'tr',
        pt: 'pt',
        vie: 'vi',
        id: 'id',
        th: 'th',
        ar: 'ar',
        hi: 'hi',
        per: 'fa',
    }

    const fetcher = getUniversalFetch()
    const data = new URLSearchParams()
    data.append('query', text)
    const url = 'https://fanyi.baidu.com/langdetect?' + data.toString()
    const resp = await fetcher(url, {
        method: 'POST',
    })

    if (resp.ok) {
        const jsn = await resp.json()
        if (jsn && jsn.lan) {
            return langMap[jsn.lan]
        }
    }

    return undefined
}

export async function localDetectLang(text: string): Promise<LangCode> {
    if (text.length > 200) {
        text = text.slice(0, 200)
    }
    const langWeights = {
        en: 0,
        zh: 0,
        ko: 0,
        vi: 0,
        th: 0,
        hmn: 0,
        ja: 0,
        ru: 0,
        es: 0,
        fr: 0,
        de: 0,
    }
    const VietnameseCharsRegEx =
        /[\u0103\u00E2\u00EA\u00F4\u01A1\u01B0\u1EA1\u1EB9\u1EC7\u1ED3\u1EDD\u1EF3\u1EA3\u1EBB\u1EC9\u1ED5\u1EDF\u1EF5\u1EA7\u1EBF\u1EC5\u1ED1\u1EDB\u1EF1\u1EA5\u1EBD\u1EC3\u1ECF\u1ED9\u1EE3\u1EF7\u1EA9\u1EC1\u1ED7\u1EE1\u1EF9\u1EAF\u1EB1\u1EB3\u1EB5\u1EB7\u1EB9\u1EBB\u1EBD\u1EBF\u1EC1\u1EC3\u1EC5\u1EC7\u1EC9\u1ECB\u1ECD\u1ECF\u1ED1\u1ED3\u1ED5\u1ED7\u1ED9\u1EDB\u1EDD\u1EDF\u1EE1\u1EE3\u1EE5\u1EE7\u1EE9\u1EEB\u1EED\u1EEF\u1EF1\u1EF3\u1EF5\u1EF7\u1EF9\u1EFB\u1EFD\u1EFF]/
    for (const char of text.split('')) {
        if (/[\u4e00-\u9fa5]/.test(char)) {
            // Detect Chinese
            langWeights.zh += 1
            langWeights.ja += 1
        }
        if (/[\uAC00-\uD7A3]/.test(char)) {
            // Detect Korean
            langWeights.ko += 1
        }
        if (VietnameseCharsRegEx.test(char)) {
            // Detect Vietnamese
            langWeights.vi += 1
        }
        if (/[\u0E01-\u0E5B]/.test(char)) {
            // Detect Thai
            langWeights.th += 1
        }
        if (/[\u16F0-\u16F9]/.test(char)) {
            // Detect Hmong
            langWeights.hmn += 1
        }
        if (/[\u3040-\u30ff]/.test(char)) {
            // Detect Japanese
            langWeights.ja += 1
        }
        if (/[\u0400-\u04FF]/.test(char)) {
            // Detect Russian
            langWeights.ru += 1
        }
        if (/[áéíóúüñ]/.test(char)) {
            // Detect Spanish
            langWeights.es += 1
        }
        if (/[àâçéèêëîïôûùüÿœæ]/.test(char)) {
            // Detect French
            langWeights.fr += 1
        }
        if (/[äöüß]/.test(char)) {
            // Detect German
            langWeights.de += 1
        }
    }
    for (const char of text.split(' ')) {
        if (/[a-zA-Z]/.test(char)) {
            // Detect English
            langWeights.en += 1
            langWeights.es += 1
            langWeights.fr += 1
            langWeights.de += 1
        }
    }
    if (langWeights.zh > 0 && langWeights.zh === langWeights.ja) {
        // fix pure Chinese text
        langWeights.zh += 1
    }
    if (
        langWeights.en > 0 &&
        langWeights.en === langWeights.es &&
        langWeights.en === langWeights.fr &&
        langWeights.en === langWeights.de
    ) {
        // fix pure English text
        langWeights.en += 1
    }
    const langWeightResult = Object.entries(langWeights).sort((a, b) => b[1] - a[1])[0]
    if (langWeightResult[1] === 0) {
        return 'en'
    } else if (langWeightResult[0] === 'zh') {
        return isTraditional(text) ? 'zh-Hant' : 'zh-Hans'
    } else {
        return langWeightResult[0] as LangCode
    }
}

/**
 * The language of a text whose script settles it, decided without a network
 * round trip: kana means Japanese, Hangul Korean, Han characters that
 * outweigh the Latin words Chinese, and Thai, Greek, Hebrew or Russian
 * Cyrillic their language. Latin and Arabic script, Ukrainian-or-Russian
 * Cyrillic and mixed texts stay undecided (`undefined`).
 */
export function quickDetectLang(text: string): LangCode | undefined {
    const sample = text.length > 400 ? text.slice(0, 400) : text
    let han = 0
    let kana = 0
    let hangul = 0
    let thai = 0
    let greek = 0
    let hebrew = 0
    let cyrillic = 0
    let otherScript = 0
    for (const char of sample) {
        const code = char.codePointAt(0) ?? 0
        if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf)) han++
        else if (code >= 0x3040 && code <= 0x30ff) kana++
        else if ((code >= 0xac00 && code <= 0xd7af) || (code >= 0x1100 && code <= 0x11ff)) hangul++
        else if (code >= 0x0e00 && code <= 0x0e7f) thai++
        else if (code >= 0x0370 && code <= 0x03ff) greek++
        else if (code >= 0x0590 && code <= 0x05ff) hebrew++
        else if (code >= 0x0400 && code <= 0x04ff) cyrillic++
        else if (code >= 0x0600 && code <= 0x06ff) otherScript++
    }
    const latinWords = sample.match(/[A-Za-zÀ-ɏ]+/g)?.length ?? 0
    const outweighsLatin = (count: number) => count > 0 && count >= latinWords && otherScript === 0
    if (kana > 0 && outweighsLatin(kana + han)) return 'ja'
    if (hangul > 0 && hangul >= han && outweighsLatin(hangul)) return 'ko'
    if (han > 0 && kana === 0 && hangul === 0 && outweighsLatin(han)) {
        return isTraditional(sample) ? 'zh-Hant' : 'zh-Hans'
    }
    if (outweighsLatin(thai)) return 'th'
    if (outweighsLatin(greek)) return 'el'
    if (outweighsLatin(hebrew)) return 'he'
    if (outweighsLatin(cyrillic)) {
        // Only letters no other Cyrillic language uses settle it.
        const russianOnly = /[ыэЫЭ]/.test(sample)
        const otherLanguage = /[іїєґўјљњћџѓќѕІЇЄҐЎЈЉЊЋЏЃЌЅ]/.test(sample)
        if (russianOnly && !otherLanguage) return 'ru'
    }
    return undefined
}

/** How long a remote detector may take before the local answer is used. */
export const REMOTE_DETECT_TIMEOUT_MS = 400
const DETECT_CACHE_LIMIT = 64
// Mode switches and retries detect the same text again; the answer is kept.
const detectCache = new Map<string, LangCode>()

function rememberDetected(key: string, lang: LangCode) {
    detectCache.delete(key)
    detectCache.set(key, lang)
    while (detectCache.size > DETECT_CACHE_LIMIT) {
        const oldest = detectCache.keys().next().value
        if (oldest === undefined) break
        detectCache.delete(oldest)
    }
}

export function clearDetectLangCache() {
    detectCache.clear()
    bingToken = undefined
}

export async function detectLang(text: string): Promise<LangCode> {
    let detectedText = text
    if (detectedText.length > 1000) {
        detectedText = detectedText.slice(0, 1000)
    }
    const quick = quickDetectLang(detectedText)
    if (quick) {
        return quick
    }
    const settings = await getSettings()
    const cacheKey = `${settings.languageDetectionEngine ?? 'local'}\u0000${detectedText}`
    const cached = detectCache.get(cacheKey)
    if (cached) {
        return cached
    }
    let remoteDetect: ((text: string) => Promise<LangCode | undefined>) | undefined
    switch (settings.languageDetectionEngine) {
        case 'baidu':
            remoteDetect = baiduDetectLang
            break
        case 'google':
            remoteDetect = googleDetectLang
            break
        case 'bing':
            remoteDetect = bingDetectLang
            break
        case 'local':
        default:
            remoteDetect = undefined
    }
    if (remoteDetect) {
        // Remote detectors used to swallow every failure (network hiccup,
        // anti-bot response, missing token, unknown language code) and
        // answer 'en'. With a Chinese default target language that turned a
        // Chinese input into a Chinese -> Chinese "translation" (#1906).
        // Treat any failure as "unknown" and let the local detector decide.
        // A slow detector must not hold up the first character either: past
        // the timeout the local answer is used, and a late remote answer is
        // still remembered for the next run on the same text.
        const remote = remoteDetect(detectedText).then(
            (lang) => {
                if (lang) rememberDetected(cacheKey, lang)
                return lang
            },
            (e) => {
                console.warn('remote language detection failed, falling back to local detection:', e)
                return undefined
            }
        )
        let timer: ReturnType<typeof setTimeout> | undefined
        const timeout = new Promise<'timeout'>((resolve) => {
            timer = setTimeout(() => resolve('timeout'), REMOTE_DETECT_TIMEOUT_MS)
        })
        const lang = await Promise.race([remote, timeout])
        clearTimeout(timer)
        if (lang && lang !== 'timeout') {
            return lang
        }
        if (lang === 'timeout') {
            // Not remembered: the remote answer may still arrive.
            return await localDetectLang(detectedText)
        }
    }
    const local = await localDetectLang(detectedText)
    rememberDetected(cacheKey, local)
    return local
}

export function getLangConfig(langCode: LangCode): LanguageConfig {
    const config = Object.prototype.hasOwnProperty.call(LANG_CONFIGS, langCode) ? LANG_CONFIGS[langCode] : undefined
    const DEFAULT_CONFIG: LanguageConfig = {
        name: 'Unknown',
        nameEn: 'Unknown',
        phoneticNotation: 'transcription',
        isSource: true,
        isTarget: true,
        isVariant: false,
        direction: 'ltr',
        rolePrompt: 'You are a professional translator.',
        // config is undefined for an unknown code, so name the code itself
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        genCommandPrompt: (sourceLanguageConfig: LanguageConfig) => oneLine`Please translate to ${langCode}`,
    }
    return { ...DEFAULT_CONFIG, ...config }
}

export function intoLangCode(langCode: string | null): LangCode {
    const DEFAULT_LANGUAGE_CODE = 'en'
    if (langCode && Object.prototype.hasOwnProperty.call(LANG_CONFIGS, langCode)) {
        return langCode as LangCode
    }
    return DEFAULT_LANGUAGE_CODE
}
