export interface SnapshotIdentity {
    originalText?: string
    actionMode?: string
    targetLang?: string
    runText?: string
    runMode?: string
    runTarget?: string
}

export interface PopupExpectation {
    /** Text from the latest `change-text`, until a snapshot for it arrives. */
    pendingSource: string | null
    /** Mode the user just picked in the popup, until the translator applies it. */
    pendingMode: string | null
    /** Target language the user just picked in the popup, until the translator applies it. */
    pendingTarget?: string | null
}

/**
 * - `ignore`: an older snapshot, sent before the translator saw the latest
 *   selection, mode switch or target language; nothing in it applies.
 * - `pending`: the right source, mode and target, but `text` is still the
 *   previous result (the new run has not started yet); keep the skeleton up.
 * - `show`: the result belongs to what the popup displays.
 */
export type SnapshotVerdict = 'ignore' | 'pending' | 'show'

export function normalizeSource(text: string): string {
    return text.replace(/\r\n?/g, '\n').trim()
}

export function sameSource(a: string, b: string): boolean {
    return normalizeSource(a) === normalizeSource(b)
}

export function acceptSnapshot(snapshot: SnapshotIdentity, expectation: PopupExpectation): SnapshotVerdict {
    const { originalText, actionMode, targetLang, runText, runMode, runTarget } = snapshot
    if (
        expectation.pendingSource !== null &&
        originalText !== undefined &&
        !sameSource(originalText, expectation.pendingSource)
    ) {
        return 'ignore'
    }
    if (expectation.pendingMode !== null && actionMode !== undefined && actionMode !== expectation.pendingMode) {
        return 'ignore'
    }
    const pendingTarget = expectation.pendingTarget ?? null
    if (pendingTarget !== null && targetLang !== undefined && targetLang !== pendingTarget) {
        return 'ignore'
    }
    if (runText !== undefined && originalText !== undefined && !sameSource(runText, originalText)) {
        return 'pending'
    }
    if (runMode !== undefined && actionMode !== undefined && runMode !== actionMode) {
        return 'pending'
    }
    if (runTarget !== undefined && targetLang !== undefined && runTarget !== targetLang) {
        return 'pending'
    }
    return 'show'
}
