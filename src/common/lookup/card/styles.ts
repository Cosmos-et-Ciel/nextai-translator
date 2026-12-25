import { createUseStyles } from 'react-jss'
import { EASE_IN, EASE_OUT, FONT_STACK, MONO_STACK, SPRING } from '../../design/tokens'

/** The transparent margin around the card in its own window, as in `windows.rs`: `--nt-card-shadow` just fits. */
export const FRAME_PADDING = 16

/** Blinks after the last character while the answer comes in. */
const CARET = {
    display: 'inline-block',
    width: 2.5,
    height: '1.05em',
    marginLeft: 4,
    verticalAlign: '-0.16em',
    borderRadius: 2,
    background: 'linear-gradient(180deg, var(--nt-accent), var(--nt-accent-alt))',
    animation: '$blink 720ms ease-in-out infinite',
}

/**
 * The popup's styles. Colours are tokens (`designTokens`), so these are plain
 * classes: a theme or accent change swaps a few variables, not the sheet.
 */
export const useCardStyles = createUseStyles({
    '@keyframes ribbon': {
        from: { backgroundPosition: '0% 50%' },
        to: { backgroundPosition: '200% 50%' },
    },
    '@keyframes ribbonOnce': {
        '0%': { backgroundPosition: '0% 50%', opacity: 0 },
        '18%, 80%': { opacity: 1 },
        '100%': { backgroundPosition: '200% 50%', opacity: 0 },
    },
    '@keyframes shimmer': {
        from: { backgroundPosition: '160% 0' },
        to: { backgroundPosition: '-60% 0' },
    },
    '@keyframes appear': {
        from: { opacity: 0 },
        to: { opacity: 1 },
    },
    '@keyframes settle': {
        from: { opacity: 0, transform: 'translateY(3px)' },
        to: { opacity: 1, transform: 'none' },
    },
    '@keyframes enter': {
        from: { opacity: 0, transform: 'translateY(8px) scale(0.955)' },
        to: { opacity: 1, transform: 'none' },
    },
    '@keyframes exit': {
        from: { opacity: 1, transform: 'none' },
        to: { opacity: 0, transform: 'translateY(4px) scale(0.968)' },
    },
    '@keyframes blink': {
        '0%, 100%': { opacity: 1 },
        '50%': { opacity: 0.15 },
    },
    '@keyframes breathe': {
        '0%, 100%': { opacity: 1, transform: 'scale(1)' },
        '50%': { opacity: 0.55, transform: 'scale(0.84)' },
    },
    '@keyframes turn': {
        to: { transform: 'rotate(360deg)' },
    },
    '@keyframes pop': {
        '0%': { transform: 'scale(0.6)' },
        '65%': { transform: 'scale(1.18)' },
        '100%': { transform: 'scale(1)' },
    },
    '@keyframes mark': {
        '0%, 30%': { backgroundColor: 'var(--nt-accent-wash-2)' },
        '100%': { backgroundColor: 'transparent' },
    },
    // The mode switcher unfolds from its button to the right, and folds back.
    '@keyframes railOpen': {
        from: { clipPath: 'inset(0 calc(100% - 28px) 0 0 round 10px)', opacity: 0.4 },
        to: { clipPath: 'inset(0 0 0 0 round 10px)', opacity: 1 },
    },
    '@keyframes railClose': {
        from: { clipPath: 'inset(0 0 0 0 round 10px)', opacity: 1 },
        to: { clipPath: 'inset(0 calc(100% - 28px) 0 0 round 10px)', opacity: 0 },
    },

    // What everything in a window has in common; for its outermost element.
    'surface': {
        'color': 'var(--nt-text)',
        'fontFamily': FONT_STACK,
        '-webkit-font-smoothing': 'antialiased',
        '& button': {
            boxSizing: 'border-box',
            margin: 0,
            padding: 0,
            border: 'none',
            background: 'transparent',
            color: 'inherit',
            font: 'inherit',
            cursor: 'pointer',
            outline: 'none',
            userSelect: 'none',
        },
        '& button:disabled': {
            cursor: 'default',
        },
        // For keyboard focus only, never after a click.
        '& button:focus-visible': {
            outline: '2px solid var(--nt-focus)',
            outlineOffset: 1,
        },
        '& ::selection': {
            background: 'rgba(var(--nt-accent-rgb), 0.28)',
        },
        '@media (prefers-reduced-motion: reduce)': {
            '&, & *': {
                animationDuration: '1ms !important',
                transitionDuration: '1ms !important',
            },
        },
    },

    // ---- The card ----

    'viewport': {
        display: 'flex',
        flexDirection: 'column',
        // The desktop popup fills its window; in a page the card has its own size.
        width: 'var(--nt-viewport-width, auto)',
        height: 'var(--nt-viewport-height, auto)',
    },
    'frame': {
        boxSizing: 'border-box',
        width: '100%',
        flexShrink: 0,
        padding: 'var(--nt-frame, 0)',
    },
    'card': {
        boxSizing: 'border-box',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        minWidth: 272,
        maxHeight: 'calc(var(--nt-max-height, 640px) - 2 * var(--nt-frame, 0px))',
        overflow: 'hidden',
        borderRadius: 16,
        border: '1px solid var(--nt-line)',
        background: 'var(--nt-card)',
        boxShadow: 'var(--nt-card-shadow)',
        transformOrigin: 'top left',
        animation: `$enter 240ms ${EASE_OUT}`,
    },
    // The entrance from the orb and the dissolve run as Web Animations.
    'cardRevealing': {
        animation: 'none',
    },
    'cardExiting': {
        animation: `$exit 130ms ${EASE_IN} forwards`,
    },
    'cardDissolving': {
        animation: 'none',
        opacity: 0,
    },
    'ribbon': {
        position: 'absolute',
        zIndex: 5,
        top: 0,
        left: 0,
        right: 0,
        height: 2,
        background:
            'linear-gradient(90deg, rgba(var(--nt-accent-rgb), 0), var(--nt-accent), var(--nt-accent-alt), var(--nt-accent-alt2), rgba(var(--nt-accent-rgb), 0))',
        backgroundSize: '200% 100%',
        animation: '$ribbon 1.5s linear infinite',
        opacity: 0,
        transition: 'opacity 320ms ease',
        pointerEvents: 'none',
    },
    'ribbonOn': {
        opacity: 1,
    },
    'ribbonOnce': {
        animation: '$ribbonOnce 900ms cubic-bezier(0.4, 0, 0.2, 1) forwards',
        transition: 'none',
    },
    'edge': {
        position: 'absolute',
        zIndex: 20,
        top: 10,
        bottom: 10,
        width: 5,
        cursor: 'ew-resize',
    },
    'edgeWest': { left: 0 },
    'edgeEast': { right: 0 },
    // The close button floats over the card's corner; the first line of the
    // answer runs around it (`cornerSpacer`).
    'corner': {
        position: 'absolute',
        zIndex: 6,
        top: 8,
        right: 8,
        borderRadius: 9,
        background: 'var(--nt-surface)',
    },
    'cornerSpacer': {
        float: 'right',
        width: 22,
        height: 18,
        marginLeft: 6,
    },

    // ---- The answer ----

    'answer': {
        'flex': '1 1 auto',
        'minHeight': 48,
        'boxSizing': 'border-box',
        'padding': '15px 18px 10px',
        'overflowY': 'auto',
        'overscrollBehavior': 'contain',
        'scrollbarWidth': 'thin',
        'scrollbarColor': 'var(--nt-line-strong) transparent',
        // Text runs out under the edges instead of being cut mid-line; the
        // deeper fade below says that there is more.
        'maskImage':
            'linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - var(--nt-fade)), transparent 100%)',
        '-webkit-mask-image':
            'linear-gradient(to bottom, transparent 0, #000 12px, #000 calc(100% - var(--nt-fade)), transparent 100%)',
        '--nt-fade': '10px',
        'fontSize': 14.5,
        'lineHeight': 1.72,
        'letterSpacing': '-0.006em',
        'overflowWrap': 'anywhere',
        '&, & *': {
            userSelect: 'text',
        },
        // Han characters are drawn differently from one language to the next.
        '&:lang(ja)': { fontFamily: '"Segoe UI Variable Text", "Yu Gothic UI", "Hiragino Sans", sans-serif' },
        '&:lang(ko)': { fontFamily: '"Segoe UI Variable Text", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif' },
        '&:lang(zh-Hant)': {
            fontFamily: '"Segoe UI Variable Text", "Microsoft JhengHei UI", "PingFang TC", sans-serif',
        },
    },
    'answerMore': {
        '--nt-fade': '34px',
    },
    'fresh': {
        animation: `$settle 220ms ${EASE_OUT}`,
    },
    'paragraph': {
        '& + &': {
            marginTop: '0.62em',
        },
    },
    'line': {
        whiteSpace: 'pre-wrap',
    },
    'mark': {
        margin: '0 -1px',
        padding: '1px',
        borderRadius: 4,
        color: 'inherit',
        backgroundColor: 'transparent',
        boxDecorationBreak: 'clone',
        WebkitBoxDecorationBreak: 'clone',
        transition: 'background-color 240ms ease',
    },
    'markFading': {
        animation: '$mark 2600ms ease-out',
    },
    'markKept': {
        backgroundColor: 'var(--nt-accent-wash-2)',
    },
    'caret': CARET,
    // An answer that is already known never shows it: it appears after 70ms.
    'skeleton': {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '6px 0 5px',
        animation: '$appear 160ms ease 70ms backwards',
    },
    'bar': {
        height: 10,
        borderRadius: 5,
        background:
            'linear-gradient(90deg, var(--nt-fill) 25%, var(--nt-accent-wash-2) 50%, var(--nt-fill) 75%) 0 0 / 240% 100%',
        animation: '$shimmer 1.35s ease-in-out infinite',
    },
    'footnote': {
        marginTop: 9,
        fontSize: 12,
        lineHeight: 1.5,
        letterSpacing: 0,
        color: 'var(--nt-text-3)',
    },

    // A dictionary entry.
    'headRow': {
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        minHeight: 28,
    },
    'headword': {
        marginRight: 6,
        fontSize: '1.4em',
        fontWeight: 650,
        lineHeight: 1.3,
        letterSpacing: '-0.016em',
        color: 'var(--nt-text-strong)',
    },
    'phonetic': {
        display: 'flex',
        alignItems: 'baseline',
        gap: 7,
        marginBottom: 7,
        fontSize: '0.9em',
        color: 'var(--nt-text-2)',
    },
    'phoneticTag': {
        fontSize: 11.5,
        color: 'var(--nt-text-3)',
    },
    'sense': {
        display: 'flex',
        alignItems: 'baseline',
        gap: 8,
        margin: '3px 0',
    },
    'pos': {
        flexShrink: 0,
        padding: '0 6px',
        borderRadius: 5,
        fontSize: 11.5,
        fontWeight: 600,
        fontStyle: 'italic',
        lineHeight: '19px',
        color: 'var(--nt-accent-text)',
        background: 'var(--nt-accent-wash)',
    },
    'label': {
        margin: '13px 0 3px',
        fontSize: 11.5,
        fontWeight: 600,
        letterSpacing: '0.03em',
        color: 'var(--nt-text-3)',
    },
    'example': {
        'display': 'grid',
        'gridTemplateColumns': '15px 1fr',
        'fontSize': '0.95em',
        'lineHeight': 1.6,
        '& + &': {
            marginTop: 7,
        },
    },
    'exampleMark': {
        fontSize: 11.5,
        lineHeight: 1.9,
        fontVariantNumeric: 'tabular-nums',
        color: 'var(--nt-text-3)',
    },
    'exampleTranslation': {
        fontSize: '0.93em',
        color: 'var(--nt-text-2)',
    },
    'entryText': {
        fontSize: '0.95em',
        lineHeight: 1.65,
        color: 'var(--nt-text-2)',
    },

    // An answer in Markdown.
    'markdown': {
        '& > :first-child': { marginTop: 0 },
        '& > :last-child': { marginBottom: 0 },
        '& p': { margin: '0 0 0.6em', whiteSpace: 'pre-line' },
        '& ul, & ol': { margin: '0.35em 0 0.6em', paddingLeft: '1.3em' },
        '& li': { margin: '0.22em 0' },
        '& li::marker': { color: 'var(--nt-text-3)' },
        '& h1, & h2, & h3, & h4, & h5, & h6': {
            margin: '0.95em 0 0.3em',
            fontSize: '1.03em',
            fontWeight: 600,
            lineHeight: 1.45,
            color: 'var(--nt-text-strong)',
        },
        '& strong': { fontWeight: 600, color: 'var(--nt-text-strong)' },
        '& a': { color: 'var(--nt-accent-text)', textUnderlineOffset: '2px' },
        // Beside the corner's spacer, boxes with a background keep clear of
        // it instead of running underneath.
        '& blockquote, & pre, & table': { display: 'flow-root' },
        '& blockquote': {
            margin: '0.5em 0',
            padding: '3px 12px',
            borderLeft: '2.5px solid rgba(var(--nt-accent-rgb), 0.5)',
            color: 'var(--nt-text-2)',
        },
        '& hr': { margin: '0.9em 0', border: 'none', borderTop: '1px solid var(--nt-line)' },
        '& code': {
            padding: '1px 5px',
            borderRadius: 5,
            fontFamily: MONO_STACK,
            fontSize: '0.86em',
            background: 'var(--nt-fill)',
        },
        '& pre': {
            margin: '0.5em 0',
            padding: '9px 12px',
            borderRadius: 9,
            overflowX: 'auto',
            lineHeight: 1.55,
            background: 'var(--nt-fill)',
        },
        '& pre code': { padding: 0, background: 'transparent' },
        '& table': {
            display: 'block',
            maxWidth: '100%',
            margin: '0.6em 0',
            overflowX: 'auto',
            borderCollapse: 'collapse',
            fontSize: '0.92em',
        },
        '& th, & td': { padding: '4px 10px', border: '1px solid var(--nt-line)', textAlign: 'left' },
        '& th': { fontWeight: 600, background: 'var(--nt-fill)' },
        '& img': { maxWidth: '100%' },
    },
    // The caret follows the last character of whatever block comes last.
    'markdownLive': {
        '& > p:last-child::after, & > :is(ul, ol):last-child > li:last-child::after, & > :is(h1, h2, h3, h4):last-child::after':
            { ...CARET, content: '""' },
    },

    // Something to decide or to fix, instead of an answer.
    'notice': {
        'display': 'grid',
        'gridTemplateColumns': '26px 1fr',
        'columnGap': 12,
        'padding': '1px 0 5px',
        'fontSize': 12.5,
        'lineHeight': 1.55,
        'letterSpacing': 0,
        'animation': `$settle 220ms ${EASE_OUT}`,
        '&, & *': {
            userSelect: 'none',
        },
    },
    'noticeIcon': {
        display: 'grid',
        placeItems: 'center',
        width: 26,
        height: 26,
        borderRadius: 8,
        color: 'var(--nt-accent-text)',
        background: 'var(--nt-accent-wash)',
    },
    'noticeIconDanger': {
        color: 'var(--nt-danger)',
        background: 'var(--nt-danger-fill)',
    },
    'noticeTitle': {
        paddingTop: 2,
        fontSize: 14,
        fontWeight: 600,
        color: 'var(--nt-text-strong)',
    },
    'noticeHint': {
        marginTop: 1,
        fontVariantNumeric: 'tabular-nums',
        color: 'var(--nt-text-2)',
    },
    'noticeActions': {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 7,
        marginTop: 11,
    },
    'noticeDetails': {
        marginTop: 10,
        maxHeight: 108,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        scrollbarWidth: 'thin',
        padding: '7px 10px',
        borderRadius: 8,
        fontFamily: MONO_STACK,
        fontSize: 11,
        lineHeight: 1.55,
        whiteSpace: 'pre-wrap',
        color: 'var(--nt-text-2)',
        background: 'var(--nt-fill)',
        userSelect: 'text !important',
    },
    // As a WinUI button: a quiet fill, or the accent for the one that helps most.
    'action': {
        '&&': {
            height: 28,
            padding: '0 12px',
            borderRadius: 7,
            fontSize: 12.5,
            fontWeight: 500,
            whiteSpace: 'nowrap',
            color: 'var(--nt-text)',
            background: 'var(--nt-fill)',
            transition: 'background 140ms ease, opacity 140ms ease, transform 140ms ease',
        },
        '&&:hover': { background: 'var(--nt-fill-press)' },
        '&&:active': { transform: 'scale(0.97)' },
    },
    'actionPrimary': {
        '&&&, &&&:hover': {
            color: 'var(--nt-on-accent)',
            background: 'var(--nt-accent)',
        },
        '&&&:hover': { opacity: 0.9 },
    },
    'actionDanger': {
        '&&&, &&&:hover': {
            color: '#ffffff',
            background: '#c42b1c',
        },
        '&&&:hover': { opacity: 0.9 },
    },
    'actionQuiet': {
        '&&&': {
            marginLeft: 'auto',
            padding: '0 8px',
            color: 'var(--nt-text-3)',
            background: 'transparent',
        },
        '&&&:hover': { color: 'var(--nt-text)', background: 'var(--nt-fill)' },
    },

    // ---- What unfolds above the dock ----

    'fold': {
        flexShrink: 0,
        overflow: 'hidden',
    },
    'foldInner': {
        padding: '1px 11px 9px',
    },
    'panel': {
        'display': 'flex',
        'alignItems': 'flex-start',
        'gap': 8,
        'maxHeight': 'min(172px, calc(var(--nt-max-height, 640px) * 0.32))',
        'boxSizing': 'border-box',
        'overflowY': 'auto',
        'overscrollBehavior': 'contain',
        'scrollbarWidth': 'thin',
        'scrollbarColor': 'var(--nt-line-strong) transparent',
        'padding': '8px 12px',
        'borderRadius': 10,
        'background': 'var(--nt-fill)',
        'color': 'var(--nt-text-2)',
        'fontSize': 12.5,
        'lineHeight': 1.65,
        'overflowWrap': 'anywhere',
        '&, & *': {
            userSelect: 'text',
        },
    },
    'panelText': {
        flex: 1,
        minWidth: 0,
        whiteSpace: 'pre-wrap',
    },
    'panelHead': {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '0 1px 7px 2px',
        fontSize: 12,
        lineHeight: 1.5,
        color: 'var(--nt-text-3)',
    },
    'languages': {
        display: 'flex',
        gap: 2,
        padding: 3,
        borderRadius: 10,
        background: 'var(--nt-fill)',
    },
    'language': {
        '&&': {
            flex: '1 1 auto',
            minWidth: 0,
            height: 26,
            overflow: 'hidden',
            borderRadius: 7.5,
            fontSize: 12.5,
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            color: 'var(--nt-text-2)',
            transition: 'background 140ms ease, color 140ms ease',
        },
        '&&:hover': { color: 'var(--nt-text-strong)', background: 'var(--nt-fill-hover)' },
    },
    'languageMore': {
        '&&&': {
            flex: '0 0 22px',
            display: 'inline-grid',
            placeItems: 'center',
            color: 'var(--nt-text-3)',
        },
    },
    'languageOn': {
        '&&&, &&&:hover': {
            fontWeight: 600,
            color: 'var(--nt-accent-text)',
            background: 'var(--nt-thumb)',
            boxShadow: 'var(--nt-thumb-shadow)',
        },
    },

    // In use because it suits the text, not because it was picked.
    'languageInUse': {
        '&&&': { fontWeight: 600, color: 'var(--nt-accent-text)' },
    },
    'allLanguages': {
        paddingTop: 6,
    },
    'search': {
        'boxSizing': 'border-box',
        'width': '100%',
        'height': 30,
        'padding': '0 11px',
        'border': '1px solid transparent',
        'borderRadius': 9,
        'outline': 'none',
        'font': 'inherit',
        'fontSize': 12.5,
        'color': 'var(--nt-text)',
        'background': 'var(--nt-fill)',
        'transition': 'border-color 140ms ease, background 140ms ease',
        '&::placeholder': { color: 'var(--nt-text-3)', opacity: 1 },
        '&:focus': { borderColor: 'var(--nt-focus)', background: 'var(--nt-surface)' },
    },
    'languageList': {
        display: 'flex',
        flexWrap: 'wrap',
        alignContent: 'flex-start',
        gap: 2,
        height: 'min(148px, calc(var(--nt-max-height, 640px) * 0.3))',
        marginTop: 5,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        scrollbarWidth: 'thin',
        scrollbarColor: 'var(--nt-line-strong) transparent',
    },
    'languageItem': {
        '&&': {
            height: 25,
            padding: '0 8px',
            borderRadius: 7.5,
            fontSize: 12.5,
            whiteSpace: 'nowrap',
            color: 'var(--nt-text-2)',
            transition: 'background 140ms ease, color 140ms ease',
        },
        '&&:hover': { color: 'var(--nt-text-strong)', background: 'var(--nt-fill-hover)' },
    },
    'languageNone': {
        padding: '4px 8px',
        fontSize: 12.5,
        color: 'var(--nt-text-3)',
    },

    // ---- A segmented switch: the modes, and the two versions ----

    'rail': {
        position: 'relative',
        display: 'inline-flex',
        padding: 3,
        borderRadius: 10,
        background: 'var(--nt-raised)',
        cursor: 'default',
    },
    'railThumb': {
        position: 'absolute',
        top: 3,
        bottom: 3,
        left: 0,
        borderRadius: 7.5,
        background: 'var(--nt-thumb)',
        boxShadow: 'var(--nt-thumb-shadow)',
        pointerEvents: 'none',
    },
    'railThumbMoving': {
        transition: `transform 280ms ${SPRING}, width 280ms ${SPRING}`,
    },
    'railItem': {
        '&&': {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            height: 24,
            padding: '0 9px',
            borderRadius: 7.5,
            fontSize: 12,
            fontWeight: 500,
            whiteSpace: 'nowrap',
            color: 'var(--nt-text-2)',
            transition: 'color 180ms ease',
        },
        '&&:hover': { color: 'var(--nt-text-strong)' },
    },
    'railItemOn': {
        '&&&': { color: 'var(--nt-accent-text)' },
    },
    'modes': {
        position: 'relative',
        display: 'inline-flex',
        flexShrink: 0,
    },
    // The four modes, unfolded over the dock from the mode button.
    'modeRail': {
        position: 'absolute',
        zIndex: 25,
        left: 0,
        top: '50%',
        marginTop: -15,
        boxShadow: 'var(--nt-menu-shadow)',
        animation: `$railOpen 260ms ${EASE_OUT}`,
    },
    'modeRailClosing': {
        animation: `$railClose 150ms ${EASE_IN} forwards`,
        pointerEvents: 'none',
    },

    // ---- The dock: everything there is to click, in one row ----

    'dock': {
        position: 'relative',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        gap: 3,
        minHeight: 28,
        padding: '0 8px 8px 9px',
        userSelect: 'none',
        cursor: 'default',
    },
    'spacer': {
        flex: 1,
        alignSelf: 'stretch',
    },
    'dockActions': {
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
    },
    'tool': {
        '&&': {
            display: 'inline-grid',
            placeItems: 'center',
            flexShrink: 0,
            width: 27,
            height: 28,
            borderRadius: 8,
            color: 'var(--nt-text-3)',
            transition: 'background 150ms ease, color 150ms ease, opacity 150ms ease',
        },
        '&&:hover': { color: 'var(--nt-text-strong)', background: 'var(--nt-fill-hover)' },
        '&&:active': { background: 'var(--nt-fill-press)' },
        '&&:disabled': { opacity: 0.4, background: 'transparent' },
        '& svg': { display: 'block', transition: `transform 240ms ${SPRING}` },
        '&&:active svg': { transform: 'scale(0.88)' },
    },
    'toolNarrow': {
        '&&': { width: 24 },
    },
    // A switch rather than an action: a faint well, in the accent colour.
    'toolMode': {
        '&&&': { width: 28, color: 'var(--nt-accent-text)', background: 'var(--nt-fill)' },
        '&&&:hover': { background: 'var(--nt-fill-press)' },
    },
    'toolOn': {
        '&&&, &&&:hover': { color: 'var(--nt-accent-text)', background: 'var(--nt-accent-wash)' },
    },
    'toolDone': {
        '&&&, &&&:hover': { color: 'var(--nt-ok)', background: 'var(--nt-ok-fill)' },
        '&&& svg': { animation: `$pop 260ms ${SPRING}` },
    },
    'toolStar': {
        '&&&, &&&:hover': { color: 'var(--nt-accent-text)' },
    },
    'pin': {
        transform: 'rotate(38deg)',
    },
    'pinDown': {
        transform: 'none',
    },
    'turning': {
        animation: '$turn 520ms cubic-bezier(0.4, 0, 0.2, 1)',
    },
    'spinning': {
        animation: '$turn 800ms linear infinite',
    },
    'chip': {
        '&&': {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
            height: 24,
            padding: '0 7px',
            borderRadius: 7,
            fontSize: 11.5,
            fontWeight: 500,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            color: 'var(--nt-text-3)',
            transition: 'background 150ms ease, color 150ms ease',
        },
        '&&:not(:disabled):hover': { color: 'var(--nt-text)', background: 'var(--nt-fill-hover)' },
        '& svg': { display: 'block', flexShrink: 0 },
    },
    'chipOn': {
        '&&&, &&&:hover': { color: 'var(--nt-accent-text)', background: 'var(--nt-accent-wash)' },
    },
    'chipActive': {
        '&&&': { color: 'var(--nt-accent-text)' },
        '& svg': { animation: '$breathe 1.3s ease-in-out infinite' },
    },
    'chipFresh': {
        animation: '$appear 260ms ease',
    },
    'target': {
        fontWeight: 600,
        color: 'var(--nt-text-2)',
    },
    'chevron': {
        opacity: 0.7,
        transition: `transform 220ms ${SPRING}`,
    },
    'chevronUp': {
        transform: 'rotate(180deg)',
    },
})

export type CardStyles = ReturnType<typeof useCardStyles>
