import { commands } from '../bindings'

/** Windows OCR misses small print, and refuses pictures larger than this. */
const MAX_SIDE = 4096
const MIN_SIDE = 1200

/** Reads the text in a picture. Whatever the page can show will do; Windows gets a PNG. */
export async function readImage(file: Blob): Promise<string> {
    const image = await createImageBitmap(file)
    try {
        const longest = Math.max(image.width, image.height)
        const scale = longest > MAX_SIDE ? MAX_SIDE / longest : longest < MIN_SIDE ? 2 : 1
        const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('No canvas to draw the picture on')
        // Dark print on nothing would end up black on black.
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.imageSmoothingQuality = 'high'
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        const png = await toBase64(await canvas.convertToBlob({ type: 'image/png' }))
        return (await commands.recognizeImage(png)).trim()
    } finally {
        image.close()
    }
}

function toBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
    })
}
