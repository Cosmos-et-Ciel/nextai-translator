import { emit } from '@tauri-apps/api/event'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../common/lookup/card/icons'
import { Caps, useLabelId } from './controls'
import { hotkeyCaps, readKeyPress } from './hotkeyText'
import { useSettingsStyles } from './styles'

interface HotkeyFieldProps {
    value: string
    onChange: (hotkey: string) => void
    /** Says what is wrong with the last key press. */
    onProblem: (problem: string | undefined) => void
}

/** Shows a hotkey, and records another one after a click. */
export function HotkeyField({ value, onChange, onProblem }: HotkeyFieldProps) {
    const styles = useSettingsStyles()
    const labelId = useLabelId()
    const button = useRef<HTMLButtonElement>(null)
    /** The keys held down so far. */
    const [held, setHeld] = useState<string>()
    const isRecording = held !== undefined
    const latest = useRef({ onChange, onProblem })
    latest.current = { onChange, onProblem }

    useEffect(() => {
        if (!isRecording) return
        // Otherwise the app's own hotkeys would run instead of being recorded.
        void emit('hotkeys-paused', true)
        const stop = () => setHeld(undefined)
        const onKeyDown = (event: KeyboardEvent) => {
            event.preventDefault()
            event.stopImmediatePropagation()
            if (event.repeat) return
            const isPlain = !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
            if (isPlain && event.code === 'Escape') return stop()
            if (isPlain && (event.code === 'Backspace' || event.code === 'Delete')) {
                latest.current.onProblem(undefined)
                latest.current.onChange('')
                return stop()
            }
            const read = readKeyPress(event)
            if ('keys' in read) return setHeld(read.keys)
            latest.current.onProblem('problem' in read ? read.problem : undefined)
            if ('hotkey' in read) {
                latest.current.onChange(read.hotkey)
                stop()
            }
        }
        const onKeyUp = (event: KeyboardEvent) => {
            const read = readKeyPress({ ...pick(event), code: 'ControlLeft' })
            if ('keys' in read) setHeld(read.keys)
        }
        const onDown = (event: MouseEvent) => {
            if (!button.current?.contains(event.target as Node)) stop()
        }
        document.addEventListener('keydown', onKeyDown, true)
        document.addEventListener('keyup', onKeyUp, true)
        document.addEventListener('mousedown', onDown)
        window.addEventListener('blur', stop)
        return () => {
            void emit('hotkeys-paused', false)
            document.removeEventListener('keydown', onKeyDown, true)
            document.removeEventListener('keyup', onKeyUp, true)
            document.removeEventListener('mousedown', onDown)
            window.removeEventListener('blur', stop)
        }
    }, [isRecording])

    const caps = hotkeyCaps(isRecording ? held : value)
    return (
        <span className={styles.fieldHost}>
            <button
                ref={button}
                type='button'
                className={`${styles.hotkey} ${isRecording ? styles.hotkeyOn : ''}`}
                onClick={() => {
                    onProblem(undefined)
                    setHeld(isRecording ? undefined : '')
                }}
                aria-labelledby={labelId}
                title={isRecording ? 'Esc 取消，Backspace 清除' : '点一下，然后按下新的组合键'}
            >
                {caps.length > 0 ? <Caps keys={caps} /> : isRecording ? '按下组合键…' : '未设置'}
            </button>
            {value && !isRecording && (
                <button
                    type='button'
                    className={styles.fieldTool}
                    onClick={() => {
                        onProblem(undefined)
                        onChange('')
                    }}
                    title='清除'
                    aria-label='清除'
                >
                    <Icon name='close' size={12} />
                </button>
            )}
        </span>
    )
}

function pick({ ctrlKey, altKey, shiftKey, metaKey }: KeyboardEvent) {
    return { ctrlKey, altKey, shiftKey, metaKey }
}
