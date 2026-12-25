import type { Category, Expense, Member, PaymentMethod } from '@shared/types'
import { todayStr } from '@shared/dates'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useSyncExternalStore } from 'react'
import { alive, db } from './db'
import { liveStore } from './live'

export interface Lookup {
  members: Member[]
  methods: PaymentMethod[]
  categories: Category[]
  member: (id: string | null | undefined) => Member | undefined
  method: (id: string | null | undefined) => PaymentMethod | undefined
  category: (id: string) => Category | undefined
}

const lookupStore = liveStore(async (): Promise<Lookup> => {
  const [members, methods, categories] = await Promise.all([
    db.members.orderBy('sort').filter(alive).toArray(),
    db.methods.orderBy('sort').filter(alive).toArray(),
    db.categories.orderBy('sort').filter(alive).toArray(),
  ])
  const m = new Map(members.map((x) => [x.id, x]))
  const pm = new Map(methods.map((x) => [x.id, x]))
  const c = new Map(categories.map((x) => [x.id, x]))
  return {
    members,
    methods,
    categories,
    member: (id) => (id ? m.get(id) : undefined),
    method: (id) => (id ? pm.get(id) : undefined),
    category: (id) => c.get(id),
  }
})

export const loadLookup = lookupStore.load
/** 成员、支付方式、分类基本每个页面都要用，全 App 共用一份 */
export const useLookup = lookupStore.use

/** 有账单日的支付方式（信用卡），统计页按账单周期汇总 */
export const isCreditCard = (m: PaymentMethod | undefined) => !!m?.statementDay

/** 查过的时间段先留着：再次打开页面时马上有内容，不会先闪一下「没有记账」 */
const seen = new Map<string, Expense[]>()

export async function loadExpenses(start: string, end: string): Promise<Expense[]> {
  const rows = await db.expenses.where('date').between(start, end, true, true).filter(alive).toArray()
  if (seen.size > 40) seen.clear()
  seen.set(`${start}|${end}`, rows)
  return rows
}

/** 还没查到时是 undefined */
export function useExpenses(start: string, end: string): Expense[] | undefined {
  return useLiveQuery(() => loadExpenses(start, end), [start, end], seen.get(`${start}|${end}`))
}

/** 全部的账，搜索用。整张表一次读出来再挑，比让数据库一条条过滤快得多 */
export function useAllExpenses(): Expense[] | undefined {
  return useLiveQuery(async () => (await db.expenses.toArray()).filter(alive))
}

/** 每笔账有几张照片。只数索引，不把照片本身读出来 */
export function usePhotoCounts(expenseIds: string[]): Map<string, number> {
  const key = expenseIds.join(',')
  const keys = useLiveQuery(
    () => (expenseIds.length ? db.photos.where('[expenseId+deleted]').anyOf(expenseIds.map((id) => [id, 0])).keys() : []),
    [key],
  )
  return useMemo(() => {
    const m = new Map<string, number>()
    for (const k of keys ?? []) {
      const [id] = k as unknown as [string, number]
      m.set(id, (m.get(id) ?? 0) + 1)
    }
    return m
  }, [keys])
}

function subscribeDay(cb: () => void): () => void {
  const timer = setInterval(cb, 60_000)
  document.addEventListener('visibilitychange', cb)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', cb)
  }
}

/** 今天的日期。主屏幕 App 常常在后台过夜，再切回来时会跟着变 */
export const useToday = (): string => useSyncExternalStore(subscribeDay, todayStr)
