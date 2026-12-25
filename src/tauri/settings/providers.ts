import { CUSTOM_MODEL_ID } from '../../common/constants'
import type { Provider } from '../../common/engines'
import { OPENAI_CHAT_COMPLETIONS_API_PATH, OPENAI_RESPONSES_API_PATH } from '../../common/openai-api-path'
import type { ISettings } from '../../common/types'
import { miniMaxChinaAPIURL, miniMaxGlobalAPIURL } from '../../common/utils'
import type { TextSetting } from './rows'

export interface ProviderField {
    name: TextSetting
    label: string
    hint?: string
    placeholder?: string
    isSecret?: boolean
    /** Works without it. */
    isOptional?: boolean
}

/** What a translation service needs to know, in the order of the page. */
export interface ProviderForm {
    id: Provider
    name: string
    note?: string
    keywords?: string
    /** The page that hands out the key: its name and its address. */
    source?: [string, string]
    fields: ProviderField[]
    model?: { name: TextSetting; customName?: TextSetting; hint?: string }
    /** Rarely touched. */
    more?: ProviderField[]
}

const key = (name: TextSetting, field: Partial<ProviderField> = {}): ProviderField => ({
    name,
    label: 'API Key',
    isSecret: true,
    ...field,
})
const url = (name: TextSetting, field: Partial<ProviderField> = {}): ProviderField => ({
    name,
    label: '接口地址',
    ...field,
})
const path = (name: TextSetting): ProviderField => ({ name, label: '接口路径' })
const tutorial = (name: string): [string, string] => [
    '获取教程',
    `https://github.com/nextai-translator/nextai-translator/blob/main/docs/${name}-cn.md`,
]

export const PROVIDERS: ProviderForm[] = [
    {
        id: 'DeepSeek',
        name: 'DeepSeek',
        keywords: '深度求索',
        source: ['DeepSeek 开放平台', 'https://platform.deepseek.com/api_keys'],
        fields: [key('deepSeekAPIKey')],
        model: { name: 'deepSeekAPIModel' },
    },
    {
        id: 'OpenAI',
        name: 'OpenAI',
        note: '及兼容接口',
        keywords: 'gpt chatgpt 兼容 自定义 中转',
        source: ['OpenAI 控制台', 'https://platform.openai.com/account/api-keys'],
        fields: [key('apiKeys', { hint: '多个 Key 用英文逗号隔开，会轮流使用。' })],
        model: { name: 'apiModel', customName: 'customModelName' },
        more: [url('apiURL', { hint: '用兼容 OpenAI 的服务时，改成它的地址。' }), path('apiURLPath')],
    },
    {
        id: 'Claude',
        name: 'Claude',
        keywords: 'anthropic',
        source: ['Anthropic Console', 'https://console.anthropic.com/settings/keys'],
        fields: [key('claudeAPIKey')],
        model: { name: 'claudeAPIModel', customName: 'claudeCustomModelName' },
        more: [url('claudeAPIURL'), path('claudeAPIURLPath')],
    },
    {
        id: 'Gemini',
        name: 'Gemini',
        keywords: 'google 谷歌',
        source: ['Google AI Studio', 'https://aistudio.google.com/app/apikey'],
        fields: [key('geminiAPIKey')],
        model: { name: 'geminiAPIModel' },
        more: [url('geminiAPIURL')],
    },
    {
        id: 'Moonshot',
        name: 'Moonshot',
        keywords: '月之暗面 kimi',
        source: ['Moonshot 开放平台', 'https://platform.moonshot.cn/console/api-keys'],
        fields: [key('moonshotAPIKey')],
        model: { name: 'moonshotAPIModel' },
    },
    {
        id: 'MiniMax',
        name: 'MiniMax',
        source: ['MiniMax 开放平台', 'https://platform.minimax.io/user-center/basic-information/interface-key'],
        fields: [key('miniMaxAPIKey')],
        model: { name: 'miniMaxAPIModel' },
    },
    {
        id: 'Kimi',
        name: 'Kimi 网页版',
        note: '免费',
        keywords: '月之暗面',
        source: tutorial('kimi'),
        fields: [
            key('kimiAccessToken', { label: 'Access Token' }),
            key('kimiRefreshToken', { label: 'Refresh Token' }),
        ],
    },
    {
        id: 'ChatGLM',
        name: '智谱清言网页版',
        note: '免费',
        keywords: 'chatglm zhipu',
        source: tutorial('chatglm'),
        fields: [key('chatglmAccessToken', { label: 'Token' }), key('chatglmRefreshToken', { label: 'Refresh Token' })],
    },
    {
        id: 'OpenRouter',
        name: 'OpenRouter',
        source: ['OpenRouter', 'https://openrouter.ai/settings/keys'],
        fields: [key('openRouterAPIKey')],
        model: { name: 'openRouterAPIModel' },
    },
    {
        id: 'Groq',
        name: 'Groq',
        source: ['GroqCloud', 'https://console.groq.com/keys'],
        fields: [key('groqAPIKey')],
        model: { name: 'groqAPIModel', customName: 'groqCustomModelName' },
        more: [url('groqAPIURL'), path('groqAPIURLPath')],
    },
    {
        id: 'Cerebras',
        name: 'Cerebras',
        source: ['Cerebras Cloud', 'https://cloud.cerebras.ai/'],
        fields: [key('cerebrasAPIKey')],
        model: { name: 'cerebrasAPIModel' },
    },
    {
        id: 'Cohere',
        name: 'Cohere',
        source: ['Cohere Dashboard', 'https://dashboard.cohere.com/api-keys'],
        fields: [key('cohereAPIKey')],
        model: { name: 'cohereAPIModel' },
    },
    {
        id: 'Azure',
        name: 'Azure OpenAI',
        keywords: '微软 microsoft',
        source: [
            'Azure 说明',
            'https://learn.microsoft.com/zh-cn/azure/ai-services/openai/chatgpt-quickstart#retrieve-key-and-endpoint',
        ],
        fields: [
            key('azureAPIKeys', { hint: '多个 Key 用英文逗号隔开，会轮流使用。' }),
            url('azureAPIURL', { label: '终结点' }),
            path('azureAPIURLPath'),
        ],
        model: { name: 'azureAPIModel' },
    },
    {
        id: 'TeamoRouter',
        name: 'TeamoRouter',
        source: ['TeamoRouter', 'https://teamorouter.com/'],
        fields: [key('teamoRouterAPIKey')],
        model: { name: 'teamoRouterAPIModel' },
    },
    {
        id: 'LiteLLM',
        name: 'LiteLLM',
        note: '自建',
        keywords: '代理 自建',
        fields: [
            url('liteLLMAPIURL', { hint: 'LiteLLM 代理的地址，例如 http://localhost:4000。' }),
            key('liteLLMAPIKey', { hint: '代理没有设置鉴权时留空。', isOptional: true }),
        ],
        model: { name: 'liteLLMAPIModel' },
    },
    {
        id: 'Ollama',
        name: 'Ollama',
        note: '本机模型',
        keywords: '本地 离线',
        fields: [],
        model: {
            name: 'ollamaAPIModel',
            customName: 'ollamaCustomModelName',
            hint: '先用 ollama pull 下载；名称可以自己输入。',
        },
        more: [
            url('ollamaAPIURL'),
            {
                name: 'ollamaModelLifetimeInMemory',
                label: '模型在内存中保留',
                hint: '例如 5m、1h；-1m 表示一直保留。',
            },
        ],
    },
]

export function providerForm(id: Provider): ProviderForm {
    return PROVIDERS.find((it) => it.id === id) ?? { id, name: id, fields: [] }
}

/** MiniMax serves China from another host, and a key only works on the one that issued it. */
export const MINIMAX_REGIONS = [
    { value: miniMaxGlobalAPIURL, label: '国际' },
    { value: miniMaxChinaAPIURL, label: '中国大陆' },
]

export function keySource({ id, source }: ProviderForm, settings: ISettings): [string, string] | undefined {
    return id === 'MiniMax' && settings.miniMaxAPIURL === miniMaxChinaAPIURL
        ? ['MiniMax 开放平台', 'https://platform.minimaxi.com/user-center/basic-information/interface-key']
        : source
}

/** Everything it cannot do without is there. */
export function isConfigured({ fields }: ProviderForm, settings: ISettings): boolean {
    return fields.every(({ name, isOptional }) => isOptional || Boolean(settings[name]))
}

export function hasKey({ fields }: ProviderForm, settings: ISettings): boolean {
    return fields.some(({ name, isSecret }) => isSecret && Boolean(settings[name]))
}

/** What the list of models is asked for with. */
export function connectionOf({ fields, more = [] }: ProviderForm, settings: ISettings) {
    const all = [...fields, ...more]
    const secret = all.find((it) => it.isSecret)
    return {
        apiKey: secret && (settings[secret.name] ?? ''),
        address: all
            .filter((it) => !it.isSecret)
            .map((it) => settings[it.name] ?? '')
            .join(' '),
    }
}

/** The model in use. Older versions kept a typed name apart from the choice. */
export function currentModel({ model }: ProviderForm, settings: ISettings): string {
    if (!model) return ''
    const value = settings[model.name] ?? ''
    return value === CUSTOM_MODEL_ID ? (model.customName && settings[model.customName]) ?? '' : value
}

/**
 * What else to save when the model or the address changes. The engine goes to
 * the newer path by itself where OpenAI needs it; other services rarely have
 * that one, so an address must not inherit it from an earlier choice.
 */
export function followUps(form: ProviderForm, name: TextSetting, settings: ISettings): Partial<ISettings> {
    const isOpenAI = form.id === 'OpenAI' && (name === 'apiModel' || name === 'apiURL')
    return isOpenAI && settings.apiURLPath === OPENAI_RESPONSES_API_PATH
        ? { apiURLPath: OPENAI_CHAT_COMPLETIONS_API_PATH }
        : {}
}
