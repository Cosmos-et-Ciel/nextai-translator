import type { ISettings } from '../../common/types'
import { Choice, Row, type RowProps, Stepper, Switch, TextField } from './controls'
import { useSettingsEditor } from './editor'
import { type Option, Select } from './Select'

/** The names of the settings that hold a `T`. */
type Of<T> = { [K in keyof ISettings]-?: NonNullable<ISettings[K]> extends T ? K : never }[keyof ISettings]
export type TextSetting = {
    [K in keyof ISettings]-?: string extends NonNullable<ISettings[K]> ? K : never
}[keyof ISettings]
type Texts = Exclude<Of<string>, undefined>

type BoundProps<K> = Omit<RowProps, 'children'> & { name: K }

/** A setting that is on or off. */
export function SwitchRow({ name, isInverted, ...row }: BoundProps<Of<boolean>> & { isInverted?: boolean }) {
    const { values, update } = useSettingsEditor()
    return (
        <Row {...row}>
            <Switch
                value={Boolean(values[name]) !== Boolean(isInverted)}
                onChange={(value) => update({ [name]: value !== Boolean(isInverted) })}
            />
        </Row>
    )
}

/** A setting with a handful of values, all in sight. */
export function ChoiceRow<K extends Texts>({
    name,
    options,
    ...row
}: BoundProps<K> & { options: { value: NonNullable<ISettings[K]> & string; label: string }[] }) {
    const { values, update } = useSettingsEditor()
    return (
        <Row {...row}>
            <Choice
                value={(values[name] ?? '') as NonNullable<ISettings[K]> & string}
                options={options}
                onChange={(value) => update({ [name]: value })}
                label={row.label}
            />
        </Row>
    )
}

export function SelectRow<K extends Texts>({ name, options, ...row }: BoundProps<K> & { options: Option[] }) {
    const { values, update } = useSettingsEditor()
    return (
        <Row {...row}>
            <Select
                value={(values[name] as string | undefined) ?? ''}
                options={options}
                onChange={(value) => update({ [name]: value })}
            />
        </Row>
    )
}

export function StepperRow({
    name,
    min,
    max,
    step,
    unit,
    ...row
}: BoundProps<Of<number>> & { min: number; max: number; step?: number; unit?: string }) {
    const { values, update } = useSettingsEditor()
    return (
        <Row {...row}>
            <Stepper
                value={values[name] ?? min}
                onChange={(value) => update({ [name]: value })}
                min={min}
                max={max}
                step={step}
                unit={unit}
            />
        </Row>
    )
}

export function TextRow({
    name,
    placeholder,
    isSecret,
    ...row
}: BoundProps<TextSetting> & { placeholder?: string; isSecret?: boolean }) {
    const { values, update } = useSettingsEditor()
    return (
        <Row {...row}>
            <TextField
                value={values[name] ?? ''}
                onChange={(value) => update({ [name]: value })}
                placeholder={placeholder}
                isSecret={isSecret}
            />
        </Row>
    )
}
