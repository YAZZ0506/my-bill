// 线条风图表：环形图、叠加柱状图、占比条、折线图。都是纯 SVG，深咖色描边。
import type { ReactNode } from 'react'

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

/** 折线图（资产走势） */
export function LineChart({
  points,
  height = 110,
  color = '#A9D4B2',
  format,
}: {
  points: { label: string; value: number }[]
  height?: number
  color?: string
  format?: (v: number) => string
}) {
  const W = 300
  const top = 16
  const base = height - 20
  if (points.length === 0) return null
  const values = points.map((p) => p.value)
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || Math.max(1, Math.abs(max) * 0.1)
  const lo = min - span * 0.15
  const hi = max + span * 0.1
  const xs = (i: number) => (points.length === 1 ? W / 2 : 8 + (i / (points.length - 1)) * (W - 16))
  const ys = (v: number) => base - ((v - lo) / (hi - lo)) * (base - top)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(p.value).toFixed(1)}`).join(' ')
  const area = `${line} L${xs(points.length - 1).toFixed(1)} ${base} L${xs(0).toFixed(1)} ${base} Z`
  const every = Math.ceil(points.length / 6)
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${height}`} role="img" aria-label="走势图">
      <path d={area} fill={color} opacity="0.45" />
      <line x1="0" y1={base} x2={W} y2={base} stroke={INK} strokeWidth="1.2" />
      <path d={line} fill="none" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={xs(i)} cy={ys(p.value)} r={i === points.length - 1 ? 3.5 : 2.2} fill="#fff" stroke={INK} strokeWidth="1.4" />
          {((i % every === 0 && points.length - 1 - i >= Math.ceil(every / 2)) || i === points.length - 1) && (
            <text
              x={i === 0 ? 0 : i === points.length - 1 ? W : xs(i)}
              y={height - 5}
              fontSize="10"
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              fill={MUTE}
            >
              {p.label}
            </text>
          )}
        </g>
      ))}
      {format && (
        <text x={W - 2} y={top - 5} fontSize="10" textAnchor="end" fill={MUTE}>
          最高 {format(max)}
        </text>
      )}
    </svg>
  )
}
