import { type LangCode, pickTranslateAutoTargetLang, quickDetectLang } from '../lang'
import { isAWord } from '../translate'

/** The scripts a language is written in, for those whose letters rule others out. */
const SCRIPTS: [RegExp, LangCode[]][] = [
    [/\p{Script=Han}/u, ['zh-Hans', 'zh-Hant', 'yue', 'lzh', 'jdbhw', 'xdbhw']],
    [/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, ['ja']],
    [/\p{Script=Hangul}/u, ['ko', 'ko-banmal']],
    [/\p{Script=Cyrillic}/u, ['ru', 'uk', 'be', 'bg']],
    [/\p{Script=Thai}/u, ['th']],
    [/\p{Script=Greek}/u, ['el']],
    [/\p{Script=Hebrew}/u, ['he']],
    [/\p{Script=Arabic}/u, ['ar', 'fa', 'ur']],
    [/\p{Script=Devanagari}/u, ['hi']],
    [
        /\p{Script=Latin}/u,
        ['en', 'en-US', 'en-GB', 'en-CA', 'en-AU', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'pl', 'da', 'fi', 'cs'],
    ],
    [/\p{Script=Latin}/u, ['tr', 'vi', 'id', 'hu', 'sv', 'ca', 'hr', 'et', 'is', 'ga', 'cy', 'eu', 'gl', 'af']],
]

/** False when the letters of `text` rule `lang` out; true when only a detector could tell. */
export function canBeWrittenIn(text: string, lang: LangCode): boolean {
    const script = SCRIPTS.find(([, langs]) => langs.includes(lang))
    return script ? script[0].test(text) : true
}

export interface DirectionSettings {
    defaultTargetLanguage?: string
    writingTargetLanguage?: string
}

/**
 * The language the answer is written in. `picked` is the user's choice;
 * `isCarried` when they made it for an earlier text, and then it gives way to
 * a text that is in that language already.
 */
export function targetLangFor(
    mode: string,
    from: LangCode,
    picked: LangCode | undefined,
    settings: DirectionSettings,
    isCarried = false
): LangCode {
    // Polishing rewrites the text in its own language.
    if (mode === 'polishing') return from
    if (picked && !(isCarried && mode === 'translate' && picked === from)) return picked
    if (mode === 'translate') {
        return pickTranslateAutoTargetLang(from, settings.defaultTargetLanguage, settings.writingTargetLanguage)
    }
    return (settings.defaultTargetLanguage as LangCode | undefined) ?? from
}

/** The language of `text` when its letters settle it, or a stand-in good enough for the prompt. */
export function guessLang(text: string): LangCode {
    return quickDetectLang(text) ?? 'en'
}

/**
 * Whether a run has to know the language of `text` before it can start. Most
 * do not: English to Chinese is the same request whatever the detector says,
 * and waiting for one only delays the first character.
 */
export function needsDetection(
    text: string,
    mode: string,
    picked: LangCode | undefined,
    settings: DirectionSettings,
    isCarried = false
): boolean {
    if (quickDetectLang(text)) return false
    // The prompt names the language it polishes.
    if (mode === 'polishing') return true
    if (mode !== 'translate') return !picked && !settings.defaultTargetLanguage
    const target = picked ?? (settings.defaultTargetLanguage as LangCode | undefined) ?? 'en'
    // Text in the target language turns the direction around, unless the
    // user asked for that very language.
    if ((!picked || isCarried) && canBeWrittenIn(text, target)) return true
    // Only the Chinese dictionary prompt does without the word's language.
    return isWord(text) && !canBeWrittenIn('字', target)
}

/** A single word gets a dictionary entry instead of a translation. */
export function isWord(text: string, lang: LangCode = guessLang(text)): boolean {
    return isAWord(lang, text.trim())
}
