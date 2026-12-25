import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../bindings', () => ({ commands: {}, events: {} }))

import { settingKeys } from '../../../common/settings-schema'
import type { ISettings } from '../../../common/types'
import { webdavSettingKeys } from '../../../common/webdav-merge'
import { withoutSaved } from '../editor'
import { voicesByLanguage } from '../pages/SpeechPage'
import { describeSyncError, settingName } from '../SyncGroup'

const voice = (lang: string, name = lang) => ({ lang, name, voiceURI: name }) as SpeechSynthesisVoice

describe('voicesByLanguage', () => {
    const voices = [voice('zh-CN', 'Huihui'), voice('en-GB', 'Hazel'), voice('en-US', 'Zira'), voice('ja-JP', 'Haruka')]

    it('has the languages that can be read, with their voices', () => {
        const found = Object.fromEntries(voicesByLanguage(voices, false).map((it) => [it.lang, it.voices.length]))
        expect(found).toMatchObject({ 'zh-Hans': 1, 'en': 2, 'ja': 1 })
        expect(found.fr).toBeUndefined()
    })

    it('leaves out what is read on the computer', () => {
        expect(voicesByLanguage(voices, true).map((it) => it.lang)).toEqual(['ja'])
    })
})

describe('the sync', () => {
    it('has a name for every setting that can be changed here', () => {
        const nameless = webdavSettingKeys.filter((key) => settingName(key) === settingName('?'))
        expect(nameless).toEqual([
            'automaticCheckForUpdates',
            'chatgptModel',
            'azMaxWords',
            'autoTranslate',
            'i18n',
            'selectInputElementsText',
            'iconSize',
            'noModelsAPISupport',
        ])
    })

    it('has something to say about every error', () => {
        const files = ['src/common/webdav-sync.ts', 'src/common/webdav-schedule.ts', 'src/tauri/webdav.ts']
        const source = files.map((file) => readFileSync(resolve(process.cwd(), file), 'utf8')).join('\n')
        const codes = [...source.matchAll(/new SyncError\(\s*'([\w-]+)'/g)].map((it) => it[1])
        expect(codes.length).toBeGreaterThan(5)
        // Only the extension has to ask for the right to talk to a server.
        for (const code of codes.filter((it) => it !== 'permission'))
            expect([code, describeSyncError(code)]).not.toEqual([code, describeSyncError('?')])
    })
})

describe('withoutSaved', () => {
    it('keeps what has changed again in the meantime', () => {
        const edits: Partial<ISettings> = { fontSize: 17, themeType: 'dark', apiURL: 'x' }
        expect(withoutSaved(edits, { fontSize: 16, themeType: 'dark' })).toEqual({ fontSize: 17, apiURL: 'x' })
    })
})

describe('the pages', () => {
    it('name settings that exist', () => {
        const pages = ['SelectionPage', 'TranslationPage', 'HotkeysPage', 'SpeechPage', 'AppearancePage', 'AboutPage']
        for (const page of pages) {
            const source = readFileSync(resolve(process.cwd(), `src/tauri/settings/pages/${page}.tsx`), 'utf8')
            for (const [, name] of source.matchAll(/<\w+Row\b[^>]*?\bname='(\w+)'/g))
                expect(settingKeys).toContain(name)
        }
    })
})
