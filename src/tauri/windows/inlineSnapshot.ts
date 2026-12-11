export interface SnapshotIdentity {
    originalText?: string
    actionMode?: string
    runText?: string
    runMode?: string
}

export interface PopupExpectation {
    /** Text from the latest `change-text`, until a snapshot for it arrives. */
    pendingSource: string | null
    /** Mode the user just picked in the popup, until the translator applies it. */
    pendingMode: string | null
}

/**
 * - `ignore`: an older snapshot, sent before the translator saw the latest
 *   selection or mode switch; nothing in it applies.
 * - `pending`: the right source and mode, but `text` is still the previous
 *   result (the new run has not started yet); keep the skeleton up.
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
    const { originalText, actionMode, runText, runMode } = snapshot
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
    if (runText !== undefined && originalText !== undefined && !sameSource(runText, originalText)) {
        return 'pending'
    }
    if (runMode !== undefined && actionMode !== undefined && runMode !== actionMode) {
        return 'pending'
    }
    return 'show'
}
