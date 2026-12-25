import type { Plugin } from 'vite'

const STAGE = '/src/tauri/preview/index.html'

/**
 * The preview stage: the app's windows in a browser, on a fake desktop. The dev
 * server opens it at `/`. In `index.html?preview=<label>` the fake Tauri
 * runtime loads before the app. No build contains any of this.
 */
export function previewStage(): Plugin {
    return {
        name: 'preview-stage',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use((request, response, next) => {
                if (request.url !== '/') {
                    next()
                    return
                }
                response.writeHead(302, { Location: STAGE })
                response.end()
            })
        },
        transformIndexHtml(_html, context) {
            const query = context.originalUrl?.split('?')[1] ?? ''
            if (!context.path.endsWith('/src/tauri/index.html') || !new URLSearchParams(query).get('preview')) {
                return
            }
            return [
                {
                    tag: 'script',
                    attrs: { type: 'module', src: '/src/tauri/preview/boot.ts' },
                    injectTo: 'head-prepend',
                },
            ]
        },
    }
}
