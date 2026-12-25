import { createUseStyles } from 'react-jss'
import { EASE_OUT, SPRING } from '../../common/design/tokens'

/** From here on the text and the answer stand side by side. */
export const WIDE = 820

const wide = `@media (min-width: ${WIDE}px)`

/** What scrolls has a thin bar in the colours of the theme. */
const scrolls = {
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    scrollbarWidth: 'thin',
    scrollbarColor: 'var(--nt-line-strong) transparent',
} as const

export const useTranslatorStyles = createUseStyles({
    '@keyframes appear': {
        from: { opacity: 0 },
        to: { opacity: 1 },
    },
    '@keyframes rise': {
        from: { opacity: 0, transform: 'translateY(6px)' },
        to: { opacity: 1, transform: 'none' },
    },
    '@keyframes drop': {
        from: { opacity: 0, transform: 'translateY(-4px) scale(0.98)' },
        to: { opacity: 1, transform: 'none' },
    },

    // Fixed instead of 100vh: `zoom` (the font size of the interface) would stretch that.
    'window': {
        position: 'fixed',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        padding: '0 12px 12px',
        fontSize: 13,
        background: 'var(--nt-canvas)',
        cursor: 'default',
    },
    // Mica shows through between the cards.
    'windowClear': {
        background: 'transparent',
    },
    'windowMac': {
        paddingTop: 26,
    },

    // ---- The toolbar ----

    'toolbar': {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0,
        height: 48,
    },
    'modeBar': {
        display: 'flex',
        alignItems: 'center',
        gap: 3,
        flex: 1,
        minWidth: 0,
    },
    'modeRail': {
        '&&': {
            // On the canvas rather than on a card.
            background: 'var(--nt-fill)',
        },
    },
    'tools': {
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
    },
    'trail': {
        display: 'flex',
        marginRight: 3,
        transition: 'opacity 200ms ease',
    },
    'trailIdle': {
        opacity: 0,
        pointerEvents: 'none',
    },
    'divider': {
        width: 1,
        height: 14,
        margin: '0 5px',
        background: 'var(--nt-line)',
    },

    // ---- A menu under its button ----

    'menuHost': {
        position: 'relative',
        display: 'inline-flex',
    },
    'menu': {
        position: 'absolute',
        zIndex: 40,
        top: 'calc(100% + 6px)',
        minWidth: 148,
        padding: 4,
        borderRadius: 11,
        border: '1px solid var(--nt-line)',
        background: 'var(--nt-surface)',
        boxShadow: 'var(--nt-menu-shadow)',
        animation: `$drop 180ms ${EASE_OUT}`,
    },
    'menuStart': { left: 0, transformOrigin: 'top left' },
    'menuEnd': { right: 0, transformOrigin: 'top right' },
    'menuItem': {
        '&&': {
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            width: '100%',
            height: 30,
            padding: '0 10px',
            borderRadius: 7.5,
            fontSize: 12.5,
            whiteSpace: 'nowrap',
            color: 'var(--nt-text)',
            transition: 'background 120ms ease',
        },
        '&&:hover, &&:focus-visible': { background: 'var(--nt-fill-hover)' },
        '& svg': { flexShrink: 0, color: 'var(--nt-text-3)' },
    },
    'menuLine': {
        height: 1,
        margin: '4px 8px',
        background: 'var(--nt-line)',
    },

    // ---- The two cards ----

    'cards': {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        flex: 1,
        minHeight: 0,
        animation: `$appear 160ms ease`,
        [wide]: {
            flexDirection: 'row',
        },
    },
    'card': {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        minHeight: 0,
        minWidth: 0,
        overflow: 'hidden',
        borderRadius: 14,
        border: '1px solid var(--nt-line)',
        background: 'var(--nt-card)',
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
    },
    'source': {
        'flex': '0 0 auto',
        'transition': 'border-color 160ms ease, box-shadow 160ms ease',
        '&:focus-within': {
            borderColor: 'rgba(var(--nt-accent-rgb), 0.42)',
            boxShadow: '0 0 0 3px rgba(var(--nt-accent-rgb), 0.08)',
        },
        [wide]: {
            flex: '1 1 0',
        },
    },
    'sourceDropping': {
        borderColor: 'var(--nt-accent) !important',
        background: 'linear-gradient(var(--nt-accent-wash), var(--nt-accent-wash)), var(--nt-surface)',
    },
    'result': {
        flex: '1 1 0',
    },
    'editor': {
        'display': 'block',
        'boxSizing': 'border-box',
        'width': '100%',
        // As tall as its text, between three lines and two fifths of the window.
        // `zoom` enlarges `vh` like any other length.
        'fieldSizing': 'content',
        'minHeight': 92,
        'maxHeight': 'calc(40vh / var(--nt-zoom, 1))',
        'padding': '14px 18px 12px',
        // As in the answer, lines run out under the edges.
        'maskImage': 'linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%)',
        'border': 'none',
        'outline': 'none',
        'resize': 'none',
        'background': 'transparent',
        'color': 'var(--nt-text)',
        'font': 'inherit',
        'fontSize': 14.5,
        'lineHeight': 1.68,
        'letterSpacing': '-0.006em',
        'userSelect': 'text',
        ...scrolls,
        '&::placeholder': { color: 'var(--nt-text-3)', opacity: 1 },
        [wide]: {
            fieldSizing: 'fixed',
            flex: 1,
            maxHeight: 'none',
        },
    },
    // Between the cards, on both their edges.
    'swap': {
        '&&': {
            position: 'absolute',
            zIndex: 6,
            left: '50%',
            display: 'grid',
            placeItems: 'center',
            width: 30,
            height: 30,
            margin: '-10px 0 0 -15px',
            borderRadius: 15,
            border: '1px solid var(--nt-line)',
            color: 'var(--nt-text-2)',
            background: 'var(--nt-surface)',
            boxShadow: 'var(--nt-thumb-shadow)',
            transition: `opacity 180ms ease, transform 240ms ${SPRING}, color 150ms ease`,
        },
        '&&:hover': { color: 'var(--nt-accent-text)' },
        '&&:active': { transform: 'scale(0.9)' },
        '&&:disabled': { opacity: 0, transform: 'scale(0.7)', pointerEvents: 'none' },
        [wide]: {
            '&&': { top: '50%', margin: '-15px 0 0 -15px' },
            '& svg': { transform: 'rotate(90deg)' },
        },
    },
    // Takes no room of its own in the row of cards.
    'swapHost': {
        position: 'relative',
        zIndex: 6,
        height: 0,
        margin: '-5px 0',
        [wide]: {
            width: 0,
            height: 'auto',
            margin: '0 -5px',
        },
    },

    // ---- The docks ----

    'dock': {
        '&&': {
            padding: '0 9px 8px 10px',
        },
    },
    'quiet': {
        padding: '0 6px',
        overflow: 'hidden',
        fontSize: 11.5,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        color: 'var(--nt-text-3)',
        animation: '$appear 200ms ease',
    },
    'quietAlert': {
        color: 'var(--nt-danger)',
    },
    'chipStrong': {
        fontWeight: 600,
        color: 'var(--nt-text-2)',
    },
    'chipText': {
        display: 'inline-block',
        maxWidth: 150,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    // There only while the text differs from what was sent; the tools move aside for it.
    'submit': {
        '&&': {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            maxWidth: 0,
            height: 28,
            marginLeft: 0,
            overflow: 'hidden',
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            color: 'var(--nt-on-accent)',
            background: 'var(--nt-accent)',
            opacity: 0,
            transform: 'scale(0.9)',
            pointerEvents: 'none',
            transition: `max-width 260ms ${EASE_OUT}, margin 260ms ${EASE_OUT}, opacity 160ms ease, transform 260ms ${EASE_OUT}`,
        },
        '& span': { padding: '0 0 0 12px' },
        '& svg': { flexShrink: 0, marginRight: 11, opacity: 0.8 },
    },
    'submitOn': {
        '&&': {
            maxWidth: 160,
            marginLeft: 6,
            opacity: 1,
            transform: 'none',
            pointerEvents: 'auto',
        },
        '&&:hover': { opacity: 0.9 },
        '&&:active': { transform: 'scale(0.97)' },
    },

    // ---- The answer ----

    'answer': {
        '&&': {
            padding: '16px 18px 12px',
        },
        'transition': 'opacity 200ms ease',
    },
    // The text above has changed since.
    'answerStale': {
        opacity: 0.5,
    },
    'word': {
        'display': 'flex',
        'alignItems': 'center',
        'gap': 8,
        'marginBottom': 8,
        'fontSize': 13,
        'color': 'var(--nt-text-2)',
        'animation': '$appear 200ms ease',
        '& b': { fontWeight: 650, color: 'var(--nt-text-strong)' },
    },

    // ---- Lists: what was looked up, and the vocabulary ----

    'scroller': {
        ...scrolls,
        flex: 1,
        minHeight: 0,
        padding: '6px 8px 10px',
    },
    'day': {
        padding: '10px 10px 4px',
        fontSize: 11.5,
        fontWeight: 600,
        letterSpacing: '0.02em',
        color: 'var(--nt-text-3)',
    },
    'recentHead': {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '6px 4px 4px 10px',
        fontSize: 11.5,
        fontWeight: 600,
        letterSpacing: '0.02em',
        color: 'var(--nt-text-3)',
    },
    'row': {
        'position': 'relative',
        'display': 'flex',
        'alignItems': 'center',
        'gap': 10,
        'boxSizing': 'border-box',
        'minHeight': 50,
        'padding': '7px 10px',
        'borderRadius': 10,
        'cursor': 'pointer',
        'outline': 'none',
        // Rows out of sight cost nothing.
        'contentVisibility': 'auto',
        'containIntrinsicSize': 'auto 50px',
        'transition': 'background 120ms ease',
        '&:hover, &:focus-within': { background: 'var(--nt-fill)' },
        '&:focus-visible': { boxShadow: 'inset 0 0 0 2px var(--nt-focus)' },
        '&:hover $rowTime, &:focus-within $rowTime': { opacity: 0 },
        '&:hover $rowTools, &:focus-within $rowTools': { opacity: 1, pointerEvents: 'auto' },
    },
    'rowText': {
        'flex': 1,
        'minWidth': 0,
        '& > div': {
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
        },
    },
    'rowMain': {
        fontSize: 13,
        lineHeight: 1.5,
        color: 'var(--nt-text)',
    },
    'rowWord': {
        fontWeight: 600,
        color: 'var(--nt-text-strong)',
    },
    'rowSub': {
        fontSize: 12,
        lineHeight: 1.5,
        color: 'var(--nt-text-3)',
    },
    'rowEnd': {
        position: 'relative',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        minWidth: 84,
    },
    'rowEndNarrow': {
        minWidth: 58,
    },
    'rowTime': {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 11.5,
        fontVariantNumeric: 'tabular-nums',
        color: 'var(--nt-text-3)',
        transition: 'opacity 120ms ease',
    },
    'rowTools': {
        position: 'absolute',
        right: 0,
        display: 'flex',
        opacity: 0,
        pointerEvents: 'none',
        transition: 'opacity 120ms ease',
    },
    'starred': {
        color: 'var(--nt-accent-text)',
    },
    'more': {
        display: 'flex',
        justifyContent: 'center',
        padding: '10px 0 2px',
    },
    'empty': {
        'display': 'flex',
        'flexDirection': 'column',
        'alignItems': 'center',
        'justifyContent': 'center',
        'gap': 6,
        'flex': 1,
        'padding': '24px 24px 40px',
        'fontSize': 12.5,
        'lineHeight': 1.6,
        'textAlign': 'center',
        'color': 'var(--nt-text-3)',
        'animation': '$appear 240ms ease',
        '& strong': { fontSize: 14, fontWeight: 600, color: 'var(--nt-text-2)' },
    },
    'tip': {
        'display': 'flex',
        'alignItems': 'center',
        'gap': 9,
        '& svg': { flexShrink: 0 },
    },

    // ---- The side views ----

    'view': {
        flex: 1,
        animation: `$rise 220ms ${EASE_OUT}`,
    },
    'viewHead': {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
        padding: '10px 10px 8px',
        borderBottom: '1px solid var(--nt-line)',
    },
    'searchHost': {
        'position': 'relative',
        'flex': 1,
        'minWidth': 0,
        '& svg': {
            position: 'absolute',
            top: 9,
            left: 10,
            color: 'var(--nt-text-3)',
            pointerEvents: 'none',
        },
        '& input': { height: 32, paddingLeft: 32 },
    },
    'confirm': {
        'display': 'flex',
        'alignItems': 'center',
        'gap': 8,
        'flexShrink': 0,
        'padding': '8px 12px',
        'fontSize': 12.5,
        'color': 'var(--nt-text-2)',
        'borderBottom': '1px solid var(--nt-line)',
        'background': 'var(--nt-danger-fill)',
        'animation': '$appear 160ms ease',
        '& span': { flex: 1 },
    },
    'articleBar': {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        flexShrink: 0,
        padding: '0 9px 8px 16px',
    },
})

export type TranslatorStyles = ReturnType<typeof useTranslatorStyles>
