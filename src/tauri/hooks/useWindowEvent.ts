import { type Event, listen } from '@tauri-apps/api/event'
import { useEffect, useRef } from 'react'

/** Calls `handler` for every `event` - also for those Rust sends to another window. */
export function useWindowEvent<T>(event: string, handler: (payload: T) => void) {
    const latest = useRef(handler)
    latest.current = handler
    useEffect(() => {
        const listening = listen(event, ({ payload }: Event<T>) => latest.current(payload))
        return () => {
            void listening.then((stop) => stop())
        }
    }, [event])
}
