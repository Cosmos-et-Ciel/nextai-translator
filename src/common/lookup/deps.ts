import type { Action } from '../internal-services/db'
import type { ISettings } from '../types'
import type { LookupDeps } from './session'
import { getEngine } from '../engines'
import { detectLang } from '../lang'
import { actionService } from '../services/action'
import { historyService } from '../services/history'
import { vocabularyService } from '../services/vocabulary'
import { isThinkingOn, translate } from '../translate'
import { getSettings } from '../utils'

function engineOf(action: Action, settings: ISettings) {
    return getEngine(action.provider ?? settings.provider)
}

async function getModel(action: Action, settings: ISettings): Promise<string> {
    return action.apiModel || (await engineOf(action, settings).getModel())
}

/** What a `LookupSession` works with in the app; the tests bring their own. */
export const lookupDeps: LookupDeps = {
    getSettings,
    getActions: () => actionService.list(),
    getModel,
    async canSkipThinking(action, settings) {
        if (!isThinkingOn(action, settings)) return false
        return await engineOf(action, settings).canSkipThinking(await getModel(action, settings))
    },
    detectLang,
    translate,
    history: historyService,
    vocabulary: vocabularyService,
}
