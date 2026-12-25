import { FRAME_PADDING } from './styles'

/**
 * Where Rust put the popup relative to the selection, in physical pixels
 * (part of the `inline-lookup-shown` payload). That edge stays put while the
 * content grows, until the user moves the popup.
 */
export interface InlinePlacement {
    placement: 'below' | 'above'
    /** Where the popup unfolds from (the orb): from the window's left... */
    originX: number
    /** ...and from its top when placed below, from its bottom when above; downwards positive. */
    originY: number
    scale: number
}

/** A point in the card's own CSS pixels: y from its top, or (`fromBottom`) downwards from its bottom edge. */
export interface Origin {
    x: number
    y: number
    fromBottom: boolean
}

/** Where the card unfolds from. */
export function cardOrigin(placement: InlinePlacement | null | undefined): Origin | undefined {
    if (!placement) return undefined
    const scale = placement.scale > 0 ? placement.scale : 1
    const x = placement.originX / scale - FRAME_PADDING
    const y = placement.originY / scale
    return placement.placement === 'above'
        ? { x, y: y + FRAME_PADDING, fromBottom: true }
        : { x, y: y - FRAME_PADDING, fromBottom: false }
}
