import type { miniMaxM4ThinkingLevels } from './constants'
import { Theme } from 'baseui-sd/theme'
import { TranslateMode } from './translate'
import { TTSProvider } from './tts/types'
import { Provider } from './engines'
import { LangCode } from './lang'

/* eslint-disable @typescript-eslint/no-explicit-any */
interface ISync {
    get(keys: string[]): Promise<Record<string, any>>
    set(items: Record<string, any>): Promise<void>
}

interface IStorage {
    // local exists in the real extension storage but is not implemented by
    // the Tauri/Electron/userscript polyfills
    local?: ISync
    sync: ISync
}

interface IRuntimeOnMessage {
    addListener(callback: (message: any, sender: any, sendResponse: any) => void): void
    removeListener(callback: (message: any, sender: any, sendResponse: any) => void): void
}

interface IRuntime {
    onMessage: IRuntimeOnMessage
    sendMessage(message: any): void
    getURL(path: string): string
}

interface II18n {
    detectLanguage(text: string): Promise<{ languages: { language: string; percentage: number }[] }>
}

export interface IBrowser {
    storage: IStorage
    runtime: IRuntime
    i18n: II18n
}

export type BaseThemeType = 'light' | 'dark'
export type ThemeType = BaseThemeType | 'followTheSystem'

export interface IThemedStyleProps {
    theme: Theme
    themeType: BaseThemeType
    isDesktopApp?: boolean
    showLogo?: boolean
}

export type LanguageDetectionEngine = 'google' | 'baidu' | 'bing' | 'local'

export type ProxyProtocol = 'HTTP' | 'HTTPS'

export interface ISettings {
    automaticCheckForUpdates: boolean
    apiKeys: string
    apiURL: string
    apiURLPath: string
    apiModel: string
    provider: Provider
    chatgptModel: string
    azureAPIKeys: string
    azureAPIURL: string
    azureAPIURLPath: string
    azureAPIModel: string
    azMaxWords: number
    enableBackgroundBlur: boolean
    enableMica: boolean // deprecated, please use enableBackgroundBlur
    miniMaxGroupID: string
    miniMaxAPIKey: string
    miniMaxAPIModel: string
    miniMaxM4ThinkingLevel?: 'auto' | (typeof miniMaxM4ThinkingLevels)[number]
    miniMaxAPIURL: string
    geminiAPIURL: string
    geminiAPIKey: string
    geminiAPIModel: string
    moonshotAPIKey: string
    moonshotAPIModel: string
    deepSeekAPIKey: string
    deepSeekAPIModel: string
    autoTranslate: boolean
    defaultTranslateMode: Exclude<TranslateMode, 'big-bang'> | 'nop'
    defaultTargetLanguage: string
    alwaysShowIcons: boolean
    hotkey?: string
    displayWindowHotkey?: string
    ocrHotkey?: string
    quickTranslatorHotkey?: string
    writingTargetLanguage: string
    writingHotkey?: string
    writingNewlineHotkey?: string
    themeType?: ThemeType
    i18n?: string
    tts?: {
        voices?: {
            lang: LangCode
            voice: string
        }[]
        provider?: TTSProvider
        volume?: number
        rate?: number
    }
    restorePreviousPosition?: boolean
    selectInputElementsText?: boolean
    readSelectedWordsFromInputElementsText?: boolean
    runAtStartup?: boolean
    disableCollectingStatistics?: boolean
    allowUsingClipboardWhenSelectedTextNotAvailable?: boolean
    pinned?: boolean
    autoCollect?: boolean
    hideTheIconInTheDock?: boolean
    languageDetectionEngine?: LanguageDetectionEngine
    autoHideWindowWhenOutOfFocus?: boolean
    proxy?: {
        enabled?: boolean
        protocol?: ProxyProtocol
        server?: string
        port?: string
        basicAuth?: {
            username?: string
            password?: string
        }
        noProxy?: string
    }
    customModelName?: string
    ollamaAPIURL: string
    ollamaAPIModel: string
    ollamaCustomModelName: string
    ollamaModelLifetimeInMemory: string
    thinkingEnabled: boolean
    /** The popup answers without thinking first, then has the thinking model check that. Default on. */
    draftFirst?: boolean
    groqAPIURL: string
    groqAPIURLPath: string
    groqAPIModel: string
    groqAPIKey: string
    groqCustomModelName: string
    claudeAPIURL: string
    claudeAPIURLPath: string
    claudeAPIModel: string
    claudeAPIKey: string
    claudeCustomModelName: string
    kimiAccessToken: string
    kimiRefreshToken: string
    chatglmAccessToken: string
    chatglmRefreshToken: string
    cohereAPIKey: string
    cohereAPIModel: string
    cerebrasAPIKey: string
    cerebrasAPIModel: string
    teamoRouterAPIKey: string
    teamoRouterAPIModel: string
    openRouterAPIKey: string
    openRouterAPIModel: string
    liteLLMAPIURL: string
    liteLLMAPIKey: string
    liteLLMAPIModel: string
    fontSize: number
    uiFontSize: number
    iconSize: number
    noModelsAPISupport: boolean
    claudeThinking: boolean
    claudeThinkingLevel: 'low' | 'medium' | 'high'
    useCompactLookup?: boolean
    /** How the selection is read: UI Automation first ('smart'), or always the clipboard ('compat'). */
    selectionReadMode?: 'smart' | 'compat'
    /** Close the inline popup after copying its result. */
    inlineAutoCloseAfterCopy?: boolean
    /** Show a close button on the popup; it always shows while pinned. Default off. */
    inlineShowCloseButton?: boolean
    /** The inline popup's width the user last chose, in logical pixels. */
    inlineLookupWidth?: number
    /** Process names (one per line) whose selections never show the orb. */
    selectionBlockedApps?: string
    /** Where the selection icon appears: beside the selected text, or where the mouse was let go. */
    orbPosition?: 'selection' | 'cursor'
    /** Move the selection icon off an app's own selection toolbar or another window. */
    orbAvoidToolbars?: boolean
    /** No selection icon over a window that fills its monitor (full-screen and borderless full-screen). Default on. */
    orbOffInFullscreen?: boolean
    /** How fast the selection icon and the popup appear and go: durations are divided by it. Default 1.2. */
    motionSpeed?: number
    /**
     * Optional ways for the selection icon to hide, all off by default. A left
     * click elsewhere or switching windows always hides it.
     */
    orbHideOnIdle?: boolean
    orbIdleSeconds?: number
    orbHideOnLeave?: boolean
    /** Logical pixels from the icon and the selected text. */
    orbLeaveDistance?: number
    orbHideOnScroll?: boolean
    orbHideOnKeyboard?: boolean
    orbHideOnOtherButtons?: boolean
}
