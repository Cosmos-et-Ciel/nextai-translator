import type { Action } from '../internal-services/db'

/** How an action's answer is shown. Models explain and summarise in Markdown, asked to or not. */
export function renderFormatOf(action: Pick<Action, 'mode' | 'outputRenderingFormat'> | undefined) {
    if (action?.outputRenderingFormat) return action.outputRenderingFormat
    return action?.mode === 'analyze' || action?.mode === 'summarize' ? 'markdown' : undefined
}
