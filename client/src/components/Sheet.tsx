// 从底部弹出的面板，以及看大图的全屏层
import type { Photo } from '@shared/types'
import { IconMapPin, IconShare, IconX } from '@tabler/icons-react'
import { type ReactNode, useEffect } from 'react'
import { photoBlob, sharePhoto, usePhotoSrc } from '@/lib/photos'
import { showToast } from './Toast'

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <button type="button" aria-label="关闭" className="anim-fade absolute inset-0 bg-ink/35" onClick={onClose} />
      <div
        className="anim-sheet relative w-full max-w-[480px] rounded-t-3xl border-[1.5px] border-b-0 border-ink bg-cream px-4 pt-3"
        style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-faint" />
        {title && <div className="mb-3 text-center text-[16px] font-semibold">{title}</div>}
        {children}
      </div>
    </div>
  )
}

export function PhotoViewer({ photo, onClose }: { photo: Pick<Photo, 'id' | 'blob' | 'takenAt' | 'lat' | 'lng'> | null; onClose: () => void }) {
  const url = usePhotoSrc(photo, 'full')
  if (!photo) return null
  const share = async () => {
    try {
      await sharePhoto(await photoBlob(photo))
    } catch (err) {
      showToast(err instanceof Error ? err.message : '存不了')
    }
  }
  return (
    <div className="anim-fade fixed inset-0 z-50 flex flex-col bg-black">
      <div className="safe-top flex items-center justify-between px-4 pb-2 text-white">
        <button type="button" onClick={onClose} aria-label="关闭" className="press">
          <IconX size={26} />
        </button>
        <button type="button" onClick={share} className="press flex items-center gap-1 text-[14px]">
          <IconShare size={20} />
          存到相册
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto" style={{ touchAction: 'pinch-zoom' }}>
        {url && <img src={url} alt="照片" className="max-h-full max-w-full object-contain" />}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pt-2 text-[13px] text-white/80" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <span>{photo.takenAt ? `拍摄于 ${photo.takenAt}` : '没有拍摄时间'}</span>
        {photo.lat !== null && photo.lng !== null ? (
          <a
            className="flex items-center gap-1 underline"
            href={`https://maps.apple.com/?ll=${photo.lat},${photo.lng}&q=${encodeURIComponent('拍摄地点')}`}
            target="_blank"
            rel="noreferrer"
          >
            <IconMapPin size={15} />
            {photo.lat.toFixed(4)}, {photo.lng.toFixed(4)}
          </a>
        ) : (
          <span>没有位置信息</span>
        )}
      </div>
    </div>
  )
}
