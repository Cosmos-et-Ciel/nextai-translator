export interface IModel {
    id: string
    name: string
    description?: string
}

export interface IMessage {
    role: string
    content: string
}

export interface IMessageRequest {
    rolePrompt: string
    commandPrompt: string
    modelOverride?: string
    thinkingBudget?: number
    /** Turns the model's thinking on or off for this request; the setting decides when absent. */
    thinking?: boolean
    onMessage: (message: { content: string; role: string; isFullText?: boolean }) => Promise<void>
    /** Streamed reasoning ("thinking") text, for models that expose it. */
    onReasoning?: (content: string) => void
    onError: (error: string) => void
    onFinished: (reason: string) => void
    onStatusCode?: (statusCode: number) => void
    signal: AbortSignal
}

export interface IEngine {
    checkLogin: () => Promise<boolean>
    isLocal(): boolean
    supportCustomModel(): boolean
    getModel(): Promise<string>
    /** Whether `model` thinks before it answers, and can be told not to. */
    canSkipThinking(model: string): Promise<boolean>
    listModels(apiKey: string | undefined): Promise<IModel[]>
    sendMessage(req: IMessageRequest): Promise<void>
}
