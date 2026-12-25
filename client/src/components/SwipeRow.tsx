// 左滑露出「删除」，点整行进入编辑
import { IconTrash } from '@tabler/icons-react'
import { type ReactNode, useRef, useState } from 'react'

const ACTION_W = 76

export function SwipeRow({ children, onOpen, onDelete }: { children: ReactNode; onOpen: () => void; onDelete: () => void }) {
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number; base: number; locked: 'h' | 'v' | null } | null>(null)
  const moved = useRef(false)

  const onPointerDown = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY, base: x, locked: null }
    moved.current = false
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.locked) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      s.locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
      if (s.locked === 'h') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    if (s.locked !== 'h') return
    moved.current = true
    setDragging(true)
    setX(Math.max(-ACTION_W * 1.3, Math.min(0, s.base + dx)))
  }
  const onPointerUp = () => {
    if (start.current?.locked === 'h') setX((v) => (v < -ACTION_W / 2 ? -ACTION_W : 0))
    start.current = null
    setDragging(false)
  }

  return (
    <div className="row-dash relative overflow-hidden">
      <button
        type="button"
        onClick={() => {
          setX(0)
          onDelete()
        }}
        className="absolute inset-y-0 right-0 flex items-center justify-center gap-1 bg-bad text-[13px] text-white"
        // 没滑开时藏起来，不然红底会从行与行的缝里透出一条细线；收回的动画走完再藏
        style={{ width: ACTION_W, visibility: x === 0 ? 'hidden' : 'visible', transition: x === 0 ? 'visibility 0s .2s' : 'none' }}
        tabIndex={x === 0 ? -1 : 0}
      >
        <IconTrash size={16} />
        删除
      </button>
      <div
        role="button"
        tabIndex={0}
        className="relative bg-white select-none"
        style={{ transform: `translateX(${x}px)`, transition: dragging ? 'none' : 'transform .2s ease', touchAction: 'pan-y' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={() => {
          if (moved.current) return
          if (x !== 0) setX(0)
          else onOpen()
        }}
        onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      >
        {children}
      </div>
    </div>
  )
}
