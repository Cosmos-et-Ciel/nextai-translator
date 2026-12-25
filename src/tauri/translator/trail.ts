import type { LookupSession, LookupState } from '../../common/lookup/session'

/** How many lookups the way back goes. */
const LIMIT = 50

export interface TrailEnds {
    canGoBack: boolean
    canGoForward: boolean
}

/** Whether they ask the same: a lookup that has been to the popup and back is no other one. */
function isSameLookup(a: LookupState, b: LookupState) {
    return a.source === b.source && a.mode === b.mode && a.word === b.word && a.targetLang === b.targetLang
}

/** The lookups of a window in the order they were made, to go back and forth between as in a browser. */
export class LookupTrail {
    private states: LookupState[] = []
    private at = -1
    private ends: TrailEnds = { canGoBack: false, canGoForward: false }
    private readonly listeners = new Set<() => void>()

    constructor(private readonly session: Pick<LookupSession, 'getState' | 'subscribe' | 'restore'>) {
        session.subscribe(() => this.follow())
    }

    getEnds = () => this.ends

    subscribe = (listener: () => void) => {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    go(step: -1 | 1) {
        // From an emptied window, back is to the lookup that was there.
        const at = this.isAway ? this.at : this.at + step
        const state = this.states[at]
        if (!state || (this.isAway && step > 0)) return
        this.at = at
        this.session.restore(state)
    }

    private get isAway() {
        return !this.session.getState().source
    }

    private follow() {
        const state = this.session.getState()
        const last = this.states[this.at]
        if (state.source && last && (last.view === state.view || isSameLookup(last, state))) {
            this.states[this.at] = state
        } else if (state.source) {
            this.states = [...this.states.slice(0, this.at + 1), state].slice(-LIMIT)
            this.at = this.states.length - 1
        }
        const canGoBack = this.isAway ? this.at >= 0 : this.at > 0
        const canGoForward = !this.isAway && this.at < this.states.length - 1
        if (canGoBack === this.ends.canGoBack && canGoForward === this.ends.canGoForward) return
        this.ends = { canGoBack, canGoForward }
        this.listeners.forEach((listener) => listener())
    }
}
