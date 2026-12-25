export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed'
export type Save = () => Promise<unknown>

/** Saves one thing after the other. What fails is kept, and tried again before the next one. */
export class SaveQueue {
    private last: Promise<void> = Promise.resolve()
    private waiting = 0
    private failed: Save[] = []

    constructor(private readonly report: (status: SaveStatus) => void) {}

    /** Without anything new, only tries again what failed. */
    readonly add = (save?: Save): void => {
        this.report('saving')
        this.waiting++
        this.last = this.last.then(() => this.run(save))
    }

    /** Resolves when all that was added has had its turn. */
    settled(): Promise<void> {
        return this.last
    }

    private async run(save?: Save) {
        // In the order they were made: a later change has the last word.
        const saves = save ? [...this.failed, save] : this.failed
        this.failed = []
        for (const it of saves) {
            try {
                await it()
            } catch (error) {
                console.error('Failed to save the settings', error)
                this.failed.push(it)
            }
        }
        this.waiting--
        if (this.failed.length > 0) this.report('failed')
        else if (this.waiting === 0) this.report('saved')
    }
}
