// 轻提示和「记好啦」的爪印动画
import type { AvatarId } from '@shared/types'
import { IconPaw } from '@tabler/icons-react'
import { useSyncExternalStore } from 'react'
import { Mascot } from './Mascot'

interface ToastState {
  id: number
  text: string
  action?: { label: string; run: () => void }
}
interface CelebrateState {
  id: number
  avatar: AvatarId
  card?: string
}

let toast: ToastState | null = null
/** 一直留着的提示（有新版本）：别的提示说完之后再回来，不会被一句「记好啦」顶掉 */
let pinned: ToastState | null = null
let celebrate: CelebrateState | null = null
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function showToast(text: string, action?: ToastState['action'], ms = 2600): void {
  const id = ++seq
  toast = { id, text, action }
  emit()
  setTimeout(() => {
    if (toast?.id === id) {
      toast = pinned
      emit()
    }
  }, ms)
}

export function pinToast(text: string, action: NonNullable<ToastState['action']>): void {
  pinned = { id: ++seq, text, action }
  toast ??= pinned
  emit()
}

export function showCelebrate(avatar: AvatarId, card?: string): void {
  const id = ++seq
  celebrate = { id, avatar, card }
  emit()
  setTimeout(() => {
    if (celebrate?.id === id) {
      celebrate = null
      emit()
    }
  }, 1100)
}

const PAWS = Array.from({ length: 9 }, (_, i) => {
  const angle = (i / 9) * Math.PI * 2 + 0.3
  const dist = 90 + (i % 3) * 26
  return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist - 30, rot: (i % 2 ? 1 : -1) * (20 + i * 8), delay: (i % 4) * 40 }
})

export function Overlays() {
  useSyncExternalStore(subscribe, () => `${toast?.id ?? 0}|${celebrate?.id ?? 0}`)
  return (
    <>
      {celebrate && (
        <div key={celebrate.id} className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          <div className="relative">
            <Mascot avatar={celebrate.avatar} card={celebrate.card} size={96} className="anim-hop" />
            {PAWS.map((p, i) => (
              <IconPaw
                key={i}
                size={22}
                className="absolute top-1/2 left-1/2 -mt-3 -ml-3 text-honey"
                style={{
                  ['--dx' as string]: `${p.dx}px`,
                  ['--dy' as string]: `${p.dy}px`,
                  ['--rot' as string]: `${p.rot}deg`,
                  animation: `paw-fly 0.9s ease-out ${p.delay}ms both`,
                }}
              />
            ))}
          </div>
        </div>
      )}
      {toast && (
        <div
          key={toast.id}
          className="fixed left-1/2 z-50 flex w-max max-w-[min(448px,calc(100vw-32px))] items-center gap-3 rounded-[20px] border-[1.5px] border-ink bg-ink px-4 py-2 text-[14px] text-cream"
          style={{ bottom: 'calc(96px + env(safe-area-inset-bottom))', animation: 'toast-in .22s ease both', transform: 'translateX(-50%)' }}
        >
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              className="shrink-0 font-semibold text-honey"
              onClick={() => {
                toast?.action?.run()
                if (toast === pinned) pinned = null
                toast = pinned
                emit()
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </>
  )
}
