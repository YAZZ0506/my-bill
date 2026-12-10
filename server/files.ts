// 照片文件和前端静态文件
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'

export const PHOTO_ID = /^[A-Za-z0-9-]{8,64}$/
export const MAX_PHOTO = 12 * 1024 * 1024
export const MAX_THUMB = 1024 * 1024

export function photoPath(dataDir: string, id: string, size: 'full' | 'thumb'): string {
  return join(dataDir, 'photos', id.slice(0, 2), size === 'thumb' ? `${id}.thumb.jpg` : `${id}.jpg`)
}

export const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

async function writeAtomic(path: string, data: Uint8Array): Promise<void> {
  await mkdir(join(path, '..'), { recursive: true })
  const tmp = `${path}.${process.pid}.tmp`
  await writeFile(tmp, data)
  await rename(tmp, path)
}

export async function savePhoto(dataDir: string, id: string, full: Uint8Array, thumb: Uint8Array): Promise<void> {
  await writeAtomic(photoPath(dataDir, id, 'full'), full)
  await writeAtomic(photoPath(dataDir, id, 'thumb'), thumb)
}

export async function readIfExists(path: string): Promise<Uint8Array | null> {
  try {
    return await readFile(path)
  } catch {
    return null
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
}

/** 前端构建产物里的文件；路径跑出目录或者不存在时返回 null */
export async function readStatic(root: string, urlPath: string): Promise<{ body: Uint8Array; type: string } | null> {
  let rel: string
  try {
    rel = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  const full = normalize(join(root, rel))
  if (full !== root && !full.startsWith(root + sep)) return null
  try {
    const st = await stat(full)
    if (!st.isFile()) return null
    return { body: await readFile(full), type: TYPES[extname(full).toLowerCase()] ?? 'application/octet-stream' }
  } catch {
    return null
  }
}
