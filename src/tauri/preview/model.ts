/* eslint-disable camelcase */
// The provider of the preview: answers a chat request the way DeepSeek does,
// with or without thinking, at a speed the stage sets.

export interface ModelSettings {
    /** Milliseconds until the first byte. */
    latency: number
    /** Characters per second, of the answer and of the reasoning. */
    speed: number
    /** Milliseconds the model reasons when it is asked to. */
    thinking: number
    /** How far the reasoned answer strays from the quick one. */
    refined: 'same' | 'similar' | 'different'
    failure: 'none' | '401' | '402' | '429' | '500' | 'offline' | 'filter' | 'length'
}

interface Sample {
    source: string
    quick: string
    similar?: string
    different?: string
}

export const SAMPLES: Record<string, Sample> = {
    sentence: {
        source: 'The best interfaces are almost invisible: they anticipate what you need, stay out of the way, and leave you feeling that the tool was simply an extension of your own hands.',
        quick: '最好的界面几乎是隐形的：它们预判你的需求，不碍事，让你觉得工具只是自己双手的延伸。',
        similar: '最好的界面几乎是隐形的：它们能预判你的需要，从不碍手碍脚，让你觉得工具不过是自己双手的延伸。',
        different: '真正出色的界面，你几乎感觉不到它的存在。它总能先你一步，又从不打扰，用起来就像长在自己手上。',
    },
    short: { source: "Ship it when it's ready.", quick: '准备好了再发布。', similar: '准备好了就发布。' },
    word: {
        source: 'serendipity',
        quick: `serendipity
[英语]· /ˌserənˈdɪpəti/
[n.] 意外发现美好事物的运气；机缘巧合
例句：
1. We found the café by pure serendipity.（我们纯属机缘巧合发现了那家咖啡馆。）
2. Many scientific discoveries owe a lot to serendipity.（许多科学发现都得益于意外的运气。）
3. Their meeting was a moment of serendipity.（他们的相遇是一次美丽的偶然。）
词源：
由英国作家霍勒斯·沃波尔于 1754 年创造，出自波斯童话《锡兰三王子》，故事里的王子们总能意外发现他们并未寻找的东西。`,
    },
    phrase: {
        source: 'rate limiting',
        quick: '速率限制',
        similar: '限流',
    },
    chinese: {
        source: '我们下周会把新版本推送给所有用户。',
        quick: "We'll push the new version to all users next week.",
        similar: "We'll roll out the new version to all users next week.",
    },
    japanese: {
        source: '設定はいつでも変更できます。変更は次回の起動時に反映されます。',
        quick: '设置可以随时更改。更改将在下次启动时生效。',
        similar: '设置可以随时更改，更改会在下次启动时生效。',
    },
    mixed: {
        source: 'React Server Components 可以减少 bundle size，但是 hydration mismatch 会更难排查。',
        quick: 'React Server Components can reduce bundle size, but hydration mismatches become harder to debug.',
    },
    article: {
        source: `Latency is a feature. When a page responds within a hundred milliseconds, people feel that they are directly manipulating the thing on the screen; past a second, their train of thought breaks; past ten, they have already switched to another tab.

The uncomfortable part is that most of the delay is not where engineers like to look. It hides in the handshake that nobody warmed up, in the spinner that waits for data it does not need yet, and in the animation that was tuned on a desk and never on a train.

So measure from the moment of intent, not from the moment your code starts running. A tool that begins its work two hundred milliseconds late cannot be rescued by a renderer that is twenty milliseconds faster.`,
        quick: `延迟是一种功能。当页面在一百毫秒内响应时，人们会觉得自己在直接操纵屏幕上的东西；超过一秒，思路就会中断；超过十秒，他们已经切换到另一个标签页了。

令人不安的是，大部分延迟并不在工程师喜欢看的地方。它藏在没人预热的握手里，藏在等待尚不需要的数据的加载图标里，藏在只在办公桌上调过、从没在火车上试过的动画里。

所以，要从产生意图的那一刻开始测量，而不是从代码开始运行的那一刻。一个晚两百毫秒才开始工作的工具，再快二十毫秒的渲染器也救不了。`,
        similar: `延迟也是一种功能。页面在一百毫秒内响应，人们会觉得自己在直接操纵屏幕上的东西；超过一秒，思路就会被打断；超过十秒，他们早已切到别的标签页了。

令人不安的是，大部分延迟并不在工程师爱看的地方。它藏在没人预热的握手里，藏在等待尚不需要的数据的加载图标里，藏在只在办公桌前调过、从没在火车上试过的动画里。

所以，要从用户产生意图的那一刻开始计时，而不是从代码开始运行的那一刻。一个晚两百毫秒才动手的工具，渲染再快二十毫秒也救不回来。`,
    },
    code: {
        source: 'const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) } }',
        quick: '这是一个防抖函数：连续调用时只在停顿 `ms` 毫秒后执行最后一次。',
    },
}

const REASONING =
    '用户给了一段文本，需要译成中文。先看整体语气：这是一段偏观点性的表述，适合用自然、克制的书面语。' +
    '关键词的取舍：anticipate 译成“预判”比“预期”更贴切；stay out of the way 直译是“不挡路”，中文里“不碍手碍脚”更生动。' +
    '最后检查标点：原文用了冒号引出三个并列分句，中文保留冒号，用逗号连接即可。整体读一遍，确认没有翻译腔。'

const POLISHED =
    'The best interfaces are nearly invisible. They anticipate your needs, stay out of your way, and feel like an extension of your own hands.'
const SUMMARY = '好的界面几乎让人察觉不到：能预判需求、不打扰，用起来得心应手。'
const ANALYSIS = `**译文**

最好的界面几乎是隐形的：它们预判你的需求，不碍事，让你觉得工具只是自己双手的延伸。

**语法要点**

- **almost invisible**：副词 *almost* 修饰形容词，表示“几乎”。
- **anticipate / stay / leave**：三个并列谓语，共用主语 *they*。
- **leave you feeling that …**：*leave + 宾语 + doing*，意为“使某人处于……的状态”；*that* 引导宾语从句。

| 短语 | 含义 |
| --- | --- |
| stay out of the way | 不妨碍、不打扰 |
| an extension of | ……的延伸 |`

function fallback(text: string, refined: boolean) {
    const sentences = Math.max(1, Math.round(text.length / 60))
    const base = refined ? '这里是思考之后的译文，' : '这里是调试页生成的译文，'
    return Array.from({ length: Math.min(sentences, 60) }, (_, i) => `${base}第 ${i + 1} 句。`).join('')
}

function answerFor(request: string, reasoned: boolean, settings: ModelSettings): string {
    // The second step of a lookup carries the quick answer to check after the text.
    const prompt = request.split('<draft>')[0]
    if (prompt.includes('summarize this text')) return SUMMARY
    if (prompt.includes('explain the grammar')) return ANALYSIS
    if (prompt.includes('edit the following sentences')) return POLISHED
    const sample = Object.values(SAMPLES).find((it) => prompt.trimEnd().endsWith(it.source.trimEnd()))
    if (!sample) return fallback(prompt, reasoned)
    if (!reasoned || settings.refined === 'same') return sample.quick
    if (settings.refined === 'different' && sample.different) return sample.different
    return sample.similar ?? sample.quick
}

export interface StreamSink {
    status(status: number): void
    chunk(data: string, status: number): void
    done(status: number): void
    aborted(): boolean
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const event = (delta: object, finish: string | null = null) =>
    `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`

const FAILURES: Record<string, [number, string]> = {
    401: [401, 'Authentication Fails, Your api key: ****view is invalid'],
    402: [402, 'Insufficient Balance'],
    429: [429, 'Rate limit reached for requests. Please try again in 5s.'],
    500: [500, 'The server had an error while processing your request.'],
}

/** Every request the preview received, newest last, for checks from the console. */
export const requests: Array<{ at: number; thinking: boolean; prompt: string }> = []

export async function answer(optionsStr: string, settings: ModelSettings, sink: StreamSink) {
    const body = JSON.parse(JSON.parse(optionsStr).body ?? '{}')
    const prompt = String(body.messages?.[0]?.content ?? body.input ?? '')
    const reasons = body.thinking?.type === 'enabled'
    requests.push({ at: Math.round(performance.now()), thinking: reasons, prompt })
    if (settings.failure === 'offline') {
        await wait(300)
        throw new Error('error sending request for url (https://api.deepseek.com/v1/chat/completions)')
    }
    await wait(settings.latency)
    const failure = FAILURES[settings.failure]
    if (failure) {
        sink.status(failure[0])
        sink.chunk(JSON.stringify({ error: { message: failure[1] } }), failure[0])
        sink.done(failure[0])
        return
    }
    sink.status(200)
    const stream = async (text: string, delta: (part: string) => object, speed: number) => {
        // A provider sends a few characters per event, at an uneven pace.
        for (let at = 0; at < text.length && !sink.aborted(); ) {
            const size = 1 + Math.floor(Math.random() * 4)
            sink.chunk(event(delta(text.slice(at, at + size))), 200)
            at += size
            await wait((size / speed) * 1000 * (0.4 + Math.random() * 1.2))
        }
    }
    if (reasons && settings.thinking > 0) {
        const length = Math.min(REASONING.length * 3, Math.round(settings.thinking / 12))
        await stream(
            REASONING.repeat(3).slice(0, length),
            (part) => ({ reasoning_content: part, content: null }),
            (length / settings.thinking) * 1000
        )
    }
    const text = answerFor(prompt, reasons, settings)
    const cut = settings.failure === 'length' ? text.slice(0, Math.ceil(text.length / 2)) : text
    await stream(cut, (part) => ({ content: part }), settings.speed)
    if (sink.aborted()) return
    const finish = settings.failure === 'length' ? 'length' : settings.failure === 'filter' ? 'content_filter' : 'stop'
    sink.chunk(event({ content: '' }, finish) + 'data: [DONE]\n\n', 200)
    sink.done(200)
}
