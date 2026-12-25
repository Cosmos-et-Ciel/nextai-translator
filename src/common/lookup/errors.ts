/**
 * Turns a raw engine error into what the inline popup tells the user: a
 * short title, a hint, and the one button most likely to fix it. The raw
 * message stays available under "详情".
 */
export type InlineErrorKind = 'auth' | 'quota' | 'rate' | 'server' | 'timeout' | 'network' | 'filter' | 'unknown'

export interface InlineErrorInfo {
    kind: InlineErrorKind
    title: string
    hint: string
    /** The primary button: open the settings, or run the request again. */
    action: 'settings' | 'retry'
    /** Rate limits only: seconds to wait before the one automatic retry. */
    retryAfterSec?: number
}

const DEFAULT_RATE_WAIT_SEC = 10
const MIN_RATE_WAIT_SEC = 3
const MAX_RATE_WAIT_SEC = 60

const AUTH =
    /\b(401|403)\b|unauthori[sz]ed|forbidden|invalid[_ ]?(api[_ ]?)?key|incorrect api key|api key not valid|authentication|permission[_ ]denied|access denied|鉴权|认证失败|无效的?\s*(api\s*)?key|密钥(无效|错误)/i
const QUOTA =
    /\b402\b|insufficient[_ ]?(quota|balance|funds|credits?)|exceeded your current quota|quota (has been )?exceeded|credit balance is too low|payment required|billing|余额不足|欠费|额度(不足|已用完)/i
const RATE = /\b429\b|rate[_ ]?limit|too many requests|requests per (minute|min)|\b(rpm|tpm)\b|请求过于频繁|限流|频率/i
const SERVER =
    /\b(500|502|503|504|529)\b|internal server error|bad gateway|service unavailable|gateway time-?out|overloaded|server error|upstream|服务器(错误|繁忙)|服务不可用/i
const TIMEOUT = /timed?[ -]?out|timeout|ETIMEDOUT|deadline exceeded|超时/i
const NETWORK =
    /failed to fetch|network ?error|load failed|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|getaddrinfo|dns error|error sending request|connection (refused|reset|closed|error)|tls|certificate|proxy|offline|无法连接|网络(错误|异常)/i
const FILTER = /content[_ ]?filter|content (management )?policy|safety (system|filter)|敏感词|内容(审核|安全)/i

/** "try again in 7s", "retry after 1500ms", "Please retry in 20 seconds". */
export function parseRetryAfterSec(message: string): number | undefined {
    const match = message.match(
        /(?:try again|retry)(?:\s+(?:after|in))?\s+(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|secs?|seconds?)\b/i
    )
    if (!match) return undefined
    const value = Number(match[1])
    if (!Number.isFinite(value)) return undefined
    const seconds = /^ms|^milli/i.test(match[2]) ? value / 1000 : value
    return Math.min(MAX_RATE_WAIT_SEC, Math.max(MIN_RATE_WAIT_SEC, Math.ceil(seconds)))
}

export function classifyInlineError(
    message: string,
    options: { status?: number; online?: boolean } = {}
): InlineErrorInfo {
    const { status, online = true } = options
    const text = message ?? ''
    if (status === 402 || QUOTA.test(text)) {
        // Checked first: OpenAI reports an empty balance as a 429.
        return {
            kind: 'quota',
            title: '额度或余额不足',
            hint: '请到服务商后台充值，或在设置中换一个服务',
            action: 'settings',
        }
    }
    if (status === 401 || status === 403 || AUTH.test(text)) {
        return {
            kind: 'auth',
            title: 'API Key 无效或没有权限',
            hint: '检查设置中的 Key、接口地址和模型是否匹配',
            action: 'settings',
        }
    }
    if (status === 429 || RATE.test(text)) {
        return {
            kind: 'rate',
            title: '请求太频繁',
            hint: '服务商限制了请求速度',
            action: 'retry',
            retryAfterSec: parseRetryAfterSec(text) ?? DEFAULT_RATE_WAIT_SEC,
        }
    }
    if ((status !== undefined && status >= 500) || SERVER.test(text)) {
        return {
            kind: 'server',
            title: '服务暂时不可用',
            hint: '服务商那边出了问题，稍后再试',
            action: 'retry',
        }
    }
    if (TIMEOUT.test(text)) {
        return {
            kind: 'timeout',
            title: '请求超时',
            hint: '网络较慢或服务响应太久',
            action: 'retry',
        }
    }
    if (!online || NETWORK.test(text)) {
        return {
            kind: 'network',
            title: online ? '网络连接失败' : '网络已断开',
            hint: '检查网络或代理设置后重试',
            action: 'retry',
        }
    }
    if (FILTER.test(text)) {
        return {
            kind: 'filter',
            title: '内容被服务商拦截',
            hint: '这段文本触发了服务商的内容审核',
            action: 'retry',
        }
    }
    return {
        kind: 'unknown',
        title: '处理失败',
        hint: '',
        action: 'retry',
    }
}
