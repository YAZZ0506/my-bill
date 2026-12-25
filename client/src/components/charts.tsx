// 线条风图表：环形图、叠加柱状图、占比条、走势图、涨跌柱。都是纯 SVG，深咖色描边。
import { dayLabel, diffDays, timeTicks } from '@shared/dates'
import { type ReactNode, useRef } from 'react'

const INK = '#4A3B33'
const MUTE = '#8A7A70'

export interface Segment {
  key: string
  value: number
  color: string
}

export function Donut({ segments, size = 120, children }: { segments: Segment[]; size?: number; children?: ReactNode }) {
  const r = 42
  const c = 2 * Math.PI * r
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0)
  const parts = segments.filter((s) => s.value > 0)
  const gap = parts.length > 1 ? 1.6 : 0
  let offset = 0
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="#F3EDE6" strokeWidth="16" />
        <g transform="rotate(-90 60 60)" fill="none" strokeWidth="16">
          {total > 0 &&
            parts.map((s) => {
              const len = (s.value / total) * c
              const el = (
                <circle
                  key={s.key}
                  cx="60"
                  cy="60"
                  r={r}
                  stroke={s.color}
                  strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`}
                  strokeDashoffset={-offset}
                />
              )
              offset += len
              return el
            })}
        </g>
        <circle cx="60" cy="60" r="50" fill="none" stroke={INK} strokeWidth="1.5" />
        <circle cx="60" cy="60" r="34" fill="none" stroke={INK} strokeWidth="1.5" />
      </svg>
      {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
  )
}

export interface BarColumn {
  key: string
  label: string
  segments: Segment[]
  highlight?: boolean
}

/** 叠加柱状图。maxLabel 显示在左上角（比如最高那天的金额） */
export function StackedBars({
  columns,
  height = 120,
  maxLabel,
  onPick,
}: {
  columns: BarColumn[]
  height?: number
  maxLabel?: (max: number) => string
  onPick?: (key: string) => void
}) {
  const W = 300
  const top = 14
  const base = height - 20
  const n = columns.length
  const slot = W / n
  const bw = Math.max(3, Math.min(26, slot * 0.62))
  const totals = columns.map((col) => col.segments.reduce((s, x) => s + x.value, 0))
  const max = Math.max(1, ...totals)
  const scale = (base - top) / max
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${height}`} role="img" aria-label="支出柱状图">
      {maxLabel && totals.some((t) => t > 0) && (
        <>
          <line x1="0" y1={top} x2={W} y2={top} stroke="#E6D9CC" strokeDasharray="3 3" />
          <text x="2" y={top - 4} fontSize="10" fill={MUTE}>
            {maxLabel(max)}
          </text>
        </>
      )}
      <line x1="0" y1={base} x2={W} y2={base} stroke={INK} strokeWidth="1.2" />
      {columns.map((col, i) => {
        const x = i * slot + (slot - bw) / 2
        let y = base
        const total = totals[i]
        return (
          <g key={col.key} onClick={onPick ? () => onPick(col.key) : undefined} style={onPick ? { cursor: 'pointer' } : undefined}>
            <rect x={i * slot} y={0} width={slot} height={height} fill="transparent" />
            {total > 0 ? (
              <>
                {col.segments.map((s) => {
                  if (s.value <= 0) return null
                  const h = s.value * scale
                  y -= h
                  return <rect key={s.key} x={x} y={y} width={bw} height={h} fill={s.color} />
                })}
                <rect x={x} y={base - total * scale} width={bw} height={total * scale} rx={Math.min(3, bw / 3)} fill="none" stroke={INK} strokeWidth="1.2" />
              </>
            ) : (
              <rect x={x} y={base - 4} width={bw} height="4" rx="1.5" fill="none" stroke="#C9B8AA" strokeWidth="1" strokeDasharray="2 2" />
            )}
            {col.label && (
              <text
                x={i * slot + slot / 2}
                y={height - 5}
                fontSize="11"
                textAnchor="middle"
                fill={col.highlight ? INK : MUTE}
                fontWeight={col.highlight ? 700 : 400}
              >
                {col.label}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** 横向占比条 */
export function SplitBar({ segments, height = 12 }: { segments: Segment[]; height?: number }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0)
  return (
    <div className="flex overflow-hidden rounded-full border-[1.5px] border-ink bg-white" style={{ height }}>
      {total > 0 &&
        segments
          .filter((s) => s.value > 0)
          .map((s, i) => (
            <span
              key={s.key}
              style={{ width: `${(s.value / total) * 100}%`, background: s.color, borderLeft: i ? `1px solid ${INK}` : undefined }}
            />
          ))}
    </div>
  )
}

export interface ChartPoint {
  date: string
  value: number
}

/** 网格线用很淡的墨色，放在白卡片和浅色底上都合适 */
const GRID = { stroke: INK, strokeOpacity: 0.13 }
/** 圆点之间至少隔这么远；挤在一起的只画后面那个 */
const DOT_GAP = 8
const MAX_DOTS = 28

/** 刻度落在整齐的数字上（1、2、2.5、5 × 10 的几次方） */
function niceTicks(lo: number, hi: number, want: number): number[] {
  const mag = 10 ** Math.floor(Math.log10((hi - lo) / want))
  const step = ([1, 2, 2.5, 5].find((k) => (hi - lo) / (k * mag) <= want) ?? 10) * mag
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v)
  return out
}

/** 上下留一点空；全是正数时不画到 0 以下 */
function valueDomain(values: number[]): [number, number] {
  const max = Math.max(...values)
  const min = Math.min(...values)
  const pad = (max - min || Math.max(1, Math.abs(max) * 0.1)) * 0.14
  return [min >= 0 ? Math.max(0, min - pad) : min - pad, max + pad]
}

/**
 * 走势图：横轴按真实日期排，隔得久的点就离得远。
 * 点一下或左右滑选中最近的一天，由页面显示那天的详情；再点一次取消。
 */
export function TrendChart({
  points,
  color,
  format,
  selected,
  onSelect,
  height = 156,
}: {
  points: ChartPoint[]
  color: string
  /** 纵轴刻度的写法 */
  format: (v: number) => string
  selected: string | null
  onSelect: (date: string | null) => void
  height?: number
}) {
  const gesture = useRef<{ x: number; scrubbing: boolean } | null>(null)
  if (points.length === 0) return null

  const W = 330
  const R = 7
  const top = 8
  const base = height - 22
  const [lo, hi] = valueDomain(points.map((p) => p.value))
  const ticks = niceTicks(lo, hi, 4)
  const labels = ticks.map(format)
  const left = Math.max(...labels.map((t) => t.length)) * 5.7 + 8
  const start = points[0].date
  const end = points[points.length - 1].date
  const days = diffDays(end, start)
  const xOf = (date: string) => (days ? left + (diffDays(date, start) / days) * (W - left - R) : (left + W - R) / 2)
  const yOf = (v: number) => base - ((v - lo) / (hi - lo)) * (base - top)
  const xy = points.map((p) => ({ ...p, x: xOf(p.date), y: yOf(p.value) }))
  const last = xy[xy.length - 1]
  const line = xy.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  // 每次更新一个圆点。更新得太勤、圆点会连成一串时就不画了，只留最后一个
  const dots: typeof xy = []
  for (const p of xy.slice(0, -1).reverse()) if ((dots.at(-1)?.x ?? last.x) - p.x >= DOT_GAP) dots.push(p)
  const active = xy.findIndex((p) => p.date === selected)
  const current = xy[active]

  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    return xy.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best)).date
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return onSelect(null)
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!step) return
    e.preventDefault()
    const from = active < 0 ? xy.length - 1 : active
    onSelect(xy[Math.max(0, Math.min(xy.length - 1, from + step))].date)
  }

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${W} ${height}`}
      className="block cursor-pointer touch-pan-y select-none outline-none"
      role="slider"
      tabIndex={0}
      aria-label="走势图，左右键查看每次更新"
      aria-valuemin={0}
      aria-valuemax={xy.length - 1}
      aria-valuenow={active < 0 ? xy.length - 1 : active}
      aria-valuetext={`${dayLabel((current ?? last).date)} ${format((current ?? last).value)}`}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        gesture.current = { x: e.clientX, scrubbing: false }
      }}
      onPointerMove={(e) => {
        const g = gesture.current
        if (!g) return
        // 手指横着动了才算在看图，竖着滑还是滚动页面
        if (!g.scrubbing && Math.abs(e.clientX - g.x) < 4) return
        if (!g.scrubbing) e.currentTarget.setPointerCapture(e.pointerId)
        g.scrubbing = true
        onSelect(nearest(e))
      }}
      onPointerUp={(e) => {
        if (gesture.current && !gesture.current.scrubbing) {
          const date = nearest(e)
          onSelect(date === selected ? null : date)
        }
        gesture.current = null
      }}
      onPointerCancel={() => {
        gesture.current = null
      }}
    >
      {ticks.map((v, i) => (
        <g key={v}>
          <line x1={left} y1={yOf(v)} x2={W} y2={yOf(v)} {...GRID} />
          <text x={left - 6} y={yOf(v) + 3.5} fontSize="10" textAnchor="end" fill={MUTE}>
            {labels[i]}
          </text>
        </g>
      ))}
      <line x1={left} y1={base} x2={W} y2={base} {...GRID} />
      {days > 0 && (
        <>
          <path d={`${line} L${last.x.toFixed(1)} ${base} L${xy[0].x.toFixed(1)} ${base} Z`} fill={color} opacity="0.5" />
          <path d={line} fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </>
      )}
      {current && <line x1={current.x} y1={top} x2={current.x} y2={base} stroke={INK} strokeWidth="1" />}
      {dots.length <= MAX_DOTS && dots.map((p) => <circle key={p.date} cx={p.x} cy={p.y} r="2.6" fill="#fff" stroke={INK} strokeWidth="1.4" />)}
      <circle cx={last.x} cy={last.y} r="4" fill={color} stroke={INK} strokeWidth="1.6" />
      {current && <circle cx={current.x} cy={current.y} r="5" fill="#F2B66D" stroke={INK} strokeWidth="1.6" />}
      {timeTicks(start, end).map((t) => {
        const x = xOf(t.date)
        const anchor = x < left + 10 ? 'start' : x > W - 14 ? 'end' : 'middle'
        return (
          <text key={t.date} x={anchor === 'start' ? left : anchor === 'end' ? W : x} y={height - 6} fontSize="10" textAnchor={anchor} fill={MUTE}>
            {t.label}
          </text>
        )
      })}
    </svg>
  )
}

/** 小卡片里的迷你走势，只看个大概 */
export function Sparkline({ points, color, height = 26 }: { points: ChartPoint[]; color: string; height?: number }) {
  if (points.length < 2) return <div style={{ height }} />
  const [lo, hi] = valueDomain(points.map((p) => p.value))
  const start = points[0].date
  const days = diffDays(points[points.length - 1].date, start) || 1
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${((diffDays(p.date, start) / days) * 100).toFixed(1)} ${(height - 1.5 - ((p.value - lo) / (hi - lo)) * (height - 3)).toFixed(1)}`).join(' ')
  return (
    <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden className="block">
      <path d={`${line} L100 ${height} L0 ${height} Z`} fill={color} opacity="0.75" />
      <path d={line} fill="none" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** 涨跌柱：往上是多了，往下是少了。点一根看具体数字 */
export function DeltaBars({
  items,
  selected,
  onSelect,
  height = 120,
}: {
  items: { key: string; label: string; value: number; name: string }[]
  selected: string
  onSelect: (key: string) => void
  height?: number
}) {
  const W = 330
  const top = 6
  const base = height - 22
  const hi = Math.max(0, ...items.map((i) => i.value))
  const lo = Math.min(0, ...items.map((i) => i.value))
  const scale = (base - top) / (hi - lo || 1)
  const zero = top + hi * scale
  const slot = W / items.length
  const bw = Math.min(24, slot * 0.6)
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${height}`} className="block" role="group" aria-label="每月变化">
      {items.map((it, i) => {
        const h = Math.max(1.5, Math.abs(it.value) * scale)
        const x = i * slot + (slot - bw) / 2
        const on = it.key === selected
        return (
          <g key={it.key} onClick={() => onSelect(it.key)} role="button" aria-label={it.name} style={{ cursor: 'pointer' }}>
            <rect x={i * slot} y="0" width={slot} height={height} rx="8" fill={on ? '#FFF1DC' : 'transparent'} />
            <rect x={x} y={it.value >= 0 ? zero - h : zero} width={bw} height={h} rx={Math.min(3, h / 2)} fill={it.value >= 0 ? '#A9D4B2' : '#E9A99B'} stroke={INK} strokeWidth="1.2" />
            <text x={i * slot + slot / 2} y={height - 6} fontSize="10.5" textAnchor="middle" fill={on ? INK : MUTE} fontWeight={on ? 700 : 400}>
              {it.label}
            </text>
          </g>
        )
      })}
      <line x1="0" y1={zero} x2={W} y2={zero} stroke={INK} strokeWidth="1.2" pointerEvents="none" />
    </svg>
  )
}
