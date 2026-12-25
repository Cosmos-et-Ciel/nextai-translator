import { useEffect, useMemo, useState } from 'react'
import { useSpeech } from '../../../common/hooks/useSpeech'
import { describeDownload, useVoiceDownload } from '../../../common/hooks/useVoiceDownload'
import type { LangCode } from '../../../common/lang'
import { langName } from '../../../common/lookup/card/languages'
import { ProgressRing } from '../../../common/lookup/card/ProgressRing'
import { langCode2TTSLang, ttsLangTestTextMap } from '../../../common/tts'
import { isLocalTTSLanguage } from '../../../common/tts/local-tts'
import type { ISettings } from '../../../common/types'
import { Button, Choice, Group, Page, Row, Slider } from '../controls'
import { useSettingsEditor } from '../editor'
import { SwitchRow } from '../rows'
import { Select } from '../Select'

type Speech = NonNullable<ISettings['tts']>

/** The voices of Windows; they come in some time after the page asks for them. */
function useSystemVoices(): SpeechSynthesisVoice[] {
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
    useEffect(() => {
        const synthesis = window.speechSynthesis
        if (!synthesis) return
        const read = () => setVoices(synthesis.getVoices())
        read()
        synthesis.addEventListener('voiceschanged', read)
        return () => synthesis.removeEventListener('voiceschanged', read)
    }, [])
    return voices
}

/** The languages the system can read, with their voices. */
export function voicesByLanguage(voices: SpeechSynthesisVoice[], isLocal: boolean) {
    return (Object.entries(langCode2TTSLang) as [LangCode, string][])
        .filter(([lang]) => lang !== 'lzh' && !(isLocal && isLocalTTSLanguage(lang)))
        .map(([lang, tag]) => ({
            lang,
            voices: voices.filter((it) => it.lang === tag || it.lang.split(/[-_]/)[0] === lang),
        }))
        .filter((it) => it.voices.length > 0)
}

export function SpeechPage() {
    const { values, update } = useSettingsEditor()
    const speech: Speech = values.tts ?? {}
    const change = (patch: Partial<Speech>) => update({ tts: { ...speech, ...patch } })
    const isLocal = speech.provider !== 'WebSpeech'
    const systemVoices = useSystemVoices()
    const languages = useMemo(() => voicesByLanguage(systemVoices, isLocal), [systemVoices, isLocal])
    const voiceOf = (lang: LangCode) => speech.voices?.find((it) => it.lang === lang)?.voice ?? ''
    return (
        <Page section='speech'>
            <Group title='声音'>
                <Row
                    label='用什么朗读'
                    hint={
                        isLocal
                            ? '中文和英语用在本机运行的 AI 语音，第一次用时下载：中文约 170 MB，英语约 320 MB。其他语言用系统语音。'
                            : '用 Windows 自带的语音，不需要下载。'
                    }
                    keywords='tts 语音 引擎'
                >
                    <Choice
                        value={isLocal ? 'LocalTTS' : 'WebSpeech'}
                        options={[
                            { value: 'LocalTTS', label: 'AI 语音' },
                            { value: 'WebSpeech', label: '系统语音' },
                        ]}
                        onChange={(provider) => change({ provider })}
                        label='用什么朗读'
                    />
                </Row>
                <Row label='语速'>
                    <Slider
                        value={speech.rate ?? 10}
                        onChange={(rate) => change({ rate })}
                        min={5}
                        max={20}
                        format={(rate) => `${(rate / 10).toFixed(1)}×`}
                    />
                </Row>
                <Row label='音量'>
                    <Slider
                        value={speech.volume ?? 100}
                        onChange={(volume) => change({ volume })}
                        min={5}
                        max={100}
                        step={5}
                        format={(volume) => `${volume}%`}
                    />
                </Row>
                <Row label='试听'>
                    <Sample speech={speech} lang='zh-Hans' label='中文' />
                    <Sample speech={speech} lang='en' label='英语' />
                </Row>
            </Group>
            <Group title={isLocal ? '其他语言的系统语音' : '各语言的语音'}>
                {languages.map(({ lang, voices }) => (
                    <Row key={lang} label={langName(lang)} keywords='语音 声音'>
                        <Sample speech={speech} lang={lang} />
                        <Select
                            value={voiceOf(lang)}
                            options={[
                                { value: '', label: '默认' },
                                ...voices.map((it) => ({ value: it.voiceURI, label: it.name })),
                            ]}
                            onChange={(voice) =>
                                change({
                                    voices: [
                                        ...(speech.voices ?? []).filter((it) => it.lang !== lang),
                                        ...(voice ? [{ lang, voice }] : []),
                                    ],
                                })
                            }
                        />
                    </Row>
                ))}
                {languages.length === 0 && (
                    <Row label='没有找到' hint='可以在 Windows 设置的「时间和语言 › 语音」里添加，然后重启本应用。' />
                )}
            </Group>
            <Group title='主窗口'>
                <SwitchRow
                    name='readSelectedWordsFromInputElementsText'
                    label='在原文里选中文字时朗读'
                    hint='选中整段原文时不读。'
                />
            </Group>
        </Page>
    )
}

interface SampleProps {
    speech: Speech
    lang: LangCode
    label?: string
}

function Sample({ speech, lang, label }: SampleProps) {
    const { isLoading, isSpeaking, toggle } = useSpeech({
        text: ttsLangTestTextMap[lang] ?? ttsLangTestTextMap.en,
        lang,
        provider: speech.provider,
        voice: speech.voices?.find((it) => it.lang === lang)?.voice,
        rate: speech.rate,
        volume: speech.volume,
    })
    const download = useVoiceDownload(isLoading)
    const title = download === undefined ? (isSpeaking ? '停止' : '试听') : describeDownload(download)
    return (
        <Button
            look={label ? 'plain' : 'bare'}
            icon={download === undefined ? (isSpeaking ? 'stop' : 'speaker') : undefined}
            isBusy={isLoading && download === undefined}
            onClick={toggle}
            title={title}
            aria-label={label ? `${title} ${label}` : title}
        >
            {download !== undefined && <ProgressRing value={download} size={13} />}
            {download !== undefined && download < 1 ? `${Math.floor(download * 100)}%` : label}
        </Button>
    )
}
