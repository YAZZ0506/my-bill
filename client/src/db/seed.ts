import type { Bucket, Category, Member } from '@shared/types'
import { db, syncFields } from './db'
import { seedDemo } from './demo'

export const DEFAULT_MEMBERS: Pick<Member, 'id' | 'name' | 'avatar' | 'sort'>[] = [
  { id: 'm-miao', name: '喵喵', avatar: 'cat-orange', sort: 0 },
  { id: 'm-wang', name: '汪汪', avatar: 'dog-shiba', sort: 1 },
]

export const DEFAULT_BUCKETS: Pick<Bucket, 'id' | 'name' | 'spenderId' | 'payerId' | 'statementDay' | 'sort'>[] = [
  { id: 'b-miao', name: null, spenderId: 'm-miao', payerId: 'm-miao', statementDay: null, sort: 0 },
  { id: 'b-wang', name: null, spenderId: 'm-wang', payerId: 'm-wang', statementDay: null, sort: 1 },
  { id: 'b-card', name: null, spenderId: 'm-miao', payerId: 'm-wang', statementDay: 5, sort: 2 },
]

export const DEFAULT_CATEGORIES: Pick<Category, 'id' | 'name' | 'icon' | 'color' | 'sort'>[] = [
  { id: 'c-food', name: '吃饭买菜', icon: 'kitchen', color: '#F9D7B5', sort: 0 },
  { id: 'c-daily', name: '生活用品', icon: 'basket', color: '#BFD8EC', sort: 1 },
  { id: 'c-clothes', name: '衣服', icon: 'shirt', color: '#EBC3D9', sort: 2 },
  { id: 'c-snack', name: '零食', icon: 'cookie', color: '#FFE29A', sort: 3 },
  { id: 'c-transport', name: '交通', icon: 'car', color: '#C7E3C2', sort: 4 },
  { id: 'c-travel', name: '节假日旅行', icon: 'plane', color: '#D9CBEA', sort: 5 },
  { id: 'c-other', name: '其他', icon: 'dots', color: '#E3D8CC', sort: 6 },
]

let seeding: Promise<void> | null = null

/** 第一次打开时写入默认成员、大类、分类，并放一些演示数据（多次调用只执行一次） */
export function ensureSeed(): Promise<void> {
  seeding ??= seed()
  return seeding
}

async function seed(): Promise<void> {
  const count = await db.members.count()
  if (count > 0) return
  const base = { ...syncFields(), dirty: 0 as const }
  await db.transaction('rw', [db.members, db.buckets, db.categories], async () => {
    await db.members.bulkAdd(DEFAULT_MEMBERS.map((m) => ({ ...base, ...m })))
    await db.buckets.bulkAdd(DEFAULT_BUCKETS.map((b) => ({ ...base, ...b })))
    await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c) => ({ ...base, ...c, hidden: 0 as const })))
  })
  await seedDemo()
}
