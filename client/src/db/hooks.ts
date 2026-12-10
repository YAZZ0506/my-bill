import type { Bucket, Category, Expense, Member } from '@shared/types'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { alive, db } from './db'

export interface Lookup {
  members: Member[]
  buckets: Bucket[]
  categories: Category[]
  member: (id: string | null | undefined) => Member | undefined
  bucket: (id: string) => Bucket | undefined
  category: (id: string) => Category | undefined
}

/** 成员、大类、分类基本每个页面都要用，一次查好 */
export function useLookup(): Lookup | undefined {
  const data = useLiveQuery(async () => {
    const [members, buckets, categories] = await Promise.all([
      db.members.orderBy('sort').filter(alive).toArray(),
      db.buckets.orderBy('sort').filter(alive).toArray(),
      db.categories.orderBy('sort').filter(alive).toArray(),
    ])
    return { members, buckets, categories }
  }, [])
  return useMemo(() => {
    if (!data) return undefined
    const m = new Map(data.members.map((x) => [x.id, x]))
    const b = new Map(data.buckets.map((x) => [x.id, x]))
    const c = new Map(data.categories.map((x) => [x.id, x]))
    return {
      ...data,
      member: (id) => (id ? m.get(id) : undefined),
      bucket: (id) => b.get(id),
      category: (id) => c.get(id),
    }
  }, [data])
}

export function bucketName(b: Bucket, lk: Lookup): string {
  if (b.name) return b.name
  const s = lk.member(b.spenderId)?.name ?? '?'
  if (b.spenderId === b.payerId) return `${s}花的`
  return `${s}刷${lk.member(b.payerId)?.name ?? '?'}的卡`
}

/** 筛选标签、图例用的短名字 */
export function bucketShort(b: Bucket, lk: Lookup): string {
  if (b.name && b.name.length <= 5) return b.name
  if (b.spenderId === b.payerId) return lk.member(b.spenderId)?.name ?? '?'
  return `刷${lk.member(b.payerId)?.name ?? '?'}卡`
}

export const isCardBucket = (b: Bucket) => b.spenderId !== b.payerId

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
