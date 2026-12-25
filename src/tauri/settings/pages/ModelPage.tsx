import { createElement, type ReactNode, useEffect, useRef, useState } from 'react'
import { engineIcons, getEngine, type Provider } from '../../../common/engines'
import { Icon } from '../../../common/lookup/card/icons'
import type { ISettings } from '../../../common/types'
import { Button, Group, MoreRows, Page, Row, TextField } from '../controls'
import { useSettingsEditor } from '../editor'
import { ModelField } from '../ModelField'
import { type ProbeResult, probeService } from '../probe'
import {
    connectionOf,
    currentModel,
    followUps,
    hasKey,
    isConfigured,
    keySource,
    MINIMAX_REGIONS,
    type ProviderField,
    type ProviderForm,
    providerForm,
    PROVIDERS,
} from '../providers'
import { ChoiceRow, SelectRow, StepperRow, SwitchRow } from '../rows'
import { type Option, Select } from '../Select'
import { useSettingsStyles } from '../styles'

export function providerOptions(settings: ISettings): Option<Provider>[] {
    return PROVIDERS.map((form) => ({
        value: form.id,
        label: form.name,
        icon: createElement(engineIcons[form.id], { size: 15 }),
        note: hasKey(form, settings) ? '已填写' : form.note,
        keywords: `${form.id} ${form.keywords ?? ''}`,
    }))
}

export function ModelPage() {
    const { values, update } = useSettingsEditor()
    const form = providerForm(values.provider)
    return (
        <Page section='model'>
            <Group title='翻译服务'>
                <Row label='服务商' keywords='provider 引擎'>
                    <Select
                        value={values.provider}
                        options={providerOptions(values)}
                        onChange={(provider) => update({ provider })}
                        fallback={form.name}
                    />
                </Row>
                {form.id === 'MiniMax' && (
                    <ChoiceRow
                        name='miniMaxAPIURL'
                        label='平台'
                        hint='Key 只能在签发它的那个平台上用。'
                        options={MINIMAX_REGIONS}
                    />
                )}
                {form.fields.map((field, i) => (
                    <FieldRow key={field.name} form={form} field={field} isFirst={i === 0} />
                ))}
                {form.model && <ModelRow form={form} />}
                <TestRow form={form} />
                {(form.more || form.id === 'Azure') && (
                    <MoreRows label='更多选项'>
                        {form.more?.map((field) => <FieldRow key={field.name} form={form} field={field} />)}
                        {form.id === 'Azure' && (
                            <StepperRow
                                name='azMaxWords'
                                label='回答的长度上限'
                                hint='单位是 token，太小会截断长文。'
                                min={256}
                                max={32768}
                                step={256}
                            />
                        )}
                    </MoreRows>
                )}
            </Group>
            <ThinkingGroup form={form} />
        </Page>
    )
}

function FieldRow({ form, field, isFirst }: { form: ProviderForm; field: ProviderField; isFirst?: boolean }) {
    const { values, update } = useSettingsEditor()
    const { name, label, hint, placeholder, isSecret } = field
    const source = isFirst ? keySource(form, values) : undefined
    let text: ReactNode = hint
    if (source) {
        text = (
            <>
                {source[0] === '获取教程' ? (
                    <a href={source[1]}>{source[0]}</a>
                ) : (
                    <>
                        在 <a href={source[1]}>{source[0]}</a> 获取。
                    </>
                )}
                {hint}
            </>
        )
    }
    return (
        <Row label={label} hint={text} keywords={`${hint ?? ''} 密钥 令牌 token`}>
            <TextField
                // Another service has its own.
                key={name}
                value={values[name] ?? ''}
                onChange={(value) => update({ [name]: value, ...followUps(form, name, values) })}
                placeholder={placeholder}
                isSecret={isSecret}
            />
        </Row>
    )
}

function ModelRow({ form }: { form: ProviderForm }) {
    const { values, update } = useSettingsEditor()
    const { model } = form
    if (!model) return null
    return (
        <Row label='模型' hint={model.hint} keywords='model'>
            <ModelField
                provider={form.id}
                {...connectionOf(form, values)}
                value={currentModel(form, values)}
                onChange={(value) => update({ [model.name]: value, ...followUps(form, model.name, values) })}
            />
        </Row>
    )
}

function TestRow({ form }: { form: ProviderForm }) {
    const styles = useSettingsStyles()
    const { values } = useSettingsEditor()
    const [result, setResult] = useState<ProbeResult>()
    const [isRunning, setIsRunning] = useState(false)
    const run = useRef<AbortController>()

    // What was tried is no longer what is set.
    const tried = JSON.stringify([form.id, connectionOf(form, values), currentModel(form, values)])
    useEffect(() => {
        setResult(undefined)
        setIsRunning(false)
        return () => run.current?.abort()
    }, [tried])

    const test = async () => {
        run.current?.abort()
        const controller = new AbortController()
        run.current = controller
        setIsRunning(true)
        const answer = await probeService(controller.signal)
        if (controller.signal.aborted) return
        setIsRunning(false)
        setResult(answer)
    }

    return (
        <Row
            label='测试连接'
            keywords='检查 可用'
            hint={
                result && !result.ok ? (
                    <div className={styles.detail}>{result.detail}</div>
                ) : (
                    '翻译一句短文本，看看服务是否正常。'
                )
            }
        >
            {result && (
                <span className={`${styles.result} ${result.ok ? styles.resultOk : styles.resultBad}`} role='status'>
                    <Icon name={result.ok ? 'check' : 'alert'} size={13} weight={2.4} />
                    {result.ok ? `可用，${(result.ms / 1000).toFixed(1)} 秒出字` : result.title}
                </span>
            )}
            <Button onClick={() => void test()} isBusy={isRunning} disabled={isRunning || !isConfigured(form, values)}>
                {result ? '再测一次' : '测试'}
            </Button>
        </Row>
    )
}

const LEVELS = [
    { value: 'low' as const, label: '低' },
    { value: 'medium' as const, label: '中' },
    { value: 'high' as const, label: '高' },
]

/** Whether the model can be told to think or not to; undefined until that is known. */
function useCanChooseThinking({ id }: ProviderForm, model: string): boolean | undefined {
    const [answer, setAnswer] = useState<boolean>()
    useEffect(() => {
        let isCurrent = true
        // Both take the setting for every model.
        if (id === 'Gemini' || id === 'Ollama') {
            setAnswer(true)
            return
        }
        setAnswer(undefined)
        getEngine(id)
            .canSkipThinking(model)
            .then((can) => isCurrent && setAnswer(can))
            .catch(() => undefined)
        return () => {
            isCurrent = false
        }
    }, [id, model])
    return answer
}

function ThinkingGroup({ form }: { form: ProviderForm }) {
    const { values } = useSettingsEditor()
    const model = currentModel(form, values)
    const canChoose = useCanChooseThinking(form, model)
    const isClaude = form.id === 'Claude'
    const isOn = isClaude ? values.claudeThinking : values.thinkingEnabled
    const draft = (
        <SwitchRow
            name='draftFirst'
            label='先出快译，再精修'
            hint='马上给出不思考的译文，思考完再检查和修正，会多用一些 token。单个词语只用快译。'
            isInner
        />
    )
    if (form.id === 'MiniMax' && model === 'MiniMax-M4') {
        return (
            <Group title='思考'>
                <SelectRow
                    name='miniMaxM4ThinkingLevel'
                    label='思考强度'
                    hint='MiniMax-M4 总会先思考再回答。'
                    options={[
                        { value: 'auto', label: '自动' },
                        ...LEVELS,
                        { value: 'xhigh', label: '很高' },
                        { value: 'max', label: '最高' },
                    ]}
                />
            </Group>
        )
    }
    if (canChoose === false) {
        return (
            <Group title='思考'>
                <Row
                    label='回答前先思考'
                    hint={`${model || form.name} 是否思考由它自己决定，这里不能开关。`}
                    keywords='thinking 推理'
                />
            </Group>
        )
    }
    return (
        <Group title='思考'>
            <SwitchRow
                name={isClaude ? 'claudeThinking' : 'thinkingEnabled'}
                label='回答前先思考'
                hint='译得更准，也更慢。'
                keywords='thinking 推理'
            />
            {isOn && isClaude && <ChoiceRow name='claudeThinkingLevel' label='思考强度' options={LEVELS} isInner />}
            {isOn && form.id !== 'Ollama' && draft}
        </Group>
    )
}
