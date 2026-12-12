import { describe, expect, it } from 'vitest'
import { classifyInlineError, parseRetryAfterSec } from '../inlineErrors'

describe('classifyInlineError', () => {
    it('sends key problems to the settings', () => {
        expect(classifyInlineError('Incorrect API key provided: sk-***').kind).toBe('auth')
        expect(classifyInlineError('Request failed', { status: 401 }).kind).toBe('auth')
        expect(classifyInlineError('HTTP 403 Forbidden').action).toBe('settings')
    })

    it('recognises an empty balance, even when it comes as a 429', () => {
        expect(classifyInlineError('You exceeded your current quota', { status: 429 }).kind).toBe('quota')
        expect(classifyInlineError('Insufficient Balance').kind).toBe('quota')
        expect(classifyInlineError('账户余额不足').kind).toBe('quota')
        expect(classifyInlineError('x', { status: 402 }).action).toBe('settings')
    })

    it('waits before retrying a rate limit', () => {
        const info = classifyInlineError('Rate limit reached. Please try again in 7s.', { status: 429 })
        expect(info.kind).toBe('rate')
        expect(info.action).toBe('retry')
        expect(info.retryAfterSec).toBe(7)
        expect(classifyInlineError('429 Too Many Requests').retryAfterSec).toBe(10)
    })

    it('tells server failures, timeouts and network problems apart', () => {
        expect(classifyInlineError('502 Bad Gateway').kind).toBe('server')
        expect(classifyInlineError('Overloaded', { status: 529 }).kind).toBe('server')
        expect(classifyInlineError('x', { status: 503 }).kind).toBe('server')
        expect(classifyInlineError('The operation timed out').kind).toBe('timeout')
        expect(classifyInlineError('TypeError: Failed to fetch').kind).toBe('network')
        expect(classifyInlineError('error sending request for url').kind).toBe('network')
        expect(classifyInlineError('whatever', { online: false }).title).toBe('网络已断开')
    })

    it('reports content filtering and falls back to a generic failure', () => {
        expect(classifyInlineError('Translate failed, finish_reason: content_filter').kind).toBe('filter')
        const unknown = classifyInlineError('Translate failed, finish_reason: error')
        expect(unknown.kind).toBe('unknown')
        expect(unknown.action).toBe('retry')
    })
})

describe('parseRetryAfterSec', () => {
    it('reads seconds and milliseconds, within bounds', () => {
        expect(parseRetryAfterSec('Please retry after 20 seconds')).toBe(20)
        expect(parseRetryAfterSec('try again in 1500ms')).toBe(3)
        expect(parseRetryAfterSec('try again in 6.2s')).toBe(7)
        expect(parseRetryAfterSec('retry in 600 s')).toBe(60)
        expect(parseRetryAfterSec('slow down')).toBeUndefined()
    })
})
