import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Provider } from '../../common/engines'
import type { IUpdateActionOption } from '../../common/internal-services/action'
import type { Action } from '../../common/internal-services/db'
import { actionService } from '../../common/services/action'
import type { ISettings } from '../../common/types'
import { modeItems } from '../translator/modes'
import { Button, Choice, Group, Page, Row, TextArea, TextField } from './controls'
import { flushSettings, useSettingsEditor } from './editor'
import { ModelField } from './ModelField'
import { useNav } from './nav'
import { connectionOf, hasKey, providerForm } from './providers'
import { providerOptions } from './pages/ModelPage'
import { type Option, Select } from './Select'
import { useSettingsStyles } from './styles'

export const NEW_ACTION = '新动作'

const ABOUT: Record<string, string> = {
    'translate': '译成目标语言；单个词语给出词典式的释义。',
    'polishing': '用原文的语言改写得更通顺。',
    'summarize': '用目标语言概括要点。',
    'analyze': '翻译，并讲解其中的语法。',
    'explain-code': '逐步讲解一段代码或命令。',
}

const PLACEHOLDERS: [string, string][] = [
    ['${sourceLang}', '原文语言'],
    ['${targetLang}', '目标语言'],
    ['${text}', '原文'],
]

/** The value the setting for the default action has for this one. */
function modeOf(action: Action) {
    return (action.mode ?? String(action.id)) as ISettings['defaultTranslateMode']
}

const isUntouched = ({ name, mode, commandPrompt, rolePrompt }: Action) =>
    !mode && name === NEW_ACTION && !commandPrompt?.trim() && !rolePrompt?.trim()

/** One action, in place of the list. What is changed is saved at once, like everything here. */
export function ActionEditor({ action: saved }: { action: Action }) {
    const styles = useSettingsStyles()
    const { openAction } = useNav()
    const { values, update, save } = useSettingsEditor()
    const [edits, setEdits] = useState<IUpdateActionOption>({})
    const action: Action = { ...saved, ...edits }
    const id = saved.id as number
    const isBuiltin = Boolean(action.mode)
    const isDefault = values.defaultTranslateMode === modeOf(saved)

    const change = (patch: IUpdateActionOption) => {
        setEdits((current) => ({ ...current, ...patch }))
        save(async () => {
            const current = await actionService.get(id)
            if (current) await actionService.update(current, patch)
        })
    }

    const remove = () => {
        if (isDefault) update({ defaultTranslateMode: 'translate' })
        save(() => actionService.delete(id))
        openAction(undefined)
    }

    // One that was only created is of no use to anybody.
    const latest = useRef(action)
    latest.current = action
    useEffect(
        () => () => {
            if (!isUntouched(latest.current)) return
            // What is still being typed counts, too, and is saved first.
            void flushSettings()
            save(async () => {
                const current = await actionService.get(id)
                if (current && isUntouched(current)) await actionService.delete(id)
            })
        },
        [id, save]
    )

    const name = useRef<HTMLDivElement>(null)
    useLayoutEffect(() => {
        if (isUntouched(latest.current)) name.current?.querySelector('input')?.select()
    }, [])

    const [{ label }] = modeItems([action])
    return (
        <Page
            section='actions'
            title={label}
            onBack={() => {
                void flushSettings()
                openAction(undefined)
            }}
            tool={
                isDefault ? (
                    <span className={styles.badge}>默认动作</span>
                ) : (
                    <Button look='bare' onClick={() => update({ defaultTranslateMode: modeOf(saved) })}>
                        设为默认动作
                    </Button>
                )
            }
        >
            {isBuiltin ? (
                <Group>
                    <Row
                        label={ABOUT[action.mode as string] ?? label}
                        hint='内置动作的提示词不能改。想要别的效果，可以新建一个动作。'
                    />
                </Group>
            ) : (
                <div ref={name}>
                    <PromptGroup action={action} onChange={change} />
                </div>
            )}
            <ModelGroup action={action} onChange={change} />
            {!isBuiltin && (
                <div className={styles.foot}>
                    <DeleteButton onDelete={remove} />
                </div>
            )}
        </Page>
    )
}

interface PartProps {
    action: Action
    onChange: (patch: IUpdateActionOption) => void
}

function PromptGroup({ action, onChange }: PartProps) {
    const styles = useSettingsStyles()
    const area = useRef<HTMLTextAreaElement>()
    const insert = (text: string) => {
        if (!area.current?.isConnected) return
        area.current.focus()
        // Keeps what was typed undoable, and tells React.
        document.execCommand('insertText', false, text)
    }
    return (
        <Group>
            <Row label='名称'>
                <TextField value={action.name} onChange={(name) => name && onChange({ name })} />
            </Row>
            <Row label='指令' hint='告诉模型要做什么，原文会自动附在后面。' isStacked>
                <TextArea
                    value={action.commandPrompt ?? ''}
                    onChange={(commandPrompt) => onChange({ commandPrompt })}
                    placeholder='例如：把下面的文字翻译成 ${targetLang}，语气正式，保留专有名词的原文。'
                    onFocus={(element) => {
                        area.current = element
                    }}
                />
                <div className={styles.placeholders}>
                    插入
                    {PLACEHOLDERS.map(([code, meaning]) => (
                        <button
                            key={code}
                            type='button'
                            className={styles.placeholder}
                            // The caret stays where the text goes.
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => insert(code)}
                            title={`运行时换成${meaning}`}
                        >
                            {meaning}
                        </button>
                    ))}
                </div>
            </Row>
            <Row label='角色' hint='可以不填。告诉模型它是谁，例如：你是一位法律翻译。' isStacked>
                <TextArea
                    value={action.rolePrompt ?? ''}
                    onChange={(rolePrompt) => onChange({ rolePrompt: rolePrompt || undefined })}
                    onFocus={(element) => {
                        area.current = element
                    }}
                />
            </Row>
            <Row label='结果的格式'>
                <Choice
                    value={action.outputRenderingFormat ?? 'text'}
                    options={[
                        { value: 'text', label: '纯文本' },
                        { value: 'markdown', label: 'Markdown' },
                        { value: 'latex', label: 'LaTeX' },
                    ]}
                    onChange={(format) => onChange({ outputRenderingFormat: format === 'text' ? undefined : format })}
                    label='结果的格式'
                />
            </Row>
        </Group>
    )
}

const FOLLOW = ''

function ModelGroup({ action, onChange }: PartProps) {
    const { values } = useSettingsEditor()
    const { provider } = action
    const form = provider && providerForm(provider)
    const options: Option<Provider | typeof FOLLOW>[] = [
        { value: FOLLOW, label: '和「模型」页相同' },
        ...providerOptions(values),
    ]
    const thinking =
        action.thinking === undefined ? 'follow' : action.thinking ? action.thinkingLevel ?? 'medium' : 'off'
    return (
        <Group title='用哪个模型'>
            <Row
                label='服务商'
                alert={
                    form && form.fields.some((it) => it.isSecret && !it.isOptional) && !hasKey(form, values)
                        ? '还没有填写它的 Key。先到「模型」页选中它并填写，再选回原来的服务商。'
                        : undefined
                }
            >
                <Select
                    value={provider ?? FOLLOW}
                    options={options}
                    onChange={(next) =>
                        onChange({
                            provider: next === FOLLOW ? undefined : next,
                            // Each has models of its own.
                            apiModel: undefined,
                            thinking: undefined,
                            thinkingLevel: undefined,
                        })
                    }
                />
            </Row>
            {form?.model && (
                <Row label='模型'>
                    <ModelField
                        provider={form.id}
                        {...connectionOf(form, values)}
                        value={action.apiModel ?? ''}
                        onChange={(apiModel) => onChange({ apiModel: apiModel || undefined })}
                        emptyLabel='和「模型」页相同'
                    />
                </Row>
            )}
            {provider === 'Claude' && (
                <Row label='回答前先思考'>
                    <Select
                        value={thinking}
                        options={[
                            { value: 'follow', label: '和「模型」页相同' },
                            { value: 'off', label: '不思考' },
                            { value: 'low', label: '思考，强度低' },
                            { value: 'medium', label: '思考，强度中' },
                            { value: 'high', label: '思考，强度高' },
                        ]}
                        onChange={(next) =>
                            onChange({
                                thinking: next === 'follow' ? undefined : next !== 'off',
                                thinkingLevel: next === 'follow' || next === 'off' ? undefined : (next as 'low'),
                            })
                        }
                    />
                </Row>
            )}
        </Group>
    )
}

/** Asks once more, in its own place. */
function DeleteButton({ onDelete }: { onDelete: () => void }) {
    const [isSure, setIsSure] = useState(false)
    useEffect(() => {
        if (!isSure) return
        const timer = window.setTimeout(() => setIsSure(false), 4000)
        return () => window.clearTimeout(timer)
    }, [isSure])
    return (
        <Button look='danger' icon='trash' onClick={() => (isSure ? onDelete() : setIsSure(true))}>
            {isSure ? '再点一次，确定删除' : '删除动作'}
        </Button>
    )
}
