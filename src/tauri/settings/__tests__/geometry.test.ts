import { describe, expect, it } from 'vitest'
import { moved, shiftOf } from '../geometry'
import { placeOptions } from '../Select'

describe('dragging a row', () => {
    it('puts it where it is let go of', () => {
        expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
        expect(moved(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    })

    it('has the others stand where they will be in the end', () => {
        const rows = ['a', 'b', 'c', 'd', 'e']
        for (const [from, to] of [
            [0, 3],
            [4, 1],
            [2, 2],
        ]) {
            const shown: string[] = []
            rows.forEach((row, index) => {
                shown[index === from ? to : index + shiftOf(index, from, to)] = row
            })
            expect(shown).toEqual(moved(rows, from, to))
        }
    })
})

describe('placeOptions', () => {
    const view = { width: 800, height: 600 }

    it('opens below, as wide as the button', () => {
        const place = placeOptions({ left: 500, right: 750, top: 100, bottom: 132 }, view)
        expect(place).toMatchObject({ left: 500, width: 250, top: 137 })
        expect(place.bottom).toBeUndefined()
    })

    it('opens above where there is more room', () => {
        const place = placeOptions({ left: 500, right: 750, top: 500, bottom: 532 }, view)
        expect(place).toMatchObject({ bottom: 105, maxHeight: 340 })
        expect(place.top).toBeUndefined()
    })

    it('stays inside of the window', () => {
        const low = placeOptions({ left: 500, right: 750, top: 300, bottom: 332 }, view)
        expect((low.top ?? 0) + low.maxHeight).toBeLessThanOrEqual(590)
        const narrow = placeOptions({ left: 760, right: 795, top: 10, bottom: 42 }, view)
        expect(narrow.left).toBeGreaterThanOrEqual(10)
        expect(narrow.left + narrow.width).toBeLessThanOrEqual(790)
    })
})
