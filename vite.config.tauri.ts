import { defineConfig, normalizePath } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import svgr from 'vite-plugin-svgr'
import { fileURLToPath, URL } from 'url'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { previewStage } from './src/tauri/preview/plugin'

/** Names this build on the settings' about page; `+` when there is more in it than the commit. */
function describeBuild() {
    const git = (command: string) => execSync(`git ${command}`, { encoding: 'utf8', cwd: __dirname }).trim()
    const date = new Date().toLocaleDateString('sv-SE')
    try {
        return { commit: git('rev-parse --short HEAD') + (git('status --porcelain') ? '+' : ''), date }
    } catch {
        return { commit: '', date }
    }
}

// https://vitejs.dev/config/
export default defineConfig({
    define: { __BUILD__: JSON.stringify(describeBuild()) },
    plugins: [tsconfigPaths(), react(), svgr(), previewStage()],
    resolve: {
        alias: [
            { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
            // Asks before it sends anything.
            {
                find: '@aptabase/tauri',
                replacement: fileURLToPath(new URL('./src/tauri/analytics.ts', import.meta.url)),
            },
        ],
    },
    // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
    // prevent vite from obscuring rust errors
    clearScreen: false,
    // tauri expects a fixed port, fail if that port is not available
    server: {
        port: 3333,
        strictPort: true,
        // Cargo locks files in there, and the server ends when it cannot watch one.
        watch: { ignored: ['**/src-tauri/**', '**/dist/**', normalizePath(path.resolve(__dirname, 'app')) + '/**'] },
    },
    // to make use of `TAURI_DEBUG` and other env variables
    // https://tauri.studio/v1/api/config#buildconfig.beforedevcommand
    envPrefix: ['VITE_', 'TAURI_'],
    build: {
        // Tauri supports es2021, upgraded to es2020 for async generators
        target: ['es2020', 'chrome87', 'safari14'],
        // don't minify for debug builds
        minify: !process.env.TAURI_DEBUG ? 'esbuild' : false,
        // produce sourcemaps for debug builds
        sourcemap: !!process.env.TAURI_DEBUG,
        rollupOptions: {
            input: [normalizePath(path.resolve(__dirname, 'src/tauri/index.html'))],
            output: {
                dir: 'dist/tauri',
            },
        },
    },
})
