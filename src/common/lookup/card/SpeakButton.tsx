import { RxSpeakerLoud } from 'react-icons/rx'
import SpeakerMotion from '../../components/SpeakerMotion'
import { useSettings } from '../../hooks/useSettings'
import { useSpeech } from '../../hooks/useSpeech'
import { describeDownload, useVoiceDownload } from '../../hooks/useVoiceDownload'
import type { LangCode } from '../../lang'
import { Icon } from './icons'
import { ProgressRing } from './ProgressRing'
import type { CardStyles } from './styles'

interface SpeakButtonProps {
    text: string
    lang: LangCode
    label: string
    className: string
    styles: CardStyles
}

/** Reads `text` aloud with the voice set for its language. Key it by the text: a new one stops the old. */
export function SpeakButton({ text, lang, label, className, styles }: SpeakButtonProps) {
    const { tts } = useSettings().settings
    const { isLoading, isSpeaking, toggle } = useSpeech({
        text,
        lang,
        provider: tts?.provider,
        voice: tts?.voices?.find((voice) => voice.lang === lang)?.voice,
        rate: tts?.rate,
        volume: tts?.volume,
    })
    const download = useVoiceDownload(isLoading)
    return (
        <button
            type='button'
            className={`${className} ${isSpeaking ? styles.toolOn : ''}`}
            onClick={toggle}
            disabled={!text.trim()}
            title={download !== undefined ? describeDownload(download) : isSpeaking ? '停止朗读' : label}
            aria-label={label}
            aria-pressed={isSpeaking}
        >
            {download !== undefined ? (
                <ProgressRing value={download} />
            ) : isLoading ? (
                <Icon name='loading' className={styles.spinning} />
            ) : isSpeaking ? (
                <SpeakerMotion size={14} style={{ display: 'block' }} />
            ) : (
                <RxSpeakerLoud size={14} />
            )}
        </button>
    )
}
