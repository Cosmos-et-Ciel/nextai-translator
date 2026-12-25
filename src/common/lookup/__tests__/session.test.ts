import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Action, HistoryItem, VocabularyItem } from '../../internal-services/db'
import type { LangCode } from '../../lang'
import type { TranslateQuery } from '../../translate'
import type { ISettings } from '../../types'
import { lookupFromHistory } from '../history'
import { type LookupDeps, LookupSession, type LookupState } from '../session'

type Request = Extract<TranslateQuery, { action: Action }>

/** One request the session sent, answered by the test step by step. */
class Reply {
    private settle!: () => void
    private refuse!: (error: Error) => void
    readonly done = new Promise<void>((resolve, reject) => {
        this.settle = resolve
        this.refuse = reject
    })

    constructor(readonly query: Request) {
        query.signal.addEventListener('abort', () => {
            this.refuse(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        })
    }

    say(content: string, isWordMode = false) {
        void this.query.onMessage({ content, role: '', isWordMode })
    }

    think(content: string) {
        this.query.onReasoning?.(content)
    }

    finish(reason = 'stop') {
        this.query.onFinish(reason)
        this.settle()
    }

    fail(message: string, status?: number) {
        if (status) this.query.onStatusCode?.(status)
        this.query.onError(message)
        this.settle()
    }
}

const SENTENCE = 'The best interfaces are almost invisible.'

function setup({
    settings = {},
    canSkipThinking = false,
}: { settings?: Partial<ISettings>; canSkipThinking?: boolean } = {}) {
    const replies: Reply[] = []
    const words = new Map<string, VocabularyItem>()
    const config = {
        provider: 'DeepSeek',
        defaultTranslateMode: 'translate',
        defaultTargetLanguage: 'zh-Hans',
        writingTargetLanguage: 'en',
        ...settings,
    } as ISettings
    const actions: Action[] = (['translate', 'polishing', 'summarize', 'analyze'] as const).map((mode, idx) => ({
        id: idx + 1,
        idx,
        mode,
        name: mode,
        createdAt: '',
        updatedAt: '',
    }))
    const deps = {
        getSettings: vi.fn(async () => ({ ...config })),
        getActions: vi.fn(async () => actions),
        getModel: vi.fn(async () => 'deepseek-flash'),
        canSkipThinking: vi.fn(async () => canSkipThinking),
        detectLang: vi.fn(async (): Promise<LangCode> => 'en'),
        translate: vi.fn((query: TranslateQuery) => {
            const reply = new Reply(query as Request)
            replies.push(reply)
            return reply.done
        }),
        history: {
            create: vi.fn(async (item) => ({ ...item, id: 7, favorite: false, createdAt: 0, updatedAt: 0 })),
            update: vi.fn(async () => undefined),
        },
        vocabulary: {
            getItem: vi.fn(async (word: string) => words.get(word)),
            putItem: vi.fn(async (item: VocabularyItem) => void words.set(item.word, item)),
            deleteItem: vi.fn(async (word: string) => void words.delete(word)),
        },
        isReaderBusy: vi.fn(() => false),
    } satisfies LookupDeps
    const session = new LookupSession(deps)
    return { session, replies, deps, config, actions, words, state: session.getState }
}

/** Lets everything that is ready run, `ms` later. */
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('an answer', () => {
    it('streams in, ends, and lands in the history', async () => {
        const { session, replies, deps, state } = setup()
        session.open(SENTENCE)
        expect(state()).toMatchObject({ source: SENTENCE, mode: 'translate', isLoading: true, text: '' })
        await pass()
        expect(replies[0].query).toMatchObject({ detectTo: 'zh-Hans', text: SENTENCE, thinking: undefined })
        replies[0].say('最好的')
        expect(state().text).toBe('最好的')
        replies[0].say('界面')
        replies[0].say('几乎是隐形的。')
        // Paced: the rest waits for the next tick.
        expect(state().text).toBe('最好的')
        await pass(50)
        expect(state()).toMatchObject({ text: '最好的界面几乎是隐形的。', isLoading: true })
        replies[0].finish()
        await pass()
        expect(state()).toMatchObject({ isLoading: false, isCut: false, error: undefined, targetLang: 'zh-Hans' })
        expect(deps.history.create).toHaveBeenCalledOnce()
        expect(deps.history.create.mock.calls[0][0]).toMatchObject({
            text: SENTENCE,
            translatedText: '最好的界面几乎是隐形的。',
            sourceLang: 'en',
            targetLang: 'zh-Hans',
            engineModel: 'deepseek-flash',
        })
    })

    it('does not wait for the language detector when it cannot change the request', async () => {
        const { session, replies, deps, state } = setup()
        let detected: (lang: LangCode) => void = () => undefined
        deps.detectLang.mockReturnValue(new Promise((resolve) => (detected = resolve)))
        session.open('Dies ist ein kurzer Satz.')
        await pass()
        expect(replies).toHaveLength(1)
        expect(state().sourceLang).toBeUndefined()
        detected('de')
        await pass()
        expect(state().sourceLang).toBe('de')
        expect(replies).toHaveLength(1)
    })

    it('waits for the detector when the direction depends on it', async () => {
        const { session, replies, deps } = setup({
            settings: { defaultTargetLanguage: 'en', writingTargetLanguage: 'zh-Hans' },
        })
        let detected: (lang: LangCode) => void = () => undefined
        deps.detectLang.mockReturnValue(new Promise((resolve) => (detected = resolve)))
        session.open(SENTENCE)
        await pass(100)
        expect(replies).toHaveLength(0)
        detected('en')
        await pass()
        expect(replies[0].query.detectTo).toBe('zh-Hans')
    })

    it('times the thinking of a model that shows it', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].think('Let me ')
        await pass(2000)
        replies[0].think('see.')
        await pass(150)
        expect(state().thinking?.text).toBe('Let me see.')
        expect(state().thinking?.endedAt).toBeUndefined()
        replies[0].say('好')
        const { thinking } = state()
        expect((thinking?.endedAt ?? 0) - (thinking?.startedAt ?? 0)).toBe(2150)
    })

    it('says when the model stopped at its length limit', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('最好的')
        replies[0].finish('length')
        await pass()
        expect(state()).toMatchObject({ isCut: true, isLoading: false, error: undefined })
    })

    it('keeps what is there when stopped, and forgets it for the next time', async () => {
        const { session, replies, deps, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('最好的')
        session.stop()
        expect(state()).toMatchObject({ text: '最好的', isStopped: true, isLoading: false })
        await pass()
        expect(deps.history.create).not.toHaveBeenCalled()
        session.open(SENTENCE)
        await pass()
        expect(replies).toHaveLength(2)
    })
})

describe('switching', () => {
    it('drops the answer of an earlier selection', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('旧的')
        session.open('Ship it when it is ready.')
        await pass()
        expect(replies[0].query.signal.aborted).toBe(true)
        replies[0].say('更旧的')
        replies[1].say('准备好了再发布。')
        await pass(100)
        expect(state()).toMatchObject({ source: 'Ship it when it is ready.', text: '准备好了再发布。' })
    })

    it('shows a known answer at once, without a request', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('译文')
        replies[0].finish()
        await pass()
        session.setMode('summarize')
        expect(state()).toMatchObject({ mode: 'summarize', isLoading: true, text: '' })
        await pass()
        replies[1].say('总结')
        replies[1].finish()
        await pass()
        session.setMode('translate')
        // In the same tick: no skeleton in between.
        expect(state()).toMatchObject({ mode: 'translate', isLoading: false, text: '译文' })
        await pass()
        expect(replies).toHaveLength(2)
    })

    it('uses the picked language for this text only', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].finish()
        session.setTargetLang('ja')
        await pass()
        expect(replies[1].query.detectTo).toBe('ja')
        // Polishing answers in the text's own language, whatever was picked.
        session.setMode('polishing')
        await pass()
        expect(replies[2].query.detectTo).toBe('en')
        session.setMode('translate')
        await pass()
        expect(replies[3].query.detectTo).toBe('ja')
        session.open('Ship it when it is ready.')
        await pass()
        expect(replies[4].query.detectTo).toBe('zh-Hans')
        expect(state().targetLang).toBe('zh-Hans')
    })

    it('keeps mode and language for the next text while pinned', async () => {
        const { session, replies } = setup()
        session.open(SENTENCE)
        await pass()
        session.setMode('analyze')
        session.setTargetLang('ja')
        await pass()
        session.open('Ship it when it is ready.', { keepChoices: true })
        await pass()
        const last = replies[replies.length - 1].query
        expect(last).toMatchObject({ detectTo: 'ja', text: 'Ship it when it is ready.' })
        expect(last.action.mode).toBe('analyze')
    })

    it('starts in the default action, even one chosen a moment ago', async () => {
        const { session, replies, config, state } = setup()
        await pass()
        config.defaultTranslateMode = 'summarize'
        session.open(SENTENCE)
        await pass()
        expect(replies[0].query.action.mode).toBe('summarize')
        expect(state().mode).toBe('summarize')
    })

    it('asks again after the settings changed', async () => {
        const { session, replies, config } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('译文')
        replies[0].finish()
        await pass()
        config.inlineLookupWidth = 500
        session.open(SENTENCE)
        await pass()
        expect(replies).toHaveLength(1)
        config.provider = 'OpenAI'
        session.open(SENTENCE)
        await pass()
        expect(replies).toHaveLength(2)
    })

    it('goes on with an answer that is still coming in', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('最好的')
        session.close()
        session.open(` ${SENTENCE}\n`)
        await pass()
        expect(replies).toHaveLength(1)
        replies[0].say('界面')
        replies[0].finish()
        await pass()
        expect(state()).toMatchObject({ text: '最好的界面', isLoading: false })
    })
})

describe('errors', () => {
    it('shows the message and the status, and tries again on demand', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].fail('Invalid API key', 401)
        await pass()
        expect(state()).toMatchObject({ isLoading: false, error: { message: 'Invalid API key', status: 401 } })
        expect(state().retryAt).toBeUndefined()
        session.retry()
        expect(state()).toMatchObject({ isLoading: true, error: undefined })
        await pass()
        expect(replies).toHaveLength(2)
    })

    it('retries a rate limit once by itself', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].fail('Rate limit reached. Please try again in 5s', 429)
        await pass()
        expect(state().retryAt).toBe(Date.now() + 5000)
        await pass(5000)
        expect(replies).toHaveLength(2)
        replies[1].fail('Rate limit reached. Please try again in 5s', 429)
        await pass()
        expect(state().retryAt).toBeUndefined()
        await pass(60000)
        expect(replies).toHaveLength(2)
    })

    it('does not retry for a popup that closed', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].fail('429', 429)
        await pass()
        session.close()
        expect(state().retryAt).toBeUndefined()
        await pass(60000)
        expect(replies).toHaveLength(1)
    })

    it.each([
        ['an empty answer', (reply: Reply) => reply.finish()],
        ['an answer the provider blocked', (reply: Reply) => reply.finish('content_filter')],
    ])('treats %s as an error', async (_, end) => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        end(replies[0])
        await pass()
        expect(state().error?.message).toBeTruthy()
        expect(state().isLoading).toBe(false)
    })
})

describe('a long selection', () => {
    const long = 'word '.repeat(2000)

    it('waits for the user', async () => {
        const { session, replies, state } = setup()
        session.open(long)
        await pass()
        expect(state()).toMatchObject({ heldChars: 9999, isLoading: false })
        expect(replies).toHaveLength(0)
        session.confirmLong()
        await pass()
        expect(replies).toHaveLength(1)
        expect(state().heldChars).toBeUndefined()
    })
})

describe('a quick answer first', () => {
    const DRAFT = '最好的界面几乎是隐形的：它们预见你的需求，不挡你的路，让工具成为思考的延伸。'
    const drafting = async (settings: Partial<ISettings> = {}) => {
        const all = setup({ settings, canSkipThinking: true })
        all.session.open(SENTENCE)
        await pass()
        return all
    }
    const drafted = async () => {
        const all = await drafting()
        all.replies[0].say(DRAFT)
        all.replies[0].finish()
        await pass()
        return all
    }

    it('answers without thinking, then has it checked', async () => {
        const { replies, state } = await drafted()
        expect(replies[0].query.thinking).toBe(false)
        expect(replies[0].query.draft).toBeUndefined()
        expect(replies[1].query.thinking).toBeUndefined()
        expect(replies[1].query.draft).toBe(DRAFT)
        // The reader has the whole answer already.
        expect(state()).toMatchObject({ text: DRAFT, isLoading: false, refinement: { status: 'running' } })
        replies[1].think('Fine.')
        await pass(150)
        expect(state().thinking?.text).toBe('Fine.')
        replies[1].say(DRAFT)
        replies[1].finish()
        await pass()
        expect(state()).toMatchObject({ text: DRAFT, refinement: { status: 'confirmed', showing: 'draft' } })
    })

    it('puts a correction in its place, in the history as well', async () => {
        const { session, replies, deps, state } = await drafted()
        const refined = DRAFT.replace('隐形', '看不见')
        replies[1].say(refined)
        // Not while it streams: only the finished version counts.
        expect(state().text).toBe(DRAFT)
        replies[1].finish()
        await pass()
        expect(state()).toMatchObject({ text: refined, refinement: { status: 'applied', showing: 'refined' } })
        expect(deps.history.create).toHaveBeenCalledOnce()
        expect(deps.history.update).toHaveBeenCalledWith(7, { translatedText: refined })
        session.showVersion('draft')
        expect(state()).toMatchObject({ text: DRAFT, refinement: { showing: 'draft' } })
        // Known from now on, with both versions.
        session.close()
        session.open(SENTENCE)
        await pass()
        expect(replies).toHaveLength(2)
        expect(state()).toMatchObject({ text: refined, refinement: { status: 'applied', draft: DRAFT } })
    })

    it('leaves a different text to the reader', async () => {
        const { session, replies, state } = await drafted()
        const refined = '好设计往往让人察觉不到它存在，用户想做什么，它早就准备妥当；用着用着，工具与头脑便融为一体。'
        replies[1].say(refined)
        replies[1].finish()
        await pass()
        expect(state()).toMatchObject({ text: DRAFT, refinement: { status: 'offered', refined } })
        session.showVersion('refined')
        expect(state()).toMatchObject({ text: refined, refinement: { status: 'applied' } })
    })

    it('does not change an answer that is in use', async () => {
        const copied = await drafted()
        copied.session.markUsed()
        copied.replies[1].say(DRAFT.replace('隐形', '看不见'))
        copied.replies[1].finish()
        await pass()
        expect(copied.state()).toMatchObject({ text: DRAFT, refinement: { status: 'offered' } })

        const selecting = await drafted()
        selecting.deps.isReaderBusy.mockReturnValue(true)
        selecting.replies[1].say(DRAFT.replace('隐形', '看不见'))
        selecting.replies[1].finish()
        await pass()
        expect(selecting.state()).toMatchObject({ text: DRAFT, refinement: { status: 'offered' } })
    })

    it('stands by the draft when the check fails', async () => {
        const { replies, state } = await drafted()
        replies[1].fail('overloaded', 529)
        await pass()
        expect(state()).toMatchObject({ text: DRAFT, error: undefined, refinement: { status: 'failed' } })
    })

    it('stops checking for a popup that closed, and picks it up on the next visit', async () => {
        const { session, replies, state } = await drafted()
        session.close()
        expect(replies[1].query.signal.aborted).toBe(true)
        session.open(SENTENCE)
        await pass()
        expect(state()).toMatchObject({ text: DRAFT, isLoading: false, refinement: { status: 'running' } })
        expect(replies).toHaveLength(3)
        expect(replies[2].query.draft).toBe(DRAFT)
    })

    it('finishes the answer itself for a popup that closed, but does not check it', async () => {
        const { session, replies, deps } = await drafting()
        session.close()
        replies[0].say(DRAFT)
        replies[0].finish()
        await pass()
        expect(deps.history.create).toHaveBeenCalledOnce()
        expect(replies).toHaveLength(1)
    })

    it('lets a single word do with the quick answer', async () => {
        const { session, replies, state } = setup({ canSkipThinking: true })
        session.open('serendipity')
        await pass()
        replies[0].say('serendipity\n[n.] 意外发现', true)
        replies[0].finish()
        await pass()
        expect(state()).toMatchObject({ isWordMode: true, refinement: undefined })
        expect(replies).toHaveLength(1)
    })

    it('thinks first when the user prefers that', async () => {
        const { replies } = await drafting({ draftFirst: false })
        expect(replies[0].query.thinking).toBeUndefined()
        replies[0].say(DRAFT)
        replies[0].finish()
        await pass()
        expect(replies).toHaveLength(1)
    })

    it('remembers a model that cannot answer without thinking', async () => {
        const refusing = await drafting()
        refusing.replies[0].fail('thinking cannot be disabled', 400)
        await pass()
        expect(refusing.replies[1].query.thinking).toBeUndefined()
        expect(refusing.state()).toMatchObject({ isLoading: true, error: undefined })

        const ignoring = await drafting()
        ignoring.replies[0].think('I think anyway.')
        ignoring.replies[0].say(DRAFT)
        ignoring.replies[0].finish()
        await pass()
        expect(ignoring.replies).toHaveLength(1)
        expect(ignoring.state().refinement).toBeUndefined()
        ignoring.session.open('Ship it when it is ready.')
        await pass()
        expect(ignoring.replies[1].query.thinking).toBeUndefined()
    })
})

describe('words', () => {
    const entry = 'serendipity\n[n.] 意外发现美好事物的能力'
    const lookUp = async (all: ReturnType<typeof setup>) => {
        all.session.open('serendipity')
        await pass()
        all.replies[all.replies.length - 1].say(entry, true)
        all.replies[all.replies.length - 1].finish()
        await pass()
    }

    it('collects a word and lets go of it again', async () => {
        const all = setup()
        await lookUp(all)
        expect(all.state().isCollected).toBe(false)
        await all.session.toggleCollected()
        expect(all.state().isCollected).toBe(true)
        expect(all.words.get('serendipity')).toMatchObject({
            reviewCount: 1,
            description: '[n.] 意外发现美好事物的能力',
        })
        await all.session.toggleCollected()
        expect(all.state().isCollected).toBe(false)
        expect(all.words.size).toBe(0)
    })

    it('counts another look at a collected word', async () => {
        const all = setup()
        all.words.set('serendipity', {
            word: 'serendipity',
            reviewCount: 3,
            description: '',
            createdAt: '',
            updatedAt: '',
        })
        await lookUp(all)
        expect(all.state().isCollected).toBe(true)
        expect(all.words.get('serendipity')?.reviewCount).toBe(4)
    })

    it('collects every word when asked to', async () => {
        const all = setup({ settings: { autoCollect: true } })
        await lookUp(all)
        expect(all.state().isCollected).toBe(true)
        expect(all.words.size).toBe(1)
    })
})

describe('the languages', () => {
    it('lets a picked language give way to a text that is in it already', async () => {
        const { session, replies, deps, state } = setup()
        session.open('我们下周发布')
        await pass()
        session.setTargetLang('ja')
        await pass()
        expect(replies[1].query.detectTo).toBe('ja')
        session.open('来週リリースします', { keepChoices: true })
        await pass()
        expect(replies[2].query).toMatchObject({ detectFrom: 'ja', detectTo: 'zh-Hans' })
        // The choice stands for the text after that.
        session.open(SENTENCE, { keepChoices: true })
        await pass()
        expect(replies[3].query.detectTo).toBe('ja')
        expect(deps.detectLang).toHaveBeenCalled()
        expect(state().choices).toEqual({ to: 'ja' })
    })

    it('goes back to the language that suits the text', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('译文')
        replies[0].finish()
        await pass()
        // Already going there: nothing to ask, but the next text goes there, too.
        session.setTargetLang('zh-Hans')
        await pass()
        expect(replies).toHaveLength(1)
        expect(state()).toMatchObject({ text: '译文', choices: { to: 'zh-Hans' } })
        session.setTargetLang('fr')
        await pass()
        expect(replies[1].query.detectTo).toBe('fr')
        session.setTargetLang(undefined)
        await pass()
        expect(state()).toMatchObject({ text: '译文', targetLang: 'zh-Hans', choices: {} })
        expect(replies).toHaveLength(2)
    })

    it('takes the word of the user over the detector, for this text', async () => {
        const { session, replies, state } = setup()
        session.open('Pain')
        await pass()
        session.setSourceLang('fr')
        await pass()
        expect(state()).toMatchObject({ sourceLang: 'fr', choices: { from: 'fr' } })
        expect(replies[1].query.detectFrom).toBe('fr')
        session.open(SENTENCE, { keepChoices: true })
        await pass()
        expect(state()).toMatchObject({ sourceLang: 'en', choices: {} })
    })

    it('translates the answer back', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('最好的界面几乎是隐形的。')
        session.swap()
        expect(replies).toHaveLength(1)
        replies[0].finish()
        await pass()
        session.swap()
        await pass()
        expect(replies[1].query).toMatchObject({
            text: '最好的界面几乎是隐形的。',
            detectFrom: 'zh-Hans',
            detectTo: 'en',
        })
        expect(state()).toMatchObject({ sourceLang: 'zh-Hans', targetLang: 'en' })
    })

    it('can be picked before there is a text', async () => {
        const { session, replies, state } = setup()
        await pass()
        session.setMode('summarize')
        session.setTargetLang('ja')
        expect(state()).toMatchObject({ mode: 'summarize', isLoading: false, choices: { to: 'ja' } })
        session.open(SENTENCE, { keepChoices: true })
        await pass()
        expect(replies[0].query.detectTo).toBe('ja')
        expect(replies[0].query.action.mode).toBe('summarize')
    })
})

describe('a word of the text', () => {
    it('is explained where it stands, and leads back to the whole text', async () => {
        const { session, replies, deps, state } = setup({ canSkipThinking: true })
        session.open(SENTENCE)
        await pass()
        session.setMode('analyze')
        await pass()
        replies[1].say('整句的解释')
        session.stop()
        session.explain('invisible')
        await pass()
        expect(replies[2].query).toMatchObject({
            text: SENTENCE,
            selectedWord: 'invisible',
            thinking: false,
            detectTo: 'zh-Hans',
        })
        expect(replies[2].query.action.mode).toBe('translate')
        replies[2].say('**invisible** 在这里指不显眼')
        replies[2].finish()
        await pass()
        expect(state()).toMatchObject({ word: 'invisible', mode: 'analyze', renderFormat: 'markdown' })
        expect(state().refinement).toBeUndefined()
        expect(deps.history.create.mock.calls[0][0]).toMatchObject({ text: 'invisible', renderFormat: 'markdown' })
        session.explain()
        await pass()
        expect(state().word).toBeUndefined()
        expect(replies[3].query.selectedWord).toBeUndefined()
        // Known by now.
        session.explain('invisible')
        expect(state()).toMatchObject({ word: 'invisible', isLoading: false })
        expect(replies).toHaveLength(4)
    })

    it('is explained in the language of the reader, whatever the text is in', async () => {
        const { session, replies, deps, state } = setup()
        deps.detectLang.mockResolvedValue('zh-Hans')
        session.open('我们下周灰度发布')
        await pass()
        expect(replies[0].query.detectTo).toBe('en')
        session.explain('灰度')
        await pass()
        expect(replies[1].query).toMatchObject({ detectFrom: 'zh-Hans', detectTo: 'zh-Hans' })
        expect(state().targetLang).toBe('zh-Hans')
    })

    it('goes away with a click on the mode the text is in', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        session.explain('best')
        await pass()
        session.setMode('translate')
        await pass()
        expect(state().word).toBeUndefined()
        expect(replies[2].query.selectedWord).toBeUndefined()
    })
})

describe('an earlier lookup', () => {
    it('comes back as it was, without a request', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        replies[0].say('译文')
        replies[0].finish()
        await pass()
        const before = state()
        session.setMode('analyze')
        await pass()
        expect(state().view).not.toBe(before.view)
        session.restore(before)
        await pass()
        expect(state()).toEqual(before)
        expect(replies).toHaveLength(2)
        session.retry()
        expect(state().view).toBe(before.view)
    })

    it('goes on if it was left too early', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        const before = state()
        session.open('Another one.')
        await pass()
        session.restore(before)
        await pass()
        expect(replies[2].query.text).toBe(SENTENCE)
        expect(state().view).toBe(before.view)
    })

    it('leaves nothing behind when cleared but the choices', async () => {
        const { session, replies, state } = setup()
        session.open(SENTENCE)
        await pass()
        session.setMode('analyze')
        session.setTargetLang('ja')
        await pass()
        session.clear()
        const last = replies[replies.length - 1]
        expect(last.query.signal.aborted).toBe(true)
        expect(state()).toMatchObject({
            source: '',
            text: '',
            mode: 'analyze',
            isLoading: false,
            choices: { to: 'ja' },
        })
        expect(state().targetLang).toBeUndefined()
    })
})

describe('the other window', () => {
    /** A lookup as it arrives there. */
    const sent = (state: LookupState): LookupState => JSON.parse(JSON.stringify(state))

    it('takes a finished answer along', async () => {
        const popup = setup()
        popup.session.open(SENTENCE)
        await pass()
        popup.replies[0].say('译文')
        popup.replies[0].finish()
        await pass()
        const full = setup()
        await pass()
        full.session.takeOver(sent(popup.state()))
        await pass()
        expect(full.replies).toHaveLength(0)
        expect(full.state()).toMatchObject({ text: '译文', provider: 'DeepSeek', model: 'deepseek-flash' })
        // Known here now, too.
        full.session.setMode('analyze')
        full.session.setMode('translate')
        expect(full.state()).toMatchObject({ text: '译文', isLoading: false })
    })

    it('asks for an unfinished answer itself', async () => {
        const popup = setup()
        popup.session.open(SENTENCE)
        await pass()
        popup.session.setTargetLang('ja')
        await pass()
        popup.replies[1].say('部分')
        const full = setup()
        full.session.takeOver(sent(popup.state()))
        await pass()
        expect(full.replies[0].query).toMatchObject({ text: SENTENCE, detectTo: 'ja' })
        expect(full.state()).toMatchObject({ text: '', isLoading: true })
    })

    it('goes on with the check of a quick answer', async () => {
        const popup = setup({ canSkipThinking: true })
        popup.session.open(SENTENCE)
        await pass()
        popup.replies[0].say('初稿')
        popup.replies[0].finish()
        await pass()
        expect(popup.state().refinement?.status).toBe('running')
        const full = setup({ canSkipThinking: true })
        await pass()
        full.session.takeOver(sent(popup.state()))
        await pass()
        expect(full.replies).toHaveLength(1)
        expect(full.replies[0].query.draft).toBe('初稿')
        expect(full.state()).toMatchObject({ text: '初稿', refinement: { status: 'running' } })
    })

    it('does not send a held text by itself, and keeps nothing of what was there', async () => {
        const popup = setup()
        popup.session.open('word '.repeat(2000))
        await pass()
        const full = setup({ canSkipThinking: true })
        full.session.open(SENTENCE)
        await pass()
        full.replies[0].say('译文')
        full.replies[0].finish()
        await pass()
        expect(full.replies).toHaveLength(2)
        full.replies[1].say('译文')
        full.replies[1].finish()
        await pass()
        expect(full.state().refinement?.status).toBe('confirmed')
        full.replies.length = 0
        full.session.takeOver(sent(popup.state()))
        await pass()
        expect(full.replies).toHaveLength(0)
        expect(full.state()).toMatchObject({ heldChars: 9999, text: '' })
        expect(full.state().refinement).toBeUndefined()
        expect(full.state().thinking).toBeUndefined()
        full.session.confirmLong()
        await pass()
        expect(full.replies).toHaveLength(1)
    })
})

describe('the history', () => {
    const item: HistoryItem = {
        text: SENTENCE,
        translatedText: '訳文',
        sourceLang: 'en',
        targetLang: 'ja',
        actionId: 1,
        actionMode: 'translate',
        provider: 'OpenAI',
        engineModel: 'gpt',
        favorite: false,
        createdAt: 0,
        updatedAt: 0,
    }

    it('brings an answer back that goes the same way when asked again', async () => {
        const { session, replies, actions, config, state } = setup()
        await pass()
        session.takeOver(lookupFromHistory(item, actions, config))
        await pass()
        expect(replies).toHaveLength(0)
        expect(state()).toMatchObject({ text: '訳文', mode: 'translate', provider: 'OpenAI', choices: { to: 'ja' } })
        session.retry()
        await pass()
        expect(replies[0].query.detectTo).toBe('ja')
    })

    it('leaves the direction open where it was the usual one', () => {
        const { actions, config } = setup()
        expect(lookupFromHistory({ ...item, targetLang: 'zh-Hans' }, actions, config).choices).toEqual({})
    })

    it('translates what an action made that is gone', () => {
        const { actions, config } = setup()
        const lookup = lookupFromHistory({ ...item, actionId: 99, actionMode: undefined }, actions, config)
        expect(lookup.mode).toBe('translate')
    })
})
