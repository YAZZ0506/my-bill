import Dexie, { type EntityTable } from 'dexie'
import type {
  AssetAccount,
  AssetSnapshot,
  Category,
  Expense,
  FxRate,
  Member,
  PaymentMethod,
  Photo,
  Subscription,
  SyncFields,
} from '@shared/types'
import { DEFAULT_METHODS } from './defaults'

export class LedgerDB extends Dexie {
  members!: EntityTable<Member, 'id'>
  methods!: EntityTable<PaymentMethod, 'id'>
  categories!: EntityTable<Category, 'id'>
  expenses!: EntityTable<Expense, 'id'>
  photos!: EntityTable<Photo, 'id'>
  fxRates!: EntityTable<FxRate, 'key'>
  assetAccounts!: EntityTable<AssetAccount, 'id'>
  assetSnapshots!: EntityTable<AssetSnapshot, 'id'>
  subscriptions!: EntityTable<Subscription, 'id'>

  constructor() {
    super('miaowang-ledger')
    this.version(1).stores({
      members: 'id, sort',
      buckets: 'id, sort',
      categories: 'id, sort',
      expenses: 'id, date, bucketId, categoryId, fxStatus, updatedAt, dirty',
      photos: 'id, expenseId, uploaded',
      fxRates: 'key, date, [currency+date]',
      assetAccounts: 'id, sort',
      assetSnapshots: 'id, accountId, date, [accountId+date]',
    })
    // v2：「三个大类」拆成「谁花的」+「支付方式」两个维度
    this.version(2)
      .stores({
        methods: 'id, sort',
        expenses: 'id, date, spenderId, methodId, categoryId, fxStatus, updatedAt, dirty',
      })
      .upgrade(async (tx) => {
        const now = Date.now()
        const hasMembers = (await tx.table('members').count()) > 0
        if (hasMembers) {
          await tx.table('methods').bulkAdd(
            DEFAULT_METHODS.map((m) => ({ ...m, hidden: 0, createdAt: now, updatedAt: now, deleted: 0, dirty: 0 })),
          )
        }
        const buckets = new Map<string, { spenderId: string; payerId: string }>(
          (await tx.table('buckets').toArray()).map((b) => [b.id, b]),
        )
        const demoMethods = ['pm-applepay', 'pm-debit', 'pm-card-miao', 'pm-cash']
        await tx
          .table('expenses')
          .toCollection()
          .modify((e: Record<string, unknown>) => {
            const b = buckets.get(e.bucketId as string)
            e.spenderId = b?.spenderId ?? 'm-miao'
            if (b && b.spenderId !== b.payerId) e.methodId = b.payerId === 'm-wang' ? 'pm-card-wang' : 'pm-card-miao'
            else if (e.demo) e.methodId = demoMethods[(e.id as string).charCodeAt(0) % demoMethods.length]
            else e.methodId = null
            delete e.bucketId
          })
      })
    // v3：旧的大类表不再需要
    this.version(3).stores({ buckets: null })
    // v4：分批同步只读待上传的记录，不反复扫已经同步的历史。
    this.version(4).stores({
      members: 'id, sort, dirty',
      methods: 'id, sort, dirty',
      categories: 'id, sort, dirty',
      photos: 'id, expenseId, uploaded, dirty',
      assetAccounts: 'id, sort, dirty',
      assetSnapshots: 'id, accountId, date, dirty',
    })
    // v5：数每笔账有几张照片时只看索引，不用把照片读出来
    this.version(5).stores({ photos: 'id, expenseId, uploaded, dirty, [expenseId+deleted]' })
    // v6：每月订阅
    this.version(6).stores({
      subscriptions: 'id, dirty',
      expenses: 'id, date, spenderId, methodId, categoryId, fxStatus, updatedAt, dirty, subscriptionId',
    })
  }
}

export const db = new LedgerDB()

/** crypto.randomUUID 只在 HTTPS 下可用；局域网 http 调试时用 getRandomValues 兜底 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function syncFields(now = Date.now()): SyncFields {
  return { createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
}

/** 修改记录时统一打时间戳、标记待同步 */
export function touched<T extends object>(changes: T): T & { updatedAt: number; dirty: 1 } {
  return { ...changes, updatedAt: Date.now(), dirty: 1 }
}

export const alive = <T extends { deleted: 0 | 1 }>(row: T) => !row.deleted
