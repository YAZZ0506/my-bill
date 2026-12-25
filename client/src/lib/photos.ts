// 照片：在手机上压缩成 JPEG（长边 2048），另外生成缩略图；保留拍摄时间和 GPS。
// iPhone 的 HEIC 由 Safari 自己解码，所以这里统一走 <img> → canvas。
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { db } from '../db/db'
import { photoUrl } from './api'

export interface ProcessedPhoto {
  blob: Blob
  thumb: Blob
  width: number
  height: number
  size: number
  takenAt: string | null
  lat: number | null
  lng: number | null
}

const MAX_EDGE = 2048
const THUMB_EDGE = 360

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    // decode 完成后图片已经在内存里了
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

function render(img: HTMLImageElement, maxEdge: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight))
  const width = Math.round(img.naturalWidth * scale)
  const height = Math.round(img.naturalHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法处理图片')
  ctx.drawImage(img, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve({ blob, width, height }) : reject(new Error('图片压缩失败'))), 'image/jpeg', quality),
  )
}

async function readMeta(file: Blob): Promise<Pick<ProcessedPhoto, 'takenAt' | 'lat' | 'lng'>> {
  try {
    // 只有加照片时才用得到，不放在启动要加载的代码里
    const { default: exifr } = await import('exifr')
    const meta = await exifr.parse(file, { tiff: true, exif: true, gps: true })
    const when: unknown = meta?.DateTimeOriginal ?? meta?.CreateDate
    const lat = typeof meta?.latitude === 'number' ? meta.latitude : null
    const lng = typeof meta?.longitude === 'number' ? meta.longitude : null
    return { takenAt: when instanceof Date ? dayjs(when).format('YYYY-MM-DD HH:mm') : null, lat, lng }
  } catch {
    return { takenAt: null, lat: null, lng: null }
  }
}

export async function processPhoto(file: File): Promise<ProcessedPhoto> {
  const [meta, img] = await Promise.all([readMeta(file), loadImage(file)])
  const full = await render(img, MAX_EDGE, 0.82)
  const thumb = await render(img, THUMB_EDGE, 0.78)
  return { blob: full.blob, thumb: thumb.blob, width: full.width, height: full.height, size: full.blob.size, ...meta }
}

export function useObjectUrl(blob: Blob | undefined | null): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return blob ? url : undefined
}

/** 缩略图地址：本机有就用本地的（自己拍的，或在家时已经存下来的），没有就从 Mac 读取 */
export function useThumbSrc(photo: { id: string; thumb?: Blob } | null | undefined): string | undefined {
  const local = useObjectUrl(photo?.thumb)
  if (!photo) return undefined
  return photo.thumb ? local : photoUrl(photo.id, 'thumb')
}

/** 从 Mac 取原图；取到就存进这部手机，出门也能看。连不上（不在家）或对方还没传上来时返回 null */
async function fetchFullAndKeep(id: string): Promise<Blob | null> {
  try {
    const res = await fetch(photoUrl(id, 'full'), { credentials: 'same-origin', signal: AbortSignal.timeout(20_000) })
    if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) return null
    const blob = await res.blob()
    await db.photos.update(id, { blob }).catch(() => {})
    return blob
  } catch {
    return null
  }
}

export interface FullPhoto {
  /** 能显示的图：原图；拿不到原图时退回缩略图 */
  url?: string
  /** 原图（存相册用） */
  blob?: Blob
  status: 'loading' | 'ready' | 'unavailable'
}

/** 看大图：本机有原图直接用；没有就从 Mac 取一次存下来；不在家拿不到时先给缩略图 */
export function useFullPhoto(photo: { id: string; blob?: Blob; thumb?: Blob } | null | undefined): FullPhoto {
  const [fetched, setFetched] = useState<{ id: string; blob: Blob | null } | null>(null)
  const id = photo?.id
  const hasLocal = !!photo?.blob
  useEffect(() => {
    if (!id || hasLocal) return
    let cancelled = false
    void fetchFullAndKeep(id).then((blob) => {
      if (!cancelled) setFetched({ id, blob })
    })
    return () => {
      cancelled = true
    }
  }, [id, hasLocal])
  const done = fetched?.id === id ? fetched : null
  const blob = photo?.blob ?? done?.blob ?? undefined
  const status = blob ? 'ready' : done ? 'unavailable' : 'loading'
  const fullUrl = useObjectUrl(blob)
  const thumbUrl = useObjectUrl(status === 'unavailable' ? photo?.thumb : undefined)
  return { url: blob ? fullUrl : thumbUrl, blob, status }
}

/** 通过系统分享菜单存回相册（iOS 上选「存储图像」） */
export async function sharePhoto(blob: Blob, name = 'photo.jpg'): Promise<boolean> {
  const file = new File([blob], name, { type: 'image/jpeg' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch {
      return false
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  return true
}
