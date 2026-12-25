import { type SpeechOptions, useSpeech } from '../hooks/useSpeech'
import SpeakerMotion from './SpeakerMotion'
import { RxSpeakerLoud } from 'react-icons/rx'
import { IconBaseProps } from 'react-icons'
import { SpinnerIcon } from './SpinnerIcon'

interface ISpeakerIconProps extends Omit<IconBaseProps, 'lang'>, SpeechOptions {
    divRef?: React.Ref<HTMLDivElement>
}

export function SpeakerIcon({
    divRef,
    provider,
    text,
    lang,
    voice,
    rate,
    volume,
    onWordBoundary,
    onPlaybackEnd,
    ...iconProps
}: ISpeakerIconProps) {
    const { isLoading, isSpeaking, toggle } = useSpeech({
        provider,
        text,
        lang,
        voice,
        rate,
        volume,
        onWordBoundary,
        onPlaybackEnd,
    })
    const iconSize = iconProps.size ?? '1em'
    const Icon = isSpeaking ? SpeakerMotion : RxSpeakerLoud

    return (
        <div
            ref={divRef}
            style={{
                alignItems: 'center',
                display: 'inline-flex',
                flexShrink: 0,
                height: iconSize,
                justifyContent: 'center',
                lineHeight: 0,
                width: iconSize,
            }}
            onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                toggle()
            }}
        >
            {isLoading ? (
                <SpinnerIcon {...iconProps} size='80%' style={{ ...iconProps.style, display: 'block' }} />
            ) : (
                <Icon style={{ display: 'block' }} {...iconProps} />
            )}
        </div>
    )
}
