// 照片：在手机上压缩成 JPEG（长边 2048），另外生成缩略图；保留拍摄时间和 GPS。
// iPhone 的 HEIC 由 Safari 自己解码，所以这里统一走 <img> → canvas。
import dayjs from 'dayjs'
import exifr from 'exifr'
import { useEffect, useState } from 'react'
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

/** 照片地址：本机拍的直接用本地文件，另一部手机传的从 Mac 读取 */
export function usePhotoSrc(photo: { id: string; blob?: Blob; thumb?: Blob } | null | undefined, size: 'full' | 'thumb'): string | undefined {
  const blob = size === 'thumb' ? photo?.thumb : photo?.blob
  const local = useObjectUrl(blob)
  if (!photo) return undefined
  return blob ? local : photoUrl(photo.id, size)
}

/** 原图的 Blob：本机没有就从 Mac 下载 */
export async function photoBlob(photo: { id: string; blob?: Blob }): Promise<Blob> {
  if (photo.blob) return photo.blob
  const res = await fetch(photoUrl(photo.id, 'full'), { credentials: 'same-origin' })
  if (!res.ok) throw new Error('照片还没传到 Mac 上')
  return res.blob()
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
