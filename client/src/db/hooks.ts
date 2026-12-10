import type { Category, Expense, Member, PaymentMethod } from '@shared/types'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { alive, db } from './db'

export interface Lookup {
  members: Member[]
  methods: PaymentMethod[]
  categories: Category[]
  member: (id: string | null | undefined) => Member | undefined
  method: (id: string | null | undefined) => PaymentMethod | undefined
  category: (id: string) => Category | undefined
}

/** 成员、支付方式、分类基本每个页面都要用，一次查好 */
export function useLookup(): Lookup | undefined {
  const data = useLiveQuery(async () => {
    const [members, methods, categories] = await Promise.all([
      db.members.orderBy('sort').filter(alive).toArray(),
      db.methods.orderBy('sort').filter(alive).toArray(),
      db.categories.orderBy('sort').filter(alive).toArray(),
    ])
    return { members, methods, categories }
  }, [])
  return useMemo(() => {
    if (!data) return undefined
    const m = new Map(data.members.map((x) => [x.id, x]))
    const pm = new Map(data.methods.map((x) => [x.id, x]))
    const c = new Map(data.categories.map((x) => [x.id, x]))
    return {
      ...data,
      member: (id) => (id ? m.get(id) : undefined),
      method: (id) => (id ? pm.get(id) : undefined),
      category: (id) => c.get(id),
    }
  }, [data])
}

/** 有账单日的支付方式（信用卡），统计页按账单周期汇总 */
export const isCreditCard = (m: PaymentMethod | undefined) => !!m?.statementDay

export function useExpenses(start: string, end: string): Expense[] | undefined {
  return useLiveQuery(
    () => db.expenses.where('date').between(start, end, true, true).filter(alive).toArray(),
    [start, end],
  )
}

/** 每笔账有几张照片 */
export function usePhotoCounts(expenseIds: string[]): Map<string, number> {
  const key = expenseIds.join(',')
  const rows = useLiveQuery(
    () => (expenseIds.length ? db.photos.where('expenseId').anyOf(expenseIds).filter(alive).toArray() : []),
    [key],
  )
  return useMemo(() => {
    const m = new Map<string, number>()
    for (const p of rows ?? []) m.set(p.expenseId, (m.get(p.expenseId) ?? 0) + 1)
    return m
  }, [rows])
}
