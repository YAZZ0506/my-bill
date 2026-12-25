import { setPrefs } from '@/lib/prefs'
import { db, syncFields } from './db'
import { DEFAULT_CATEGORIES, DEFAULT_MEMBERS, DEFAULT_METHODS } from './defaults'
import { seedDemo } from './demo'

/** 本机还没有数据时，写入默认的成员、支付方式和分类；demo 表示再放一些演示数据 */
export async function seed(opts: { demo: boolean }): Promise<void> {
  // 库是空的，之前的同步进度就不能算数了（比如系统清掉了数据库、没清偏好设置），要从头拉一遍
  setPrefs({ syncServerId: null, syncCursor: 0, fxFrom: null, fxTo: null, thumbsPending: true })
  const base = { ...syncFields(), dirty: 0 as const }
  await db.transaction('rw', [db.members, db.methods, db.categories], async () => {
    await db.members.bulkPut(DEFAULT_MEMBERS.map((m) => ({ ...base, ...m })))
    await db.methods.bulkPut(DEFAULT_METHODS.map((m) => ({ ...base, ...m, hidden: 0 as const })))
    await db.categories.bulkPut(DEFAULT_CATEGORIES.map((c) => ({ ...base, ...c, hidden: 0 as const })))
  })
  if (opts.demo) await seedDemo()
}

export const isEmptyDb = async (): Promise<boolean> => (await db.members.count()) === 0
