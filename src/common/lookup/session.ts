import type { Action } from '../internal-services/db'
import type { IHistoryInternalService } from '../internal-services/history'
import type { IVocabularyInternalService } from '../internal-services/vocabulary'
import type { LangCode } from '../lang'
import type { TranslateMode, TranslateQuery } from '../translate'
import type { ISettings } from '../types'
import { beginPerfTrace, finishPerfTrace } from '../perf'
import { guessLang, isWord, needsDetection, targetLangFor } from './direction'
import { tidyEntry } from './entry'
import { classifyInlineError } from './errors'
import { countChars, isLongText } from './longText'
import { renderFormatOf } from './renderFormat'
import { type LookupResult, ResultCache, sameSource } from './results'
import { judgeRefinement } from './versions'

export interface LookupError {
    message: string
    /** The HTTP status of the failed request, when there was one. */
    status?: number
}

/**
 * The second, thinking pass over a quick answer.
 *
 * - `running`: the model is checking the draft on screen.
 * - `confirmed`: it found nothing to correct.
 * - `applied`: the corrected version replaced the draft.
 * - `offered`: it is ready, but reads like another text (or the draft is
 *   already in use), so the reader decides.
 * - `failed`: the check did not finish; the draft stands.
 */
export interface Refinement {
    status: 'running' | 'confirmed' | 'applied' | 'offered' | 'failed'
    draft: string
    refined?: string
    showing: 'draft' | 'refined'
}

/** What the user picked instead of leaving it to the text and the settings. */
export interface LanguageChoices {
    /** Corrects the detector, for this text only. */
    from?: LangCode
    to?: LangCode
}

/**
 * Everything a window shows about one lookup. It is plain data: the full
 * window goes back to an earlier lookup, and the two windows hand one over
 * to each other, by restoring its state.
 */
export interface LookupState {
    /** Which lookup this is: another text, mode or language is another one, a retry is not. */
    view: number
    source: string
    /** The answer explains this word of the text, as it is used there. */
    word?: string
    /** A built-in action's mode, or a custom action's id. */
    mode: string
    sourceLang?: LangCode
    targetLang?: LangCode
    choices: LanguageChoices
    provider: string
    model?: string
    /** `renderFormatOf` the action: only 'markdown' is rendered as Markdown. */
    renderFormat?: string
    text: string
    /** A dictionary entry for a single word. */
    isWordMode: boolean
    /** The answer is on its way or still coming in. */
    isLoading: boolean
    /** The user stopped the answer; what is on screen is a part of it. */
    isStopped: boolean
    /** The model stopped at its length limit. */
    isCut: boolean
    error?: LookupError
    /** The model's reasoning, timed by the wall clock. */
    thinking?: { startedAt: number; endedAt?: number; text: string }
    refinement?: Refinement
    /** A long selection, waiting for the user before it is sent. */
    heldChars?: number
    /** When the one automatic retry after a rate limit starts. */
    retryAt?: number
    /** Word mode: the word is in the vocabulary. */
    isCollected: boolean
}

export interface LookupDeps {
    getSettings(): Promise<ISettings>
    getActions(): Promise<Action[]>
    getModel(action: Action, settings: ISettings): Promise<string>
    /** Thinking is on for this action, and its model can also answer without. */
    canSkipThinking(action: Action, settings: ISettings): Promise<boolean>
    detectLang(text: string): Promise<LangCode>
    translate(query: TranslateQuery): Promise<void>
    history: Pick<IHistoryInternalService, 'create' | 'update'>
    vocabulary: Pick<IVocabularyInternalService, 'getItem' | 'putItem' | 'deleteItem'>
    /** The reader has text selected in the popup right now. */
    isReaderBusy?(): boolean
}

/** What the settings and actions say, read once per lookup. */
interface Context {
    settings: ISettings
    actions: Action[]
}

interface Run {
    source: string
    word?: string
    mode: string
    /** Nobody chose the mode: the default one applies, whatever it is by now. */
    isDefaultMode: boolean
    controller: AbortController
    /** Ask again even if the answer is known. */
    fresh: boolean
    /** The user means to send it, however long it is. */
    confirmed: boolean
}

export interface OpenOptions {
    /** The user works through one text after another: mode and target language stay. */
    keepChoices?: boolean
    mode?: string
    /** Typed or pasted on purpose: no question about its length. */
    confirmed?: boolean
}

interface Plan extends Context {
    action: Action
    from: LangCode
    to: LangCode
    key: string
}

interface Answer {
    text: string
    isWordMode: boolean
    /** The model reasoned before it answered. */
    isThoughtOut: boolean
    reason: string
    error?: LookupError
}

/** Streamed text reaches the screen at once, then at most this often. */
const TEXT_INTERVAL_MS = 50
const REASONING_INTERVAL_MS = 150
/** Finish reasons that mean "complete"; the other engines' names for it included. */
const COMPLETE = ['stop', 'eos', 'end_turn', 'STOP']
const CUT = ['length', 'max_tokens']

export const BLANK = {
    word: undefined,
    provider: '',
    model: undefined,
    renderFormat: undefined,
    text: '',
    isWordMode: false,
    isLoading: false,
    isStopped: false,
    isCut: false,
    error: undefined,
    thinking: undefined,
    refinement: undefined,
    heldChars: undefined,
    retryAt: undefined,
    isCollected: false,
} satisfies Partial<LookupState>

/** Calls `apply` at once, then at most every `interval` ms, ending with the latest value. */
function paced<T>(apply: (value: T) => void, interval: number) {
    let timer: ReturnType<typeof setTimeout> | undefined
    let waiting: { value: T } | undefined
    const tick = () => {
        timer = undefined
        if (!waiting) return
        const { value } = waiting
        waiting = undefined
        timer = setTimeout(tick, interval)
        apply(value)
    }
    return {
        push(value: T) {
            waiting = { value }
            if (timer === undefined) tick()
        },
        /** Shows what is still waiting, or drops it. */
        end(show: boolean) {
            clearTimeout(timer)
            timer = undefined
            const last = waiting
            waiting = undefined
            if (show && last) apply(last.value)
        },
    }
}

/** An explanation comes with lists and emphasis, whatever the action asks for. */
function formatOf({ word }: Run, action: Action) {
    return word === undefined ? renderFormatOf(action) : 'markdown'
}

/** The action to fall back on when the database has none for a mode. */
export function builtinAction(mode: string): Action {
    const now = Date.now().toString()
    return { idx: 0, name: mode, mode: mode as TranslateMode, createdAt: now, updatedAt: now }
}

/**
 * One window's lookups: takes a text, decides the direction, asks the model,
 * and keeps the state the window shows. It knows nothing about windows or
 * React; `subscribe` and `getState` plug into `useSyncExternalStore`.
 *
 * With thinking on, the first answer is asked for without it, so it starts
 * at once; the thinking model then checks that draft (`Refinement`).
 */
export class LookupSession {
    private state: LookupState = { ...BLANK, view: 0, source: '', mode: 'translate', choices: {} }
    private views = 0
    private readonly listeners = new Set<() => void>()
    private readonly cache = new ResultCache()
    /** What the cached answers were made with; other settings void them. */
    private cacheContext = ''
    private context?: Context
    private loading?: Promise<Context>
    private defaultMode = 'translate'
    private run?: Run
    /** The text the target language was picked for. */
    private pickedFor = ''
    /** The language of the text, once something settled it. */
    private known?: { source: string; lang: LangCode }
    private isOpen = false
    /** The reader copied or pasted the answer: it no longer changes by itself. */
    private isUsed = false
    private retryTimer?: ReturnType<typeof setTimeout>
    private readonly autoRetried = new Set<string>()
    /** Models that turned out to refuse a request without thinking. */
    private readonly alwaysThinking = new Set<string>()
    private historyEntry?: { key: string; id: Promise<number | undefined> }

    constructor(private readonly deps: LookupDeps) {
        this.loadContext()
            .then(() => {
                if (!this.state.source) this.set({ mode: this.defaultMode })
            })
            .catch(() => undefined)
    }

    getState = (): LookupState => this.state

    subscribe = (listener: () => void) => {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    // ---- What the user does ----

    /** A new text, in the default mode and direction unless told otherwise. */
    open(source: string, { keepChoices = false, mode: wanted, confirmed }: OpenOptions = {}) {
        const { state } = this
        const mode = wanted ?? (keepChoices ? state.mode : this.defaultMode)
        const isSameText = sameSource(source, state.source)
        this.isOpen = true
        if (!isSameText) this.autoRetried.clear()
        // Reopened on an answer that is still coming in: let it.
        const isSame = isSameText && mode === state.mode && !state.word
        if (isSame && state.isLoading && (keepChoices || !state.choices.to)) return
        this.context = undefined
        const { from, to } = state.choices
        this.start(source, mode, {
            isDefaultMode: !keepChoices && !wanted,
            confirmed,
            choices: keepChoices ? { from: isSameText ? from : undefined, to } : {},
        })
    }

    /** Back to a window without a text. */
    clear() {
        this.end()
        const { to } = this.state.choices
        this.set({ ...BLANK, source: '', sourceLang: undefined, targetLang: undefined, choices: { to } })
    }

    setMode(mode: string) {
        const { source, mode: current, word } = this.state
        if (mode !== current || word) this.start(source, mode)
    }

    /** `undefined`: whatever suits the text. */
    setTargetLang(to?: LangCode) {
        const { source, mode, word, targetLang } = this.state
        const choices = { ...this.state.choices, to }
        if (to === this.state.choices.to) return
        this.pickedFor = source
        // Already going that way: only remember it.
        if (to && to === targetLang) this.set({ choices })
        else this.start(source, mode, { word, choices })
    }

    /** Overrules the detector for this text; `undefined` asks it again. */
    setSourceLang(from?: LangCode) {
        const { source, mode, word, sourceLang } = this.state
        const choices = { ...this.state.choices, from }
        if (from === this.state.choices.from) return
        this.known = from && { source, lang: from }
        if (from && from === sourceLang) this.set({ choices })
        else this.start(source, mode, { word, choices })
    }

    /** Translates the answer back. */
    swap() {
        const { text, mode, isWordMode, isLoading, sourceLang, targetLang } = this.state
        if (!text.trim() || isWordMode || isLoading || !sourceLang || !targetLang) return
        this.known = { source: text, lang: targetLang }
        this.pickedFor = text
        this.start(text, mode, { choices: { to: sourceLang } })
    }

    /** Explains a word of the text as it is used there; without one, back to the whole text. */
    explain(word?: string) {
        const { source, mode, word: current } = this.state
        if (word !== current) this.start(source, mode, { word })
    }

    retry() {
        const { source, mode, word } = this.state
        this.start(source, mode, { word, fresh: true, confirmed: true })
    }

    /** Sends a long selection that was held back. */
    confirmLong() {
        const { source, mode, word } = this.state
        this.start(source, mode, { word, confirmed: true })
    }

    /** The settings or the actions changed: has them ready for the next run. */
    refresh() {
        this.context = undefined
        this.loadContext().catch(() => undefined)
    }

    /** Stops the answer and keeps what is there. */
    stop() {
        if (!this.state.isLoading) return
        this.end()
        this.set({ isLoading: false, isStopped: true, thinking: this.endedThinking() })
    }

    cancelRetry() {
        clearTimeout(this.retryTimer)
        this.retryTimer = undefined
        if (this.state.retryAt !== undefined) this.set({ retryAt: undefined })
    }

    /** Switches between the quick answer and the checked one. */
    showVersion(version: 'draft' | 'refined') {
        const { refinement } = this.state
        if (!refinement?.refined || refinement.showing === version) return
        const status = version === 'refined' && refinement.status === 'offered' ? 'applied' : refinement.status
        this.set({
            text: version === 'draft' ? refinement.draft : refinement.refined,
            refinement: { ...refinement, status, showing: version },
        })
    }

    /** The reader took the answer (copied it, pasted it over the source). */
    markUsed() {
        this.isUsed = true
    }

    async toggleCollected() {
        const { source, text, isWordMode, isCollected } = this.state
        const word = source.trim()
        if (!isWordMode || !word) return
        this.set({ isCollected: !isCollected })
        try {
            if (isCollected) await this.deps.vocabulary.deleteItem(word)
            else await this.collect(word, text)
        } catch (error) {
            console.error('Failed to update the vocabulary', error)
            if (this.state.source === source) this.set({ isCollected })
        }
    }

    /**
     * The popup closed. The answer still finishes (it is paid for, and the
     * history keeps it); a check nobody waits for does not.
     */
    close() {
        this.isOpen = false
        this.cancelRetry()
        if (this.state.refinement?.status === 'running') {
            this.end()
            this.set({ refinement: undefined, thinking: undefined })
        }
    }

    // ---- Lookups from before, and from elsewhere ----

    /** Shows a lookup as it was. One that was cut short goes on where it can. */
    restore(state: LookupState) {
        const { source, mode, word, sourceLang, targetLang, choices } = state
        this.end()
        this.isOpen = true
        this.isUsed = false
        this.pickedFor = choices.to === targetLang ? source : ''
        if (sourceLang) this.known = { source, lang: sourceLang }
        // What a state from the other window does not have is not even named in it.
        this.set({ ...BLANK, sourceLang: undefined, targetLang: undefined, ...state, retryAt: undefined })
        if (state.isLoading || state.refinement?.status === 'running') this.start(source, mode, { word, choices })
    }

    /** Shows a lookup from the other window or the history: a new one here. */
    takeOver(state: LookupState) {
        const { source, mode, targetLang, word, text, error, thinking, refinement } = state
        const isAnswered = Boolean(text) && !error && !state.isLoading && !state.isStopped
        if (isAnswered && targetLang) {
            const { status } = refinement ?? {}
            this.cache.put(ResultCache.key(source, mode, targetLang, word), {
                text,
                isWordMode: state.isWordMode,
                model: state.model,
                isCut: state.isCut,
                thinking:
                    thinking?.endedAt === undefined
                        ? undefined
                        : { ms: thinking.endedAt - thinking.startedAt, text: thinking.text },
                refinement:
                    refinement?.refined && (status === 'confirmed' || status === 'applied' || status === 'offered')
                        ? { verdict: status, draft: refinement.draft, refined: refinement.refined }
                        : undefined,
            })
        }
        this.refresh()
        this.restore({ ...state, view: ++this.views })
    }

    // ---- One run ----

    private set(patch: Partial<LookupState>) {
        this.state = { ...this.state, ...patch }
        this.listeners.forEach((listener) => listener())
    }

    /** Aborts whatever is under way. */
    private end() {
        this.run?.controller.abort()
        this.run = undefined
        clearTimeout(this.retryTimer)
        this.retryTimer = undefined
    }

    private start(
        source: string,
        mode: string,
        {
            word,
            choices = this.state.choices,
            fresh = false,
            confirmed = false,
            isDefaultMode = false,
        }: Partial<Run> & { choices?: LanguageChoices } = {}
    ) {
        this.end()
        // Nothing to look up yet; the choices count for what comes.
        if (!source.trim()) {
            this.set({ mode, choices })
            return
        }
        const run: Run = { source, word, mode, fresh, confirmed, isDefaultMode, controller: new AbortController() }
        this.run = run
        this.isUsed = false
        const { state } = this
        const isSameText = sameSource(source, state.source)
        const isSameView =
            isSameText &&
            mode === state.mode &&
            word === state.word &&
            choices.from === state.choices.from &&
            choices.to === state.choices.to
        this.set({
            ...BLANK,
            view: isSameView ? state.view : ++this.views,
            source,
            word,
            mode,
            choices,
            sourceLang: this.knownLang(source) ?? (isSameText ? state.sourceLang : undefined),
            targetLang: isSameText ? state.targetLang : undefined,
            isLoading: true,
        })
        // An answer that is already known shows at once, without a frame of skeleton.
        const lang = this.knownLang(source)
        if (this.context && lang) {
            const plan = this.plan(run, this.context, lang)
            const known = fresh ? undefined : this.cache.get(plan.key)
            if (known) {
                this.showKnown(run, plan, known)
                return
            }
        }
        this.answer(run).catch((error: Error | undefined) => {
            if (run !== this.run) return
            this.set({ isLoading: false, error: { message: String(error?.message ?? error) } })
        })
    }

    private async loadContext(): Promise<Context> {
        const loading = this.readContext()
        this.loading = loading
        const context = await loading
        // Read again in the meantime: that one counts.
        if (this.loading === loading) this.context = context
        return context
    }

    private async readContext(): Promise<Context> {
        const [settings, actions] = await Promise.all([this.deps.getSettings(), this.deps.getActions()])
        const defaultMode = settings.defaultTranslateMode as string | undefined
        this.defaultMode = defaultMode && defaultMode !== 'nop' ? defaultMode : 'translate'
        // Other answers are to be expected from other settings - but not from
        // another window width.
        const cacheContext = JSON.stringify([{ ...settings, inlineLookupWidth: undefined }, actions])
        if (cacheContext !== this.cacheContext) {
            this.cacheContext = cacheContext
            this.cache.clear()
        }
        return { settings, actions }
    }

    private actionFor(mode: string, actions: Action[]): Action {
        return actions.find((it) => it.mode === mode || String(it.id) === mode) ?? builtinAction(mode)
    }

    private knownLang(source: string) {
        return this.known && sameSource(this.known.source, source) ? this.known.lang : undefined
    }

    /** The target language was picked for an earlier text, and kept for this one. */
    private get isCarried() {
        return !sameSource(this.pickedFor, this.state.source)
    }

    private plan(run: Run, context: Context, from: LangCode): Plan {
        const { source, word } = run
        // The translate action knows how to explain a word; like any
        // explanation, it is written in the reader's language.
        const [mode, direction] = word === undefined ? [run.mode, run.mode] : ['translate', 'analyze']
        const to = targetLangFor(direction, from, this.state.choices.to, context.settings, this.isCarried)
        return {
            ...context,
            action: this.actionFor(mode, context.actions),
            from,
            to,
            key: ResultCache.key(source, mode, to, word),
        }
    }

    /** The language to name in the request, waiting for a detector only if it matters. */
    private async resolveLanguage({ source, mode, word }: Run, settings: ISettings): Promise<LangCode> {
        const known = this.knownLang(source)
        if (known) return known
        const detected = this.deps.detectLang(source).then((lang) => {
            if (this.state.source === source) {
                this.known = { source, lang }
                this.set({ sourceLang: lang })
            }
            return lang
        })
        const { to } = this.state.choices
        // The prompt for a word names the language it comes from.
        if (word !== undefined || needsDetection(source, mode, to, settings, this.isCarried)) return detected
        detected.catch(() => undefined)
        return guessLang(source)
    }

    private async answer(run: Run): Promise<void> {
        const { source } = run
        const isCurrent = () => run === this.run
        const trace = beginPerfTrace('popup', { mode: run.mode, chars: source.length })
        const finish = (reason: string) => {
            finishPerfTrace(reason, { trace })
        }

        const context = this.context ?? (await this.loadContext())
        if (!isCurrent()) return finish('superseded')
        if (run.isDefaultMode && run.mode !== this.defaultMode) {
            run.mode = this.defaultMode
            this.set({ mode: run.mode })
        }
        const { settings } = context
        const from = await this.resolveLanguage(run, settings)
        if (!isCurrent()) return finish('superseded')
        const plan = this.plan(run, context, from)
        const { action } = plan
        const provider = action.provider ?? settings.provider
        this.set({ targetLang: plan.to, provider, renderFormat: formatOf(run, action) })

        const known = run.fresh ? undefined : this.cache.get(plan.key)
        if (known) {
            this.showKnown(run, plan, known)
            return finish('known')
        }
        if (!run.confirmed && isLongText(source)) {
            this.run = undefined
            this.set({ isLoading: false, heldChars: countChars(source.trim()) })
            return finish('held')
        }

        const model = await this.deps.getModel(action, settings).catch(() => '')
        // An entry or an explanation is quick to read and quick to ask again.
        const isEntry = run.word !== undefined || (action.mode === 'translate' && isWord(source, from))
        const isDraft = await this.wantsDraft(plan, `${provider}/${model}`)
        if (!isCurrent()) return finish('superseded')
        this.set({ model })

        const text = paced(
            (partial: Answer) => this.set({ text: partial.text, isWordMode: partial.isWordMode }),
            TEXT_INTERVAL_MS
        )
        const reasoning = paced((content: string) => {
            const { thinking } = this.state
            if (thinking) this.set({ thinking: { ...thinking, text: content } })
        }, REASONING_INTERVAL_MS)
        const answer = await this.ask(
            run,
            plan,
            { thinking: isDraft ? false : undefined },
            {
                onText: (partial) => {
                    if (this.state.thinking && !this.state.thinking.endedAt) {
                        this.set({ thinking: this.endedThinking() })
                    }
                    text.push(partial)
                },
                onReasoning: (content) => {
                    if (!this.state.thinking) this.set({ thinking: { startedAt: Date.now(), text: '' } })
                    reasoning.push(content)
                },
            }
        )
        text.end(false)
        reasoning.end(isCurrent())
        finish(answer.error ? 'error' : answer.reason)
        if (!isCurrent()) return

        // This model thinks whatever it is told, or refuses to go without.
        const isRefused = answer.error?.status === 400 && !answer.text
        if (isDraft && (isRefused || answer.isThoughtOut)) this.alwaysThinking.add(`${provider}/${model}`)
        if (isDraft && isRefused) return this.answer(run)
        if (answer.error) {
            this.fail(run, answer)
            return
        }
        const { thinking } = this.state
        const result: LookupResult = {
            text: answer.text,
            isWordMode: answer.isWordMode,
            model,
            isCut: CUT.includes(answer.reason),
            thinking: thinking && {
                ms: (thinking.endedAt ?? Date.now()) - thinking.startedAt,
                text: thinking.text,
            },
        }
        this.cache.put(plan.key, result)
        this.set({
            isLoading: false,
            text: result.text,
            isWordMode: result.isWordMode,
            isCut: Boolean(result.isCut),
            thinking: this.endedThinking(),
        })
        void this.keepHistory(run, plan, result, model)
        if (result.isWordMode) void this.meetWord(run, plan, result.text)
        if (isDraft && !isEntry && !result.isCut && !answer.isThoughtOut) await this.refine(run, plan, result, model)
    }

    /** Whether to answer without thinking first, and have the thinking model check it. */
    private async wantsDraft({ action, settings }: Plan, model: string): Promise<boolean> {
        if (settings.draftFirst === false || this.alwaysThinking.has(model)) return false
        return await this.deps.canSkipThinking(action, settings).catch(() => false)
    }

    /** Sends one request and gathers its answer; an abort resolves, too. */
    private async ask(
        run: Run,
        { action, from, to }: Plan,
        options: { thinking?: boolean; draft?: string },
        on: { onText?: (answer: Answer) => void; onReasoning?: (content: string) => void }
    ): Promise<Answer> {
        const { signal } = run.controller
        const answer: Answer = { text: '', isWordMode: false, isThoughtOut: false, reason: 'closed' }
        let status: number | undefined
        let raw = ''
        let reasoning = ''
        await new Promise<void>((resolve) => {
            const settle = (reason: string) => {
                answer.reason = reason
                resolve()
            }
            const fail = (message: string) => {
                answer.error = { message, status }
            }
            this.deps
                .translate({
                    ...options,
                    action,
                    signal,
                    text: run.source,
                    selectedWord: run.word,
                    detectFrom: from,
                    detectTo: to,
                    onStatusCode: (code) => {
                        if (code >= 400) status = code
                    },
                    onReasoning: (content) => {
                        if (signal.aborted || !content || answer.text) return
                        answer.isThoughtOut = true
                        reasoning += content
                        on.onReasoning?.(reasoning)
                    },
                    onMessage: async ({ content, isWordMode, isFullText }) => {
                        if (signal.aborted || !content) return
                        raw = isFullText ? content : raw + content
                        answer.isWordMode = isWordMode && !run.word
                        answer.text = answer.isWordMode ? tidyEntry(raw) : raw
                        on.onText?.({ ...answer })
                    },
                    onFinish: settle,
                    onError: fail,
                })
                .then(
                    () => settle(answer.reason),
                    (error: Error | undefined) => {
                        if (!signal.aborted) fail(String(error?.message ?? error))
                        settle(signal.aborted ? 'aborted' : 'error')
                    }
                )
        })
        if (answer.error || signal.aborted) return answer
        if (![...COMPLETE, ...CUT, 'closed'].includes(answer.reason)) {
            answer.error = { message: `finish_reason: ${answer.reason}`, status }
        } else if (!answer.text.trim()) {
            answer.error = { message: 'The model returned an empty answer', status }
        }
        return answer
    }

    private endedThinking() {
        const { thinking } = this.state
        return thinking && { ...thinking, endedAt: thinking.endedAt ?? Date.now() }
    }

    private fail(run: Run, { text, isWordMode, error }: Answer) {
        this.run = undefined
        this.set({ isLoading: false, text, isWordMode, error, thinking: this.endedThinking() })
        if (!error || text || !this.isOpen) return
        const online = typeof navigator === 'undefined' || navigator.onLine !== false
        const { kind, retryAfterSec } = classifyInlineError(error.message, { status: error.status, online })
        const key = `${run.mode}\u0000${run.source}`
        if (kind !== 'rate' || !retryAfterSec || this.autoRetried.has(key)) return
        this.autoRetried.add(key)
        this.set({ retryAt: Date.now() + retryAfterSec * 1000 })
        this.retryTimer = setTimeout(() => this.retry(), retryAfterSec * 1000)
    }

    private showKnown(run: Run, plan: Plan, result: LookupResult) {
        const { action, settings, to } = plan
        const { refinement, thinking } = result
        this.set({
            targetLang: to,
            provider: action.provider ?? settings.provider,
            model: result.model,
            renderFormat: formatOf(run, action),
            isLoading: false,
            text: result.text,
            isWordMode: result.isWordMode,
            isCut: Boolean(result.isCut),
            thinking: thinking && { startedAt: 0, endedAt: thinking.ms, text: thinking.text },
            refinement: refinement && {
                status: refinement.verdict,
                draft: refinement.draft,
                refined: refinement.refined,
                showing: result.text === refinement.draft ? 'draft' : 'refined',
            },
        })
        if (result.isWordMode) {
            void this.meetWord(run, plan, result.text)
            return
        }
        // The popup closed before the check was done; there is time now.
        if (refinement || result.isCut || run.word) return
        void (async () => {
            const provider = action.provider ?? settings.provider
            const model = await this.deps.getModel(action, settings).catch(() => '')
            const isDraft = !thinking && (await this.wantsDraft(plan, `${provider}/${model}`))
            if (run === this.run && isDraft) await this.refine(run, plan, result, model)
        })()
    }

    // ---- The second pass ----

    private async refine(run: Run, plan: Plan, result: LookupResult, model: string) {
        if (!this.isOpen || run !== this.run) return
        const draft = result.text
        const startedAt = Date.now()
        this.set({
            thinking: { startedAt, text: '' },
            refinement: { status: 'running', draft, showing: 'draft' },
        })
        const trace = beginPerfTrace('refine', { mode: run.mode, chars: run.source.length })
        const reasoning = paced((text: string) => this.set({ thinking: { startedAt, text } }), REASONING_INTERVAL_MS)
        const answer = await this.ask(run, plan, { draft }, { onReasoning: reasoning.push })
        finishPerfTrace(answer.error ? 'error' : answer.reason, { trace })
        reasoning.end(run === this.run)
        if (run !== this.run) return

        const thinking = this.endedThinking()
        if (answer.error || CUT.includes(answer.reason)) {
            console.warn('The check of the quick answer failed', answer.error?.message ?? answer.reason)
            this.set({ thinking, refinement: { status: 'failed', draft, showing: 'draft' } })
            return
        }
        const refined = answer.text.replace(/^\s*<draft>|<\/draft>\s*$/g, '').trim()
        const verdict = judgeRefinement(draft, refined)
        // An answer that is in use does not change under the reader's hands.
        const isBusy = this.isUsed || Boolean(this.deps.isReaderBusy?.())
        const status = verdict === 'applied' && isBusy ? 'offered' : verdict
        const text = status === 'applied' ? refined : draft
        this.set({
            thinking,
            text,
            refinement: { status, draft, refined, showing: status === 'applied' ? 'refined' : 'draft' },
        })
        this.cache.put(plan.key, {
            ...result,
            text,
            thinking: { ms: Date.now() - startedAt, text: thinking?.text ?? '' },
            refinement: { verdict: status, draft, refined },
        })
        if (status === 'applied') void this.keepHistory(run, plan, { ...result, text }, model)
    }

    // ---- What outlives the popup ----

    private async keepHistory(
        run: Run,
        { action, settings, from, to, key }: Plan,
        { text, isWordMode }: LookupResult,
        engineModel: string
    ) {
        const { sourceLang } = this.state
        try {
            if (this.historyEntry?.key === key) {
                const id = await this.historyEntry.id
                if (id !== undefined) await this.deps.history.update(id, { translatedText: text })
                return
            }
            const created = this.deps.history.create({
                text: run.word ?? run.source,
                translatedText: text,
                sourceLang: sourceLang ?? from,
                targetLang: to,
                actionId: action.id,
                actionName: action.name,
                actionMode: action.mode,
                provider: action.provider ?? settings.provider,
                engineModel,
                wordMode: isWordMode,
                renderFormat: formatOf(run, action),
            })
            this.historyEntry = { key, id: created.then((item) => item.id) }
            await this.historyEntry.id
        } catch (error) {
            console.error('Failed to keep the lookup in the history', error)
        }
    }

    /** Counts another look at a collected word, or collects it if the user wants all of them. */
    private async meetWord(run: Run, { settings }: Plan, entry: string) {
        const word = run.source.trim()
        try {
            const item = await this.deps.vocabulary.getItem(word)
            if (item) await this.deps.vocabulary.putItem({ ...item, reviewCount: item.reviewCount + 1 })
            else if (settings.autoCollect) await this.collect(word, entry)
            if (run === this.run && (item || settings.autoCollect)) this.set({ isCollected: true })
        } catch (error) {
            console.error('Failed to read the vocabulary', error)
        }
    }

    private async collect(word: string, entry: string) {
        const now = Date.now().toString()
        await this.deps.vocabulary.putItem({
            word,
            reviewCount: 1,
            // The entry without its first line, which is the word itself.
            description: entry.slice(word.length + 1),
            updatedAt: now,
            createdAt: now,
        })
    }
}
