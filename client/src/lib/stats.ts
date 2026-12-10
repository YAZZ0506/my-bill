import type { Expense } from '@shared/types'

export const sumUsd = (list: Expense[]) => list.reduce((s, e) => s + e.amountUsd, 0)

export function groupSum<K>(list: Expense[], key: (e: Expense) => K): Map<K, number> {
  const m = new Map<K, number>()
  for (const e of list) m.set(key(e), (m.get(key(e)) ?? 0) + e.amountUsd)
  return m
}

export function groupList<K>(list: Expense[], key: (e: Expense) => K): Map<K, Expense[]> {
  const m = new Map<K, Expense[]>()
  for (const e of list) {
    const k = key(e)
    const arr = m.get(k)
    if (arr) arr.push(e)
    else m.set(k, [e])
  }
  return m
}

/** 新的在前：先按日期，再按记账时间 */
export const byNewest = (a: Expense, b: Expense) =>
  a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1

/** 涨跌百分比；上期为 0 时返回 null */
export function changePct(current: number, previous: number): number | null {
  if (previous <= 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

export function changeText(pct: number | null, unit: string): { text: string; tone: 'good' | 'bad' | 'mute' } {
  if (pct === null) return { text: `${unit}没有记录`, tone: 'mute' }
  if (pct === 0) return { text: `和${unit}持平`, tone: 'mute' }
  return pct < 0
    ? { text: `比${unit}少 ${Math.abs(pct)}%`, tone: 'good' }
    : { text: `比${unit}多 ${pct}%`, tone: 'bad' }
}
