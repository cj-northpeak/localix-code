/**
 * Images a paste or a drop brings into the composer, as image parts (their bytes as base64). What
 * else a drop carries is read by `drop-data.ts`.
 */
import type { DraftPart } from '@localix-code/contracts'

/** The bytes of `file` as base64. */
export function readBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      const url = typeof reader.result === 'string' ? reader.result : ''
      resolve(url.slice(url.indexOf(',') + 1))
    })
    reader.addEventListener('error', () =>
      reject(reader.error ?? new Error('could not read the image')),
    )
    reader.readAsDataURL(file)
  })
}

/** The image files among `files`, read as parts; empty when there are none. */
export function readImages(files: readonly File[]): Promise<DraftPart[]> {
  const images = files.filter((file) => file.type.startsWith('image/'))
  return Promise.all(
    images.map(async (file) => ({
      kind: 'image' as const,
      mime: file.type,
      data: await readBase64(file),
      name: file.name || null,
    })),
  )
}

/** What a browser calls every picture copied from a screen or a page: no name of its own. */
const NAMELESS = 'image.png'

/** The images in a clipboard, as parts; empty when there are none. */
export async function imageParts(data: DataTransfer): Promise<DraftPart[]> {
  const parts = await readImages([...data.files])
  return parts.map((part) =>
    'data' in part && part.name === NAMELESS ? { ...part, name: null } : part,
  )
}
