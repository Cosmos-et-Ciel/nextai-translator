import { useEffect, useMemo, useState } from 'react'
import { isDatedModel, sortModelOptions } from '../../common/components/model-option-filter'
import { CUSTOM_MODEL_ID } from '../../common/constants'
import { getEngine, type Provider } from '../../common/engines'
import type { IModel } from '../../common/engines/interfaces'
import { classifyInlineError } from '../../common/lookup/errors'
import { flushSettings } from './editor'
import { type Option, Select } from './Select'

/** Asked for once per service and key, and only when somebody opens the list. */
const lists = new Map<string, Promise<IModel[]>>()

async function listModels(provider: Provider, apiKey: string | undefined, address: string): Promise<IModel[]> {
    const id = JSON.stringify([provider, apiKey, address])
    const known = lists.get(id)
    if (known) return await known
    const loading = flushSettings().then(() => getEngine(provider).listModels(apiKey))
    lists.set(id, loading)
    loading.then(
        // A key filled in meanwhile, a service that was down: ask again next time.
        (models) => models.length === 0 && lists.delete(id),
        () => lists.delete(id)
    )
    return await loading
}

interface ModelFieldProps {
    provider: Provider
    apiKey?: string
    /** Where the list comes from, for services at an address of the user's. */
    address?: string
    value: string
    onChange: (model: string) => void
    /** What it says when there is none, which can then be picked, too. */
    emptyLabel?: string
    label?: string
}

/** The model: from the list of the service, or any other typed in. */
export function ModelField(props: ModelFieldProps) {
    const { provider, apiKey, address = '', value, onChange, emptyLabel, label } = props
    /** How often the list was opened without there being one. */
    const [tries, setTries] = useState(0)
    const [loaded, setLoaded] = useState<{ models: IModel[]; error?: string }>()

    useEffect(() => {
        setTries(0)
        setLoaded(undefined)
    }, [provider, apiKey, address])

    useEffect(() => {
        if (tries === 0) return
        let isCurrent = true
        listModels(provider, apiKey, address).then(
            (models) => isCurrent && setLoaded({ models: models.filter((it) => it.id !== CUSTOM_MODEL_ID) }),
            (error) => isCurrent && setLoaded({ models: [], error: String(error?.message ?? error) })
        )
        return () => {
            isCurrent = false
        }
    }, [tries, provider, apiKey, address])

    const options = useMemo(() => {
        const models = sortModelOptions(loaded?.models ?? [])
        const [dated, plain] = [models.filter(isDatedModel), models.filter((it) => !isDatedModel(it))]
        const toOption = ({ id, name, description }: IModel): Option => ({
            value: id,
            label: name || id,
            keywords: description,
        })
        const known = [...plain, ...dated].map(toOption)
        // The one in use is always there, whatever the service says.
        if (value && !known.some((it) => it.value === value)) known.unshift({ value, label: value })
        if (emptyLabel) known.unshift({ value: '', label: emptyLabel })
        return known
    }, [loaded, value, emptyLabel])

    const message = !loaded
        ? undefined
        : loaded.error !== undefined
        ? `没有取到列表：${classifyInlineError(loaded.error).title}。可以直接输入模型名称。`
        : loaded.models.length === 0
        ? apiKey === '' || apiKey === undefined
            ? '填好 API Key 后会列出模型，也可以直接输入名称。'
            : '这个服务没有给出列表，请直接输入模型名称。'
        : undefined

    return (
        <Select
            value={value}
            options={options}
            onChange={onChange}
            custom={(query) =>
                options.some((it) => it.value === query) ? undefined : { value: query, label: `使用「${query}」` }
            }
            searchPlaceholder='搜索，或输入模型名称'
            onOpen={() => {
                if (loaded?.models.length) return
                setLoaded(undefined)
                setTries((n) => n + 1)
            }}
            message={message}
            isBusy={tries > 0 && !loaded}
            label={label}
        />
    )
}
