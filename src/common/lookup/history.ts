import type { Action, HistoryItem } from '../internal-services/db'
import { type DirectionSettings, targetLangFor } from './direction'
import { renderFormatOf } from './renderFormat'
import { BLANK, type LookupState } from './session'

/** A lookup from the history, as the session that made it had it on screen. */
export function lookupFromHistory(item: HistoryItem, actions: Action[], settings: DirectionSettings): LookupState {
    const { sourceLang, targetLang } = item
    const action =
        actions.find((it) => it.id === item.actionId) ??
        actions.find((it) => it.mode !== undefined && it.mode === item.actionMode)
    const mode = action ? action.mode ?? String(action.id) : 'translate'
    const usual = targetLangFor(mode, sourceLang, undefined, settings)
    return {
        ...BLANK,
        view: 0,
        source: item.text,
        mode,
        sourceLang,
        targetLang,
        // Asked again, it goes the same way.
        choices: targetLang === usual ? {} : { to: targetLang },
        provider: item.provider ?? '',
        model: item.engineModel,
        renderFormat: item.renderFormat ?? renderFormatOf(action),
        text: item.translatedText,
        isWordMode: Boolean(item.wordMode),
    }
}
