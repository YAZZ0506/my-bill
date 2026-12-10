import { db, syncFields } from './db'
import { DEFAULT_CATEGORIES, DEFAULT_MEMBERS, DEFAULT_METHODS } from './defaults'
import { seedDemo } from './demo'

let seeding: Promise<void> | null = null

/** 第一次打开时写入默认成员、支付方式、分类，并放一些演示数据（多次调用只执行一次） */
export function ensureSeed(): Promise<void> {
  seeding ??= seed()
  return seeding
}

async function seed(): Promise<void> {
  const count = await db.members.count()
  if (count > 0) return
  const base = { ...syncFields(), dirty: 0 as const }
  await db.transaction('rw', [db.members, db.methods, db.categories], async () => {
    await db.members.bulkAdd(DEFAULT_MEMBERS.map((m) => ({ ...base, ...m })))
    await db.methods.bulkAdd(DEFAULT_METHODS.map((m) => ({ ...base, ...m, hidden: 0 as const })))
    await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c) => ({ ...base, ...c, hidden: 0 as const })))
  })
  await seedDemo()
}
