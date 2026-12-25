import { describe, expect, it } from 'vitest'
import { hotkeyCaps, isSameHotkey, readKeyPress, type KeyPress } from '../hotkeyText'

const press = (code: string, keys: Partial<KeyPress> = {}) =>
    readKeyPress({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...keys })

describe('hotkeyCaps', () => {
    it('shows the keys as they are printed, modifiers first', () => {
        expect(hotkeyCaps('shift+q+ctrl')).toEqual(['Ctrl', 'Shift', 'Q'])
        expect(hotkeyCaps('alt+bracketleft')).toEqual(['Alt', '['])
        expect(hotkeyCaps('super+arrowup')).toEqual(['Win', '↑'])
        expect(hotkeyCaps('ctrl+numpad5')).toEqual(['Ctrl', '小键盘 5'])
    })

    it('reads what older versions wrote', () => {
        expect(hotkeyCaps('CommandOrControl+Digit1')).toEqual(['Ctrl', '1'])
        expect(hotkeyCaps('option-KeyD')).toEqual(['Alt', 'D'])
    })

    it('shows nothing for none', () => {
        expect(hotkeyCaps(undefined)).toEqual([])
        expect(hotkeyCaps(' ')).toEqual([])
    })
})

describe('isSameHotkey', () => {
    it('compares the keys, not the spelling', () => {
        expect(isSameHotkey('Ctrl+Shift+KeyQ', 'shift+control+q')).toBe(true)
        expect(isSameHotkey('ctrl+q', 'alt+q')).toBe(false)
    })

    it('takes none for the same as none', () => {
        expect(isSameHotkey('', undefined)).toBe(false)
    })
})

describe('readKeyPress', () => {
    it('waits while only modifiers are held', () => {
        expect(press('ControlLeft', { ctrlKey: true })).toEqual({ keys: 'ctrl' })
        expect(press('ShiftRight', { ctrlKey: true, shiftKey: true })).toEqual({ keys: 'ctrl+shift' })
    })

    it('takes the first other key, by its place on the keyboard', () => {
        expect(press('KeyD', { altKey: true })).toEqual({ hotkey: 'alt+d' })
        expect(press('Digit1', { ctrlKey: true, shiftKey: true })).toEqual({ hotkey: 'ctrl+shift+1' })
        expect(press('Backquote', { ctrlKey: true })).toEqual({ hotkey: 'ctrl+backquote' })
    })

    it('refuses what people type all day', () => {
        expect(press('KeyD')).toHaveProperty('problem')
        expect(press('KeyD', { shiftKey: true })).toHaveProperty('problem')
        expect(press('Enter')).toHaveProperty('problem')
    })

    it('takes a function key alone', () => {
        expect(press('F8')).toEqual({ hotkey: 'f8' })
        expect(press('F8', { shiftKey: true })).toEqual({ hotkey: 'shift+f8' })
    })

    it('writes what it can read', () => {
        for (const code of ['KeyA', 'Digit7', 'F12', 'Space', 'Comma', 'ArrowLeft', 'Numpad3']) {
            const read = press(code, { ctrlKey: true, altKey: true })
            expect(read).toHaveProperty('hotkey')
            const caps = 'hotkey' in read ? hotkeyCaps(read.hotkey) : []
            expect(caps).toHaveLength(3)
            expect(caps[2]).not.toBe('')
        }
    })
})
