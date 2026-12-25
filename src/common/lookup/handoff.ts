import { listen } from '@tauri-apps/api/event'
import { useEffect, useRef } from 'react'
import { isDesktopApp } from '../utils'
import type { LookupHandoff } from './session'

/** The full window's side: `takeOver` is called when the popup expands into it. */
export function useLookupHandoff(takeOver: (handoff: LookupHandoff) => void) {
    const latest = useRef(takeOver)
    latest.current = takeOver
    useEffect(() => {
        if (!isDesktopApp()) return
        const listening = listen<string>('lookup-handoff', ({ payload }) => {
            latest.current(JSON.parse(payload) as LookupHandoff)
        })
        return () => {
            void listening.then((stop) => stop())
        }
    }, [])
}

/** From the full window back to the popup, with what it shows. */
export async function continueInPopup(handoff: LookupHandoff) {
    const { commands } = await import('@/tauri/bindings')
    await commands.showInlineLookupWindowCommand(JSON.stringify(handoff))
    await commands.hideTranslatorWindow()
}
